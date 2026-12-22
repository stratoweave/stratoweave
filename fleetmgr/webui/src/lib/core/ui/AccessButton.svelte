<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import type { PageRouteId } from '$app/types';

  import { LOCKED, LOCKED_CHANGE, accessNode, may, mayOpen, type Operation } from '#lib/core/access.svelte.ts';
  import NavIcon from '#lib/core/ui/NavIcon.svelte';

  // A button that does op on node, by default the node of setAccessNode, or
  // that opens the page of route. It is locked when the user may not.
  let {
    node,
    op,
    route,
    type = 'button',
    class: className,
    element = $bindable(null),
    children,
    ...rest
  }: HTMLButtonAttributes & {
    element?: HTMLButtonElement | null;
    children: Snippet;
  } & ({ node?: string; op: Operation; route?: never } | { node?: never; op?: never; route: PageRouteId }) =
    $props();

  const pageNode = accessNode();
  // Locked, it keeps its attributes but not its handlers, and is never
  // disabled, so that its title shows.
  let lockedRest = $derived(
    Object.fromEntries(Object.entries(rest).filter(([name]) => !name.startsWith('on') && name !== 'disabled'))
  );
</script>

{#if route ? mayOpen(route) : op && may(node ?? pageNode ?? '', op)}
  <button bind:this={element} {type} class={className} {...rest}>{@render children()}</button>
{:else}
  <button
    bind:this={element}
    type="button"
    class={[className, 'locked']}
    {...lockedRest}
    aria-disabled="true"
    title={route || op === 'read' ? LOCKED : LOCKED_CHANGE}
  >
    {@render children()}
    <span class="lock"><NavIcon name="lock" size={14} /></span>
  </button>
{/if}
