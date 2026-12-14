<script lang="ts">
  import LoadError from '#lib/core/ui/LoadError.svelte';
  import UserEditor from '#lib/users/UserEditor.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
</script>

{#if data.loadError}
  <LoadError message={data.loadError} />
{:else if !data.exists}
  <section class="card">
    <div class="empty-state">No user named {data.name}. <a href="/users">Back to users</a></div>
  </section>
{:else}
  {#key data.name}
    <UserEditor user={data.name} names={data.names} groups={data.groups} />
  {/key}
{/if}
