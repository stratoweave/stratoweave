<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { ClassValue } from 'svelte/elements';

  import { LOCKED, access, mayOpen } from '#lib/core/access.svelte.ts';
  import NavIcon from '#lib/core/ui/NavIcon.svelte';

  // A link, or a locked span when the user may not open the page.
  let { href, class: className, children }: { href: string; class?: ClassValue; children: Snippet } = $props();
</script>

{#if !access.loaded || mayOpen(href)}
  <a {href} class={className}>{@render children()}</a>
{:else}
  <span class={[className, 'locked']} aria-disabled="true" title={LOCKED}>
    {@render children()}
    <span class="lock"><NavIcon name="lock" size={14} /></span>
  </span>
{/if}
