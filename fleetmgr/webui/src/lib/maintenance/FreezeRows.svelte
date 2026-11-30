<script lang="ts">
  import { tick } from 'svelte';

  import { draftFreeze, freeWindowId, freezeDaysText, type FreezeDraft } from '#lib/maintenance/schedule-form.ts';

  interface Props {
    freezes: FreezeDraft[];
    /** By field: freeze.<id>.start, freeze.<id>.end. */
    errors: Record<string, string>;
    /** The date a new freeze starts and ends on: today, in the zone the
     * days are in. */
    today: () => string;
    onchange: (freezes: FreezeDraft[]) => void;
    /** A field was left: its errors may show. */
    ontouch: () => void;
  }

  let { freezes, errors, today, onchange, ontouch }: Props = $props();

  let rowsEl: HTMLElement | null = $state(null);
  let addButton: HTMLButtonElement | null = $state(null);

  function summary(f: FreezeDraft): string {
    const freeze = draftFreeze(f);
    return freeze ? freezeDaysText(freeze) : '';
  }

  function patch(id: number, next: (f: FreezeDraft) => FreezeDraft): void {
    onchange(freezes.map((f) => (f.id === id ? next(f) : f)));
  }

  // A new freeze is today, as a calendar's new event; a new first day
  // takes the last day along when it would end before it.
  function add(): void {
    const day = today();
    onchange([...freezes, { id: freeWindowId(freezes), label: '', start: day, end: day }]);
  }

  function withStart(f: FreezeDraft, start: string): FreezeDraft {
    return { ...f, start, end: start && (!f.end || f.end < start) ? start : f.end };
  }

  async function remove(id: number): Promise<void> {
    const index = freezes.findIndex((f) => f.id === id);
    onchange(freezes.filter((f) => f.id !== id));
    // The button is gone: focus goes on to the freeze that moved up into
    // its place, or to Add freeze after the last one.
    await tick();
    const next = freezes[index];
    const field = next ? rowsEl?.querySelector<HTMLElement>(`[data-freeze="${next.id}"] input`) : null;
    (field ?? addButton)?.focus();
  }
</script>

{#if freezes.length > 0}
  <div class="rules" bind:this={rowsEl}>
    {#each freezes as f, index (f.id)}
      {@const startError = errors[`freeze.${f.id}.start`]}
      {@const endError = errors[`freeze.${f.id}.end`]}
      <div class="rule" data-freeze={f.id}>
        <div class="rule-head">
          <span class="kick">Freeze {index + 1}</span>
          <span class="rule-preview">{summary(f)}</span>
          <button
            class="btn btn-secondary btn-sm btn-danger-ghost"
            type="button"
            aria-label={`Remove freeze ${index + 1}`}
            onclick={() => remove(f.id)}
          >
            Remove
          </button>
        </div>
        <div class="rows">
          <label class="row-label" for={`f${f.id}-label`}>Label</label>
          <div class="row-ctl">
            <input
              id={`f${f.id}-label`}
              class="input label"
              value={f.label}
              placeholder="Optional"
              oninput={(e) => patch(f.id, (x) => ({ ...x, label: e.currentTarget.value }))}
            />
          </div>

          <label class="row-label" for={`f${f.id}-start`}>From</label>
          <div class="row-ctl">
            <input
              id={`f${f.id}-start`}
              type="date"
              class="input mono date"
              class:has-error={!!startError}
              aria-invalid={startError ? 'true' : undefined}
              value={f.start}
              oninput={(e) => patch(f.id, (x) => withStart(x, e.currentTarget.value))}
              onblur={ontouch}
            />
          </div>
          {#if startError}<small class="row-error">{startError}</small>{/if}

          <label class="row-label" for={`f${f.id}-end`}>To</label>
          <div class="row-ctl">
            <input
              id={`f${f.id}-end`}
              type="date"
              class="input mono date"
              class:has-error={!!endError}
              aria-invalid={endError ? 'true' : undefined}
              value={f.end}
              oninput={(e) => patch(f.id, (x) => ({ ...x, end: e.currentTarget.value }))}
              onblur={ontouch}
            />
          </div>
          {#if endError}<small class="row-error">{endError}</small>{/if}
        </div>
      </div>
    {/each}
  </div>
{/if}
<div class="rule-actions">
  <button class="btn btn-secondary btn-sm" type="button" bind:this={addButton} onclick={add}>Add freeze</button>
</div>

<style>
  /* As the schedule editor's windows: parted with a line, each reaching
     10px past the fields. */
  .rules {
    display: grid;
    margin: -12px -10px;
  }

  .rule {
    position: relative;
    display: grid;
    gap: 10px;
    padding: 12px 10px;
    border-radius: var(--sw-radius-sm);
  }

  .rule + .rule::before {
    content: '';
    position: absolute;
    top: 0;
    left: 10px;
    right: 10px;
    border-top: 1px solid var(--sw-border-subtle);
  }

  .rule-head {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .rule-preview {
    flex: 1;
    min-width: 0;
    font-size: var(--sw-text-xs);
    color: var(--sw-text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .rows {
    display: grid;
    grid-template-columns: 56px minmax(0, 1fr);
    align-items: center;
    gap: 8px 12px;
  }

  .row-label {
    justify-self: end;
    font-size: var(--sw-text-xs);
    color: var(--sw-text-muted);
  }

  .row-ctl {
    grid-column: 2;
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .row-error {
    grid-column: 2;
    margin-top: -4px;
    font-size: var(--sw-text-xs);
    color: var(--sw-danger);
  }

  .date {
    width: 140px;
    flex: none;
    padding: 7px 10px;
    font-size: 12px;
  }

  .label {
    flex: 1;
    min-width: 0;
    padding: 7px 10px;
    font-size: 12px;
  }

  .rule-actions {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }
</style>
