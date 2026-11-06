<script lang="ts">
  import { onDestroy, tick, untrack } from 'svelte';
  import { invalidate } from '$app/navigation';

  import { FLEET, may, setAccessNode } from '#lib/core/access.svelte.ts';
  import { errorText } from '#lib/core/errors.ts';
  import { takeNotice } from '#lib/core/notice.ts';
  import { onLoaded } from '#lib/core/loading.svelte.ts';
  import AccessButton from '#lib/core/ui/AccessButton.svelte';
  import AccessLink from '#lib/core/ui/AccessLink.svelte';
  import ConfirmDialog from '#lib/core/ui/ConfirmDialog.svelte';
  import LoadError from '#lib/core/ui/LoadError.svelte';
  import Pager, { paginate } from '#lib/core/ui/Pager.svelte';
  import FieldFile from '#lib/core/ui/FieldFile.svelte';
  import FieldText from '#lib/core/ui/FieldText.svelte';
  import Section from '#lib/core/ui/Section.svelte';
  import { getListEntryPath, restconfDelete, restconfPatchJson, restconfPatchText } from '#lib/core/restconf/client.ts';
  import { bindPatch, unbindDevice } from '#lib/maintenance/binding.ts';
  import { SCHEDULE_COLOR_OTHER, scheduleColors } from '#lib/maintenance/palette.ts';
  import SshField from '#lib/software/SshField.svelte';
  import ConnectionDot from '#lib/software/ConnectionDot.svelte';
  import HealthPill from '#lib/software/HealthPill.svelte';
  import { DEVICES_CSV_EXAMPLE, devicesCsvToXml, fetchDevicesCsv } from '#lib/software/device-csv.ts';
  import { DATA_ROOT, FLEET_DEVICE_LIST_ROOT, parseFleet, type Device, type Schedule } from '#lib/software/model.ts';
  import { groupMatches, nameMatcher, scheduleMatches } from '#lib/software/selection.ts';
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

  let draft = $state<NewDeviceInput | null>(null);
  let importOpen = $state(false);
  let csvOpen = $state(false);
  let csvText = $state('');
  let exporting = $state(false);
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

  let filterText = $state(untrack(() => data.nameFilter));
  let filterType = $state('');
  let filterModel = $state('');
  // '' any, else healthy, unhealthy or unknown.
  let filterHealth = $state('');
  // Schedule selects hold '' (any or nothing chosen), 'none' or '=NAME'.
  let filterSchedule = $state(untrack(() => (data.scheduleFilter ? `=${data.scheduleFilter}` : '')));
  // The same for the redundancy group.
  let filterGroup = $state(untrack(() => (data.groupFilter ? `=${data.groupFilter}` : '')));
  let page = $state(1);

  // A new ?name= (the search's "show all" row while this page is open)
  // replaces the name filter; a reload after a write keeps what was typed.
  let urlName = $derived(data.nameFilter);
  $effect(() => {
    const name = urlName;
    untrack(() => {
      filterText = name;
      page = 1;
    });
  });

  let types = $derived([...new Set(devices.map((d) => d.type))].sort());
  let models = $derived([...new Set(devices.map((d) => d.model).filter((m) => m))].sort());
  let scheduleNames = $derived(schedules.map((s) => s.name));
  let knownSchedules = $derived(new Set(scheduleNames));
  let colors = $derived(scheduleColors(scheduleNames));
  // Bindings to a schedule that does not exist: the planner places those
  // devices in no window.
  let missingSchedules = $derived(
    [...new Set([...devices.map((d) => d.schedule), data.scheduleFilter])]
      .filter((name) => name && !knownSchedules.has(name))
      .sort()
  );

  // A fleet with no redundancy groups shows no group column or filter.
  let groupNames = $derived(
    [...new Set([...devices.flatMap((d) => d.groups), data.groupFilter].filter((g) => g))].sort((a, b) =>
      a < b ? -1 : a > b ? 1 : 0
    )
  );
  let hasGroups = $derived(groupNames.length > 0);

  // The API returns devices in no particular order; ranges and pages need one.
  let sorted = $derived([...devices].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)));
  let filtered = $derived.by(() => {
    const matchName = nameMatcher(filterText.trim());
    return sorted.filter(
      (d) =>
        matchName(d.name) &&
        (!filterType || d.type === filterType) &&
        (!filterModel || d.model === filterModel) &&
        (!filterHealth || (d.health || 'unknown') === filterHealth) &&
        scheduleMatches(d, filterSchedule) &&
        groupMatches(d, filterGroup)
    );
  });
  let paged = $derived(paginate(filtered, page, PAGE_SIZE));
  let visible = $derived(paged.rows);

  // The button goes with the empty result; focus stays in the filters.
  async function clearFilters(): Promise<void> {
    filterText = '';
    filterType = '';
    filterModel = '';
    filterHealth = '';
    filterSchedule = '';
    filterGroup = '';
    page = 1;
    await tick();
    filterInput?.focus();
  }

  // The selection is by name and survives filter and page changes; the bar
  // says how many selected devices the filter hides.
  let selected = $state(new Set<string>());
  // Last row clicked: a shift-click selects the range from it on this page.
  let anchor = $state('');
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
    csvOpen = false;
    touched = false;
    statusMessage = null;
  }

  function openImport(): void {
    importOpen = true;
    csvOpen = false;
    draft = null;
    statusMessage = null;
  }

  function openCsvImport(): void {
    csvOpen = true;
    importOpen = false;
    draft = null;
    statusMessage = null;
  }

  function closeEditor(): void {
    draft = null;
    importOpen = false;
    csvOpen = false;
    touched = false;
  }

  async function readCsvFile(file: File | undefined): Promise<void> {
    if (file) csvText = await file.text();
  }

  function handleCsvDrop(event: DragEvent): void {
    const file = event.dataTransfer?.files[0];
    if (!file) return;
    event.preventDefault();
    readCsvFile(file);
  }

  async function handleCsvImport(): Promise<void> {
    statusMessage = null;
    const result = devicesCsvToXml(csvText, new Set(devices.map((d) => d.name)));
    if (result.errors.length > 0) {
      statusMessage = {
        type: 'error',
        text: `Import not started: ${result.errors.slice(0, 5).join('; ')}${result.errors.length > 5 ? ` (+${result.errors.length - 5} more)` : ''}`
      };
      return;
    }
    try {
      saving = true;
      await restconfPatchText('data', result.xml, 'application/yang-data+xml');
      statusMessage = { type: 'success', text: `Imported ${result.entries} devices.` };
      csvText = '';
      closeEditor();
      await invalidate('data:software');
    } catch (importError) {
      statusMessage = { type: 'error', text: errorText(importError, 'Import failed.') };
    } finally {
      saving = false;
    }
  }

  /** Download the devices' config as devices.csv. */
  async function exportCsv(): Promise<void> {
    try {
      exporting = true;
      statusMessage = null;
      const text = await fetchDevicesCsv();
      const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'devices.csv';
      link.click();
      URL.revokeObjectURL(url);
    } catch (exportError) {
      statusMessage = { type: 'error', text: errorText(exportError, 'Export failed.') };
    } finally {
      exporting = false;
    }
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
   * or of the row before it; with no row left, the name filter. The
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

<div class="page-header">
  <div>
    <h1>Devices</h1>
  </div>
  <!-- The imports and Add check the names against the list, so they need it. -->
  <div class="page-actions">
    <button class="btn btn-secondary" type="button" onclick={exportCsv} disabled={exporting}>
      {exporting ? 'Exporting…' : 'Export CSV'}
    </button>
    <AccessButton
      op="create"
      class="btn btn-secondary"
      onclick={openCsvImport}
      disabled={loading || !!fleet?.loadError || saving || applying}
    >
      Import CSV
    </AccessButton>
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

{#if csvOpen}
  <section class="card editor-card">
    <Section
      title="Import devices from CSV"
      description="One row per device under a header of leaf paths, as Export CSV writes it. A repeated element takes an index, e.g. address[2]/address. Existing devices are updated; an empty cell leaves a leaf as it is."
      yangPath="fleetmgr:fleet/device"
    >
      <textarea
        class="input mono"
        rows="10"
        placeholder={`${DEVICES_CSV_EXAMPLE}\ncpe-1,iosxe,192.0.2.11,admin,secret`}
        bind:value={csvText}
        ondragover={(e) => e.preventDefault()}
        ondrop={handleCsvDrop}
      ></textarea>
      <div class="editor-actions">
        <label class="btn btn-ghost csv-file">
          Choose file
          <input
            type="file"
            accept=".csv,.tsv,text/csv,text/tab-separated-values"
            onchange={(e) => readCsvFile(e.currentTarget.files?.[0])}
          />
        </label>
        <button class="btn btn-secondary" type="button" onclick={closeEditor} disabled={saving}>
          Cancel
        </button>
        <button class="btn btn-primary" type="button" onclick={handleCsvImport} disabled={saving || !csvText.trim()}>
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
        class="input compact mono filter-input"
        type="text"
        aria-label="Filter by name or glob"
        placeholder="Filter by name or glob"
        title="Matches part of a name, or a glob with * and ?"
        bind:value={filterText}
        oninput={() => (page = 1)}
      />
      <select class="select compact" aria-label="Device type" bind:value={filterType} onchange={() => (page = 1)}>
        <option value="">all types</option>
        {#each types as t (t)}
          <option value={t}>{t}</option>
        {/each}
      </select>
      <select class="select compact" aria-label="Model" bind:value={filterModel} onchange={() => (page = 1)}>
        <option value="">all models</option>
        {#each models as m (m)}
          <option value={m}>{m}</option>
        {/each}
      </select>
      <select class="select compact" aria-label="Health" bind:value={filterHealth} onchange={() => (page = 1)}>
        <option value="">any health</option>
        <option value="healthy">healthy</option>
        <option value="unhealthy">unhealthy</option>
        <option value="unknown">unknown</option>
      </select>
      <select class="select compact" aria-label="Maintenance schedule" bind:value={filterSchedule} onchange={() => (page = 1)}>
        <option value="">all schedules</option>
        <option value="none">no schedule</option>
        {#each scheduleNames as name (name)}
          <option value={`=${name}`}>{name}</option>
        {/each}
        {#each missingSchedules as name (name)}
          <option value={`=${name}`}>{name} (missing)</option>
        {/each}
      </select>
      {#if hasGroups}
        <select class="select compact" aria-label="Redundancy group" bind:value={filterGroup} onchange={() => (page = 1)}>
          <option value="">all groups</option>
          <option value="none">no group</option>
          {#each groupNames as name (name)}
            <option value={`=${name}`}>{name}</option>
          {/each}
        </select>
      {/if}
      <span class="filter-count" role="status">
        {filtered.length.toLocaleString()} of {devices.length.toLocaleString()}
      </span>
    </div>
    {#if filtered.length === 0}
      <div class="empty-state no-match">
        No devices match these filters.
        <button class="btn btn-secondary btn-sm" type="button" onclick={clearFilters}>Clear filters</button>
      </div>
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
              <th>Device</th>
              <th>Health</th>
              <th class="col-type">Type</th>
              <th class="col-platform">Model</th>
              <th class="col-platform">Version</th>
              <th class="col-platform">Serial number</th>
              <th class="col-address">Address</th>
              <th>Schedule</th>
              {#if hasGroups}
                <th class="col-groups">Groups</th>
              {/if}
              <th class="col-action"><span class="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {#each visible as device (device.name)}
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
                </td>
                <td>
                  <a
                    class="health-link"
                    href={`/devices/${encodeURIComponent(device.name)}#health`}
                    title="Pre-check and post-check details"
                  >
                    <HealthPill health={device.health} />
                  </a>
                </td>
                <td class="col-type">{device.type}</td>
                <td class="col-platform">
                  {#if device.model}
                    <span class="pill mono">{device.model}</span>
                  {:else}
                    <span class="dim">—</span>
                  {/if}
                </td>
                <td class="mono col-platform">{device.version || '—'}</td>
                <td class="mono col-platform">{device.serialNumber || '—'}</td>
                <td class="mono col-address">{device.address || '—'}</td>
                <td>
                  {#if !device.schedule}
                    <span class="dim" title="No binding: each campaign's default schedule applies">—</span>
                  {:else if knownSchedules.has(device.schedule)}
                    <a class="schedule-name mono" href={`/schedules/${encodeURIComponent(device.schedule)}`}>
                      <span class="swatch" style:background={colors.get(device.schedule) ?? SCHEDULE_COLOR_OTHER}></span>
                      {device.schedule}
                    </a>
                  {:else}
                    <span class="mono missing" title="No schedule by this name: the device is placed in no window">
                      {device.schedule} (missing)
                    </span>
                  {/if}
                </td>
                {#if hasGroups}
                  <td class="col-groups">
                    {#each device.groups as group, i (group)}
                      {#if i > 0}<span class="dim">, </span>{/if}
                      <a class="group-name mono" href={`/groups/${encodeURIComponent(group)}`}>{group}</a>
                    {:else}
                      <span class="dim">—</span>
                    {/each}
                  </td>
                {/if}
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
      <Pager page={paged.page} pageCount={paged.pageCount} onchange={(p) => (page = p)} />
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
    gap: 10px;
    margin-bottom: 12px;
  }

  .filter-input {
    flex: 1;
    max-width: 320px;
  }

  .filter-row .select,
  #bind-choice {
    width: 10rem;
  }

  .filter-count {
    font-size: var(--sw-text-xs);
    color: var(--sw-text-muted);
  }

  .no-match {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 8px 12px;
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
  }

  .device-name:hover {
    color: var(--sw-accent);
  }

  .health-link {
    text-decoration: none;
  }

  .csv-file {
    margin-right: auto;
    cursor: pointer;
  }

  .csv-file input {
    display: none;
  }

  .mono {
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
    .col-type,
    .col-platform,
    .col-address,
    .col-groups {
      display: none;
    }

    .filter-input {
      flex-basis: 100%;
      max-width: none;
    }

    /* Two filters to a row; four in one leave no room for their labels. */
    .filter-row .select {
      flex: 1 1 calc(50% - 5px);
      width: auto;
    }

    .device-name {
      white-space: nowrap;
    }

    /* The bar takes three rows here. */
    :global(.app-content:has(.selection-bar)) {
      scroll-padding-bottom: 160px;
    }
  }
</style>
