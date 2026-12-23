<script lang="ts">
  import { tick } from 'svelte';
  import NavIcon from '#lib/core/ui/NavIcon.svelte';
  import { HELD_KINDS, HELD_KIND_LABEL, type HeldCounts, type HeldKind } from '#lib/software/device-state.ts';
  import { campaignDeviceHref } from '#lib/software/links.ts';
  import { rollbackText } from '#lib/software/stages.ts';

  // A campaign's alarms as a pill by its state: a bell and how many. A click
  // opens the alarms, first the devices whose post-check is failing, and
  // the held devices by why they are held; each reason
  // shows its devices in the page's device table. The panel sits in the top
  // layer, as ActionMenu's menu does: Escape or a click elsewhere closes it,
  // and focus goes back to the pill.
  interface Props {
    campaign: string;
    alarms: string[];
    /** The devices whose post-check is failing, with the seconds until
     * they roll back, the soonest first. */
    failing: { device: string; left: number }[];
    held: HeldCounts;
    /** Shows the devices held for a reason. */
    onheld: (kind: HeldKind) => void;
  }

  let { campaign, alarms, failing, held, onheld }: Props = $props();

  /** How many failing devices the panel lists. */
  const FAILING_LIMIT = 10;

  const id = $props.id();
  let trigger: HTMLButtonElement | null = $state(null);
  let panel: HTMLDivElement | null = $state(null);
  let open = $state(false);

  let kinds = $derived(HELD_KINDS.filter((k) => held.byKind.has(k)));
  let heldTotal = $derived([...held.byKind.values()].reduce((sum, n) => sum + n, 0));
  // The alarms, or without any, the held devices.
  let alarmTotal = $derived(alarms.length + failing.length);
  let count = $derived(alarmTotal > 0 ? alarmTotal : heldTotal);
  let label = $derived(
    [
      failing.length > 0 ? `${failing.length.toLocaleString()} post-check${failing.length === 1 ? '' : 's'} failing` : '',
      alarms.length > 0 ? `${alarms.length.toLocaleString()} alarm${alarms.length === 1 ? '' : 's'}` : '',
      heldTotal > 0 ? `${heldTotal.toLocaleString()} device${heldTotal === 1 ? '' : 's'} held` : ''
    ]
      .filter(Boolean)
      .join(', ')
  );

  // Below the pill, from its left edge; above it without room below.
  function toggle(): void {
    if (!trigger || !panel) return;
    if (open) {
      panel.hidePopover();
      return;
    }
    panel.showPopover();
    const r = trigger.getBoundingClientRect();
    const rect = panel.getBoundingClientRect();
    const below = r.bottom + 6;
    const top = below + rect.height + 8 > window.innerHeight ? r.top - 6 - rect.height : below;
    panel.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - rect.width - 8))}px`;
    panel.style.top = `${Math.max(8, top)}px`;
    void tick().then(() => panel?.focus());
  }

  function toggled(event: ToggleEvent): void {
    open = event.newState === 'open';
    // Escape, or a click elsewhere: focus goes back to the pill, unless the
    // click put it somewhere.
    if (!open && (panel?.contains(document.activeElement) || document.activeElement === document.body)) {
      trigger?.focus();
    }
  }

  // The last alarm went while the panel was open.
  $effect(() => {
    if (count === 0 && open) panel?.hidePopover();
  });

  function show(kind: HeldKind): void {
    panel?.hidePopover();
    onheld(kind);
  }
</script>

{#if count > 0}
  <button
    bind:this={trigger}
    class="pill warning alarm-pill"
    class:open
    type="button"
    aria-haspopup="dialog"
    aria-expanded={open}
    aria-controls={`${id}-panel`}
    aria-label={label}
    title={label}
    onclick={toggle}
  >
    <NavIcon name="bell" size={13} />
    <span class="tn">{count.toLocaleString()}</span>
  </button>
{/if}

<div
  bind:this={panel}
  id={`${id}-panel`}
  class="panel"
  role="dialog"
  aria-label="Alarms and held devices"
  popover="auto"
  tabindex="-1"
  ontoggle={toggled}
>
  {#if alarmTotal > 0}
    <p class="kick">Alarms</p>
    <ul class="alarms">
      {#each failing.slice(0, FAILING_LIMIT) as f (f.device)}
        <li class="tn">
          <a class="link" href={campaignDeviceHref(campaign, f.device)}>{f.device}</a>: {rollbackText(f.left)}
        </li>
      {/each}
      {#if failing.length > FAILING_LIMIT}
        <li>and {(failing.length - FAILING_LIMIT).toLocaleString()} more post-checks failing</li>
      {/if}
      {#each alarms as alarm, i (i)}
        <li>{alarm}</li>
      {/each}
    </ul>
  {/if}
  {#if kinds.length > 0}
    <p class="kick">Held</p>
    <ul class="held">
      {#each kinds as kind (kind)}
        <li>
          <button class="link" type="button" onclick={() => show(kind)}>
            {held.byKind.get(kind)?.toLocaleString()}
            {HELD_KIND_LABEL[kind]}{kind === 'flotilla-down' && held.flotillas.length > 0
              ? ` (${held.flotillas.join(', ')})`
              : ''}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .alarm-pill {
    gap: 4px;
    font: inherit;
    font-size: var(--sw-text-2xs);
    font-weight: 600;
    cursor: pointer;
  }

  .alarm-pill:hover,
  .alarm-pill.open {
    border-color: var(--sw-warning);
  }

  .panel {
    position: fixed;
    inset: auto;
    margin: 0;
    width: max-content;
    max-width: min(480px, calc(100vw - 16px));
    padding: 12px 14px;
    border: 1px solid var(--sw-border-default);
    border-radius: var(--sw-radius-md);
    background: var(--sw-bg-elevated);
    box-shadow: var(--sw-shadow-elevated);
    color: var(--sw-text-primary);
    font-size: var(--sw-text-sm);
  }

  .panel:focus-visible {
    outline: 1px solid var(--sw-accent);
  }

  .kick {
    margin: 0 0 6px;
  }

  ul + .kick {
    margin-top: 12px;
  }

  ul {
    display: grid;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .alarms li {
    color: var(--sw-warning);
    overflow-wrap: anywhere;
  }

  .link {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: var(--sw-warning);
    text-align: left;
    cursor: pointer;
  }

  a.link {
    font-weight: 600;
  }

  .link:hover {
    text-decoration: underline;
  }
</style>
