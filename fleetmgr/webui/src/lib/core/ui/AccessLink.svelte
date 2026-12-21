<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { ClassValue, HTMLAnchorAttributes } from 'svelte/elements';
  import type { PageRouteId } from '$app/types';

  import { LOCKED, access, mayOpen } from '#lib/core/access.svelte.ts';
  import NavIcon from '#lib/core/ui/NavIcon.svelte';

  // A link, or a locked span when the user may not open the page. An href
  // with parameters names its route.
  let {
    href,
    route,
    class: className,
    children,
    ...rest
  }: { href: string; route?: PageRouteId; class?: ClassValue; children: Snippet } & HTMLAnchorAttributes = $props();
</script>

{#if !access.loaded || mayOpen(route ?? href)}
  <a {...rest} {href} class={className}>{@render children()}</a>
{:else}
  <span class={[className, 'locked']} aria-disabled="true" title={LOCKED}>
    {@render children()}
    <span class="lock"><NavIcon name="lock" size={14} /></span>
  </span>
{/if}
