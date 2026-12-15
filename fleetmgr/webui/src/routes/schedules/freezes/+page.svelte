<script lang="ts">
  import { untrack } from 'svelte';
  import { beforeNavigate, goto } from '$app/navigation';

  import { SCHEDULES, may, setAccessNode } from '#lib/core/access.svelte.ts';
  import { errorText } from '#lib/core/errors.ts';
  import { leaveNotice } from '#lib/core/notice.ts';
  import {
    getListEntryPath,
    restconfDelete,
    restconfGetOrNull,
    restconfPatchJson,
    restconfPutJson,
    wrapListEntryBody
  } from '#lib/core/restconf/client.ts';
  import AccessButton from '#lib/core/ui/AccessButton.svelte';
  import ConfirmDialog from '#lib/core/ui/ConfirmDialog.svelte';
  import LoadError from '#lib/core/ui/LoadError.svelte';
  import Section from '#lib/core/ui/Section.svelte';
  import FreezeRows from '#lib/maintenance/FreezeRows.svelte';
  import WeekCalendar from '#lib/maintenance/WeekCalendar.svelte';
  import { scheduleColors } from '#lib/maintenance/palette.ts';
  import {
    draftFreezes,
    freezeDraft,
    freezeErrors,
    freezeToJson,
    freezesKey,
    type FreezeDraft
  } from '#lib/maintenance/schedule-form.ts';
  import { DATA_ROOT, FREEZE_LIST_ROOT, SCHEDULES_ROOT, parseSharedFreezes } from '#lib/software/model.ts';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  setAccessNode(SCHEDULES);

  const loaded = untrack(() => data.freezes);
  let rows = $state<FreezeDraft[]>(loaded.map(freezeDraft));
  const loadedKey = freezesKey(loaded.map(freezeDraft));
  let dirty = $derived(freezesKey(rows) !== loadedKey);
  let touched = $state(false);
  let saving = $state(false);
  let confirmSave = $state(false);
  let statusMessage = $state('');
  let leaveTo = $state<URL | null>(null);
  let leaving = false;
  const now = Date.now() / 1000;

  let validation = $derived(freezeErrors(rows));
  let errors = $derived(touched ? validation : ({} as Record<string, string>));
  // Every schedule as it would be with the freezes as typed.
  let preview = $derived(data.schedules.map((s) => ({ ...s, sharedFreezes: draftFreezes(rows) })));
  let colors = $derived(scheduleColors(data.schedules.map((s) => s.name)));

  beforeNavigate(({ cancel, to, willUnload }) => {
    if (!dirty || leaving) return;
    cancel();
    if (!willUnload && to) leaveTo = to.url;
  });

  function leave(): void {
    const to = leaveTo;
    leaveTo = null;
    if (!to) return;
    leaving = true;
    void goto(to);
  }

  // Each schedule takes the days in its own zone; a new freeze is today
  // on the viewer's clock.
  function today(): string {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function handleSave(): void {
    touched = true;
    if (Object.keys(validation).length > 0) {
      statusMessage = `Not saved: ${[...new Set(Object.values(validation))].join(' ')}`;
      return;
    }
    confirmSave = true;
  }

  // One write per freeze: a PUT of a list would need the whole schedules
  // container, and a merging PATCH cannot remove an entry or a label. Each
  // write re-plans the campaigns, so the adds and changes go before the
  // deletes: a day that moves to a new freeze, or out of a removed one,
  // stays frozen. A day that moves from one changed freeze to another can
  // be open between their writes.
  async function save(): Promise<void> {
    confirmSave = false;
    const next = draftFreezes(rows);
    const before = new Map(loaded.map((f) => [f.id, JSON.stringify(freezeToJson(f))]));
    const removed = loaded.filter((f) => !next.some((n) => n.id === f.id));
    const changed = next.filter((f) => before.has(f.id) && before.get(f.id) !== JSON.stringify(freezeToJson(f)));
    const added = next.filter((f) => !before.has(f.id));
    let written = 0;
    try {
      saving = true;
      statusMessage = '';
      // The writes go by id, so another operator's save meanwhile would be
      // merged into or overwritten.
      const current = parseSharedFreezes(await restconfGetOrNull<unknown>(SCHEDULES_ROOT));
      if (freezesKey(current.map(freezeDraft)) !== loadedKey) {
        statusMessage = 'Not saved: the freeze dates changed since this page loaded. Reload to see them.';
        return;
      }
      if (added.length > 0) {
        await restconfPatchJson(DATA_ROOT, { 'maintenance:schedules': { freeze: added.map(freezeToJson) } });
        written++;
      }
      for (const f of changed) {
        await restconfPutJson(
          getListEntryPath(FREEZE_LIST_ROOT, String(f.id)),
          wrapListEntryBody(FREEZE_LIST_ROOT, freezeToJson(f))
        );
        written++;
      }
      for (const f of removed) {
        await restconfDelete(getListEntryPath(FREEZE_LIST_ROOT, String(f.id)));
        written++;
      }
      leaveNotice('Saved the freeze dates.');
      leaving = true;
      await goto('/schedules', { refreshAll: true });
    } catch (saveError) {
      const text = errorText(saveError, 'Failed to save the freeze dates.');
      statusMessage = written > 0 ? `${text} Some changes were saved; reload to see which.` : text;
    } finally {
      saving = false;
    }
  }
</script>

<div class="page-header">
  <div>
    <h1 title="YANG: /maintenance:schedules/freeze">Freeze dates</h1>
  </div>
  <div class="page-actions">
    {#if dirty}
      <span class="unsaved">Unsaved changes</span>
    {/if}
    <a class="btn btn-secondary" href="/schedules">Cancel</a>
    <AccessButton op="update" class="btn btn-primary" disabled={saving || !dirty} onclick={handleSave}>
      {saving ? 'Saving…' : 'Save freeze dates'}
    </AccessButton>
  </div>
</div>

<div role="alert">
  {#if statusMessage}
    <div class="error-state status">{statusMessage}</div>
  {/if}
</div>

{#if data.loadError}
  <LoadError message={data.loadError} />
{:else}
  <div class="editor">
    <fieldset class="card" disabled={!may(SCHEDULES, 'update')}>
      <Section
        title="All schedules"
        description="Windows that touch these days do not run. Campaigns without a schedule do not freeze."
      >
        <FreezeRows
          freezes={rows}
          {errors}
          {today}
          onchange={(next) => (rows = next)}
          ontouch={() => (touched = true)}
        />
      </Section>
    </fieldset>

    <section class="card">
      {#if preview.length === 0}
        <p class="hint">No schedules yet.</p>
      {:else}
        <WeekCalendar schedules={preview} {now} {colors} seek="freeze" />
      {/if}
    </section>
  </div>
{/if}

<ConfirmDialog
  open={confirmSave}
  title="Save freeze dates"
  message="Save the freeze dates? The windows of every schedule change, and the campaigns on them re-plan."
  confirmLabel="Save"
  confirmClass="btn-primary"
  oncancel={() => (confirmSave = false)}
  onconfirm={save}
/>

<ConfirmDialog
  open={leaveTo !== null}
  title="Discard unsaved changes?"
  message="The changes to the freeze dates are not saved."
  confirmLabel="Discard"
  cancelLabel="Keep editing"
  confirmClass="btn-danger"
  oncancel={() => (leaveTo = null)}
  onconfirm={leave}
/>

<style>
  .editor {
    display: grid;
    grid-template-columns: minmax(0, 440px) minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }

  @media (max-width: 1100px) {
    .editor {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .unsaved {
    align-self: center;
    font-size: var(--sw-text-xs);
    color: var(--sw-text-muted);
  }

  @media (max-width: 720px) {
    .unsaved {
      order: -1;
      flex-basis: 100%;
    }
  }

  .hint {
    font-size: var(--sw-text-xs);
    color: var(--sw-text-muted);
    margin: 8px 0 0;
  }
</style>
