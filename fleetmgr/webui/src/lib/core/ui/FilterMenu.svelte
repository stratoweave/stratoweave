<script lang="ts">
  // A filter of any number of values: a button that opens the values, each
  // with a check box and how many rows have it. With none ticked, every
  // value passes. The list sits in the top layer, so no card cuts it off.
  interface Props {
    /** What it filters by, as "Model". */
    label: string;
    /** The same for many, as "models". */
    plural: string;
    /** What the button says with nothing picked; "all models" by default. */
    all?: string;
    picked: string[];
    /** The values to list, with their counts. Read only while the list is
     * open. */
    options: () => [string, number][];
    /** A value in words; '' is "none" by default. */
    text?: (value: string) => string;
    /** The values are names or numbers, in the fixed-width font. */
    mono?: boolean;
    onchange: (next: string[]) => void;
  }

  let {
    label,
    plural,
    all = `all ${plural}`,
    picked,
    options,
    text = (value) => value || 'none',
    mono = true,
    onchange
  }: Props = $props();

  const id = $props.id();
  const WIDTH = 260;
  const HEIGHT = 320;

  let button: HTMLButtonElement | undefined = $state();
  let menu: HTMLDivElement | undefined = $state();
  let open = $state(false);

  let shown = $derived(
    picked.length === 0
      ? all
      : picked.length === 1
        ? text(picked[0])
        : `${picked.length.toLocaleString()} ${plural}`
  );

  // Before the list shows, so that it does not jump: under the button, or
  // above it when there is more room.
  function place(event: ToggleEvent): void {
    if (event.newState !== 'open' || !button || !menu) return;
    open = true;
    const r = button.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < Math.min(HEIGHT, 200) && above > below;
    menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - WIDTH - 8))}px`;
    menu.style.top = up ? 'auto' : `${r.bottom + 4}px`;
    menu.style.bottom = up ? `${window.innerHeight - r.top + 4}px` : 'auto';
    menu.style.maxHeight = `${Math.min(HEIGHT, up ? above : below)}px`;
  }

  // Only once it is closed: the browser gives the focus back to the button
  // when it was in the list, so the boxes must still be there.
  function toggled(event: ToggleEvent): void {
    if (event.newState === 'closed') open = false;
  }

  // The list does not move with the page under it.
  function scrolled(event: Event): void {
    if (open && event.target !== menu) menu?.hidePopover();
  }

  function toggle(value: string): void {
    onchange(picked.includes(value) ? picked.filter((v) => v !== value) : [...picked, value]);
  }
</script>

<svelte:window onscrollcapture={scrolled} />

<button
  bind:this={button}
  class="select compact trigger"
  class:on={picked.length > 0}
  type="button"
  aria-label={`${label}: ${shown}`}
  popovertarget={`${id}-menu`}
>
  {shown}
</button>

<div
  bind:this={menu}
  id={`${id}-menu`}
  class="menu"
  role="group"
  aria-label={label}
  popover="auto"
  style:width={`${WIDTH}px`}
  onbeforetoggle={place}
  ontoggle={toggled}
>
  {#if open}
    {#each options() as [value, count] (value)}
      <label class="option">
        <input type="checkbox" checked={picked.includes(value)} onchange={() => toggle(value)} />
        <span class="value" class:mono={mono && value !== ''} class:empty={value === ''}>{text(value)}</span>
        <span class="count tn">{count.toLocaleString()}</span>
      </label>
    {:else}
      <p class="nothing">No {plural}.</p>
    {/each}
  {/if}
</div>

<style>
  /* As wide as its text, up to 10rem; narrower when the row has no room. */
  .trigger {
    appearance: none;
    flex: 0 1 auto;
    max-width: 10rem;
    overflow: hidden;
    text-align: left;
    white-space: nowrap;
  }

  .trigger.on {
    border-color: var(--sw-accent);
    color: var(--sw-accent-bright);
  }

  .menu {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 4px;
    overflow-y: auto;
    border: 1px solid var(--sw-border-default);
    border-radius: var(--sw-radius-md);
    background: var(--sw-bg-elevated);
    box-shadow: var(--sw-shadow-elevated);
    color: var(--sw-text-primary);
  }

  .option {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border-radius: var(--sw-radius-sm);
    font-size: var(--sw-text-xs);
    cursor: pointer;
  }

  .option:hover {
    background: var(--sw-bg-hover);
  }

  .value {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .empty {
    font-style: italic;
  }

  .count,
  .nothing {
    color: var(--sw-text-muted);
  }

  .nothing {
    padding: 6px 10px;
    font-size: var(--sw-text-xs);
  }

  @media (pointer: coarse) {
    .option {
      min-height: 36px;
    }
  }

  /* Two to a row of 8px gaps: more leave no room for what they say. */
  @media (max-width: 720px) {
    .trigger {
      flex-basis: calc(50% - 4px);
      max-width: none;
    }
  }
</style>
