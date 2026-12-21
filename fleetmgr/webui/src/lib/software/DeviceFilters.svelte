<script lang="ts">
  import { tick, untrack } from 'svelte';

  import ColumnMenu from '#lib/core/ui/ColumnMenu.svelte';
  import FilterMenu from '#lib/core/ui/FilterMenu.svelte';
  import { showColumn } from '#lib/software/column-choice.svelte.ts';
  import { sortOrder, type ColumnKey } from '#lib/software/device-columns.ts';
  import { CONNECTION_LABEL, type ConnectionState } from '#lib/software/device-state.ts';
  import type { Device } from '#lib/software/model.ts';
  import {
    FACETS,
    emptyFilter,
    facetOptions,
    firstFew,
    isFiltering,
    pastedNames,
    type DeviceFilter,
    type Facet
  } from '#lib/software/selection.ts';

  // The filters of a device list in a row: the search, a menu per filter,
  // Clear and the column menu. The devices page and the device picker of a
  // campaign use it.
  interface Props {
    /** Every device: which filters show, and the names that a paste can
     * have. */
    devices: Device[];
    /** The devices that the menus count; every device by default. */
    pool?: () => Device[];
    /** Every schedule's name: a binding to another one is missing. */
    schedules: string[];
    filter: DeviceFilter;
    onchange: (partial: Partial<DeviceFilter>) => void;
    /** What the column menu offers. */
    columns: { key: ColumnKey; label: string; shown: boolean }[];
    /** The list's order: turning its column off orders it by name. */
    sort: string;
    onsort: (sort: string) => void;
    /** Whether names can be pasted, to list only those. */
    paste?: boolean;
    /** How many devices the filters leave, of how many: "16 of 53". */
    count?: { shown: number; total: number };
    search?: HTMLInputElement | null;
  }

  let {
    devices,
    pool = () => devices,
    schedules,
    filter,
    onchange,
    columns,
    sort,
    onsort,
    paste = false,
    count,
    search = $bindable(null)
  }: Props = $props();

  const MENUS: Record<Facet, { label: string; plural: string; all?: string; none: string; mono?: boolean }> = {
    type: { label: 'Type', plural: 'types', none: 'no type' },
    model: { label: 'Model', plural: 'models', none: 'unknown model' },
    version: { label: 'Version', plural: 'versions', none: 'unknown version' },
    connection: { label: 'Connection', plural: 'connection states', all: 'any connection', none: '', mono: false },
    schedule: { label: 'Schedule', plural: 'schedules', none: 'no schedule' },
    group: { label: 'Group', plural: 'groups', none: 'no group' }
  };

  let pasting = $state(untrack(() => !!filter.names));

  let known = $derived(new Set(schedules));
  // With one type there is nothing to pick; a fleet without redundancy
  // groups has no group filter. A filter that is set shows anyway.
  let hasTypes = $derived(new Set(devices.map((d) => d.type)).size > 1);
  let hasGroups = $derived(devices.some((d) => d.groups.length > 0));
  let facets = $derived(
    FACETS.filter((f) => filter[f].length > 0 || (f === 'type' ? hasTypes : f === 'group' ? hasGroups : true))
  );
  let filtering = $derived(isFiltering(filter));
  let pasted = $derived(pastedNames(filter.names ?? ''));
  let unknown = $derived.by(() => {
    if (pasted.length === 0) return [];
    const names = new Set(devices.map((d) => d.name));
    return pasted.filter((n) => !names.has(n));
  });

  function valueText(facet: Facet, value: string): string {
    if (!value) return MENUS[facet].none;
    if (facet === 'connection') return CONNECTION_LABEL[value as ConnectionState] ?? value;
    if (facet === 'schedule' && !known.has(value)) return `${value} (missing)`;
    return value;
  }

  // The button goes with the last filter; focus stays in the filters.
  async function clear(): Promise<void> {
    onchange(paste ? { ...emptyFilter(), names: '' } : emptyFilter());
    pasting = false;
    await tick();
    search?.focus();
  }

  function pickColumn(key: ColumnKey, shown: boolean): void {
    showColumn(key, shown);
    // No list in the order of a column that does not show.
    if (!shown && sortOrder(sort, key) !== 'none') onsort('name');
  }
</script>

<div class="filter-row">
  <input
    bind:this={search}
    class="input compact search"
    type="text"
    aria-label="Search by name, address, serial number or description"
    placeholder="Name, IP, serial, description"
    title="Matches part of a name, an address, a serial number or a description, or a glob with * and ?"
    value={filter.search}
    oninput={(e) => onchange({ search: e.currentTarget.value })}
  />
  {#each facets as facet (facet)}
    {@const menu = MENUS[facet]}
    <FilterMenu
      label={menu.label}
      plural={menu.plural}
      all={menu.all}
      mono={menu.mono}
      picked={filter[facet]}
      options={() => facetOptions(pool(), filter, facet)}
      text={(value) => valueText(facet, value)}
      onchange={(next) => onchange({ [facet]: next } as Partial<DeviceFilter>)}
    />
  {/each}
  {#if paste}
    <button
      class="btn btn-secondary btn-sm paste-button"
      type="button"
      aria-expanded={pasting}
      onclick={() => (pasting = !pasting)}
    >
      {pasted.length > 0 ? `${pasted.length.toLocaleString()} pasted` : 'Paste names'}
    </button>
  {/if}
  {#if count}
    <span class="filter-count" role="status">
      {count.shown.toLocaleString()} of {count.total.toLocaleString()}
    </span>
  {/if}
  {#if filtering}
    <button class="link-button" type="button" aria-label="Clear filters" title="Clear filters" onclick={clear}>
      Clear
    </button>
  {/if}
  <span class="column-menu"><ColumnMenu {columns} onchange={pickColumn} /></span>
</div>
{#if pasting}
  <div class="paste">
    <textarea
      class="input mono"
      rows="3"
      aria-label="List only these devices"
      placeholder="One name per line, or comma-separated"
      value={filter.names ?? ''}
      oninput={(e) => onchange({ names: e.currentTarget.value })}
    ></textarea>
    <p class="unknown" role="status">
      {#if unknown.length > 0}
        {unknown.length.toLocaleString()} not in the inventory: {firstFew(unknown, 5)}
      {/if}
    </p>
  </div>
{/if}

<style>
  .filter-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
  }

  /* One line: the menus get narrower when there is no room. */
  @media (min-width: 1200px) {
    .filter-row {
      flex-wrap: nowrap;
    }
  }

  /* The icon is drawn in the background, like the arrow of a select. */
  .search {
    flex: 1 1 7rem;
    min-width: 7rem;
    max-width: 320px;
    padding-left: 30px;
    background: var(--sw-bg-input) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%238594b4' stroke-width='2' stroke-linecap='round'%3E%3Ccircle cx='11' cy='11' r='6.5'/%3E%3Cpath d='m16 16 4.5 4.5'/%3E%3C/svg%3E") no-repeat 9px center / 16px 16px;
    text-overflow: ellipsis;
  }

  /* As tall as the fields beside it. */
  .paste-button {
    flex-shrink: 0;
    padding-block: 7px;
  }

  .filter-row .link-button {
    flex-shrink: 0;
    font-size: var(--sw-text-xs);
  }

  .filter-count {
    flex-shrink: 0;
    font-size: var(--sw-text-xs);
    color: var(--sw-text-muted);
  }

  .column-menu {
    margin-left: auto;
  }

  .paste {
    margin-bottom: 12px;
  }

  .unknown {
    margin-top: 4px;
    font-size: var(--sw-text-xs);
    color: var(--sw-warning);
    overflow-wrap: anywhere;
  }

  @media (max-width: 720px) {
    .search {
      flex-basis: 100%;
      max-width: none;
    }

    /* The table shows only the name and the binding. */
    .column-menu {
      display: none;
    }
  }
</style>
