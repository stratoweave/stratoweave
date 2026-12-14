<script lang="ts">
  import LoadError from '#lib/core/ui/LoadError.svelte';
  import UserEditor from '#lib/users/UserEditor.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
</script>

{#if data.loadError}
  <LoadError message={data.loadError} />
{:else}
  <UserEditor user={null} names={data.names} groups={data.groups} />
{/if}
