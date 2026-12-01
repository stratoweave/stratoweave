<script lang="ts">
  import { errorText } from '#lib/core/errors.ts';
  import { restconfGetCachedOrNull, restconfGetOrNull } from '#lib/core/restconf/client.ts';
  import ConfirmDialog from '#lib/core/ui/ConfirmDialog.svelte';
  import LoadError from '#lib/core/ui/LoadError.svelte';
  import Pager, { paginate } from '#lib/core/ui/Pager.svelte';
  import { formatClock } from '#lib/core/time.ts';
  import {
    GROUP_STATES,
    campaignGroups,
    groupMembers,
    policyText,
    removeFromGroup,
    rollbackFailed,
    type CampaignGroup,
    type CampaignMember,
    type GroupState
  } from '#lib/software/groups.ts';
  import { heldText } from '#lib/software/device-state.ts';
  import { campaignDeviceHref } from '#lib/software/links.ts';
  import {
    FLEET_LIST,
    REDUNDANCY_GROUPS_ROOT,
    STATUS_LABEL,
    STEP_LABEL,
    parseFleet,
    parseGroupPolicies,
    type CampaignPlan,
    type Device,
    type DeviceStatusRow,
    type GroupPolicy
  } from '#lib/software/model.ts';
  import { nameMatcher } from '#lib/software/selection.ts';
  import { jobProgress, stageDetail } from '#lib/software/stages.ts';

  interface Props {
    /** The campaign: a member opens as it shows it. */
    campaign: string;
    /** The campaign's members. */
    members: string[];
    rows: DeviceStatusRow[];
    plan: CampaignPlan | null;
    /** Changes with each load of the page, which reads the groups again. */
    version: number;
    /** After a write here, for the page to read the campaign again. */
    onwrote: () => void;
  }

  let { campaign, members, rows, plan, version, onwrote }: Props = $props();

  const PAGE_SIZE = 100;
  const TONE: Record<GroupState, string> = {
    held: 'warning',
    failed: 'danger',
    upgrading: 'pill-run',
    waiting: 'muted',
    done: 'success'
  };

  // Who is in which group: read on open, on Refresh and after a write here,
  // not on every poll of the page, as the fleet list is 14 MB at 100k
  // devices.
  let byGroup = $state.raw<Map<string, Device[]> | null>(null);
  let policies = $state.raw<GroupPolicy[]>([]);
  let readError = $state('');
  let reads = 0;

  async function readGroups(): Promise<void> {
    const mine = ++reads;
    try {
      const [fleetJson, groupsJson] = await Promise.all([
        restconfGetCachedOrNull<unknown>(FLEET_LIST),
        restconfGetOrNull<unknown>(REDUNDANCY_GROUPS_ROOT)
      ]);
      if (mine !== reads) return;
      byGroup = groupMembers(parseFleet(fleetJson).devices);
      policies = parseGroupPolicies(groupsJson);
      readError = '';
    } catch (error) {
      if (mine === reads) readError = errorText(error, 'Failed to read the redundancy groups.');
    }
  }

  let readVersion = -1;
  $effect(() => {
    if (version !== readVersion) {
      readVersion = version;
      void readGroups();
    }
  });

  let groups = $derived(byGroup === null ? [] : campaignGroups(byGroup, policies, members, rows, plan));
  let counts = $derived.by(() => {
    const out = new Map<GroupState, number>();
    for (const g of groups) out.set(g.state, (out.get(g.state) ?? 0) + 1);
    return out;
  });

  // Folded when the page loads.
  let open = $state(false);
  let filterState = $state<GroupState | ''>('');
  let searchText = $state('');
  let page = $state(1);
  let filtered = $derived.by(() => {
    const match = nameMatcher(searchText.trim());
    return groups.filter((g) => (!filterState || g.state === filterState) && match(g.name));
  });
  let paged = $derived(paginate(filtered, page, PAGE_SIZE));

  /** What a member's chip says after its name. */
  function memberText(m: CampaignMember): string {
    const { status, stage } = m.row;
    switch (m.state) {
      case 'done':
        if (status === 'up-to-date') return 'up to date';
        return m.time !== null ? formatClock(m.time) : 'done';
      case 'upgrading':
        if (stage === null) return 'upgrading';
        return stage === 'rollback' ? 'rolling back' : STEP_LABEL[stage];
      case 'failed':
        return status === 'failed' && stage === 'rollback' ? 'rollback failed' : STATUS_LABEL[status];
      case 'held':
        return 'held';
      case 'waiting':
        if (m.time !== null) return formatClock(m.time);
        return plan !== null && !m.placed ? 'no window' : STATUS_LABEL[status];
    }
  }

  /** The member of group named name, if it is in the campaign. */
  function memberOf(group: CampaignGroup, name: string): CampaignMember | undefined {
    return group.members.find((m) => m.device.name === name);
  }

  function memberTitle(m: CampaignMember, group: CampaignGroup): string {
    if (m.state === 'held') {
      // The campaign says the holder failed; whether its rollback did tells
      // why a group that continues on failure waits.
      const holder = m.row.held === 'group-failed' ? memberOf(group, m.heldBy[0] ?? '') : undefined;
      if (holder && rollbackFailed(holder.row)) return `held: behind ${holder.device.name} (rollback failed)`;
      return `held: ${heldText(m.row)}`;
    }
    const progress = jobProgress(m.row);
    const detail = (stageDetail(m.row) || m.row.reason || STATUS_LABEL[m.row.status]) + (progress !== null ? ` · ${progress}%` : '');
    if (m.state === 'failed' && rollbackFailed(m.row)) {
      const why = 'Its device is in an unknown state, so it holds its groups until an operator acts.';
      return `${detail.replace(/\.$/, '')}. ${why}`;
    }
    return detail;
  }

  let takeOut = $state<{ device: string; group: CampaignGroup } | null>(null);
  let busy = $state(false);
  let message = $state<{ type: 'success' | 'error'; text: string } | null>(null);

  let takeOutMessage = $derived.by(() => {
    if (!takeOut) return '';
    const { device, group } = takeOut;
    const behind = group.members.filter((m) => m.heldBy.includes(device)).map((m) => m.device.name);
    const stop = behind.length === 1 ? 'stops' : 'stop';
    const holder = memberOf(group, device);
    const why =
      holder && rollbackFailed(holder.row)
        ? `${device} failed its rollback, so its device is in an unknown state. `
        : group.policy.failurePolicy === 'hold'
          ? `${group.name} holds on failure, so its members wait for an operator. `
          : '';
    return `${why}Take ${device} out of ${group.name}? ${behind.join(', ')} ${stop} waiting for it.`;
  });

  async function confirmTakeOut(): Promise<void> {
    const target = takeOut;
    takeOut = null;
    if (!target) return;
    const { device, group } = target;
    try {
      busy = true;
      message = null;
      await removeFromGroup(device, group.name);
      onwrote();
      message = { type: 'success', text: `Took ${device} out of ${group.name}.` };
      await readGroups();
    } catch (error) {
      message = { type: 'error', text: errorText(error, `Failed to take ${device} out of ${group.name}.`) };
    } finally {
      busy = false;
    }
  }
</script>

{#if groups.length > 0 || readError}
  <section class="card">
    <h2 class="fold-heading">
      <button class="fold" type="button" aria-expanded={open} onclick={() => (open = !open)}>
        Redundancy groups{readError ? '' : ` (${groups.length.toLocaleString()})`}
      </button>
      {#if !open && !readError && counts.get('held')}
        <span class="pill warning"><span class="dot"></span>{counts.get('held')} held</span>
      {/if}
    </h2>
    <!-- In place before any message, so that a screen reader reads each one. -->
    <div class="message" role="status">
      {#if open && message?.type === 'success'}
        <div class="success-banner status">{message.text}</div>
      {/if}
    </div>
    <div class="message" role="alert">
      {#if open && message?.type === 'error'}
        <div class="error-state status">{message.text}</div>
      {/if}
    </div>
    {#if readError}
      <LoadError message={readError} />
    {:else if open && groups.length > 0}
      <div class="filter-row">
        <button
          class="chip"
          class:active={filterState === ''}
          type="button"
          aria-pressed={filterState === ''}
          onclick={() => {
            filterState = '';
            page = 1;
          }}
        >
          all {groups.length}
        </button>
        {#each GROUP_STATES as state (state)}
          {#if counts.get(state)}
            <button
              class="chip"
              class:active={filterState === state}
              type="button"
              aria-pressed={filterState === state}
              onclick={() => {
                filterState = state;
                page = 1;
              }}
            >
              {state} {counts.get(state)}
            </button>
          {/if}
        {/each}
        <input
          class="input compact mono search"
          type="text"
          aria-label="Find group"
          placeholder="Find group"
          title="Matches part of a name, or a glob with * and ?"
          bind:value={searchText}
          oninput={() => (page = 1)}
        />
      </div>
      <div class="table-wrap">
        <table class="dense">
          <thead>
            <tr>
              <th>Group</th>
              <th>State</th>
              <th>Members in upgrade order</th>
              <th><span class="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {#each paged.rows as group (group.name)}
              <tr>
                <td class="group">
                  <a class="name" href={`/groups/${encodeURIComponent(group.name)}`}>{group.name}</a>
                  <span class="policy">{policyText(group.policy)}</span>
                </td>
                <td><span class={`pill ${TONE[group.state]}`}><span class="dot"></span>{group.state}</span></td>
                <td>
                  <div class="chain">
                    {#each group.members as m, i (m.device.name)}
                      {#if i > 0}<span class="arrow" aria-hidden="true">→</span>{/if}
                      <span class={`member ${m.state}`} title={memberTitle(m, group)}>
                        <span class="dot"></span>
                        <a class="name" href={campaignDeviceHref(campaign, m.device.name)}>{m.device.name}</a>
                        <span class="detail">{memberText(m)}</span>
                      </span>
                    {/each}
                    {#if group.outside > 0}
                      <span class="outside">+{group.outside} not in this campaign</span>
                    {/if}
                  </div>
                </td>
                <td class="actions">
                  {#each group.holders as holder (holder)}
                    <button
                      class="btn btn-secondary btn-sm"
                      type="button"
                      disabled={busy}
                      aria-label={`Take ${holder} out of ${group.name}`}
                      onclick={() => (takeOut = { device: holder, group })}
                    >
                      Take {holder} out
                    </button>
                  {/each}
                </td>
              </tr>
            {:else}
              <tr><td class="none" colspan="4">No group matches.</td></tr>
            {/each}
          </tbody>
        </table>
      </div>
      <Pager page={paged.page} pageCount={paged.pageCount} onchange={(p) => (page = p)} />
    {/if}
  </section>
{/if}

<ConfirmDialog
  open={takeOut !== null}
  title="Take out of group"
  message={takeOutMessage}
  confirmLabel="Take out"
  confirmClass="btn-danger"
  oncancel={() => (takeOut = null)}
  onconfirm={confirmTakeOut}
/>

<style>
  .fold-heading {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin: 0;
    font-size: inherit;
  }

  /* Under the heading, like the rows below it. */
  .message > div,
  .card > :global(.load-error) {
    margin: 12px 0 0;
  }

  .filter-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin: 12px 0;
  }

  .search {
    width: auto;
    margin-left: auto;
  }

  .group {
    white-space: nowrap;
  }

  .policy {
    display: block;
    color: var(--sw-text-muted);
    font-size: var(--sw-text-2xs);
  }

  .name {
    font-family: var(--sw-font-mono);
    font-variant-ligatures: none;
    color: var(--sw-accent-bright);
    text-decoration: none;
  }

  .name:hover {
    color: var(--sw-accent);
  }

  .chain {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
  }

  .member {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
  }

  .member .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--sw-text-muted);
  }

  .member.done .dot {
    background: var(--sw-success);
  }

  .member.upgrading .dot {
    background: var(--sw-accent);
  }

  .member.failed .dot {
    background: var(--sw-danger);
  }

  .member.held .dot {
    background: var(--sw-warning);
  }

  .detail,
  .outside {
    color: var(--sw-text-muted);
    font-size: var(--sw-text-2xs);
  }

  .member.upgrading .detail {
    color: var(--sw-accent);
  }

  .member.failed .detail {
    color: var(--sw-danger-text);
  }

  .member.held .detail {
    color: var(--sw-warning);
  }

  .arrow {
    color: var(--sw-text-muted);
  }

  .actions {
    text-align: right;
    white-space: nowrap;
  }

  .actions .btn + .btn {
    margin-left: 6px;
  }

  .none {
    color: var(--sw-text-muted);
  }
</style>
