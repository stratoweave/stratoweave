<script lang="ts" module>
  /** The rows' check boxes: the page holds what is selected. */
  export interface RowSelection {
    selected: Set<string>;
    /** Whether a row can be selected: a device that left the campaign
     * cannot. */
    can: (device: string) => boolean;
    /** A row's box was clicked, with shift held or not. */
    toggle: (device: string, shift: boolean) => void;
    /** The rows that can be selected, on every page: the head's box selects
     * them all, or none when they all are. */
    listed: string[];
    /** The head's box was clicked. */
    toggleAll: () => void;
    disabled: boolean;
  }
</script>

<script lang="ts">
  import HeldText from '#lib/software/HeldText.svelte';
  import JobProgress from '#lib/software/JobProgress.svelte';
  import RollbackWarning from '#lib/software/RollbackWarning.svelte';
  import StageChain from '#lib/software/StageChain.svelte';
  import StatusPill from '#lib/software/StatusPill.svelte';
  import { PREPARE_COLOR } from '#lib/software/cells.ts';
  import { campaignDeviceHref } from '#lib/software/links.ts';
  import type { DeviceStatusRow } from '#lib/software/model.ts';
  import { whenText, type DeviceTimes } from '#lib/software/plan-times.ts';
  import type { PrepareView } from '#lib/software/prepare.ts';
  import { jobDetail, jobProgress, rollbackFailed, rollbackLeft, stageDetail } from '#lib/software/stages.ts';
  import { formatDayClock } from '#lib/core/time.ts';

  interface Props {
    /** The campaign the rows are of: a device opens as it shows it. */
    campaign: string;
    rows: DeviceStatusRow[];
    /** With it, a check box before each row that can be selected, and one
     * in the head for all of them, on every page. */
    select?: RowSelection | null;
    /** With it, a Prepare column after the status: when the device
     * prepares ahead, how far it is, or how it went. It then carries the
     * image copy that Detail shows otherwise. */
    prepare?: Map<string, PrepareView> | null;
    /** Unix seconds, for the day of a prepare time or a plan time, and the
     * time left to a rollback. */
    now?: number;
    /** With it, a When column after the status: when each device starts
     * and is done, from the plan. */
    times?: Map<string, DeviceTimes> | null;
  }

  let { campaign, rows, select = null, prepare = null, now = Date.now() / 1000, times = null }: Props = $props();

  let listed = $derived(select?.listed ?? []);
  let ticked = $derived(listed.filter((d) => select?.selected.has(d)).length);
  let allTicked = $derived(listed.length > 0 && ticked === listed.length);
  let allText = $derived(`Select all ${listed.length.toLocaleString()} devices`);

  /** Whether the Prepare column tells the row's prepare. */
  function inPrepareColumn(row: DeviceStatusRow): boolean {
    return prepare?.has(row.device) === true && row.status === 'upgrade-needed';
  }

  /** What the device's job says, less what the Prepare column already
   * says: of a prepare there, only why it failed or why it is retrying. */
  function jobText(row: DeviceStatusRow): string {
    if (!inPrepareColumn(row)) return jobDetail(row);
    const ahead = prepare?.get(row.device);
    if (ahead?.state === 'failed') return ahead.message || 'prepare failed';
    if (ahead?.state === 'retrying') return ahead.message || 'prepare retrying';
    return '';
  }

  function detail(row: DeviceStatusRow): string {
    return (inPrepareColumn(row) ? jobText(row) : stageDetail(row)) || '—';
  }
</script>

<div class="table-wrap">
  <table class="dense">
    <thead>
      <tr>
        {#if select}
          <th class="check">
            <input
              type="checkbox"
              aria-label={allText}
              title={allText}
              checked={allTicked}
              indeterminate={ticked > 0 && !allTicked}
              disabled={select.disabled || listed.length === 0}
              onchange={select.toggleAll}
            />
          </th>
        {/if}
        <th class="device">Device</th>
        <th class="status">Status</th>
        {#if times}
          <th title="When the device starts and is done, from the plan: ~ marks an estimate">When</th>
        {/if}
        {#if prepare}
          <th class="prep">Prepare</th>
        {/if}
        <th><StageChain /></th>
        <th>Model</th>
        <th>Version</th>
        <th>Detail</th>
      </tr>
    </thead>
    <tbody>
      {#each rows as row (row.device)}
        {@const ahead = prepare?.get(row.device) ?? null}
        {@const progress = prepare && ahead ? null : jobProgress(row)}
        {@const left = rollbackLeft(row, now)}
        <tr class:chosen={select?.selected.has(row.device)}>
          {#if select}
            <td class="check">
              {#if select.can(row.device)}
                <!-- preventDefault on a shift mousedown keeps the browser from selecting text. -->
                <input
                  type="checkbox"
                  aria-label={`Select ${row.device}`}
                  checked={select.selected.has(row.device)}
                  disabled={select.disabled}
                  onmousedown={(e) => e.shiftKey && e.preventDefault()}
                  onclick={(e) => select.toggle(row.device, e.shiftKey)}
                />
              {/if}
            </td>
          {/if}
          <td><a class="device-name" href={campaignDeviceHref(campaign, row.device)}>{row.device}</a></td>
          <td><StatusPill status={row.status} raw={row.raw} rollbackFailed={rollbackFailed(row)} /></td>
          {#if times}
            {@const t = times.get(row.device)}
            <td class="when tn">
              {#if t === undefined}
                <span class="muted">—</span>
              {:else}
                {whenText(t, now)}
              {/if}
            </td>
          {/if}
          {#if prepare}
            <td class="prep">
              {#if ahead === null || ahead.state === 'released'}
                <span class="muted">—</span>
              {:else if ahead.state === 'scheduled'}
                <span class="mono muted">{formatDayClock(ahead.start, now)}</span>
              {:else if ahead.state === 'preparing' && ahead.progress !== null}
                <span class="transfer prep-transfer" style:--sw-accent={PREPARE_COLOR.preparing}>
                  <JobProgress value={ahead.progress} label={`Image copy to ${row.device}`} />
                  <span class="mono percent">{ahead.progress}%</span>
                </span>
              {:else}
                <span class="tag" class:warn={ahead.state === 'failed' || ahead.state === 'retrying'}>
                  <span class="sq" style:background={PREPARE_COLOR[ahead.state]}></span>
                  {ahead.state === 'failed' ? 'failed, copies in window' : ahead.state}
                </span>
              {/if}
            </td>
          {/if}
          <td><StageChain {row} failing={left !== null} /></td>
          <td>
            {#if row.model}
              <span class="pill mono">{row.model}</span>
            {:else}
              —
            {/if}
          </td>
          <td class="mono">{row.version || '—'}</td>
          <td class="detail">
            {#if progress !== null}
              <span class="transfer">
                <JobProgress value={progress} label={`Image transfer to ${row.device}`} />
                <span class="mono percent">{progress}%</span>
              </span>
            {/if}
            {#if row.held !== null}
              <!-- A member held before its window may prepare ahead of it. -->
              {@const doing = jobText(row)}
              <span class="held">held:</span> <HeldText {row} {campaign} />{#if doing}{` · ${doing}`}{/if}
            {:else if left !== null}
              <RollbackWarning {left} />
            {:else}
              {detail(row)}
            {/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .when {
    white-space: nowrap;
    color: var(--sw-text-secondary);
  }

  td {
    white-space: nowrap;
  }

  /* Fixed first columns, so tables over different devices line up. */
  .device {
    width: 110px;
  }

  .status {
    width: 120px;
  }

  .check {
    width: 1%;
    padding-right: 0;
  }

  .check input {
    display: block;
    cursor: pointer;
  }

  tbody tr.chosen td {
    background: var(--sw-accent-glow);
  }

  .prep {
    width: 170px;
  }

  .muted {
    color: var(--sw-text-muted);
  }

  .tag {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--sw-text-secondary);
  }

  .tag.warn {
    color: var(--sw-warning);
  }

  .sq {
    width: 8px;
    height: 8px;
    border-radius: 2px;
  }

  /* The copy ahead, in the prepare row's colour rather than the accent
     of a device at work in its window. */
  .transfer.prep-transfer {
    width: 150px;
    margin-bottom: 0;
  }

  .device-name {
    font-weight: 600;
    color: var(--sw-accent-bright);
    text-decoration: none;
  }

  .device-name:hover {
    color: var(--sw-accent);
  }

  .held {
    color: var(--sw-warning);
  }

  /* Takes the spare width, but never so little that a long check result
     turns into a column of single words when the table scrolls; a long
     file name breaks rather than widen the column. From 1440 px the table
     fits without scrolling, check boxes and the When column too, with
     6.5rem left for the detail; narrower, it scrolls anyway, and the detail
     keeps 10.5rem. */
  .detail {
    width: 100%;
    min-width: 10.5rem;
    overflow-wrap: anywhere;
    color: var(--sw-text-secondary);
    white-space: normal;
  }

  @media (min-width: 1440px) {
    .detail {
      min-width: 6.5rem;
    }
  }

  /* The bar above the line that says what the device does. */
  .transfer {
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 18rem;
    margin-bottom: 4px;
  }

  .transfer > :global(.bar) {
    flex: 1;
  }

  .percent {
    font-size: var(--sw-text-2xs);
    color: var(--sw-text-muted);
  }
</style>
