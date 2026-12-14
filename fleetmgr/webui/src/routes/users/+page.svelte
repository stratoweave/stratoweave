<script lang="ts">
  import { onMount } from 'svelte';

  import { access } from '#lib/core/access.svelte.ts';
  import { takeNotice } from '#lib/core/notice.ts';
  import AccessLink from '#lib/core/ui/AccessLink.svelte';
  import LoadError from '#lib/core/ui/LoadError.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  // What the editor that sent us here did. Shown once the status region is
  // in place, so that a screen reader reads it.
  const notice = takeNotice();
  let statusMessage = $state('');
  onMount(() => {
    if (notice) statusMessage = notice;
  });
</script>

<div class="page-header">
  <div>
    <h1>Users</h1>
  </div>
  <div class="page-actions">
    <AccessLink class="btn btn-primary" href="/users/new">Add user</AccessLink>
  </div>
</div>

<!-- In place before any message, so that a screen reader reads each one. -->
<div role="status">
  {#if statusMessage}
    <div class="success-banner status">{statusMessage}</div>
  {/if}
</div>

{#if data.loadError}
  <LoadError message={data.loadError} />
{:else}
  <section class="card">
    {#if data.users.length === 0}
      <div class="empty-state">No users.</div>
    {:else}
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
            </tr>
          </thead>
          <tbody>
            {#each data.users as user (user.name)}
              <tr>
                <td>
                  <a class="user-name mono" href={`/users/${encodeURIComponent(user.name)}`}>{user.name}</a>
                  {#if user.name === access.user}<span class="dim">(you)</span>{/if}
                </td>
                <td>
                  {#if user.roles.length > 0}
                    {user.roles.join(', ')}
                  {:else}
                    <span class="dim">No role</span>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </section>
{/if}

<style>
  .user-name {
    color: var(--sw-accent-bright);
    text-decoration: none;
    font-weight: 500;
    font-size: var(--sw-text-sm);
  }

  .user-name:hover {
    color: var(--sw-accent);
  }

  .dim {
    color: var(--sw-text-muted);
  }
</style>
