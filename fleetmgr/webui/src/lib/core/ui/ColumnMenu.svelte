<script lang="ts" generics="Key extends string">
  import NavIcon from '#lib/core/ui/NavIcon.svelte';

  // A button that opens a table's columns as check boxes. Escape or a click
  // elsewhere closes them, as for any popover.
  interface Props {
    columns: { key: Key; label: string; shown: boolean }[];
    onchange: (key: Key, shown: boolean) => void;
  }

  let { columns, onchange }: Props = $props();

  const id = $props.id();
</script>

<button class="btn btn-secondary icon" type="button" popovertarget={id} aria-label="Columns" title="Columns">
  <NavIcon name="columns" />
</button>
<div {id} class="panel" popover="auto" role="group" aria-label="Columns">
  {#each columns as column (column.key)}
    <label>
      <input
        type="checkbox"
        checked={column.shown}
        onchange={(e) => onchange(column.key, e.currentTarget.checked)}
      />
      {column.label}
    </label>
  {/each}
</div>

<style>
  /* As high as the fields next to it. */
  .icon {
    padding: 7px;
  }

  .panel {
    padding: 4px;
    border: 1px solid var(--sw-border-default);
    border-radius: var(--sw-radius-md);
    background: var(--sw-bg-elevated);
    box-shadow: var(--sw-shadow-elevated);
    color: var(--sw-text-primary);
  }

  /* Under the button, or above it without room below. A browser without
     anchors opens it in the middle of the window. */
  @supports (position-area: block-end) {
    .panel {
      inset: auto;
      margin: 4px 0;
      position-area: block-end span-inline-start;
      position-try-fallbacks: flip-block;
    }
  }

  label {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 10px;
    border-radius: var(--sw-radius-sm);
    font-size: var(--sw-text-sm);
    cursor: pointer;
  }

  label:hover {
    background: var(--sw-bg-hover);
  }
</style>
