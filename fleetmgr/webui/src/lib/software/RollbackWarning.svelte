<script lang="ts">
  // A post-check that does not pass, and the time until its device rolls back.
  import NavIcon from '#lib/core/ui/NavIcon.svelte';
  import { rollbackText } from '#lib/software/stages.ts';

  interface Props {
    /** Seconds until the rollback, from rollbackLeft(). */
    left: number;
    /** As a banner, for one device. */
    large?: boolean;
  }

  let { left, large = false }: Props = $props();
</script>

<span class="rollback-warning tn" class:large role="timer">
  <NavIcon name="warning" size={large ? 20 : 14} />
  {rollbackText(left)}
</span>

<style>
  .rollback-warning {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--sw-warning);
    text-wrap: balance;
  }

  .rollback-warning > :global(svg) {
    flex: none;
  }

  .large {
    gap: 10px;
    padding: 10px 18px;
    border: 1px solid rgb(var(--sw-warning-rgb) / 0.4);
    border-radius: var(--sw-radius-md);
    background: var(--sw-warning-dim);
    font-size: var(--sw-text-md);
    font-weight: 600;
  }
</style>
