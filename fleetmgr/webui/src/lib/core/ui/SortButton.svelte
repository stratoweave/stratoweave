<script lang="ts">
  // The button in the head of a column that sorts its table, with an arrow
  // for the order. The head itself says the order with aria-sort.
  interface Props {
    label: string;
    order: 'ascending' | 'descending' | 'none';
    onclick: () => void;
  }

  let { label, order, onclick }: Props = $props();
</script>

<button class="sort" class:active={order !== 'none'} type="button" {onclick}>
  {label}
  <svg
    class="arrow"
    width="10"
    height="10"
    viewBox="0 0 10 10"
    fill="none"
    stroke="currentColor"
    stroke-width="1.6"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {#if order === 'none'}
      <path d="m3 4 2-2 2 2M3 6l2 2 2-2" />
    {:else if order === 'ascending'}
      <path d="m2.5 6.5 2.5-2.5 2.5 2.5" />
    {:else}
      <path d="m2.5 3.5 2.5 2.5 2.5-2.5" />
    {/if}
  </svg>
</button>

<style>
  .sort {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0;
    border: none;
    background: none;
    font: inherit;
    letter-spacing: inherit;
    text-transform: inherit;
    color: inherit;
    cursor: pointer;
  }

  .sort:hover,
  .sort.active {
    color: var(--sw-text-primary);
  }

  /* In the room between two columns, so it makes none wider. */
  .arrow {
    flex-shrink: 0;
    margin-right: -14px;
    color: var(--sw-text-muted);
  }

  .sort.active .arrow {
    color: var(--sw-accent);
  }

  @media (pointer: coarse) {
    .sort {
      min-height: 32px;
    }
  }
</style>
