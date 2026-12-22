<script lang="ts">
  import type { Snippet } from 'svelte';

  // What a list's selection holds, for the bar under the list: how many
  // rows, how many of them the filter hides, and buttons to select every
  // row that the filter leaves, or none.
  interface Props {
    /** How many rows are selected. */
    count: number;
    /** How many of them the filter hides. */
    hidden: number;
    /** How many rows the filter leaves. */
    matching: number;
    /** Whether the filter leaves rows out: Select all then says "matching". */
    filtering: boolean;
    disabled?: boolean;
    /** Left out where the rows listed cannot be selected. */
    onselectall?: () => void;
    onclear: () => void;
    /** After the count, such as what is selected. */
    children?: Snippet;
  }

  let { count, hidden, matching, filtering, disabled = false, onselectall, onclear, children }: Props = $props();
</script>

<span class="tn" role="status"><strong>{count.toLocaleString()}</strong> selected</span>
{@render children?.()}
{#if hidden > 0}
  <span class="dim tn">{hidden.toLocaleString()} hidden by the filter</span>
{/if}
{#if onselectall && count - hidden < matching}
  <button class="link-button tn" type="button" {disabled} onclick={onselectall}>
    Select all {matching.toLocaleString()}{filtering ? ' matching' : ''}
  </button>
{/if}
{#if count > 0}
  <button class="link-button" type="button" {disabled} onclick={onclear}>Clear</button>
{/if}

<style>
  .dim {
    color: var(--sw-text-muted);
  }
</style>
