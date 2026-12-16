<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { goto, snapshot } from '$app/navigation';

  import { FLEET, may, setAccessNode } from '#lib/core/access.svelte.ts';
  import { errorText } from '#lib/core/errors.ts';
  import { listView } from '#lib/core/list-view.svelte.ts';
  import { takeNotice } from '#lib/core/notice.ts';
  import { onLoaded } from '#lib/core/loading.svelte.ts';
  import { createPoller } from '#lib/core/polling/poller.ts';
  import AccessButton from '#lib/core/ui/AccessButton.svelte';
  import AccessLink from '#lib/core/ui/AccessLink.svelte';
  import ColumnMenu from '#lib/core/ui/ColumnMenu.svelte';
  import ConfirmDialog from '#lib/core/ui/ConfirmDialog.svelte';
  import LoadError from '#lib/core/ui/LoadError.svelte';
  import Pager, { paginate } from '#lib/core/ui/Pager.svelte';
  import FieldFile from '#lib/core/ui/FieldFile.svelte';
  import FieldText from '#lib/core/ui/FieldText.svelte';
  import Section from '#lib/core/ui/Section.svelte';
  import SortButton from '#lib/core/ui/SortButton.svelte';
  import { getListEntryPath, restconfDelete, restconfGetOrNull, restconfPatchJson } from '#lib/core/restconf/client.ts';
  import { bindPatch, unbindDevice } from '#lib/maintenance/binding.ts';
  import { SCHEDULE_COLOR_OTHER, scheduleColors } from '#lib/maintenance/palette.ts';
  import SshField from '#lib/software/SshField.svelte';
  import ConnectionDot from '#lib/software/ConnectionDot.svelte';
  import { COLUMNS, compareText, sortDevices, type Column, type ColumnKey } from '#lib/software/device-columns.ts';
  import { CONNECTION_LABEL, connectionState } from '#lib/software/device-state.ts';
  import {
    DATA_ROOT,
    FLEET_DEVICE_LIST_ROOT,
    FLEET_STATES,
    FLEET_STATES_MS,
    parseFleet,
    withStates,
    type Device
  } from '#lib/software/model.ts';
  import { nameMatcher, searchTexts } from '#lib/software/selection.ts';
  import {
    IMPORT_BATCH,
    chunk,
    deviceEntries,
    devicesPatch,
    keyError,
    parseImport,
    validateNewDevice,
    type NewDeviceInput,
    type PrivateKey
  } from '#lib/software/inventory.ts';
  import type { PageProps } from './$types';

  const PAGE_SIZE = 100;

  let { data }: PageProps = $props();

  setAccessNode(FLEET);
  // null until the first fleet read is in.
  let fleet = $state.raw<Awaited<typeof data.fleet> | null>(null);
  onLoaded(() => data.fleet, (value) => (fleet = value));
  let loading = $derived(fleet === null);
  // Writes patch this copy instead of re-reading the fleet (34 MB and 4 s
  // at 100k devices); the next load replaces it.
  let devices = $derived(fleet?.devices ?? []);
  let schedules = $derived(fleet?.schedules ?? []);

  // Not only the connection: a device has no model until it connects, and
  // an upgrade changes its version.
  onMount(() => {
    const poller = createPoller(async () => {
      const states = await restconfGetOrNull<unknown>(FLEET_STATES);
      devices = withStates(devices, states);
    }, FLEET_STATES_MS);
    poller.start();
    return () => poller.stop();
  });

  let draft = $state<NewDeviceInput | null>(null);
  let importOpen = $state(false);
  let importText = $state('');
  let importType = $state('iosxe');
  let importUsername = $state('');
  let importPassword = $state('');
  let importKey = $state<PrivateKey | null>(null);
  let importCli = $state(false);
  let importScp = $state(true);
  let importSshPort = $state('');
  let touched = $state(false);
  let saving = $state(false);
  // What the page we came from did, such as a device page's delete.
  const notice = takeNotice();
  let statusMessage = $state<{ type: 'success' | 'error'; text: string } | null>(
    notice ? { type: 'success', text: notice } : null
  );
  let deleteTarget = $state<Device | null>(null);
  let deleting = $state(false);
  let table: HTMLTableElement | null = $state(null);
  let filterInput: HTMLInputElement | null = $state(null);
  let addButton: HTMLButtonElement | null = $state(null);

  /** A select's null is all, and '' the devices without one. */
  type Filters = {
    search: string;
    type: string | null;
    model: string | null;
    version: string | null;
    connection: string | null;
    schedule: string | null;
    group: string | null;
  };
  const NO_FILTERS: Filters = {
    search: '',
    type: null,
    model: null,
    version: null,
    connection: null,
    schedule: null,
    group: null
  };
  const view = listView<Filters & { sort: string; page: number }>({ ...NO_FILTERS, sort: 'name', page: 1 });
  let filtering = $derived(Object.entries(NO_FILTERS).some(([name, none]) => view[name as keyof Filters] !== none));

  interface Option {
    value: string;
    text: string;
  }

  /** What a select offers: the devices' values, and the one picked, which
   * no device may have any more. '' goes first, as `none`. */
  function options(values: string[], picked: string | null, none: string, compare = compareText): Option[] {
    const all = new Set(picked === null ? values : [...values, picked]);
    return [...all]
      .sort((a, b) => (a && b ? compare(a, b) : a ? 1 : -1))
      .map((value) => ({ value, text: value || none }));
  }

  // With one type there is nothing to pick, so its filter does not show.
  let types = $derived(options(devices.map((d) => d.type), view.type, 'no type'));
  let models = $derived(options(devices.map((d) => d.model), view.model, 'unknown model'));
  // The newest first.
  let versions = $derived(
    options(devices.map((d) => d.version), view.version, 'unknown version', (a, b) => compareText(b, a))
  );
  const NOT_CONNECTED = 'not-connected';
  const CONNECTIONS: Option[] = [
    { value: NOT_CONNECTED, text: 'not connected' },
    ...Object.entries(CONNECTION_LABEL).map(([value, text]) => ({ value, text }))
  ];
  let scheduleNames = $derived(schedules.map((s) => s.name));
  let knownSchedules = $derived(new Set(scheduleNames));
  let colors = $derived(scheduleColors(scheduleNames));
  // A binding to a schedule that does not exist is missing: the planner
  // places those devices in no window.
  let scheduleOptions = $derived(
    options(['', ...scheduleNames, ...devices.map((d) => d.schedule)], view.schedule, 'no schedule').map((o) =>
      o.value && !knownSchedules.has(o.value) ? { ...o, text: `${o.value} (missing)` } : o
    )
  );
  let groupOptions = $derived(options(['', ...devices.flatMap((d) => d.groups)], view.group, 'no group'));
  // A fleet with no redundancy groups shows no group column or filter.
  let hasGroups = $derived(groupOptions.length > 1);

  // The API returns devices in no particular order; ranges and pages need one.
  let byName = $derived(sortDevices(devices, 'name'));
  let sorted = $derived(view.sort === 'name' ? byName : sortDevices(byName, view.sort));
  let found = $derived(nameMatcher(view.search.trim()));
  let filtered = $derived.by(() => {
    const { type, model, version, connection, schedule, group } = view;
    return sorted.filter(
      (d) =>
        searchTexts(d).some(found) &&
        (type === null || d.type === type) &&
        (model === null || d.model === model) &&
        (version === null || d.version === version) &&
        (connection === null || connectionMatches(d, connection)) &&
        (schedule === null || d.schedule === schedule) &&
        (group === null || (group ? d.groups.includes(group) : d.groups.length === 0))
    );
  });
  let paged = $derived(paginate(filtered, view.page, PAGE_SIZE));
  let visible = $derived(paged.rows);

  function connectionMatches(device: Device, filter: string): boolean {
    const state = connectionState(device.connection);
    return filter === NOT_CONNECTED ? state !== 'connected' : state === filter;
  }

  // The button goes with the last filter; focus stays in the filters.
  async function clearFilters(): Promise<void> {
    Object.assign(view, NO_FILTERS, { page: 1 });
    await tick();
    filterInput?.focus();
  }

  function order(key: string): 'ascending' | 'descending' | 'none' {
    return view.sort === key ? 'ascending' : view.sort === `-${key}` ? 'descending' : 'none';
  }

  function sortBy(key: string): void {
    view.sort = order(key) === 'ascending' ? `-${key}` : key;
    view.page = 1;
  }

  // The columns turned on or off, kept per browser.
  const COLUMN_STORE = 'fleetmgr.devices.columns';
  let columnChoices = $state(storedColumns());
  let offered = $derived(
    COLUMNS.filter((c) => c.key !== 'groups' || hasGroups).map((c) => ({
      ...c,
      shown: columnChoices[c.key] ?? !c.off
    }))
  );
  let columns = $derived(offered.filter((c) => c.shown));

  function storedColumns(): Partial<Record<ColumnKey, boolean>> {
    try {
      return JSON.parse(localStorage.getItem(COLUMN_STORE) ?? '{}');
    } catch {
      return {};
    }
  }

  function showColumn(key: ColumnKey, shown: boolean): void {
    columnChoices[key] = shown;
    // No list in the order of a column that does not show.
    if (!shown && order(key) !== 'none') view.sort = 'name';
    try {
      localStorage.setItem(COLUMN_STORE, JSON.stringify(columnChoices));
    } catch {
      // Without storage the choice lasts while the page is open.
    }
  }

  /** What the search found in a device whose name does not tell, and
   * whether one of its columns shows it. */
  function foundIn(device: Device): { text: string; shown: boolean } | null {
    if (!view.search.trim() || found(device.name)) return null;
    const texts = searchTexts(device);
    const shown = columns.some((c) => texts.includes(c.text(device)) && found(c.text(device)));
    return { text: texts.find(found) ?? '', shown };
  }

  // The selection is by name and survives filter and page changes; the bar
  // says how many selected devices the filter hides.
  let selected = $state(new Set<string>());
  // Last row clicked: a shift-click selects the range from it on this page.
  let anchor = $state('');
  snapshot({
    id: 'selection',
    capture: () => ({ selected, anchor }),
    restore: (kept) => ({ selected, anchor } = kept)
  });
  let chosen = $derived(sorted.filter((d) => selected.has(d.name)));
  let chosenShown = $derived(filtered.filter((d) => selected.has(d.name)).length);
  let pageChosen = $derived(visible.filter((d) => selected.has(d.name)).length);
  let pageAllChosen = $derived(visible.length > 0 && pageChosen === visible.length);

  let bindChoice = $state('');
  let confirmBind = $state(false);
  let applying = $state(false);
  let progress = $state<{ done: number; total: number } | null>(null);
  // Shown in the bar, next to where the operator works on a long page.
  let bindError = $state('');
  let stopRequested = false;

  // Leaving the page stops an unbind between two writes.
  onDestroy(() => (stopRequested = true));

  let bindPlan = $derived.by(() => {
    if (!bindChoice) return null;
    const schedule = bindChoice === 'none' ? '' : bindChoice.slice(1);
    const change = chosen.filter((d) => d.schedule !== schedule);
    return { schedule, change, unchanged: chosen.length - change.length };
  });

  function devicesText(n: number): string {
    return `${n.toLocaleString()} device${n === 1 ? '' : 's'}`;
  }

  function namesText(devices: Device[]): string {
    const head = devices.slice(0, 3).map((d) => d.name).join(', ');
    return devices.length > 3 ? `${head} and ${(devices.length - 3).toLocaleString()} more` : head;
  }

  let bindMessage = $derived.by(() => {
    if (!bindPlan) return '';
    const { schedule, change, unchanged } = bindPlan;
    if (schedule) {
      const same = unchanged > 0 ? ` ${devicesText(unchanged)} already are.` : '';
      return `Bind ${devicesText(change.length)} (${namesText(change)}) to ${schedule}?${same} Campaigns with these devices re-plan; a running campaign can start a device as soon as its new window opens.`;
    }
    const same = unchanged > 0 ? ` ${devicesText(unchanged)} have none already.` : '';
    return `Unbind ${devicesText(change.length)} (${namesText(change)})?${same} They follow each campaign's default schedule. This writes one device at a time; leaving the page stops it.`;
  });

  function toggleRow(device: Device, shift: boolean): void {
    const on = !selected.has(device.name);
    const next = new Set(selected);
    const from = shift && anchor ? visible.findIndex((d) => d.name === anchor) : -1;
    const to = visible.findIndex((d) => d.name === device.name);
    if (from >= 0 && to >= 0) {
      for (const d of visible.slice(Math.min(from, to), Math.max(from, to) + 1)) {
        if (on) next.add(d.name);
        else next.delete(d.name);
      }
    } else if (on) {
      next.add(device.name);
    } else {
      next.delete(device.name);
    }
    anchor = device.name;
    selected = next;
  }

  function togglePage(): void {
    const next = new Set(selected);
    for (const d of visible) {
      if (pageAllChosen) next.delete(d.name);
      else next.add(d.name);
    }
    selected = next;
  }

  function selectAllMatching(): void {
    selected = new Set([...selected, ...filtered.map((d) => d.name)]);
  }

  function clearSelection(): void {
    selected = new Set();
    anchor = '';
    bindError = '';
  }

  function newCampaign(): void {
    void goto('/campaigns/new', { state: { devices: chosen.map((d) => d.name) }, persistState: true });
  }

  async function handleBind(): Promise<void> {
    confirmBind = false;
    const plan = bindPlan;
    if (!plan || plan.change.length === 0) return;
    const names = plan.change.map((d) => d.name);
    applying = true;
    statusMessage = null;
    bindError = '';
    let done = 0;
    let current = '';
    const written = new Set<string>();
    try {
      if (plan.schedule) {
        await restconfPatchJson(DATA_ROOT, bindPatch(names, plan.schedule));
        for (const name of names) written.add(name);
        done = names.length;
      } else {
        stopRequested = false;
        progress = { done, total: names.length };
        for (const name of names) {
          if (stopRequested) break;
          current = name;
          await unbindDevice(name);
          written.add(name);
          done += 1;
          progress = { done, total: names.length };
        }
      }
      if (done === names.length) {
        statusMessage = {
          type: 'success',
          text: plan.schedule
            ? `Bound ${devicesText(done)} to ${plan.schedule}.`
            : `Unbound ${devicesText(done)}.`
        };
        clearSelection();
        bindChoice = '';
      } else {
        bindError = `Stopped after unbinding ${done.toLocaleString()} of ${devicesText(names.length)}.`;
      }
    } catch (writeError) {
      const reason = errorText(writeError, 'the write failed');
      bindError = plan.schedule
        ? `Nothing bound: ${reason}`
        : `Unbound ${done.toLocaleString()} of ${devicesText(names.length)}; ${current} failed: ${reason}`;
    } finally {
      applying = false;
      progress = null;
      if (written.size > 0) {
        devices = devices.map((d) => (written.has(d.name) ? { ...d, schedule: plan.schedule } : d));
      }
    }
  }

  let validation = $derived(
    draft
      ? validateNewDevice(draft, devices.map((d) => d.name))
      : { ok: true, errors: {} as Record<string, string> }
  );
  let errors = $derived(touched ? validation.errors : ({} as Record<string, string>));

  function openNew(): void {
    draft = {
      name: '',
      type: 'iosxe',
      address: '',
      port: '',
      username: '',
      password: '',
      key: null,
      cli: false,
      scp: true,
      sshPort: ''
    };
    importOpen = false;
    touched = false;
    statusMessage = null;
  }

  function openImport(): void {
    importOpen = true;
    draft = null;
    statusMessage = null;
  }

  function closeEditor(): void {
    draft = null;
    importOpen = false;
    touched = false;
  }

  function patch(partial: Partial<NewDeviceInput>): void {
    if (draft) draft = { ...draft, ...partial };
  }

  async function handleAdd(): Promise<void> {
    if (!draft) return;
    touched = true;
    if (!validation.ok) return;
    try {
      saving = true;
      statusMessage = null;
      const name = draft.name.trim();
      const body = devicesPatch(deviceEntries([draft]));
      await restconfPatchJson(DATA_ROOT, body);
      devices = [...devices, ...parseFleet(body).devices];
      statusMessage = { type: 'success', text: `Added device ${name}.` };
      closeEditor();
    } catch (saveError) {
      statusMessage = {
        type: 'error',
        text: errorText(saveError, 'Failed to add the device.')
      };
    } finally {
      saving = false;
    }
  }

  async function handleImport(): Promise<void> {
    try {
      saving = true;
      statusMessage = null;
      const existing = new Set(devices.map((d) => d.name));
      const shared = {
        type: importType.trim() || 'iosxe',
        username: importUsername,
        password: importPassword,
        key: importKey,
        cli: importCli,
        scp: importScp,
        sshPort: importSshPort
      };
      const result = parseImport(importText, shared, existing);
      if (result.errors.length > 0) {
        statusMessage = {
          type: 'error',
          text: `Import not started: ${result.errors.slice(0, 5).join('; ')}${result.errors.length > 5 ? ` (+${(result.errors.length - 5).toLocaleString()} more)` : ''}`
        };
        return;
      }
      if (result.inputs.length === 0) {
        const existing = result.skippedExisting.length;
        statusMessage = {
          type: 'error',
          text:
            existing === 1
              ? 'Nothing to import: the name already exists.'
              : existing > 1
                ? `Nothing to import: all ${existing.toLocaleString()} names already exist.`
                : 'Nothing to import.'
        };
        return;
      }
      const entries = deviceEntries(result.inputs);
      for (const batch of chunk(entries, IMPORT_BATCH)) {
        const body = devicesPatch(batch);
        await restconfPatchJson(DATA_ROOT, body);
        devices = [...devices, ...parseFleet(body).devices];
      }
      const skipped =
        result.skippedExisting.length > 0 ? `, ${result.skippedExisting.length.toLocaleString()} already existed` : '';
      statusMessage = { type: 'success', text: `Imported ${devicesText(entries.length)}${skipped}.` };
      importText = '';
      importPassword = '';
      importKey = null;
      closeEditor();
    } catch (importError) {
      statusMessage = {
        type: 'error',
        text: errorText(importError, 'Import failed.')
      };
    } finally {
      saving = false;
    }
  }

  async function handleDelete(): Promise<void> {
    const target = deleteTarget;
    if (!target) return;
    const index = visible.findIndex((d) => d.name === target.name);
    let removed = false;
    try {
      deleting = true;
      statusMessage = null;
      await restconfDelete(getListEntryPath(FLEET_DEVICE_LIST_ROOT, target.name));
      devices = devices.filter((d) => d.name !== target.name);
      removed = true;
      statusMessage = { type: 'success', text: `Removed device ${target.name}.` };
    } catch (deleteError) {
      statusMessage = {
        type: 'error',
        text: errorText(deleteError, 'Failed to remove the device.')
      };
    } finally {
      deleting = false;
      deleteTarget = null;
    }
    if (removed) await focusRow(index);
  }

  /** Focus the device link of the row that took the place of row index,
   * or of the row before it; with no row left, the search. The
   * dialog gives focus back to its opener, and that row's Remove is gone. */
  async function focusRow(index: number): Promise<void> {
    await tick();
    const links = table?.querySelectorAll<HTMLElement>('.device-name') ?? [];
    const next = links[Math.min(index, links.length - 1)];
    if (next) next.focus();
    else if (filterInput?.isConnected) filterInput.focus();
    else addButton?.focus();
  }
</script>

{#snippet filter(name: Exclude<keyof Filters, 'search'>, label: string, all: string, options: Option[])}
  <select
    class="select compact"
    aria-label={label}
    bind:value={view[name]}
    onchange={() => (view.page = 1)}
  >
    <option value={null}>{all}</option>
    {#each options as o (o.value)}
      <option value={o.value}>{o.text}</option>
    {/each}
  </select>
{/snippet}

{#snippet cell({ key, text: textOf }: Column, device: Device)}
  {@const text = textOf(device)}
  {#if key === 'schedule' && !text}
    <span class="dim" title="No binding: each campaign's default schedule applies">—</span>
  {:else if !text}
    <span class="dim">—</span>
  {:else if key === 'schedule' && !knownSchedules.has(text)}
    <span class="mono missing" title="No schedule by this name: the device is placed in no window">
      {text} (missing)
    </span>
  {:else if key === 'schedule'}
    <a class="schedule-name mono" href={`/schedules/${encodeURIComponent(text)}`}>
      <span class="swatch" style:background={colors.get(text) ?? SCHEDULE_COLOR_OTHER}></span>
      {text}
    </a>
  {:else if key === 'groups'}
    {#each device.groups as group, i (group)}
      {#if i > 0}<span class="dim">, </span>{/if}
      <a class="group-name mono" href={`/groups/${encodeURIComponent(group)}`}>{group}</a>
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

<div class="page-header">
  <div>
    <h1>Devices</h1>
  </div>
  <!-- Both check the names against the list, so they need it. -->
  <div class="page-actions">
    <AccessButton
      op="create"
      class="btn btn-secondary"
      onclick={openImport}
      disabled={loading || !!fleet?.loadError || saving || applying}
    >
      Import
    </AccessButton>
    <AccessButton
      bind:element={addButton}
      op="create"
      class="btn btn-primary"
      onclick={openNew}
      disabled={loading || !!fleet?.loadError || saving || applying}
    >
      Add device
    </AccessButton>
  </div>
</div>

<!-- In place before any message, so that a screen reader reads each one. -->
<div role="status">
  {#if statusMessage?.type === 'success'}
    <div class="success-banner status">{statusMessage.text}</div>
  {/if}
</div>
<div role="alert">
  {#if statusMessage?.type === 'error'}
    <div class="error-state status">{statusMessage.text}</div>
  {/if}
</div>

{#if draft}
  <section class="card editor-card">
    <Section title="Add device" yangPath="fleetmgr:fleet/device">
      <div class="grid-2">
        <FieldText
          label="Name"
          required={true}
          value={draft.name}
          error={errors['name']}
          yangType="string"
          placeholder="e.g. ce1"
          onchange={(value) => patch({ name: value })}
          ontouch={() => (touched = true)}
        />
        <FieldText
          label="Type"
          required={true}
          value={draft.type}
          error={errors['type']}
          yangType="string"
          mono={true}
          placeholder="iosxe"
          onchange={(value) => patch({ type: value })}
          ontouch={() => (touched = true)}
        />
        <FieldText
          label="Management address"
          value={draft.address}
          error={errors['address']}
          yangType="inet:host"
          mono={true}
          placeholder="hostname or IP"
          help="Leave empty for a mock device."
          onchange={(value) => patch({ address: value })}
          ontouch={() => (touched = true)}
        />
        <FieldText
          label="NETCONF port"
          value={draft.port}
          error={errors['port']}
          yangType="uint16"
          mono={true}
          placeholder="830"
          onchange={(value) => patch({ port: value })}
          ontouch={() => (touched = true)}
        />
        <FieldText
          label="Username"
          required={true}
          value={draft.username}
          error={errors['username']}
          yangType="string"
          autocomplete="off"
          onchange={(value) => patch({ username: value })}
          ontouch={() => (touched = true)}
        />
        <FieldText
          label="Password"
          value={draft.password}
          error={errors['password']}
          yangType="string"
          password={true}
          autocomplete="new-password"
          onchange={(value) => patch({ password: value })}
          ontouch={() => (touched = true)}
        />
        <FieldFile
          label="Private key"
          value={draft.key}
          error={errors['key']}
          onchange={(key) => {
            patch({ key });
            touched = true;
          }}
        />
        <SshField
          cli={draft.cli}
          scp={draft.scp}
          port={draft.sshPort}
          error={errors['ssh']}
          help="Only for a device with an address."
          onchange={(next) => {
            patch({ cli: next.cli, scp: next.scp, sshPort: next.port });
            touched = true;
          }}
        />
      </div>
      <div class="editor-actions">
        <button class="btn btn-secondary" type="button" onclick={closeEditor} disabled={saving}>
          Cancel
        </button>
        <button class="btn btn-primary" type="button" onclick={handleAdd} disabled={saving}>
          {saving ? 'Adding…' : 'Add device'}
        </button>
      </div>
    </Section>
  </section>
{/if}

{#if importOpen}
  <section class="card editor-card">
    <Section
      title="Import devices"
      description="One device per line: name[,address[,port]]. Lines starting with # and existing names are skipped."
      yangPath="fleetmgr:fleet/device"
    >
      <div class="grid-2">
        <FieldText
          label="Type for all imported devices"
          value={importType}
          yangType="string"
          mono={true}
          placeholder="iosxe"
          onchange={(value) => (importType = value)}
        />
        <FieldText
          label="Username"
          required={true}
          value={importUsername}
          yangType="string"
          autocomplete="off"
          onchange={(value) => (importUsername = value)}
        />
        <FieldText
          label="Password"
          value={importPassword}
          yangType="string"
          password={true}
          autocomplete="new-password"
          onchange={(value) => (importPassword = value)}
        />
        <FieldFile
          label="Private key"
          value={importKey}
          error={importKey ? keyError(importKey.text) : ''}
          onchange={(key) => (importKey = key)}
        />
        <SshField
          cli={importCli}
          scp={importScp}
          port={importSshPort}
          help="Only for devices with an address."
          onchange={(next) => {
            importCli = next.cli;
            importScp = next.scp;
            importSshPort = next.port;
          }}
        />
      </div>
      <label class="field">
        <span class="field__label">Devices, one per line</span>
        <textarea
          class="input mono"
          rows="10"
          placeholder="ce1,192.0.2.11&#10;ce2,192.0.2.12,830&#10;mock-001"
          bind:value={importText}
        ></textarea>
      </label>
      <div class="editor-actions">
        <button class="btn btn-secondary" type="button" onclick={closeEditor} disabled={saving}>
          Cancel
        </button>
        <button class="btn btn-primary" type="button" onclick={handleImport} disabled={saving}>
          {saving ? 'Importing…' : 'Import'}
        </button>
      </div>
    </Section>
  </section>
{/if}

<section class="card">
  {#if fleet?.loadError}
    <LoadError message={fleet.loadError} />
  {:else if loading}
    <div class="empty-state" aria-busy="true">Loading devices…</div>
  {:else if devices.length === 0}
    <div class="empty-state">No devices yet. Add or import some, or seed the fleet from a lab deploy.</div>
  {:else}
    <div class="filter-row">
      <input
        bind:this={filterInput}
        class="input compact filter-input"
        type="text"
        aria-label="Search by name, address, serial number or description"
        placeholder="Name, IP, serial, description"
        title="Matches part of a name, an address, a serial number or a description, or a glob with * and ?"
        bind:value={view.search}
        oninput={() => (view.page = 1)}
      />
      {#if types.length > 1}
        {@render filter('type', 'Device type', 'all types', types)}
      {/if}
      {@render filter('model', 'Model', 'all models', models)}
      {@render filter('version', 'Version', 'all versions', versions)}
      {@render filter('connection', 'Connection', 'any connection', CONNECTIONS)}
      {@render filter('schedule', 'Maintenance schedule', 'all schedules', scheduleOptions)}
      {#if hasGroups}
        {@render filter('group', 'Redundancy group', 'all groups', groupOptions)}
      {/if}
      <span class="filter-count" role="status">
        {filtered.length.toLocaleString()} of {devices.length.toLocaleString()}
      </span>
      {#if filtering}
        <button
          class="link-button"
          type="button"
          aria-label="Clear filters"
          title="Clear filters"
          onclick={clearFilters}
        >
          Clear
        </button>
      {/if}
      <span class="column-menu"><ColumnMenu columns={offered} onchange={showColumn} /></span>
    </div>
    {#if filtered.length === 0}
      <div class="empty-state">No devices match these filters.</div>
    {:else}
      <div class="table-wrap">
        <table bind:this={table} class="dense">
          <thead>
            <tr>
              <th class="col-check">
                <input
                  type="checkbox"
                  aria-label="Select the devices on this page"
                  checked={pageAllChosen}
                  indeterminate={pageChosen > 0 && !pageAllChosen}
                  disabled={applying || visible.length === 0}
                  onchange={togglePage}
                />
              </th>
              <th aria-sort={order('name')}>
                <SortButton label="Device" order={order('name')} onclick={() => sortBy('name')} />
              </th>
              {#each columns as c (c.key)}
                <th class:wide={c.key !== 'schedule'} aria-sort={order(c.key)}>
                  <SortButton label={c.label} order={order(c.key)} onclick={() => sortBy(c.key)} />
                </th>
              {/each}
              <th class="col-action"><span class="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {#each visible as device (device.name)}
              {@const match = foundIn(device)}
              <tr class:chosen={selected.has(device.name)}>
                <td class="col-check">
                  <!-- preventDefault on a shift mousedown keeps the browser from selecting text. -->
                  <input
                    type="checkbox"
                    aria-label={`Select ${device.name}`}
                    checked={selected.has(device.name)}
                    disabled={applying}
                    onmousedown={(e) => e.shiftKey && e.preventDefault()}
                    onclick={(e) => toggleRow(device, e.shiftKey)}
                  />
                </td>
                <td>
                  <span class="name-cell">
                    <ConnectionDot connection={device.connection} />
                    <a class="device-name" href={`/devices/${encodeURIComponent(device.name)}`}>{device.name}</a>
                  </span>
                  {#if match}
                    <span class="match" class:shown={match.shown} title={match.text}>{match.text}</span>
                  {/if}
                </td>
                {#each columns as c (c.key)}
                  <td class:wide={c.key !== 'schedule'}>{@render cell(c, device)}</td>
                {/each}
                <td class="col-action">
                  <AccessButton
                    op="delete"
                    class="btn btn-ghost btn-sm row-remove on-row"
                    aria-label={`Remove ${device.name}`}
                    disabled={saving || deleting || applying}
                    onclick={() => (deleteTarget = device)}
                  >
                    Remove
                  </AccessButton>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <Pager page={paged.page} pageCount={paged.pageCount} onchange={(p) => (view.page = p)} />
    {/if}
    {#if chosen.length > 0}
      <div class="selection-bar">
        <span class="tn"><strong>{chosen.length.toLocaleString()}</strong> selected</span>
        {#if chosen.length > chosenShown}
          <span class="dim tn">{(chosen.length - chosenShown).toLocaleString()} hidden by the filter</span>
        {/if}
        {#if chosenShown < filtered.length}
          <button class="link-button tn" type="button" disabled={applying} onclick={selectAllMatching}>
            Select all {filtered.length.toLocaleString()}{filtered.length < devices.length ? ' matching' : ''}
          </button>
        {/if}
        <button class="link-button" type="button" disabled={applying} onclick={clearSelection}>Clear</button>
        <span class="spacer"></span>
        <AccessButton
          route="/campaigns/new"
          class="btn btn-secondary btn-sm"
          disabled={applying}
          onclick={newCampaign}
        >
          New campaign
        </AccessButton>
        <span class="bind">
          <label class="dim" for="bind-choice">Schedule</label>
          <select
            id="bind-choice"
            class="select compact"
            bind:value={bindChoice}
            disabled={applying || !may(FLEET, 'update')}
            onchange={() => (bindError = '')}
          >
            <option value="" disabled>choose…</option>
            <option value="none">none (campaign default)</option>
            {#each scheduleNames as name (name)}
              <option value={`=${name}`}>{name}</option>
            {/each}
          </select>
        </span>
        {#if scheduleNames.length === 0}
          <AccessLink class="link-button" href="/schedules/new">create a schedule</AccessLink>
        {/if}
        {#if bindPlan && bindPlan.change.length === 0}
          <span class="dim">already set on all selected</span>
        {/if}
        {#if progress}
          <span class="tn">Unbinding {progress.done.toLocaleString()} of {progress.total.toLocaleString()}…</span>
          <button class="btn btn-secondary btn-sm" type="button" onclick={() => (stopRequested = true)}>
            Stop
          </button>
        {:else}
          <AccessButton
            op="update"
            class="btn btn-primary btn-sm"
            disabled={applying || !bindPlan || bindPlan.change.length === 0}
            onclick={() => (confirmBind = true)}
          >
            {applying ? 'Applying…' : 'Apply'}
          </AccessButton>
        {/if}
        <!-- In place before an error, so that a screen reader reads it. -->
        <div class="bar-error" role="alert">{bindError}</div>
      </div>
    {/if}
  {/if}
</section>

<ConfirmDialog
  open={confirmBind}
  title={bindPlan?.schedule ? 'Bind devices' : 'Unbind devices'}
  message={bindMessage}
  confirmLabel={bindPlan?.schedule ? 'Bind' : 'Unbind'}
  confirmClass="btn-primary"
  oncancel={() => (confirmBind = false)}
  onconfirm={handleBind}
/>

<ConfirmDialog
  open={deleteTarget !== null}
  title="Remove device"
  message={`Remove ${deleteTarget?.name ?? ''} from the fleet? The orchestrator disconnects from it.`}
  confirmLabel={deleting ? 'Removing…' : 'Remove'}
  confirmClass="btn-danger"
  oncancel={() => (deleteTarget = null)}
  onconfirm={handleDelete}
/>

<style>
  .filter-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
  }

  .filter-input {
    flex: 1 1 7rem;
    min-width: 7rem;
    max-width: 320px;
    text-overflow: ellipsis;
  }

  /* The icon is drawn in the background, like the arrow of a select. */
  .filter-row .filter-input {
    padding-left: 30px;
    background: var(--sw-bg-input) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%238594b4' stroke-width='2' stroke-linecap='round'%3E%3Ccircle cx='11' cy='11' r='6.5'/%3E%3Cpath d='m16 16 4.5 4.5'/%3E%3C/svg%3E") no-repeat 9px center / 16px 16px;
  }

  /* As wide as its text. */
  .filter-row .select {
    field-sizing: content;
    max-width: 10rem;
  }

  /* One line: the selects get narrower when there is no room. */
  @media (min-width: 1200px) {
    .filter-row {
      flex-wrap: nowrap;
    }
  }

  .filter-count,
  .filter-row .link-button {
    flex-shrink: 0;
    font-size: var(--sw-text-xs);
  }

  .filter-count {
    color: var(--sw-text-muted);
  }

  .column-menu {
    margin-left: auto;
  }

  /* In the card, as the loading and empty states are. */
  .card > :global(.load-error) {
    margin-bottom: 0;
  }

  .name-cell {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  .device-name {
    font-weight: 600;
    color: var(--sw-accent-bright);
    text-decoration: none;
    white-space: nowrap;
  }

  .device-name:hover {
    color: var(--sw-accent);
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

  .schedule-name {
    color: var(--sw-accent-bright);
    text-decoration: none;
    font-size: var(--sw-text-sm);
  }

  .schedule-name:hover {
    color: var(--sw-accent);
  }

  .group-name {
    color: var(--sw-accent-bright);
    text-decoration: none;
    font-size: var(--sw-text-sm);
  }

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

  /* Sticks to the bottom of the view while a long page scrolls. */
  .selection-bar {
    position: sticky;
    bottom: 0;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 12px;
    padding: 10px 14px;
    border: 1px solid var(--sw-accent-glow-strong);
    border-radius: var(--sw-radius-md);
    background: var(--sw-bg-elevated);
    box-shadow: var(--sw-shadow-sticky);
    font-size: var(--sw-text-sm);
  }

  /* A row that gets focus scrolls into view above the bar, not under it:
     the bar's height and the scroller's padding below it, and some room. */
  :global(.app-content:has(.selection-bar)) {
    scroll-padding-bottom: 104px;
  }

  .spacer {
    flex: 1;
  }

  .bind {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  #bind-choice {
    width: 10rem;
  }

  .link-button {
    background: none;
    border: none;
    padding: 0;
    color: var(--sw-accent-bright);
    font: inherit;
    cursor: pointer;
  }

  .link-button:hover:not(:disabled) {
    color: var(--sw-accent);
    text-decoration: underline;
  }

  .bar-error {
    flex-basis: 100%;
    font-size: var(--sw-text-xs);
    color: var(--sw-danger-text);
  }

  /* Empty, it stays in place for the next error but takes no room. */
  .bar-error:empty {
    position: absolute;
  }

  .link-button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .grid-2 {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 12px;
  }

  .editor-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 4px;
  }

  @media (max-width: 720px) {
    /* The device page has these; the list keeps the name and the binding. */
    .wide,
    .column-menu {
      display: none;
    }

    .match.shown {
      display: block;
    }

    .filter-input {
      flex-basis: 100%;
      max-width: none;
    }

    /* Two filters to a row; four in one leave no room for their labels. */
    .filter-row .select {
      flex-basis: calc(50% - 4px);
      max-width: none;
    }

    /* In a row with the button after it. */
    .bind {
      flex: 1 1 calc(100% - 5rem);
    }

    #bind-choice {
      flex: 1;
      width: 0;
    }

    /* The bar takes four rows here. */
    :global(.app-content:has(.selection-bar)) {
      scroll-padding-bottom: 200px;
    }
  }
</style>
