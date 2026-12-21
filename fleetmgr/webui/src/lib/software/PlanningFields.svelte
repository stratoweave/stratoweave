<script lang="ts">
  import FieldDateTime from '#lib/core/ui/FieldDateTime.svelte';
  import FieldSelect from '#lib/core/ui/FieldSelect.svelte';
  import FieldText from '#lib/core/ui/FieldText.svelte';
  import { scheduleRulesText } from '#lib/maintenance/schedule-form.ts';
  import {
    DEFAULT_CLOSE_MARGIN,
    DEFAULT_MAX_CONCURRENCY,
    DEFAULT_STAGGER,
    DEFAULT_TARGET_CONCURRENCY,
    type Schedule
  } from './model';
  import { failureBudget } from './budget';
  import { devicesText } from './groups';
  import { perHourText, type PaceBy, type PlanningDraft } from './planning-form';
  import PrepareFields from './PrepareFields.svelte';
  import { formatDuration, toLocalInput } from '#lib/core/time.ts';

  interface Props {
    schedules: Schedule[];
    draft: PlanningDraft;
    /** By field: deadline, target-concurrency, max-concurrency,
     * notification-period, failure-budget, close-margin, stagger,
     * prepare-max-bandwidth. */
    errors: Record<string, string>;
    disabled?: boolean;
    /** Mean install time in seconds, from the plan; without it the devices
     * at once are not shown as devices per hour. */
    installSeconds?: number | null;
    /** Whether the members prepare between windows, and the cap of their
     * bandwidth in bits/s, as the plan has them for a campaign that sets
     * neither; null without a plan, or for the one the campaign sets. */
    betweenNow?: boolean | null;
    capNow?: number | null;
    /** How many devices the campaign has, and how many of them have no
     * schedule of their own: with it, the form says what the default
     * schedule and the failure budget do to them. */
    members?: { total: number; unbound: number } | null;
    onchange: (next: PlanningDraft) => void;
  }

  let {
    schedules,
    draft,
    errors,
    disabled = false,
    installSeconds = null,
    betweenNow = null,
    capNow = null,
    members = null,
    onchange
  }: Props = $props();

  const uid = $props.id();

  const PACES: { value: PaceBy; label: string; help: string }[] = [
    { value: 'deadline', label: 'Deadline', help: 'Slowest pace that meets the deadline.' },
    { value: 'concurrency', label: 'At once', help: 'No deadline; this many devices upgrade at the same time.' }
  ];

  // With no default, the window is always open only when no member has a
  // schedule; when some have one, the others get no window.
  let alwaysOpen = $derived(members === null || members.unbound === members.total);

  let scheduleOptions = $derived.by(() => {
    const options = [
      { value: '', label: alwaysOpen ? 'None (always open)' : 'None' },
      ...schedules.map((s) => ({ value: s.name, label: `${s.name} · ${scheduleRulesText(s)}` }))
    ];
    if (draft.defaultSchedule && !schedules.some((s) => s.name === draft.defaultSchedule)) {
      options.push({ value: draft.defaultSchedule, label: `${draft.defaultSchedule} (missing)` });
    }
    return options;
  });

  let scheduleHelp = $derived.by(() => {
    if (!members || members.total === 0) return '';
    if (members.unbound === 0) return 'Not used: each device has a schedule of its own.';
    if (alwaysOpen && !draft.defaultSchedule) return 'No device has a schedule of its own: each can start at any time.';
    return `For the ${devicesText(members.unbound)} without a schedule of ${members.unbound === 1 ? 'its' : 'their'} own.`;
  });
  let scheduleWarning = $derived.by(() => {
    if (!members || alwaysOpen || members.unbound === 0 || draft.defaultSchedule) return '';
    return members.unbound === 1
      ? '1 device has no schedule of its own. Without a default it gets no window.'
      : `${devicesText(members.unbound)} have no schedule of their own. Without a default they get no window.`;
  });

  let budgetHelp = $derived.by(() => {
    if (!members || members.total === 0 || errors['failure-budget']) return '';
    const percent = draft.failureBudget.trim();
    const budget = failureBudget(percent ? Number(percent) : null, members.total, 0);
    if (budget === null) return 'Failures do not stop the campaign.';
    if (budget.allowed === 0) return 'The first failure stops new starts.';
    return `${budget.allowed.toLocaleString()} of ${devicesText(members.total)} may fail; one more stops new starts.`;
  });

  // Close margin and stagger. What is set in them shows while they are
  // folded, and an error in one keeps them open.
  let advanced = $state(false);
  let advancedError = $derived(!!errors['close-margin'] || !!errors['stagger']);
  let advancedOpen = $derived(advanced || advancedError);
  let advancedSet = $derived(
    [
      draft.closeMargin.trim() ? `close margin ${draft.closeMargin.trim()}%` : '',
      draft.stagger.trim() ? `stagger ${draft.stagger.trim()}%` : ''
    ]
      .filter(Boolean)
      .join(', ')
  );

  let minDeadline = toLocalInput(Date.now() / 1000);

  // A field left empty takes the model's default, which its placeholder
  // names as such, so it does not read as a value set.
  function byDefault(value: number | string): string {
    return `${value} (default)`;
  }

  let perHour = $derived(installSeconds ? perHourText(draft, installSeconds) : '');

  let deadlineHint = $derived.by(() => {
    if (!draft.deadline) return '';
    const t = Date.parse(draft.deadline) / 1000;
    if (Number.isNaN(t)) return '';
    const left = t - Date.now() / 1000;
    if (left <= 0) return 'passed';
    return left < 60 ? 'in under a minute' : `in ${formatDuration(left - (left % 60))}`;
  });

  function patch(partial: Partial<PlanningDraft>): void {
    onchange({ ...draft, ...partial });
  }
</script>

<div class="planning">
  <FieldSelect
    label="Default schedule"
    value={draft.defaultSchedule}
    options={scheduleOptions}
    help={scheduleHelp}
    warning={scheduleWarning}
    {disabled}
    onchange={(v) => patch({ defaultSchedule: v })}
  />
  <div class="pace-row">
    <div class="field">
      <span class="field__label" id="{uid}-pace">Pace by</span>
      <div class="pace" role="radiogroup" aria-labelledby="{uid}-pace">
        {#each PACES as pace (pace.value)}
          <label class:active={draft.paceBy === pace.value} class:disabled title={pace.help}>
            <input
              type="radio"
              name="{uid}-pace"
              value={pace.value}
              checked={draft.paceBy === pace.value}
              aria-describedby="{uid}-pace-{pace.value}"
              {disabled}
              onchange={() => patch({ paceBy: pace.value })}
            />
            {pace.label}
          </label>
        {/each}
      </div>
      {#each PACES as pace (pace.value)}
        <span id="{uid}-pace-{pace.value}" class="sr-only">{pace.help}</span>
      {/each}
    </div>
    {#if draft.paceBy === 'deadline'}
      <FieldDateTime
        label="Deadline"
        value={draft.deadline}
        min={minDeadline}
        error={errors['deadline']}
        help={deadlineHint}
        {disabled}
        onchange={(v) => patch({ deadline: v })}
      />
    {:else}
      <FieldText
        label="At once"
        value={draft.targetConcurrency}
        error={errors['target-concurrency']}
        mono={true}
        {disabled}
        placeholder={byDefault(DEFAULT_TARGET_CONCURRENCY)}
        tooltip={perHour}
        onchange={(v) => patch({ targetConcurrency: v })}
      />
    {/if}
    <FieldText
      label="Max at once"
      value={draft.maxConcurrency}
      error={errors['max-concurrency']}
      mono={true}
      {disabled}
      placeholder={byDefault(DEFAULT_MAX_CONCURRENCY)}
      tooltip={`Only when a window or the deadline falls behind.${draft.paceBy === 'deadline' && perHour ? ` ${perHour}` : ''}`}
      onchange={(v) => patch({ maxConcurrency: v })}
    />
  </div>
  <div class="row">
    <FieldText
      label="Notice (days)"
      value={draft.notificationPeriod}
      error={errors['notification-period']}
      mono={true}
      {disabled}
      placeholder={byDefault(0)}
      tooltip="Uses only windows that open this long after the campaign first runs."
      onchange={(v) => patch({ notificationPeriod: v })}
    />
    <div class="slot">
      <FieldText
        label="Failure budget (%)"
        value={draft.failureBudget}
        error={errors['failure-budget']}
        mono={true}
        {disabled}
        placeholder={byDefault('none')}
        help={budgetHelp}
        tooltip="No new starts once more than this share of the members have failed."
        onchange={(v) => patch({ failureBudget: v })}
      />
    </div>
  </div>
  <label class="ahead" class:disabled>
    <input
      type="checkbox"
      checked={draft.allowStaging}
      {disabled}
      onchange={(e) => patch({ allowStaging: e.currentTarget.checked })}
    />
    <span class="ahead-name">Prepare ahead</span>
  </label>
  {#if draft.allowStaging}
    <PrepareFields
      settings={{
        first: draft.prepareFirst,
        between: draft.prepareBetween,
        during: draft.prepareDuring,
        maxBandwidth: draft.prepareMaxBandwidth
      }}
      error={errors['prepare-max-bandwidth']}
      {disabled}
      {betweenNow}
      {capNow}
      onchange={(next) =>
        patch({
          prepareFirst: next.first,
          prepareBetween: next.between,
          prepareDuring: next.during,
          prepareMaxBandwidth: next.maxBandwidth
        })}
    />
  {/if}
  <div class="advanced">
    <button
      class="fold"
      type="button"
      aria-expanded={advancedOpen}
      aria-controls="{uid}-advanced"
      onclick={() => {
        if (!advancedError) advanced = !advanced;
      }}
    >
      Advanced
    </button>
    {#if advancedSet && !advancedOpen}
      <span class="advanced-set">{advancedSet}</span>
    {/if}
  </div>
  <div class="row" id="{uid}-advanced" hidden={!advancedOpen}>
    <FieldText
      label="Close margin (%)"
      value={draft.closeMargin}
      error={errors['close-margin']}
      mono={true}
      {disabled}
      placeholder={byDefault(DEFAULT_CLOSE_MARGIN)}
      help="A device starts only while this much time is left in its window, in percent of a slow upgrade. 150 leaves room for one and a half."
      onchange={(v) => patch({ closeMargin: v })}
    />
    <FieldText
      label="Stagger (%)"
      value={draft.stagger}
      error={errors['stagger']}
      mono={true}
      {disabled}
      placeholder={byDefault(DEFAULT_STAGGER)}
      help="The devices that run at once start one after the other, spread over this share of an upgrade. 0 starts them together."
      onchange={(v) => patch({ stagger: v })}
    />
  </div>
</div>

<style>
  .planning {
    display: grid;
    gap: 12px;
  }

  .row {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 12px;
  }

  .row[hidden] {
    display: none;
  }

  /* A date and time needs more room than the fields beside it. */
  .pace-row {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }

  .pace-row > :global(*) {
    flex: 1 1 160px;
  }

  .pace-row > :global(:nth-child(2)) {
    flex-basis: 214px;
  }

  .advanced {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px 12px;
    margin-top: 4px;
  }

  .advanced .fold {
    font-size: var(--sw-text-sm);
  }

  .advanced-set {
    font-size: var(--sw-text-xs);
    color: var(--sw-text-secondary);
  }

  /* Holds a field for a reference to it, not a box of its own. */
  .slot {
    display: contents;
  }

  .ahead {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 4px;
    cursor: pointer;
  }

  .ahead-name {
    font-size: var(--sw-text-sm);
    font-weight: 500;
    color: var(--sw-text-primary);
  }

  .ahead.disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  /* Two radios drawn as one segmented control, as tall as an input. */
  .pace {
    display: flex;
    gap: 3px;
    padding: 3px;
    background: var(--sw-bg-input);
    border: 1px solid var(--sw-border-control);
    border-radius: var(--sw-radius-md);
  }

  .pace label {
    position: relative;
    flex: 1;
    padding: 5px 10px;
    border: 1px solid transparent;
    border-radius: calc(var(--sw-radius-md) - 2px);
    color: var(--sw-text-secondary);
    font-size: var(--sw-text-sm);
    text-align: center;
    white-space: nowrap;
    cursor: pointer;
  }

  .pace label:hover:not(.active, .disabled) {
    background: var(--sw-bg-hover);
    color: var(--sw-text-primary);
  }

  .pace label.active {
    border-color: var(--sw-accent-glow-strong);
    background: var(--sw-accent-glow);
    color: var(--sw-accent-bright);
  }

  .pace label.disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .pace label:has(input:focus-visible) {
    box-shadow: 0 0 0 2px var(--sw-accent);
  }

  .pace input {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    opacity: 0;
    pointer-events: none;
  }
</style>
