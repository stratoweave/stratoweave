<script lang="ts">
  import { tick } from 'svelte';

  import { withRowToggled, withRowsToggled } from '#lib/core/row-selection.ts';
  import LoadError from '#lib/core/ui/LoadError.svelte';
  import Pager, { paginate } from '#lib/core/ui/Pager.svelte';
  import SelectionSummary from '#lib/core/ui/SelectionSummary.svelte';
  import StepBar from '#lib/core/ui/StepBar.svelte';
  import { offeredColumns } from '#lib/software/column-choice.svelte.ts';
  import { sortDevices } from '#lib/software/device-columns.ts';
  import DeviceFilters from '#lib/software/DeviceFilters.svelte';
  import DeviceTable from '#lib/software/DeviceTable.svelte';
  import { campaignHref } from '#lib/software/links.ts';
  import type { Device } from '#lib/software/model.ts';
  import { filterDevices, firstFew, isFiltering, nameMatcher, type DeviceFilter } from '#lib/software/selection.ts';

  // The step that selects the devices of a campaign, or those to add to
  // one: a filtered list to tick, and what is selected so far.
  interface Props {
    /** null until they are read. */
    devices: Device[] | null;
    loadError?: string;
    /** device -> the campaign it is in: it cannot be selected. */
    owners: Map<string, string>;
    /** Every schedule's name. */
    schedules: string[];
    /** Held by the page, with the selection, so that Back finds both. */
    filter: DeviceFilter;
    selected: Set<string>;
    /** The selected devices that can be in the campaign. */
    chosen: Device[];
    cancelHref: string;
    onnext: () => void;
  }

  let {
    devices,
    loadError = '',
    owners,
    schedules,
    filter = $bindable(),
    selected = $bindable(),
    chosen,
    cancelHref,
    onnext
  }: Props = $props();

  const PAGE_SIZE = 100;

  type View = 'free' | 'selected' | 'taken';
  let view = $state<View>('free');
  let page = $state(1);
  let sort = $state('name');
  let touched = $state(false);
  // Last row clicked: a shift-click goes from it to the row clicked.
  let anchor = $state('');
  let search: HTMLInputElement | null = $state(null);
  let table: HTMLTableElement | undefined = $state();

  // The API returns devices in no particular order; ranges and pages need one.
  let byName = $derived(sortDevices(devices ?? [], 'name'));
  let sorted = $derived(sort === 'name' ? byName : sortDevices(byName, sort));
  let found = $derived(nameMatcher(filter.search.trim()));

  let offered = $derived(offeredColumns(sorted.some((d) => d.groups.length > 0)));
  let columns = $derived(offered.filter((c) => c.shown));

  let matching = $derived(filterDevices(sorted, filter));
  let free = $derived(matching.filter((d) => !owners.has(d.name)));
  let ticked = $derived(free.filter((d) => selected.has(d.name)));
  let taken = $derived(matching.filter((d) => owners.has(d.name)));
  let rows = $derived(view === 'taken' ? taken : view === 'selected' ? ticked : free);
  let paged = $derived(paginate(rows, page, PAGE_SIZE));
  let names = $derived(paged.rows.map((d) => d.name));

  // A tab counts all its devices, whatever the filters, so that Selected
  // says what is selected. The filter row says how many the filters leave.
  const VIEWS: [View, string][] = [
    ['free', 'Available'],
    ['selected', 'Selected'],
    ['taken', 'In a campaign']
  ];
  let takenCount = $derived(byName.filter((d) => owners.has(d.name)).length);
  let totals = $derived<Record<View, number>>({
    free: byName.length - takenCount,
    selected: chosen.length,
    taken: takenCount
  });

  let filtering = $derived(isFiltering(filter));

  let emptyText = $derived(
    view === 'selected'
      ? chosen.length === 0
        ? 'No devices selected.'
        : 'No selected devices match these filters.'
      : filtering
        ? 'No devices match these filters.'
        : view === 'taken'
          ? 'No device is in a campaign.'
          : 'Every device is in a campaign.'
  );

  /** What is selected, by model, most first. */
  let modelsText = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const d of chosen) counts.set(d.model, (counts.get(d.model) ?? 0) + 1);
    const parts = [...counts]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([model, n]) => `${n.toLocaleString()} ${model || 'without a model'}`);
    return firstFew(parts, 3);
  });

  // The devices of the view, which the filter menus count.
  function pool(): Device[] {
    return sorted.filter((d) =>
      view === 'taken' ? owners.has(d.name) : !owners.has(d.name) && (view === 'free' || selected.has(d.name))
    );
  }

  function filterBy(partial: Partial<DeviceFilter>): void {
    filter = { ...filter, ...partial };
    page = 1;
  }

  function sortBy(next: string): void {
    sort = next;
    page = 1;
  }

  async function toggle(name: string, shift: boolean): Promise<void> {
    const at = names.indexOf(name);
    selected = withRowToggled(selected, names, name, shift ? anchor : '');
    anchor = name;
    if (view !== 'selected') return;
    // The row went with its box: focus goes to the row in its place.
    await tick();
    const boxes = table?.querySelectorAll<HTMLElement>('tbody input') ?? [];
    (boxes[Math.min(at, boxes.length - 1)] ?? search)?.focus();
  }

  function clearSelection(): void {
    selected = new Set();
    anchor = '';
  }

  function next(): void {
    touched = true;
    if (chosen.length > 0) onnext();
  }
</script>

{#snippet campaignCell(device: Device)}
  {@const campaign = owners.get(device.name) ?? ''}
  <a class="campaign mono" href={campaignHref(campaign)} target="_blank">
    {campaign}<span class="sr-only"> (opens in a new tab)</span>
  </a>
{/snippet}

<section class="card">
  <div class="head">
    <h2 class="panel-title">Devices</h2>
    {#if sorted.length > 0}
      <div class="views" role="group" aria-label="Devices to list">
        {#each VIEWS as [value, label] (value)}
          <button
            class="chip tn"
            class:active={view === value}
            type="button"
            aria-pressed={view === value}
            onclick={() => {
              view = value;
              page = 1;
            }}
          >
            {label}
            {totals[value].toLocaleString()}
          </button>
        {/each}
      </div>
    {/if}
  </div>
  {#if loadError}
    <LoadError message={loadError} />
  {:else if devices === null}
    <div class="empty-state" aria-busy="true">Loading devices…</div>
  {:else if devices.length === 0}
    <div class="empty-state">No devices in the inventory.</div>
  {:else}
    <DeviceFilters
      bind:search
      devices={sorted}
      {pool}
      {schedules}
      {filter}
      onchange={filterBy}
      columns={offered}
      {sort}
      onsort={sortBy}
      paste
      count={{ shown: rows.length, total: totals[view] }}
    />
    {#if rows.length === 0}
      <div class="empty-state">{emptyText}</div>
    {:else}
      <DeviceTable
        bind:table
        devices={paged.rows}
        {columns}
        {sort}
        onsort={sortBy}
        {found}
        {schedules}
        selected={view === 'taken' ? null : selected}
        ontoggle={(device, shift) => toggle(device.name, shift)}
        listed={rows}
        ontoggleall={() => (selected = withRowsToggled(selected, rows.map((d) => d.name)))}
        links={false}
        newTab
        extra={view === 'taken' ? { label: 'Campaign', cell: campaignCell } : undefined}
      />
      <Pager page={paged.page} pageCount={paged.pageCount} onchange={(p) => (page = p)} />
    {/if}
  {/if}
</section>

<StepBar error={touched && chosen.length === 0 ? 'Select at least one device.' : ''}>
  <SelectionSummary
    count={chosen.length}
    hidden={chosen.length - ticked.length}
    matching={free.length}
    {filtering}
    onselectall={view === 'taken' ? undefined : () => (selected = new Set([...selected, ...free.map((d) => d.name)]))}
    onclear={clearSelection}
  >
    {#if chosen.length > 0}
      <span class="dim tn">{modelsText}</span>
    {/if}
  </SelectionSummary>
  {#snippet actions()}
    <a class="btn btn-secondary" href={cancelHref}>Cancel</a>
    <button class="btn btn-primary" type="button" disabled={devices === null || !!loadError} onclick={next}>
      Next: images
    </button>
  {/snippet}
</StepBar>

<style>
  .head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 16px;
    margin-bottom: 12px;
  }

  .head .panel-title {
    margin: 0;
  }

  .views {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .card > :global(.load-error) {
    margin-bottom: 0;
  }

  .campaign {
    color: var(--sw-accent-bright);
    text-decoration: none;
  }

  .campaign:hover {
    text-decoration: underline;
  }

  .dim {
    color: var(--sw-text-muted);
  }
</style>
