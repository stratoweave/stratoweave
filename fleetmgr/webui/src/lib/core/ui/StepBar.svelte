<script lang="ts">
  import type { Snippet } from 'svelte';

  // The bottom of a step: what it has so far, and where to go from it. It
  // stays in view while a long step scrolls.
  interface Props {
    /** Why the step cannot go on. */
    error?: string;
    children?: Snippet;
    actions: Snippet;
  }

  let { error = '', children, actions }: Props = $props();
</script>

<div class="step-bar">
  <div class="summary">{@render children?.()}</div>
  <div class="actions">{@render actions()}</div>
  <!-- In place before an error, so that a screen reader reads it. -->
  <div class="error" role="alert">{error}</div>
</div>

<style>
  /* 12px off the bottom of the view, inside the scroller's own padding. */
  .step-bar {
    position: sticky;
    z-index: 2;
    bottom: calc(12px - var(--sw-space-8));
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 24px;
    padding: 10px 14px 10px 20px;
    border: 1px solid var(--sw-border-default);
    border-radius: var(--sw-radius-md);
    background: var(--sw-bg-elevated);
    box-shadow: var(--sw-shadow-sticky);
    font-size: var(--sw-text-sm);
  }

  /* Hides what scrolls by between the bar and the bottom of the view. */
  .step-bar::after {
    content: '';
    position: absolute;
    inset: calc(100% + 1px) -1px auto;
    height: 12px;
    background: var(--sw-bg-deep);
  }

  .summary {
    display: flex;
    align-items: center;
    flex: 1;
    flex-wrap: wrap;
    gap: 4px 12px;
    min-width: 0;
  }

  .actions {
    display: flex;
    gap: 8px;
    margin-left: auto;
  }

  .error {
    flex-basis: 100%;
    color: var(--sw-danger-text);
    text-align: right;
  }

  /* Empty, it stays in place for the next error but takes no room. */
  .error:empty {
    position: absolute;
  }

  /* What gets focus scrolls into view above the bar, not under it. Not by
     the scroller's scroll-padding: that would scroll the page for the
     buttons in the bar too. */
  :global(.app-content:has(.step-bar) :is(a, button, input, select, summary, textarea):not(.step-bar *)) {
    scroll-margin-bottom: 104px;
  }

  @media (max-width: 960px) {
    .step-bar {
      bottom: calc(8px - var(--sw-space-4));
      padding-left: 14px;
    }
  }

  @media (max-width: 560px) {
    .summary {
      flex-basis: 100%;
    }

    .actions,
    .actions > :global(*) {
      flex: 1;
    }
  }
</style>
