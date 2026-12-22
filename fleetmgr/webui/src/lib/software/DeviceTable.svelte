<script lang="ts">
  import type { Snippet } from 'svelte';

  import SortButton from '#lib/core/ui/SortButton.svelte';
  import { SCHEDULE_COLOR_OTHER, scheduleColors } from '#lib/maintenance/palette.ts';
  import ConnectionDot from '#lib/software/ConnectionDot.svelte';
  import { nextSort, sortOrder, type Column } from '#lib/software/device-columns.ts';
  import type { Device } from '#lib/software/model.ts';
  import { searchHit } from '#lib/software/selection.ts';

  // Devices in a table with the columns picked in a column menu, sorted by
  // a click on a column's head. The devices page and the device picker of a
  // campaign list devices with it.
  interface Props {
    /** The rows, in their order. */
    devices: Device[];
    columns: Column[];
    /** 'name' or a column's key; a '-' before it turns the order around. */
    sort: string;
    onsort: (sort: string) => void;
    /** The search's test: under a name that it does not match, what it
     * matched. */
    found: (text: string) => boolean;
    /** Every schedule's name: a binding to another one is missing. */
    schedules: string[];
    /** null for rows without a check box. */
    selected: Set<string> | null;
    ontoggle?: (device: Device, shift: boolean) => void;
    /** Every row, on every page: the head's box selects them all, or none
     * when they all are. The rows shown by default. */
    listed?: Device[];
    ontoggleall?: () => void;
    disabled?: boolean;
    /** The names link to the device pages; else they are the labels of the
     * check boxes. */
    links?: boolean;
    /** Links open in a new tab, so that the page keeps what it holds. */
    newTab?: boolean;
    /** A column after the name. */
    extra?: { label: string; cell: Snippet<[Device]> };
    /** A last cell in each row, such as a button. */
    action?: Snippet<[Device]>;
    table?: HTMLTableElement | null;
  }

  let {
    devices,
    columns,
    sort,
    onsort,
    found,
    schedules,
    selected,
    ontoggle,
    listed,
    ontoggleall,
    disabled = false,
    links = true,
    newTab = false,
    extra,
    action,
    table = $bindable()
  }: Props = $props();

  const uid = $props.id();

  let known = $derived(new Set(schedules));
  let colors = $derived(scheduleColors(schedules));
  let all = $derived(listed ?? devices);
  let ticked = $derived(selected ? all.filter((d) => selected.has(d.name)).length : 0);
  let allTicked = $derived(all.length > 0 && ticked === all.length);
  let allText = $derived(`Select all ${all.length.toLocaleString()} devices`);
  let target = $derived(newTab ? '_blank' : undefined);
</script>

{#snippet head(key: string, label: string, wide: boolean)}
  <th class:wide aria-sort={sortOrder(sort, key)}>
    <SortButton {label} order={sortOrder(sort, key)} onclick={() => onsort(nextSort(sort, key))} />
  </th>
{/snippet}

{#snippet newTabNote()}
  {#if newTab}<span class="sr-only"> (opens in a new tab)</span>{/if}
{/snippet}

{#snippet cell({ key, text: textOf }: Column, device: Device)}
  {@const text = textOf(device)}
  {#if key === 'schedule' && !text}
    <span class="dim" title="No binding: each campaign's default schedule applies">—</span>
  {:else if !text}
    <span class="dim">—</span>
  {:else if key === 'schedule' && !known.has(text)}
    <span class="mono missing" title="No schedule by this name: the device is placed in no window">
      {text} (missing)
    </span>
  {:else if key === 'schedule'}
    <a class="schedule-name mono" href={`/schedules/${encodeURIComponent(text)}`} {target}>
      <span class="swatch" style:background={colors.get(text) ?? SCHEDULE_COLOR_OTHER}></span>
      {text}{@render newTabNote()}
    </a>
  {:else if key === 'groups'}
    {#each device.groups as group, i (group)}
      {#if i > 0}<span class="dim">, </span>{/if}
      <a class="group-name mono" href={`/groups/${encodeURIComponent(group)}`} {target}>
        {group}{@render newTabNote()}
      </a>
    {/each}
  {:else if key === 'model'}
    <span class="pill mono">{text}</span>
  {:else if key === 'version' || key === 'serial' || key === 'address'}
    <span class="mono">{text}</span>
  {:else if key === 'description'}
    <span class="description" title={text}>{text}</span>
  {:else}
    <span class="plain">{text}</span>
  {/if}
{/snippet}

<div class="table-wrap">
  <table bind:this={table} class="dense">
    <thead>
      <tr>
        {#if selected}
          <th class="col-check">
            <input
              type="checkbox"
              aria-label={allText}
              title={allText}
              checked={allTicked}
              indeterminate={ticked > 0 && !allTicked}
              disabled={disabled || all.length === 0}
              onchange={() => ontoggleall?.()}
            />
          </th>
        {/if}
        {@render head('name', 'Device', false)}
        {#if extra}
          <th>{extra.label}</th>
        {/if}
        {#each columns as c (c.key)}
          {@render head(c.key, c.label, c.key !== 'schedule')}
        {/each}
        {#if action}
          <th class="col-action"><span class="sr-only">Actions</span></th>
        {/if}
      </tr>
    </thead>
    <tbody>
      {#each devices as device, i (device.name)}
        {@const hit = searchHit(device, found, columns)}
        {@const box = `${uid}-${i}`}
        <tr class:chosen={selected?.has(device.name)}>
          {#if selected}
            <td class="col-check">
              <!-- preventDefault on a shift mousedown keeps the browser from selecting text. -->
              <input
                id={box}
                type="checkbox"
                aria-label={`Select ${device.name}`}
                checked={selected.has(device.name)}
                {disabled}
                onmousedown={(e) => e.shiftKey && e.preventDefault()}
                onclick={(e) => ontoggle?.(device, e.shiftKey)}
              />
            </td>
          {/if}
          <td>
            <span class="name-cell">
              <ConnectionDot connection={device.connection} />
              {#if links}
                <a class="device-name" href={`/devices/${encodeURIComponent(device.name)}`} {target}>
                  {device.name}{@render newTabNote()}
                </a>
              {:else if selected}
                <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
                <label class="device-name" for={box} onmousedown={(e) => e.shiftKey && e.preventDefault()}
                  >{device.name}</label
                >
              {:else}
                <span class="device-name">{device.name}</span>
              {/if}
            </span>
            {#if hit}
              <span class="match" class:shown={hit.shown} title={hit.text}>{hit.text}</span>
            {/if}
          </td>
          {#if extra}
            <td>{@render extra.cell(device)}</td>
          {/if}
          {#each columns as c (c.key)}
            <td class:wide={c.key !== 'schedule'}>{@render cell(c, device)}</td>
          {/each}
          {#if action}
            <td class="col-action">{@render action(device)}</td>
          {/if}
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .name-cell {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  .device-name {
    font-weight: 600;
    white-space: nowrap;
  }

  a.device-name {
    color: var(--sw-accent-bright);
    text-decoration: none;
  }

  a.device-name:hover {
    color: var(--sw-accent);
  }

  label.device-name {
    cursor: pointer;
  }

  /* What the search found, under the name, when no column shows it. */
  .match {
    display: block;
    max-width: 8rem;
    margin-left: 16px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--sw-text-2xs);
    color: var(--sw-text-muted);
  }

  .match.shown {
    display: none;
  }

  .description {
    display: block;
    max-width: 20rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mono,
  .plain {
    white-space: nowrap;
  }

  .col-action {
    width: 1%;
    text-align: right;
    white-space: nowrap;
  }

  .col-check {
    width: 1%;
    padding-right: 0;
  }

  .col-check input {
    display: block;
    cursor: pointer;
  }

  tbody tr.chosen td {
    background: var(--sw-accent-glow);
  }

  .schedule-name,
  .group-name {
    color: var(--sw-accent-bright);
    text-decoration: none;
    font-size: var(--sw-text-sm);
  }

  .schedule-name:hover,
  .group-name:hover {
    color: var(--sw-accent);
  }

  .swatch {
    display: inline-block;
    width: 9px;
    height: 9px;
    border-radius: var(--sw-radius-xs);
    margin-right: 6px;
    vertical-align: middle;
  }

  .missing {
    color: var(--sw-warning);
    font-size: var(--sw-text-sm);
  }

  .dim {
    color: var(--sw-text-muted);
  }

  /* A device's page has the rest: a narrow table keeps the name and the
     binding. */
  @media (max-width: 720px) {
    .wide {
      display: none;
    }

    .match.shown {
      display: block;
    }
  }
</style>
