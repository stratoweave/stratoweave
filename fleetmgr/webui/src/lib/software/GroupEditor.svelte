<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { flip } from 'svelte/animate';
  import { goto, invalidate } from '$app/navigation';

  import { FLEET, GROUPS, may, setAccessNode } from '#lib/core/access.svelte.ts';
  import { errorText } from '#lib/core/errors.ts';
  import { leaveNotice, takeNotice } from '#lib/core/notice.ts';
  import { getListEntryPath, restconfDelete, restconfPatchJson } from '#lib/core/restconf/client.ts';
  import AccessButton from '#lib/core/ui/AccessButton.svelte';
  import ConfirmDialog from '#lib/core/ui/ConfirmDialog.svelte';
  import Pager, { paginate } from '#lib/core/ui/Pager.svelte';
  import SegmentedControl from '#lib/core/ui/SegmentedControl.svelte';
  import TokenSelect from '#lib/core/ui/TokenSelect.svelte';
  import { formatDuration } from '#lib/core/time.ts';
  import {
    FAILURE_TEXT,
    SEPARATION_TEXT,
    addMembersPatch,
    byUpgradeOrder,
    devicesText,
    parsePriority,
    parseSeparation,
    policyPatch,
    priorityPatch,
    removeFromGroup,
    reorderPriorities,
    reorderedGroups,
    suggestNames
  } from '#lib/software/groups.ts';
  import {
    DATA_ROOT,
    REDUNDANCY_GROUP_LIST_ROOT,
    type Device,
    type FailurePolicy,
    type GroupPolicy,
    type SeparationPolicy
  } from '#lib/software/model.ts';

  const PAGE_SIZE = 100;
  // What each option does, as its tooltip.
  const SEPARATIONS: { value: SeparationPolicy; label: string; title: string }[] = [
    { value: 'spread', label: 'spread', title: SEPARATION_TEXT.spread },
    { value: 'pack', label: 'pack', title: SEPARATION_TEXT.pack }
  ];
  const FAILURES: { value: FailurePolicy; label: string; title: string }[] = [
    { value: 'continue', label: 'continue', title: FAILURE_TEXT.continue },
    { value: 'hold', label: 'hold', title: FAILURE_TEXT.hold }
  ];

  interface Props {
    name: string;
    /** In upgrade order. */
    members: Device[];
    /** The other groups of the members, each in upgrade order. */
    otherGroups: Map<string, Device[]>;
    /** The campaigns each member is in. */
    campaignsOf: Map<string, string[]>;
    /** The group's entry, or the defaults. */
    policy: GroupPolicy;
    hasEntry: boolean;
    /** Every device of the fleet, sorted: what a member is picked from. */
    deviceNames: string[];
  }

  let { name, members, otherGroups, campaignsOf, policy, hasEntry, deviceNames }: Props = $props();

  // The members and their priorities are on the fleet's devices.
  setAccessNode(FLEET);

  const uid = $props.id();
  // What the new group page that sent us here did.
  const notice = takeNotice();
  let statusMessage = $state<{ type: 'success' | 'error'; text: string } | null>(null);
  let busy = $state(false);
  let page = $state(1);

  // A row dragged by its grip: the order while it moves, where the pointer
  // is and where it took the row. The order a drop made shows until it is
  // saved or called off.
  let drag = $state<{ name: string; order: string[]; y0: number; y: number; grab: number; moved: boolean } | null>(
    null
  );
  let pendingOrder = $state<string[] | null>(null);
  let byName = $derived(new Map(members.map((d) => [d.name, d])));
  let shown = $derived.by(() => {
    const order = drag?.order ?? pendingOrder;
    if (!order) return members;
    return order.map((n) => byName.get(n)).filter((d): d is Device => d !== undefined);
  });
  let paged = $derived(paginate(shown, page, PAGE_SIZE));
  let canMove = $derived(members.length > 1 && may(FLEET, 'update'));
  let policyOp = $derived<'create' | 'update'>(hasEntry ? 'update' : 'create');
  let tbody = $state<HTMLElement | null>(null);

  onMount(() => {
    if (notice) statusMessage = { type: 'success', text: notice };
  });

  // Devices to add, picked by name from the fleet.
  let adding = $state<string[]>([]);
  let addDraft = $state('');
  let memberNames = $derived(new Set(members.map((d) => d.name)));
  let knownNames = $derived(new Set(deviceNames));
  let addOptions = $derived(
    suggestNames(deviceNames, addDraft, new Set([...memberNames, ...adding])).map((value) => ({ value }))
  );
  let addError = $derived.by(() => {
    // A PATCH for a name the fleet lacks would add a device without a type.
    const unknown = adding.find((n) => !knownNames.has(n));
    return unknown === undefined ? '' : `No device named ${unknown}.`;
  });

  async function addMembers(): Promise<void> {
    // A name typed but not added yet counts.
    const typed = addDraft.trim();
    if (typed && !adding.includes(typed)) adding = [...adding, typed];
    addDraft = '';
    const fresh = adding.filter((n) => !memberNames.has(n));
    if (addError || fresh.length === 0) return;
    try {
      busy = true;
      statusMessage = null;
      await restconfPatchJson(DATA_ROOT, addMembersPatch(name, fresh));
      adding = [];
      statusMessage = { type: 'success', text: `Added ${fresh.join(', ')}.` };
      await invalidate('data:group');
    } catch (error) {
      statusMessage = { type: 'error', text: errorText(error, 'Failed to add the devices.') };
    } finally {
      busy = false;
    }
  }

  let removeTarget = $state<Device | null>(null);

  async function removeMember(): Promise<void> {
    const target = removeTarget;
    removeTarget = null;
    if (!target) return;
    const index = paged.rows.findIndex((d) => d.name === target.name);
    try {
      busy = true;
      statusMessage = null;
      await removeFromGroup(target.name, name);
      statusMessage = { type: 'success', text: `Removed ${target.name}.` };
      await invalidate('data:group');
      await focusRow(index);
    } catch (error) {
      statusMessage = { type: 'error', text: errorText(error, `Failed to remove ${target.name}.`) };
    } finally {
      busy = false;
    }
  }

  /** Focus the device link of the row that took the place of row index,
   * or of the row before it; with no row left, the add field. The removed
   * member's Remove, which had focus, went with its row. */
  async function focusRow(index: number): Promise<void> {
    await tick();
    const links = tbody?.querySelectorAll<HTMLElement>('.device-name') ?? [];
    const next = links[Math.min(index, links.length - 1)];
    if (next) next.focus();
    else document.getElementById(`${uid}-add`)?.focus();
  }

  const DRAG_PX = 4;

  function onGripDown(event: PointerEvent, member: Device): void {
    if (busy || event.button !== 0) return;
    event.preventDefault();
    const top = (event.currentTarget as HTMLElement).closest('tr')?.getBoundingClientRect().top ?? event.clientY;
    const order = members.map((d) => d.name);
    drag = { name: member.name, order, y0: event.clientY, y: event.clientY, grab: event.clientY - top, moved: false };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', stopDrag);
    window.addEventListener('keydown', onDragKey);
  }

  /** The row goes where the pointer is among the other rows of the page. */
  function onPointerMove(event: PointerEvent): void {
    const d = drag;
    if (!d || !tbody) return;
    if (!d.moved && Math.abs(event.clientY - d.y0) < DRAG_PX) return;
    const rows = [...tbody.querySelectorAll<HTMLElement>('tr[data-member]')];
    const others = rows.map((r) => r.dataset.member ?? '').filter((n) => n !== d.name);
    const above = rows.filter((r) => {
      if (r.dataset.member === d.name) return false;
      const box = r.getBoundingClientRect();
      return event.clientY > box.top + box.height / 2;
    }).length;
    const start = (paged.page - 1) * PAGE_SIZE;
    const order = [
      ...d.order.slice(0, start),
      ...others.slice(0, above),
      d.name,
      ...others.slice(above),
      ...d.order.slice(start + rows.length)
    ];
    document.body.style.cursor = 'grabbing';
    drag = { ...d, moved: true, y: event.clientY, order: order.join('\n') === d.order.join('\n') ? d.order : order };
  }

  // The dragged row stays under the pointer between the places it passes.
  // offsetTop is its place in the table, without the transform.
  $effect(() => {
    const d = drag;
    if (!d?.moved || !tbody) return;
    const row = tbody.querySelector<HTMLElement>(`tr[data-member="${CSS.escape(d.name)}"]`);
    const table = row?.closest('table');
    if (!row || !table) return;
    row.style.transform = `translateY(${d.y - d.grab - table.getBoundingClientRect().top - row.offsetTop}px)`;
    return () => {
      row.style.transform = '';
    };
  });

  function onPointerUp(): void {
    const d = drag;
    stopDrag();
    if (d?.moved) void reorder(d.name, d.order);
  }

  function onDragKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') stopDrag();
  }

  function stopDrag(): void {
    drag = null;
    document.body.style.cursor = '';
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', stopDrag);
    window.removeEventListener('keydown', onDragKey);
  }

  // Leaving the page mid-drag drops the window listeners.
  $effect(() => stopDrag);

  /** The arrow keys on a grip move its row up or down by one. */
  function onGripKey(event: KeyboardEvent, member: Device): void {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    if (busy) return;
    const order = members.map((d) => d.name);
    const k = order.indexOf(member.name);
    const to = event.key === 'ArrowUp' ? k - 1 : k + 1;
    if (to < 0 || to >= order.length) return;
    order.splice(k, 1);
    order.splice(to, 0, member.name);
    follow(member.name, order, '.grip');
    void reorder(member.name, order);
  }

  // The field a key moved a member from. Moving its row takes focus from
  // the field, so the field gets it back once the row is in its place.
  let keyMoved: { name: string; field: '.grip' | '.prio' } | null = null;

  /** Keeps the field of member `name` in view as it moves to its place in
   * `order`, on another page if that is where it goes. */
  function follow(name: string, order: string[], field: '.grip' | '.prio'): void {
    keyMoved = { name, field };
    page = Math.floor(order.indexOf(name) / PAGE_SIZE) + 1;
  }

  async function refocus(): Promise<void> {
    const moved = keyMoved;
    if (!moved) return;
    await tick();
    tbody?.querySelector<HTMLElement>(`tr[data-member="${CSS.escape(moved.name)}"] ${moved.field}`)?.focus();
  }

  // A device has one priority for all its groups: a new order that moves
  // a member in another group asks first.
  let confirmReorder = $state<{ changes: Map<string, number>; groups: string[] } | null>(null);
  let reorderMessage = $derived.by(() => {
    if (!confirmReorder) return '';
    const { changes, groups } = confirmReorder;
    const names =
      groups.length > 5 ? `${groups.slice(0, 5).join(', ')} and ${(groups.length - 5).toLocaleString()} more` : groups.join(', ');
    const what = changes.size === 1 ? `The new priority of ${[...changes.keys()][0]} also changes` : 'The new priorities also change';
    return `${what} the order in ${names}.`;
  });

  async function reorder(moved: string, order: string[]): Promise<void> {
    if (order.join('\n') === members.map((d) => d.name).join('\n')) return;
    await applyPriorities(reorderPriorities(members, order, moved), order);
  }

  // Priorities as typed, by device, until saved or called off.
  let drafts = $state.raw(new Map<string, string>());

  function setDraft(device: string, text: string | null): void {
    const next = new Map(drafts);
    if (text === null) next.delete(device);
    else next.set(device, text);
    drafts = next;
  }

  function dropDrafts(devices: Iterable<string>): void {
    const gone = new Set(devices);
    drafts = new Map([...drafts].filter(([d]) => !gone.has(d)));
  }

  /** Enter (`byKey`) or leaving the field saves a typed priority that is
   * valid. */
  function commitPriority(member: Device, byKey: boolean): void {
    const text = drafts.get(member.name);
    if (text === undefined || busy || confirmReorder !== null) return;
    const p = parsePriority(text);
    if (p === null) return;
    if (p === member.priority) {
      setDraft(member.name, null);
      return;
    }
    const moved = members.map((d) => (d.name === member.name ? { ...d, priority: p } : d));
    const order = moved.sort(byUpgradeOrder).map((d) => d.name);
    if (byKey) follow(member.name, order, '.prio');
    void applyPriorities(new Map([[member.name, p]]), order);
  }

  /** Saves new priorities, after a question when they change the order of
   * another group; the members show in `order` meanwhile. */
  async function applyPriorities(changes: Map<string, number>, order: string[]): Promise<void> {
    pendingOrder = order;
    const groups = reorderedGroups(otherGroups, members, changes);
    if (groups.length > 0) {
      confirmReorder = { changes, groups };
      return;
    }
    void refocus();
    await savePriorities(changes);
  }

  async function savePriorities(changes: Map<string, number>): Promise<void> {
    try {
      busy = true;
      statusMessage = null;
      await restconfPatchJson(DATA_ROOT, priorityPatch(changes));
      await invalidate('data:group');
      dropDrafts(changes.keys());
      const set = [...changes].map(([n, p]) => `${n} to ${p}`);
      statusMessage = { type: 'success', text: `Set the priority of ${set.join(', ')}.` };
    } catch (error) {
      statusMessage = { type: 'error', text: errorText(error, 'Failed to save the order.') };
    } finally {
      busy = false;
      pendingOrder = null;
      // A failed save moves the row back.
      void refocus();
      keyMoved = null;
    }
  }

  function cancelReorder(): void {
    if (confirmReorder) dropDrafts(confirmReorder.changes.keys());
    confirmReorder = null;
    pendingOrder = null;
    void refocus();
    keyMoved = null;
  }

  async function confirmReorderSave(): Promise<void> {
    const c = confirmReorder;
    confirmReorder = null;
    void refocus();
    if (c) await savePriorities(c.changes);
  }

  // null follows the group as loaded; an edit holds until it is saved.
  let separationPick = $state<SeparationPolicy | null>(null);
  let separationText = $state<string | null>(null);
  let failurePick = $state<FailurePolicy | null>(null);
  let policyMessage = $state<{ type: 'success' | 'error'; text: string } | null>(null);
  let separationPolicy = $derived(separationPick ?? policy.separationPolicy);
  let failurePolicy = $derived(failurePick ?? policy.failurePolicy);
  let typedSeparation = $derived(
    separationText ?? (policy.minSeparation > 0 ? formatDuration(policy.minSeparation) : '')
  );
  let minSeparation = $derived(parseSeparation(typedSeparation));
  let policyChanged = $derived(
    separationPolicy !== policy.separationPolicy ||
      failurePolicy !== policy.failurePolicy ||
      (minSeparation !== null && minSeparation !== policy.minSeparation)
  );

  // An edit replaces what the last save said.
  function pickSeparation(next: SeparationPolicy): void {
    separationPick = next;
    policyMessage = null;
  }

  function pickFailure(next: FailurePolicy): void {
    failurePick = next;
    policyMessage = null;
  }

  async function savePolicy(): Promise<void> {
    if (minSeparation === null) return;
    try {
      busy = true;
      policyMessage = null;
      await restconfPatchJson(DATA_ROOT, policyPatch({ name, separationPolicy, minSeparation, failurePolicy }));
      await invalidate('data:group');
      separationPick = null;
      separationText = null;
      failurePick = null;
      policyMessage = { type: 'success', text: 'Saved.' };
    } catch (error) {
      policyMessage = { type: 'error', text: errorText(error, 'Failed to save the policy.') };
    } finally {
      busy = false;
    }
  }

  let confirmDelete = $state(false);
  let progress = $state<{ done: number; total: number } | null>(null);

  // A device leaves a group by a write of its own, so the members go one
  // at a time, then the entry.
  async function deleteGroup(): Promise<void> {
    confirmDelete = false;
    const names = members.map((d) => d.name);
    let done = 0;
    let current = '';
    try {
      busy = true;
      statusMessage = null;
      progress = { done, total: names.length };
      for (const device of names) {
        current = device;
        await removeFromGroup(device, name);
        done += 1;
        progress = { done, total: names.length };
      }
      current = '';
      if (hasEntry) await restconfDelete(getListEntryPath(REDUNDANCY_GROUP_LIST_ROOT, name));
      leaveNotice(`Deleted group ${name}.`);
      // Not a preload made before the writes.
      await goto('/groups', { refreshAll: true });
    } catch (error) {
      const reason = errorText(error, 'the write failed');
      statusMessage = {
        type: 'error',
        text: current
          ? `Removed ${done.toLocaleString()} of ${devicesText(names.length)}; ${current} failed: ${reason}`
          : `Failed to delete the entry: ${reason}`
      };
      await invalidate('data:group');
    } finally {
      busy = false;
      progress = null;
    }
  }

  let deleteMessage = $derived(
    members.length > 1
      ? `Delete ${name}? Its ${devicesText(members.length)} leave the group, one write each.`
      : members.length === 1
        ? `Delete ${name}? Its device leaves the group.`
        : `Delete ${name}?`
  );
</script>

<div class="page-header">
  <div>
    <h1 class="mono" title={`YANG: /redundancy-groups/redundancy-group=${name}`}>{name}</h1>
  </div>
  <div class="page-actions">
    {#if members.length > 0 || hasEntry}
      <AccessButton
        op="delete"
        class="btn btn-secondary btn-danger-ghost"
        disabled={busy}
        onclick={() => (confirmDelete = true)}
      >
        Delete
      </AccessButton>
    {/if}
  </div>
</div>

{#if progress}
  <div class="success-banner status">
    Removing the group from {Math.min(progress.done + 1, progress.total).toLocaleString()} of {devicesText(progress.total)}…
  </div>
{/if}

<!-- In place before any message, so that a screen reader reads each one. -->
<div role="status">
  {#if statusMessage?.type === 'success'}
    <div class="success-banner status">{statusMessage.text}</div>
  {/if}
</div>
<div role="alert">
  {#if statusMessage?.type === 'error'}
    <div class="error-state status">{statusMessage.text}</div>
  {/if}
</div>

<section class="card">
  <h2 class="panel-title">Members</h2>
  {#if members.length === 0}
    <div class="empty-state">No members.</div>
  {:else}
    <div class="table-wrap">
      <table class="dense">
        <thead>
          <tr>
            {#if canMove}
              <th class="col-grip"><span class="sr-only">Move</span></th>
            {/if}
            <th class="right">#</th>
            <th>Device</th>
            <th
              class="right"
              title="Lower priority goes first; equal priorities go in order of device name. Type a value or drag a row."
            >
              Priority
            </th>
            <th class="col-platform">Model</th>
            <th class="col-platform">Version</th>
            <th>Campaigns</th>
            <th class="col-action"><span class="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody bind:this={tbody}>
          {#each paged.rows as member, i (member.name)}
            {@const campaigns = campaignsOf.get(member.name) ?? []}
            <tr
              data-member={member.name}
              class:dragging={drag?.moved && drag.name === member.name}
              animate:flip={{ duration: drag?.name === member.name ? 0 : 150 }}
            >
              {#if canMove}
                <td class="col-grip">
                  <!-- Not disabled while busy: that would take focus from
                       the grip whose arrow key started the save. -->
                  <button
                    class="grip"
                    type="button"
                    aria-label={`Move ${member.name}`}
                    title="Drag to change the upgrade order, or use the arrow keys"
                    aria-disabled={busy ? 'true' : undefined}
                    onpointerdown={(e) => onGripDown(e, member)}
                    onkeydown={(e) => onGripKey(e, member)}
                  >
                    <svg viewBox="0 0 8 14" width="8" height="14" aria-hidden="true">
                      <circle cx="2" cy="3" r="1.2" /><circle cx="6" cy="3" r="1.2" />
                      <circle cx="2" cy="7" r="1.2" /><circle cx="6" cy="7" r="1.2" />
                      <circle cx="2" cy="11" r="1.2" /><circle cx="6" cy="11" r="1.2" />
                    </svg>
                  </button>
                </td>
              {/if}
              <td class="tn right dim">{((paged.page - 1) * PAGE_SIZE + i + 1).toLocaleString()}</td>
              <td>
                <a class="device-name" href={`/devices/${encodeURIComponent(member.name)}`}>{member.name}</a>
              </td>
              <td class="tn right">
                <!-- Read-only while busy, not disabled, for the same reason. -->
                <input
                  class="input compact mono prio"
                  class:has-error={drafts.has(member.name) && parsePriority(drafts.get(member.name) ?? '') === null}
                  type="text"
                  inputmode="numeric"
                  aria-label={`Priority of ${member.name}`}
                  title="0 to 65535, lower goes first"
                  value={drafts.get(member.name) ?? String(member.priority)}
                  readonly={busy || !may(FLEET, 'update')}
                  aria-disabled={busy ? 'true' : undefined}
                  oninput={(e) => setDraft(member.name, e.currentTarget.value)}
                  onkeydown={(e) => {
                    if (e.key === 'Enter') commitPriority(member, true);
                    if (e.key === 'Escape') {
                      setDraft(member.name, null);
                      e.currentTarget.value = String(member.priority);
                    }
                  }}
                  onblur={() => commitPriority(member, false)}
                />
              </td>
              <td class="col-platform">
                {#if member.model}
                  <span class="pill mono">{member.model}</span>
                {:else}
                  <span class="dim">—</span>
                {/if}
              </td>
              <td class="mono col-platform">{member.version || '—'}</td>
              <td>
                {#each campaigns as campaign, j (campaign)}
                  {#if j > 0}<span class="dim">, </span>{/if}
                  <a class="campaign-name mono" href={`/campaigns/${encodeURIComponent(campaign)}`}>{campaign}</a>
                {:else}
                  <span class="dim">—</span>
                {/each}
              </td>
              <td class="col-action">
                <AccessButton
                  op="delete"
                  class="btn btn-ghost btn-sm row-remove on-row"
                  aria-label={`Remove ${member.name}`}
                  disabled={busy}
                  onclick={() => (removeTarget = member)}
                >
                  Remove
                </AccessButton>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <Pager page={paged.page} pageCount={paged.pageCount} onchange={(p) => (page = p)} />
  {/if}
  <fieldset class="add-row plain" disabled={!may(FLEET, 'create')}>
    <TokenSelect
      id={`${uid}-add`}
      options={addOptions}
      selected={adding}
      label="Add devices"
      placeholder="add device"
      suggest={true}
      invalid={!!addError}
      describedby={`${uid}-add-meta`}
      bind:draft={addDraft}
      onchange={(next) => (adding = next)}
    >
      <AccessButton
        op="create"
        class="btn btn-secondary"
        disabled={busy || !!addError || (adding.length === 0 && !addDraft.trim())}
        onclick={addMembers}
      >
        Add
      </AccessButton>
    </TokenSelect>
    <small id={`${uid}-add-meta`} class="field__meta" class:field__meta--error={!!addError}>{addError || ' '}</small>
  </fieldset>
</section>

<section class="card">
  <h2 class="panel-title" title="YANG: separation-policy, min-separation, failure-policy">Policy</h2>
  <fieldset class="policy plain" disabled={!may(GROUPS, policyOp)}>
    <span class="policy-label">Separation</span>
    <div>
      <div class="policy-row">
        <SegmentedControl
          options={SEPARATIONS}
          value={separationPolicy}
          ariaLabel="Separation policy"
          onchange={pickSeparation}
        />
        <label class="inline-label" for={`${uid}-min`}>Min separation</label>
        <input
          id={`${uid}-min`}
          class="input compact mono min"
          class:has-error={minSeparation === null}
          aria-invalid={minSeparation === null ? 'true' : undefined}
          aria-describedby={minSeparation === null ? `${uid}-min-error` : undefined}
          placeholder="e.g. 30m"
          value={typedSeparation}
          disabled={busy}
          oninput={(e) => {
            separationText = e.currentTarget.value;
            policyMessage = null;
          }}
        />
      </div>
      {#if minSeparation === null}
        <p id={`${uid}-min-error`} class="min-error">A duration such as 30m or 2h.</p>
      {/if}
    </div>
    <span class="policy-label">On failure</span>
    <div>
      <div class="policy-row">
        <SegmentedControl options={FAILURES} value={failurePolicy} ariaLabel="Failure policy" onchange={pickFailure} />
      </div>
    </div>
  </fieldset>
  <div class="policy-actions">
    <AccessButton
      node={GROUPS}
      op={policyOp}
      class="btn btn-primary"
      disabled={busy || !policyChanged || minSeparation === null}
      onclick={savePolicy}
    >
      Save
    </AccessButton>
    <!-- In place before any message, so that a screen reader reads each one. -->
    <span role="status">
      {#if policyMessage?.type === 'success'}<span class="save-ok">{policyMessage.text}</span>{/if}
    </span>
    <span role="alert">
      {#if policyMessage?.type === 'error'}<span class="save-error">{policyMessage.text}</span>{/if}
    </span>
  </div>
</section>

<ConfirmDialog
  open={removeTarget !== null}
  title="Remove from group"
  message={`Remove ${removeTarget?.name ?? ''} from ${name}?`}
  confirmLabel="Remove"
  confirmClass="btn-danger"
  oncancel={() => (removeTarget = null)}
  onconfirm={removeMember}
/>

<ConfirmDialog
  open={confirmReorder !== null}
  title="Change the order"
  message={reorderMessage}
  confirmLabel="Change"
  confirmClass="btn-primary"
  oncancel={cancelReorder}
  onconfirm={confirmReorderSave}
/>

<ConfirmDialog
  open={confirmDelete}
  title="Delete group"
  message={deleteMessage}
  confirmLabel="Delete"
  confirmClass="btn-danger"
  oncancel={() => (confirmDelete = false)}
  onconfirm={deleteGroup}
/>

<style>
  .device-name {
    font-weight: 600;
    color: var(--sw-accent-bright);
    text-decoration: none;
  }

  .device-name:hover,
  .campaign-name:hover {
    color: var(--sw-accent);
  }

  .campaign-name {
    color: var(--sw-accent-bright);
    text-decoration: none;
    font-size: var(--sw-text-sm);
  }

  .col-action {
    width: 1%;
    text-align: right;
    white-space: nowrap;
  }

  .col-grip {
    width: 1%;
    padding-right: 0;
  }

  .grip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 26px;
    padding: 0;
    border: none;
    border-radius: var(--sw-radius-sm);
    background: none;
    color: var(--sw-text-muted);
    fill: currentColor;
    cursor: grab;
    /* A touch drags the row instead of scrolling the page. */
    touch-action: none;
  }

  .grip:hover:not([aria-disabled='true']),
  .grip:focus-visible {
    color: var(--sw-accent-bright);
    background: var(--sw-bg-elevated);
  }

  .grip[aria-disabled='true'] {
    cursor: default;
    opacity: 0.5;
  }

  /* Lifted above the other rows, with a border drawn inside its cells: a
     collapsed table has no border of its own for a row. */
  tr.dragging {
    position: relative;
    z-index: 2;
  }

  tr.dragging td {
    background: var(--sw-bg-elevated);
    box-shadow:
      inset 0 2px 0 var(--sw-accent),
      inset 0 -2px 0 var(--sw-accent),
      0 12px 16px -12px rgb(0 0 0 / 0.8);
  }

  tr.dragging td:first-child {
    box-shadow:
      inset 2px 0 0 var(--sw-accent),
      inset 0 2px 0 var(--sw-accent),
      inset 0 -2px 0 var(--sw-accent),
      0 12px 16px -12px rgb(0 0 0 / 0.8);
  }

  tr.dragging td:last-child {
    box-shadow:
      inset -2px 0 0 var(--sw-accent),
      inset 0 2px 0 var(--sw-accent),
      inset 0 -2px 0 var(--sw-accent),
      0 12px 16px -12px rgb(0 0 0 / 0.8);
  }

  tr.dragging .grip {
    color: var(--sw-accent-bright);
    cursor: grabbing;
  }

  .input.prio {
    width: 5.5rem;
    padding: 4px 8px;
    text-align: right;
  }

  /* Quiet until hovered or focused, so the column reads like the numbers it
     holds; hover, focus and an error look as on any field. */
  .prio:not(:hover):not(:focus):not(.has-error) {
    background: transparent;
    border-color: var(--sw-border-subtle);
  }

  .dim {
    color: var(--sw-text-muted);
  }

  .add-row {
    margin-top: 14px;
  }

  /* Each policy's label beside its control. */
  .policy {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 16px 20px;
    align-items: start;
  }

  .policy-label {
    /* Level with the text of the control beside it. */
    padding-top: 9px;
    font-size: var(--sw-text-sm);
    font-weight: 500;
    color: var(--sw-text-label);
  }

  .policy-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
  }

  /* A second label inside a policy row, styled as the row's own. */
  .inline-label {
    margin-left: 10px;
    font-size: var(--sw-text-sm);
    font-weight: 500;
    color: var(--sw-text-label);
  }

  .min {
    width: 8rem;
  }

  .min-error {
    margin: 6px 0 0;
    font-size: var(--sw-text-xs);
    color: var(--sw-danger-text);
  }

  .policy-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 16px;
  }

  .save-ok {
    font-size: var(--sw-text-xs);
    color: var(--sw-text-secondary);
  }

  .save-error {
    font-size: var(--sw-text-xs);
    color: var(--sw-danger-text);
  }

  @media (max-width: 720px) {
    .col-platform {
      display: none;
    }

    .policy {
      grid-template-columns: minmax(0, 1fr);
      gap: 6px;
    }

    .policy-label {
      padding-top: 10px;
    }

    .device-name,
    .campaign-name {
      white-space: nowrap;
    }
  }
</style>
