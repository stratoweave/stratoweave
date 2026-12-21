<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { goto, snapshot } from '$app/navigation';

  import { FLEET, may, setAccessNode } from '#lib/core/access.svelte.ts';
  import { errorText } from '#lib/core/errors.ts';
  import { listView } from '#lib/core/list-view.svelte.ts';
  import { takeNotice } from '#lib/core/notice.ts';
  import { onLoaded } from '#lib/core/loading.svelte.ts';
  import { createPoller } from '#lib/core/polling/poller.ts';
  import { withRowToggled, withRowsToggled } from '#lib/core/row-selection.ts';
  import AccessButton from '#lib/core/ui/AccessButton.svelte';
  import AccessLink from '#lib/core/ui/AccessLink.svelte';
  import ConfirmDialog from '#lib/core/ui/ConfirmDialog.svelte';
  import LoadError from '#lib/core/ui/LoadError.svelte';
  import Pager, { paginate } from '#lib/core/ui/Pager.svelte';
  import FieldFile from '#lib/core/ui/FieldFile.svelte';
  import FieldText from '#lib/core/ui/FieldText.svelte';
  import Section from '#lib/core/ui/Section.svelte';
  import SelectionSummary from '#lib/core/ui/SelectionSummary.svelte';
  import { getListEntryPath, restconfDelete, restconfGetOrNull, restconfPatchJson } from '#lib/core/restconf/client.ts';
  import { bindPatch, unbindDevice } from '#lib/maintenance/binding.ts';
  import SshField from '#lib/software/SshField.svelte';
  import { offeredColumns } from '#lib/software/column-choice.svelte.ts';
  import { sortDevices } from '#lib/software/device-columns.ts';
  import DeviceFilters from '#lib/software/DeviceFilters.svelte';
  import DeviceTable from '#lib/software/DeviceTable.svelte';
  import {
    DATA_ROOT,
    FLEET_DEVICE_LIST_ROOT,
    FLEET_STATES,
    FLEET_STATES_MS,
    parseFleet,
    withStates,
    type Device
  } from '#lib/software/model.ts';
  import { emptyFilter, filterDevices, nameMatcher, type DeviceFilter } from '#lib/software/selection.ts';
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

  const view = listView({ ...emptyFilter(), sort: 'name', page: 1 });

  let scheduleNames = $derived(schedules.map((s) => s.name));
  // A fleet with no redundancy groups shows no group column.
  let hasGroups = $derived(devices.some((d) => d.groups.length > 0));

  // The API returns devices in no particular order; ranges and pages need one.
  let byName = $derived(sortDevices(devices, 'name'));
  let sorted = $derived(view.sort === 'name' ? byName : sortDevices(byName, view.sort));
  let found = $derived(nameMatcher(view.search.trim()));
  let filtered = $derived(filterDevices(sorted, view));
  let paged = $derived(paginate(filtered, view.page, PAGE_SIZE));
  let visible = $derived(paged.rows);

  function filterBy(partial: Partial<DeviceFilter>): void {
    Object.assign(view, partial, { page: 1 });
  }

  function sortBy(sort: string): void {
    view.sort = sort;
    view.page = 1;
  }

  let offered = $derived(offeredColumns(hasGroups));
  let columns = $derived(offered.filter((c) => c.shown));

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

  let pageNames = $derived(visible.map((d) => d.name));

  function toggleRow(device: Device, shift: boolean): void {
    selected = withRowToggled(selected, pageNames, device.name, shift ? anchor : '');
    anchor = device.name;
  }

  function toggleAll(): void {
    selected = withRowsToggled(selected, filtered.map((d) => d.name));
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
    <DeviceFilters
      bind:search={filterInput}
      {devices}
      schedules={scheduleNames}
      filter={view}
      onchange={filterBy}
      columns={offered}
      sort={view.sort}
      onsort={sortBy}
      count={{ shown: filtered.length, total: devices.length }}
    />
    {#if filtered.length === 0}
      <div class="empty-state">No devices match these filters.</div>
    {:else}
      <DeviceTable
        bind:table
        devices={visible}
        {columns}
        sort={view.sort}
        onsort={sortBy}
        {found}
        schedules={scheduleNames}
        {selected}
        ontoggle={toggleRow}
        listed={filtered}
        ontoggleall={toggleAll}
        disabled={applying}
      >
        {#snippet action(device: Device)}
          <AccessButton
            op="delete"
            class="btn btn-ghost btn-sm row-remove on-row"
            aria-label={`Remove ${device.name}`}
            disabled={saving || deleting || applying}
            onclick={() => (deleteTarget = device)}
          >
            Remove
          </AccessButton>
        {/snippet}
      </DeviceTable>
      <Pager page={paged.page} pageCount={paged.pageCount} onchange={(p) => (view.page = p)} />
    {/if}
    {#if chosen.length > 0}
      <div class="selection-bar">
        <SelectionSummary
          count={chosen.length}
          hidden={chosen.length - chosenShown}
          matching={filtered.length}
          filtering={filtered.length < devices.length}
          disabled={applying}
          onselectall={selectAllMatching}
          onclear={clearSelection}
        />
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
  /* In the card, as the loading and empty states are. */
  .card > :global(.load-error) {
    margin-bottom: 0;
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

  .bar-error {
    flex-basis: 100%;
    font-size: var(--sw-text-xs);
    color: var(--sw-danger-text);
  }

  /* Empty, it stays in place for the next error but takes no room. */
  .bar-error:empty {
    position: absolute;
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
