<script lang="ts">
  // A device that runs its image already has nothing to install; one on a
  // newer release would be downgraded, which can be what is wanted.
  interface Props {
    /** How many devices already run their image, and how many a newer
     * release. */
    counts: { onTarget: number; newer: number };
    leaveOnTarget: boolean;
    leaveNewer: boolean;
  }

  let { counts, leaveOnTarget = $bindable(), leaveNewer = $bindable() }: Props = $props();

  function devicesText(n: number): string {
    return n === 1 ? '1 device' : `${n.toLocaleString()} devices`;
  }
</script>

{#if counts.onTarget > 0 || counts.newer > 0}
  <div class="target-checks">
    {#if counts.onTarget > 0}
      <label class="check">
        <input type="checkbox" bind:checked={leaveOnTarget} />
        <span>
          Leave out the {devicesText(counts.onTarget)} that already
          {counts.onTarget === 1 ? 'runs its image' : 'run their image'}
        </span>
      </label>
    {/if}
    {#if counts.newer > 0}
      <p class="downgrade">
        {devicesText(counts.newer)}
        {counts.newer === 1 ? 'runs' : 'run'} a newer release than {counts.newer === 1 ? 'its' : 'their'} image:
        the campaign would downgrade {counts.newer === 1 ? 'it' : 'them'}.
      </p>
      <label class="check">
        <input type="checkbox" bind:checked={leaveNewer} />
        <span>Leave out the {devicesText(counts.newer)} on a newer release</span>
      </label>
    {/if}
  </div>
{/if}

<style>
  .target-checks {
    display: grid;
    gap: 8px;
    margin-top: 14px;
  }

  .check {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: var(--sw-text-sm);
    cursor: pointer;
  }

  .downgrade {
    margin: 4px 0 0;
    font-size: var(--sw-text-sm);
    color: var(--sw-warning);
  }
</style>
