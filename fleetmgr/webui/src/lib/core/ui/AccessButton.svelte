<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';

  import { LOCKED_CHANGE, mayChange } from '#lib/core/access.svelte.ts';
  import NavIcon from '#lib/core/ui/NavIcon.svelte';

  // A button that changes node, locked when the user may not change it.
  let {
    node,
    class: className,
    element = $bindable(null),
    children,
    ...rest
  }: HTMLButtonAttributes & { node: string; element?: HTMLButtonElement | null; children: Snippet } = $props();
</script>

{#if mayChange(node)}
  <button bind:this={element} type="button" class={className} {...rest}>{@render children()}</button>
{:else}
  <button
    bind:this={element}
    type="button"
    class={[className, 'locked']}
    aria-label={rest['aria-label']}
    aria-disabled="true"
    title={LOCKED_CHANGE}
  >
    {@render children()}
    <span class="lock"><NavIcon name="lock" size={14} /></span>
  </button>
{/if}
