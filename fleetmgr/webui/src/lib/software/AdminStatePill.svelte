<script lang="ts">
  import { formatClock } from '#lib/core/time.ts';
  import { budgetTip, type FailureBudget } from '#lib/software/budget.ts';
  import { modeLabel, type AdminState } from '#lib/software/model.ts';

  interface Props {
    state: AdminState;
    runSince?: number | null;
    /** When the campaign was complete: the pill says so in place of its
     * admin-state, which stays run. */
    completed?: number | null;
    /** Over it, a campaign in run starts no more devices: the pill says
     * so in place of running. */
    budget?: FailureBudget | null;
    /** Unix seconds, for the day of completed. */
    now?: number;
  }

  let { state, runSince = null, completed = null, budget = null, now }: Props = $props();

  let over = $derived(state === 'run' && completed === null && budget !== null && budget.over);
</script>

{#if completed !== null}
  <span class="pill success" title="Every device is done, and the campaign has freed them for other campaigns.">
    <span class="dot"></span>
    {modeLabel(state, runSince, completed)}
    {formatClock(completed, now)}
  </span>
{:else if over && budget !== null}
  <span class="pill danger" title={`${budgetTip(budget)}. admin-state run`}>
    <span class="dot"></span>
    {modeLabel(state, runSince, completed, true)}
  </span>
{:else}
  <span class="pill" class:pill-run={state === 'run'} class:muted={state === 'plan'} title={`admin-state ${state}`}>
    <span class="dot"></span>
    {modeLabel(state, runSince)}
  </span>
{/if}
