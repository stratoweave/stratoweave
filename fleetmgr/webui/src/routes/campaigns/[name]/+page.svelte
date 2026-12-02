<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { goto } from '$app/navigation';

  import { SOFTWARE, may, setAccessNode } from '#lib/core/access.svelte.ts';
  import { errorText } from '#lib/core/errors.ts';
  import { onLoaded } from '#lib/core/loading.svelte.ts';
  import AccessButton from '#lib/core/ui/AccessButton.svelte';
  import AccessLink from '#lib/core/ui/AccessLink.svelte';
  import ConfirmDialog from '#lib/core/ui/ConfirmDialog.svelte';
  import LoadError from '#lib/core/ui/LoadError.svelte';
  import NavIcon, { type NavIconName } from '#lib/core/ui/NavIcon.svelte';
  import Pager, { paginate } from '#lib/core/ui/Pager.svelte';
  import AdminStatePill from '#lib/software/AdminStatePill.svelte';
  import CampaignGroups from '#lib/software/CampaignGroups.svelte';
  import AlarmsPill from '#lib/software/AlarmsPill.svelte';
  import CampaignProgress from '#lib/software/CampaignProgress.svelte';
  import DeviceStatusTable, { type RowSelection } from '#lib/software/DeviceStatusTable.svelte';
  import PlanningFields from '#lib/software/PlanningFields.svelte';
  import PlanTimeline from '#lib/software/PlanTimeline.svelte';
  import PrepareBar from '#lib/software/PrepareBar.svelte';
  import {
    getListEntryPath,
    restconfDelete,
    restconfGetCachedOrNull,
    restconfPatchJson
  } from '#lib/core/restconf/client.ts';
  import { createPoller } from '#lib/core/polling/poller.ts';
  import { downloadCsv } from '#lib/core/csv.ts';
  import { Announcer, CampaignLive, FAST_MS, type LiveFacts, type LiveView } from '#lib/software/campaign-live.ts';
  import {
    paceText,
    planningChanges,
    planningDraft,
    planningFromDraft,
    planInstallSeconds,
    planningOf,
    saveCampaignPlanning,
    validatePlanningDraft,
    type PlanningDraft
  } from '#lib/software/planning-form.ts';
  import {
    isPrepareAlarm,
    prepareTally,
    prepareViews,
    type PrepareView
  } from '#lib/software/prepare.ts';
  import { formatClock, formatDayClock } from '#lib/core/time.ts';
  import { budgetText, budgetTip, failureBudget } from '#lib/software/budget.ts';
  import { planTimes } from '#lib/software/plan-times.ts';
  import { upgradeCounts, type UpgradeCount } from '#lib/software/campaign-images.ts';
  import type { CatalogImage } from '#lib/software/images.ts';
  import { HELD_KINDS, HELD_KIND_LABEL, heldCounts, heldKind, type HeldKind } from '#lib/software/device-state.ts';
  import { removeMembers, removeText } from '#lib/software/campaign-members.ts';
  import { campaignDeviceHref, campaignHref } from '#lib/software/links.ts';
  import { planToCsv } from '#lib/software/plan-csv.ts';
  import { nameMatcher } from '#lib/software/selection.ts';
  import { alreadyOnTarget, rollbackFailed } from '#lib/software/stages.ts';
  import {
    CAMPAIGN_LIST_ROOT,
    DATA_ROOT,
    FLEET_DEVICE_MODELS,
    KNOWN_STATUSES,
    STATUS_LABEL,
    adminStatePatch,
    deviceStart,
    isFailedStatus,
    isFinalStatus,
    joinState,
    mayTryAgain,
    modeLabel,
    parseFleetDeviceModels,
    tryAgainPatch,
    type CampaignPlan,
    type DeviceStatusRow,
    type KnownStatus,
    type Schedule
  } from '#lib/software/model.ts';
  import type { PageProps } from './$types';

  const PAGE_SIZE = 100;
  const FAILED_LIMIT = 200;

  let { data }: PageProps = $props();

  setAccessNode(SOFTWARE);

  let busy = $state(false);
  let actionError = $state('');
  let confirmAction = $state<'run' | 'plan' | 'delete' | 'try' | 'remove' | null>(null);

  // Polled changes for a screen reader: emptied first, so that the same
  // words said again are read again.
  let announcement = $state('');
  const announcer = new Announcer((text) => {
    announcement = '';
    void tick().then(() => (announcement = text));
  });

  // Each load starts with the failed devices open and the pace and the
  // devices folded.
  let failedOpen = $state(true);
  let devicesOpen = $state(false);
  let paceOpen = $state(false);
  let onTargetOpen = $state(false);
  /** The devices table's filter: '' for all, one status or held kind, the
   * members in no window, or the members whose prepare ahead failed. */
  type RowFilter = '' | `status:${KnownStatus}` | `held:${HeldKind}` | 'unplaced' | 'prepare-failed';
  let filter = $state<RowFilter>('');
  /** The model the devices table shows, null for all; '' is the devices
   * that have not reported one. */
  let modelFilter = $state<string | null>(null);
  let searchText = $state('');
  let page = $state(1);
  // The members picked in the devices table, by name; they stay picked
  // through filter and page changes.
  let selected = $state(new Set<string>());
  // Last row clicked: a shift-click selects the range from it on this page.
  let anchor = '';

  // Schedule and pace: the fields follow the campaign until edited.
  let planningEdit = $state<PlanningDraft | null>(null);
  let planningSaving = $state(false);
  let planningMessage = $state<{ type: 'success' | 'error'; text: string } | null>(null);

  /** Unix seconds, ticking, for the timeline's marker. */
  let now = $state(Date.now() / 1000);

  // The loader's snapshot kept fresh by polling; campaign-live.ts decides
  // what to read and which answers still count.
  let view = $state.raw<LiveView | null>(null);
  const live = new CampaignLive((v) => (view = v));

  // Every load goes through it when its entry is in: open, navigation and
  // Refresh. The error is the one of the load last applied.
  let applied = $state.raw({ seq: 0, loadError: '' });
  onLoaded(
    () => {
      const { name, seq, entry } = data;
      return entry.then((e) => ({ name, seq, ...e }));
    },
    (e) => {
      applied = { seq: e.seq, loadError: e.loadError };
      live.load(e.name, e.seq, e.config, e.state);
    }
  );
  let schedules = $state.raw<Schedule[]>([]);
  let schedulesError = $state('');
  onLoaded(
    () => data.schedules,
    (value) => {
      schedules = value.schedules;
      schedulesError = value.error;
    }
  );
  let catalog = $state.raw<CatalogImage[]>([]);
  onLoaded(
    () => data.catalog,
    (value) => (catalog = value)
  );

  // Another campaign starts over, its form and filters too.
  let shownName: string | null = null;
  $effect.pre(() => {
    if (data.name !== shownName) {
      shownName = data.name;
      announcer.reset();
      announcement = '';
      actionError = '';
      confirmAction = null;
      failedOpen = true;
      devicesOpen = false;
      paceOpen = false;
      onTargetOpen = false;
      filter = '';
      modelFilter = null;
      searchText = '';
      page = 1;
      selected = new Set();
      anchor = '';
      planningEdit = null;
      planningMessage = null;
    }
  });

  onMount(() => {
    const poller = createPoller(() => live.tick(), FAST_MS);
    const clock = setInterval(() => (now = Date.now() / 1000), 1000);
    poller.start();
    return () => {
      poller.stop();
      clearInterval(clock);
      live.dispose();
      announcer.dispose();
    };
  });

  let shown = $derived(view !== null && view.name === data.name ? view : null);
  /** undefined while unknown (the load failed), null when there is no such campaign. */
  let config = $derived(shown?.config);
  let parts = $derived(shown?.state ?? null);
  let campaign = $derived(config ? { ...config, ...joinState(parts, config.devices) } : null);
  let counters = $derived(shown?.counters ?? null);
  // A failed load stops showing once a later read got through.
  let loadError = $derived((shown?.seq ?? 0) > applied.seq ? '' : applied.loadError);
  let rowsByName = $derived(
    new Map<string, DeviceStatusRow>((campaign?.deviceStatus ?? []).map((r) => [r.device, r]))
  );
  let held = $derived(heldCounts(campaign?.deviceStatus ?? []));
  // What the rows split further in the progress line: the counters have
  // failed and held only.
  let rowCounts = $derived({
    rolledBack: (campaign?.deviceStatus ?? []).filter((r) => r.status === 'rolled-back').length,
    down: (held.byKind.get('down') ?? 0) + (held.byKind.get('flotilla-down') ?? 0),
    notAnswered: held.byKind.get('not-answered') ?? 0
  });
  // A member the campaign has freed has no model in its row; the fleet
  // still has it. Read only when such a member is there.
  let fleetModels = $state.raw(new Map<string, string>());
  let needFleetModels = $derived(campaign?.devices.some((n) => !rowsByName.get(n)?.model) ?? false);
  $effect(() => {
    if (!needFleetModels) return;
    let live = true;
    restconfGetCachedOrNull<unknown>(FLEET_DEVICE_MODELS, fetch).then(
      (json) => {
        if (live) fleetModels = parseFleetDeviceModels(json);
      },
      () => {}
    );
    return () => {
      live = false;
    };
  });
  /** A row's hardware model; '' when its device has not reported one. */
  function modelOf(r: DeviceStatusRow): string {
    return r.model || fleetModels.get(r.device) || '';
  }

  // The members by hardware model and the release they upgrade to: the
  // header names the releases, and its tip each model's image.
  let upgrades = $derived(
    campaign
      ? upgradeCounts(
          campaign.devices,
          campaign.images,
          (n) => rowsByName.get(n)?.model || fleetModels.get(n) || '',
          catalog
        )
      : []
  );
  let releases = $derived([...new Set(upgrades.map(releaseOf))]);

  function releaseOf(u: UpgradeCount): string {
    return u.version || u.images[0] || 'no image';
  }

  /** The device table's models, most rows first, each with the releases
   * its members go to. */
  let models = $derived.by(() => {
    const count = new Map<string, number>();
    for (const r of campaign?.deviceStatus ?? []) count.set(modelOf(r), (count.get(modelOf(r)) ?? 0) + 1);
    return [...count]
      .map(([model, n]) => ({
        model,
        count: n,
        to: [...new Set(upgrades.filter((u) => u.model === model).map(releaseOf))]
      }))
      .sort((a, b) => b.count - a.count || a.model.localeCompare(b.model, undefined, { numeric: true }));
  });

  /** A model as the model filter names it: with its releases when the
   * campaign has more than one. */
  function modelLabel(m: { model: string; to: string[] }): string {
    const name = m.model || 'unknown model';
    return releases.length > 1 && m.to.length > 0 ? `${name} → ${m.to.join(', ')}` : name;
  }

  // Members that ran the target already take no cell in the timeline: they
  // have nothing to install, and are listed under the plan instead.
  let onTarget = $derived(
    (campaign?.deviceStatus ?? [])
      .filter(alreadyOnTarget)
      .map((r) => r.device)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  );
  // Their notice can be dismissed; this browser keeps it away per campaign
  // until their count changes. The summary still counts them.
  const ON_TARGET_STORE = 'fleetmgr.plan.on-target-dismissed.';
  let onTargetDismissed = $derived(storedOnTargetDismissed(data.name));

  function storedOnTargetDismissed(name: string): number | null {
    try {
      const n = localStorage.getItem(ON_TARGET_STORE + name);
      return n === null ? null : Number(n);
    } catch {
      return null;
    }
  }

  function dismissOnTarget(): void {
    onTargetDismissed = onTarget.length;
    try {
      localStorage.setItem(ON_TARGET_STORE + data.name, String(onTarget.length));
    } catch {
      // Without storage it stays dismissed while the page is open.
    }
  }

  let timelinePlan = $derived.by((): CampaignPlan | null => {
    const plan = campaign?.plan ?? null;
    if (plan === null || onTarget.length === 0) return plan;
    const skip = new Set(onTarget);
    const windows = plan.windows
      .map((w) => ({ ...w, devices: w.devices.filter((d) => !skip.has(d.name)) }))
      .filter((w) => w.devices.length > 0);
    return { ...plan, windows };
  });

  let budget = $derived(
    counters === null ? null : failureBudget(campaign?.failureBudget ?? null, counters.total, counters.failed)
  );

  /** When the first window the campaign may use opens at the earliest:
   * its notification period after it first ran, or after now before. */
  let noticeFrom = $derived(
    campaign && campaign.notificationPeriod > 0
      ? (campaign.runSince ?? now) + campaign.notificationPeriod * 86400
      : null
  );
  let noticeText = $derived.by(() => {
    if (!campaign || noticeFrom === null) return 'no notice';
    const n = campaign.notificationPeriod;
    const days = n === 1 ? "1 day's" : `${n.toLocaleString()} days'`;
    const from = campaign.runSince === null ? ' from now' : '';
    return `${days} notice${from}: windows from ${formatClock(noticeFrom)} on`;
  });
  // The members that prepare ahead, and where their prepares are.
  let prepare = $derived(
    prepareViews(
      campaign?.plan ?? null,
      campaign?.deviceStatus ?? [],
      new Map((campaign?.devices ?? []).map((d, i) => [d, campaign?.prepareAttempts[i] ?? 0]))
    )
  );
  let prepared = $derived(prepareTally(prepare));

  // The Prepare chip over the plan: off, the plan shows nothing of preparing
  // ahead, neither the bar nor the cells nor its alarms. Kept per browser.
  const PREPARE_STORE = 'fleetmgr.plan.prepare';
  const NO_PREPARE = new Map<string, PrepareView>();
  let showPrepare = $state(storedShowPrepare());
  // The plan's alarms, less the prepare ones while prepare is hidden.
  let planAlarms = $derived(
    campaign?.plan ? (showPrepare ? campaign.plan.alarms : campaign.plan.alarms.filter((a) => !isPrepareAlarm(a))) : []
  );
  let devicesSection: HTMLElement | null = $state(null);

  /** Lists the devices held for a reason in the device table, and goes
   * there: of every model, as the pill counts them. */
  async function showHeld(kind: HeldKind): Promise<void> {
    filter = `held:${kind}`;
    modelFilter = null;
    devicesOpen = true;
    page = 1;
    await tick();
    devicesSection?.querySelector<HTMLElement>('button.fold')?.focus({ preventScroll: true });
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    devicesSection?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
  }

  function storedShowPrepare(): boolean {
    try {
      return localStorage.getItem(PREPARE_STORE) !== 'hidden';
    } catch {
      return true;
    }
  }

  function setShowPrepare(shown: boolean): void {
    showPrepare = shown;
    try {
      if (shown) localStorage.removeItem(PREPARE_STORE);
      else localStorage.setItem(PREPARE_STORE, 'hidden');
    } catch {
      // Without storage the choice lasts while the page is open.
    }
  }

  let savedPlanning = $derived(campaign ? planningOf(campaign) : null);
  let savedDraft = $derived(savedPlanning ? planningDraft(savedPlanning) : null);
  let planningForm = $derived(planningEdit ?? savedDraft);
  let planningErrors = $derived(
    planningForm && savedDraft ? validatePlanningDraft(planningForm, Date.now() / 1000, savedDraft) : {}
  );
  // Compared with what is stored, not with the form as loaded: a campaign
  // with a deadline and a target-concurrency other than 1 opens paced by
  // the deadline and can be saved as is, which sets it to 1.
  let planningDirty = $derived.by(() => {
    if (!planningForm || !savedPlanning || Object.keys(planningErrors).length > 0) return false;
    const { set, remove } = planningChanges(savedPlanning, planningFromDraft(planningForm));
    return Object.keys(set).length > 0 || remove.length > 0;
  });
  let alsoTargetConcurrency = $derived(
    planningForm?.paceBy === 'deadline' && savedPlanning?.deadline != null && savedPlanning.targetConcurrency !== 1
      ? savedPlanning.targetConcurrency
      : null
  );

  /** The releases, the stored pace and limits, and when the campaign first
   * ran, as the header's icons say them; each tip has the whole of it. The
   * failure budget counts the failures, amber near it and red over it. */
  let limits = $derived.by((): { icon: NavIconName; text: string; tip: string; tone?: 'warning' | 'danger' }[] => {
    if (!campaign || !savedPlanning) return [];
    const p = savedPlanning;
    const out: { icon: NavIconName; text: string; tip: string; tone?: 'warning' | 'danger' }[] = [];
    if (upgrades.length > 0) {
      const text =
        releases.length === 1
          ? `To ${releases[0]}`
          : releases.length === 2
            ? `To ${releases.join(' and ')}`
            : `To ${releases.length} releases`;
      const tip = upgrades
        .map((u) => `${u.model || 'unknown model'} → ${u.images.map((i) => i || 'no image').join(', ')}: ${u.count.toLocaleString()}`)
        .join('\n');
      out.push({ icon: 'images', text, tip });
    }
    const pace =
      p.deadline !== null
        ? `Deadline ${formatClock(p.deadline)}`
        : p.maxConcurrency > p.targetConcurrency
          ? `${p.targetConcurrency.toLocaleString()} to ${p.maxConcurrency.toLocaleString()} at once`
          : `${p.targetConcurrency.toLocaleString()} at once`;
    out.push({ icon: 'pace', text: pace, tip: capitalized(paceText(p)) });
    if (p.failureBudget === null) {
      out.push({ icon: 'shield', text: 'No failure budget', tip: 'Failures do not hold the campaign' });
    } else if (budget === null) {
      out.push({ icon: 'shield', text: `Failure budget ${p.failureBudget}%`, tip: `Failure budget ${p.failureBudget}%` });
    } else {
      const tone = budget.over ? 'danger' : budget.near ? 'warning' : undefined;
      out.push({ icon: 'shield', text: budgetText(budget), tip: budgetTip(budget), tone });
    }
    if (campaign.notificationPeriod > 0) {
      const n = campaign.notificationPeriod;
      out.push({ icon: 'hourglass', text: `${n.toLocaleString()} day${n === 1 ? '' : 's'} notice`, tip: capitalized(noticeText) });
    }
    if (campaign.runSince !== null) {
      out.push({
        icon: 'play',
        text: `Since ${formatClock(campaign.runSince, now)}`,
        tip: `First ran ${formatClock(campaign.runSince, 0)}`
      });
    }
    return out;
  });

  /** When the next window opens: the day and clock within a week, else the
   * date. */
  function opensText(t: number): string {
    return t - now < 6 * 86400 ? formatDayClock(t, now) : formatClock(t, now);
  }

  function capitalized(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function devicesText(n: number): string {
    return n === 1 ? '1 device' : `${n.toLocaleString()} devices`;
  }

  async function savePlanning(): Promise<void> {
    if (!planningForm || !savedPlanning) return;
    try {
      planningSaving = true;
      planningMessage = null;
      await saveCampaignPlanning(data.name, savedPlanning, planningFromDraft(planningForm));
      live.wrote();
      await live.reload();
      planningEdit = null;
      planningMessage = { type: 'success', text: 'Saved.' };
    } catch (saveError) {
      planningMessage = {
        type: 'error',
        text: errorText(saveError, 'Failed to save.')
      };
    } finally {
      planningSaving = false;
    }
  }

  // A failed rollback first: its device needs an operator.
  let failedRows = $derived(
    (campaign?.deviceStatus ?? [])
      .filter((r) => isFailedStatus(r.status))
      .sort((a, b) => Number(rollbackFailed(b)) - Number(rollbackFailed(a)))
  );
  // The failed members that may be tried again, with their attempts. The
  // rows can still list devices that left the campaign.
  let retryable = $derived.by(() => {
    const attempts = new Map((campaign?.devices ?? []).map((d, i) => [d, campaign?.attempts[i] ?? 0]));
    return failedRows.flatMap((r) => {
      const attempt = attempts.get(r.device);
      return attempt !== undefined && mayTryAgain(r, attempt) ? [{ name: r.device, attempt }] : [];
    });
  });

  let statusCounts = $derived.by(() => {
    const counts = new Map<KnownStatus, number>();
    for (const row of campaign?.deviceStatus ?? []) {
      counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
    }
    return counts;
  });

  let unplacedSet = $derived(new Set(campaign?.plan?.unplaced ?? []));
  // Each member's start and finish, for the When column.
  let times = $derived(planTimes(campaign?.plan ?? null));
  /** When the campaign was complete and freed its members; null while it
   * is not. A new member or a new attempt makes it incomplete again. */
  let completed = $derived(counters?.completed ?? null);

  function passes(r: DeviceStatusRow, f: RowFilter): boolean {
    if (f === '') return true;
    if (f === 'unplaced') return unplacedSet.has(r.device);
    if (f === 'prepare-failed') return prepare.get(r.device)?.state === 'failed';
    if (f.startsWith('status:')) return `status:${r.status}` === f;
    return r.held !== null && `held:${heldKind(r.held)}` === f;
  }

  let modelRows = $derived(
    modelFilter === null
      ? (campaign?.deviceStatus ?? [])
      : (campaign?.deviceStatus ?? []).filter((r) => modelOf(r) === modelFilter)
  );
  /** Each filter chip's count, within the model picked. Which chips show
   * goes by the whole campaign, so they stay put when the model changes. */
  let chipCounts = $derived.by(() => {
    const counts = new Map<RowFilter, number>();
    const add = (f: RowFilter) => counts.set(f, (counts.get(f) ?? 0) + 1);
    for (const r of modelRows) {
      add(`status:${r.status}`);
      if (r.held !== null) add(`held:${heldKind(r.held)}`);
      if (unplacedSet.has(r.device)) add('unplaced');
      if (prepare.get(r.device)?.state === 'failed') add('prepare-failed');
    }
    return counts;
  });

  let filteredRows = $derived.by(() => {
    const matchName = nameMatcher(searchText.trim());
    return modelRows.filter((r) => passes(r, filter) && matchName(r.device));
  });
  let paged = $derived(paginate(filteredRows, page, PAGE_SIZE));

  // Only a member can be removed: the rows can still list devices that
  // left the campaign.
  let memberSet = $derived(new Set(campaign?.devices ?? []));
  let chosen = $derived((campaign?.devices ?? []).filter((d) => selected.has(d)));
  let shownMembers = $derived(filteredRows.filter((r) => memberSet.has(r.device)).map((r) => r.device));
  let chosenShown = $derived(shownMembers.filter((d) => selected.has(d)).length);

  function toggleRow(device: string, shift: boolean): void {
    const on = !selected.has(device);
    const next = new Set(selected);
    const rows = paged.rows.filter((r) => memberSet.has(r.device));
    const from = shift && anchor ? rows.findIndex((r) => r.device === anchor) : -1;
    const to = rows.findIndex((r) => r.device === device);
    const range = from >= 0 && to >= 0 ? rows.slice(Math.min(from, to), Math.max(from, to) + 1) : [{ device }];
    for (const r of range) {
      if (on) next.add(r.device);
      else next.delete(r.device);
    }
    anchor = device;
    selected = next;
  }

  function togglePage(): void {
    const rows = paged.rows.filter((r) => memberSet.has(r.device));
    const all = rows.every((r) => selected.has(r.device));
    const next = new Set(selected);
    for (const r of rows) {
      if (all) next.delete(r.device);
      else next.add(r.device);
    }
    selected = next;
  }

  function clearSelection(): void {
    selected = new Set();
    anchor = '';
  }

  let rowSelection = $derived<RowSelection>({
    selected,
    can: (device) => memberSet.has(device),
    toggle: toggleRow,
    togglePage,
    disabled: busy
  });

  // The pill by the name says whether it runs, is over its failure budget,
  // is planned, is paused or was complete; this line says what goes on.
  let summary = $derived.by(() => {
    const c = campaign;
    if (!c) return '';
    if (c.adminState === 'plan') {
      const plan = c.plan;
      if (plan !== null && (plan.windows.length > 0 || plan.unplaced.length > 0 || plan.done.length > 0)) {
        const placed = c.devices.length - plan.unplaced.length - plan.done.length;
        const windows = `${plan.windows.length} window${plan.windows.length === 1 ? '' : 's'}`;
        const missing = plan.unplaced.length > 0 ? `, ${plan.unplaced.length.toLocaleString()} in no window` : '';
        const done = plan.done.length > 0 ? `, ${plan.done.length.toLocaleString()} already done` : '';
        return `${placed.toLocaleString()} of ${c.devices.length.toLocaleString()} placed in ${windows}${missing}${done}.`;
      }
      return '';
    }
    if (counters === null) return 'No state reported yet.';
    // The progress bar counts the members that install.
    if (counters.inProgress > 0) return '';
    if (counters.total > 0 && counters.remainder === 0) {
      const upgraded = counters.succeeded - counters.upToDate;
      const already = counters.upToDate > 0 ? `, ${counters.upToDate.toLocaleString()} already up to date` : '';
      return `No work outstanding: ${upgraded.toLocaleString()} upgraded${already}, ${counters.failed.toLocaleString()} failed.`;
    }
    const windows = c.plan?.windows ?? [];
    if (windows.some((w) => now >= w.start && (w.end === null || now < w.end))) return '';
    const next = windows.find((w) => w.start > now);
    return next ? `Next window opens ${opensText(next.start)}.` : '';
  });

  const CONFIRMS = {
    run: {
      title: 'Run campaign',
      confirmLabel: 'Run',
      confirmClass: 'btn-primary'
    },
    plan: {
      title: 'Pause campaign',
      confirmLabel: 'Pause',
      confirmClass: 'btn-primary'
    },
    delete: {
      title: 'Delete campaign',
      confirmLabel: 'Delete',
      confirmClass: 'btn-danger'
    },
    try: {
      title: 'Try again',
      confirmLabel: 'Try again',
      confirmClass: 'btn-primary'
    },
    remove: {
      title: 'Remove from campaign',
      confirmLabel: 'Remove',
      confirmClass: 'btn-danger'
    }
  } as const;

  /** When Run starts the first upgrade, for its dialog: the earliest
   * planned start of a member still to upgrade; null when none is left. */
  let firstStart = $derived.by(() => {
    if (confirmAction !== 'run') return null;
    let first: number | null = null;
    for (const w of timelinePlan?.windows ?? []) {
      if (w.end !== null && w.end <= now) continue;
      for (const d of w.devices) {
        if (isFinalStatus(rowsByName.get(d.name)?.status ?? 'unknown')) continue;
        const t = deviceStart(d);
        if (first === null || t < first) first = t;
      }
    }
    return first;
  });

  let confirmMessage = $derived.by(() => {
    const c = campaign;
    if (!c || !confirmAction) return '';
    if (confirmAction === 'run') {
      if (firstStart === null) return 'Run the campaign? No device in a window needs an upgrade.';
      if (firstStart <= now) return 'Run the campaign? The first upgrade starts now.';
      return `Run the campaign? The first upgrade starts ${opensText(firstStart)}.`;
    }
    if (confirmAction === 'plan')
      return 'Pause the campaign? Devices upgrading now stop before their install and go on when it runs again. Devices past their install finish.';
    if (confirmAction === 'try') {
      const which = retryable.length === 1 ? retryable[0].name : `the ${retryable.length.toLocaleString()} failed devices`;
      return `Try ${which} again? The campaign takes each as a new member: it reads its release again and upgrades it in a window.`;
    }
    if (confirmAction === 'remove') {
      const upgrading = chosen.filter((d) => rowsByName.get(d)?.status === 'in-progress').length;
      return removeText(c.name, chosen, upgrading);
    }
    return `Delete campaign ${c.name}? Its targets are withdrawn from the devices.`;
  });

  // What the announcer compares between polls.
  let facts = $derived.by((): LiveFacts | null => {
    if (!campaign || counters === null) return null;
    return {
      mode: modeLabel(campaign.adminState, campaign.runSince, completed),
      failed: counters.failed,
      overBudget: budget?.over ?? false,
      idle: campaign.adminState === 'run' && counters.total > 0 && counters.inProgress === 0 && counters.remainder === 0,
      idleText: summary
    };
  });
  $effect(() => {
    if (facts !== null) announcer.update(facts);
  });

  /** Download when each device is upgraded, as the plan shows it now. */
  function exportPlan(): void {
    if (campaign) downloadCsv(`${campaign.name}-plan.csv`, planToCsv(campaign));
  }

  async function handleConfirm(): Promise<void> {
    const action = confirmAction;
    confirmAction = null;
    if (!action) return;
    try {
      busy = true;
      actionError = '';
      if (action === 'delete') {
        await restconfDelete(getListEntryPath(CAMPAIGN_LIST_ROOT, data.name));
        live.dispose();
        // Not a preload made before the delete.
        await goto('/campaigns', { refreshAll: true });
        return;
      }
      if (action === 'remove') {
        await removeMembers(data.name, chosen);
        clearSelection();
      } else {
        await restconfPatchJson(
          DATA_ROOT,
          action === 'try' ? tryAgainPatch(data.name, retryable) : adminStatePatch(data.name, action)
        );
      }
      // Reads still in flight may predate the change; the reload shows it.
      live.wrote();
      await live.reload();
    } catch (error) {
      actionError = errorText(error, 'The action failed.');
    } finally {
      busy = false;
    }
  }

  /** What the page says when fleetmgr stops answering its reads. */
  function silentText(answeredAt: number | null): string {
    if (answeredAt === null) return 'No answer from fleetmgr. The page keeps asking.';
    return `No answer from fleetmgr since ${formatClock(answeredAt / 1000)}: the page shows what it last said, and keeps asking.`;
  }
</script>

<!-- In place before any message, so that a screen reader reads each one. -->
<div role="alert">
  {#if actionError}
    <div class="error-state status">{actionError}</div>
  {/if}
</div>
<div class="sr-only" role="status">{announcement}</div>
<div role="status">
  {#if view?.silent}
    <p class="silent">{silentText(view.answeredAt)}</p>
  {/if}
</div>

{#if shown === null}
  <div class="page-header">
    <div>
      <h1>{data.name}</h1>
      <p class="summary">Loading…</p>
    </div>
  </div>
  <section class="card" aria-busy="true">
    <div class="placeholder-plan">Loading the campaign…</div>
  </section>
{:else if campaign === null}
  {#if config === null}
    <section class="card">
      <div class="empty-state">No campaign named {data.name}.</div>
    </section>
  {:else}
    <div class="page-header">
      <div>
        <h1>{data.name}</h1>
      </div>
    </div>
    <LoadError message={loadError || 'Failed to load the campaign.'} />
  {/if}
{:else}
  <!-- A refresh that failed: what shows is from the read before. -->
  {#if loadError}
    <LoadError message={loadError} />
  {/if}
  <div class="page-header">
    <div>
      <div class="title">
        <h1>{campaign.name}</h1>
        <AdminStatePill state={campaign.adminState} runSince={campaign.runSince} {completed} {budget} {now} />
        <AlarmsPill alarms={planAlarms} {held} onheld={showHeld} />
      </div>
      {#if summary}
        <p class="summary">{summary}</p>
      {/if}
      {#if limits.length > 0}
        <ul class="limits">
          {#each limits as l (l.icon)}
            <li class={l.tone} title={l.tip}><NavIcon name={l.icon} size={14} />{l.text}</li>
          {/each}
        </ul>
      {/if}
    </div>
    <div class="page-actions">
      <AccessButton
        op="delete"
        class="btn btn-secondary btn-danger-ghost"
        disabled={busy}
        onclick={() => (confirmAction = 'delete')}
      >
        Delete
      </AccessButton>
      <AccessLink class="btn btn-secondary" href={`${campaignHref(campaign.name)}/add`} route="/campaigns/[name]/add">Add devices</AccessLink>
      {#if campaign.adminState === 'plan'}
        <AccessButton
          op="update"
          class="btn btn-primary"
          disabled={busy}
          onclick={() => (confirmAction = 'run')}
        >
          Run
        </AccessButton>
      {:else if completed === null}
        <!-- A complete campaign writes nothing more to its devices. -->
        <AccessButton
          op="update"
          class="btn btn-secondary"
          disabled={busy}
          onclick={() => (confirmAction = 'plan')}
        >
          Pause
        </AccessButton>
      {/if}
    </div>
  </div>

  {#if counters !== null}
    <section class="progress-line" aria-label="Progress">
      <CampaignProgress {counters} rows={rowCounts} />
    </section>
  {:else if campaign.devices.length > 0}
    <!-- Holds the space until the first state report, so the page does not
         jump when it arrives. -->
    <section class="progress-line" aria-label="Progress" aria-busy="true">
      <div class="placeholder-bar"></div>
      <p class="rate">Waiting for the first status report…</p>
    </section>
  {/if}

  {#if campaign.plan !== null && (campaign.plan.windows.length > 0 || campaign.plan.unplaced.length > 0 || campaign.plan.done.length > 0)}
    {@const plan = campaign.plan}
    <section class="card">
      <div class="grids-head">
        <h2 class="panel-title">Plan</h2>
        <span class="head-end">
          <span class="hint">Local time</span>
          <button
            class="btn btn-secondary btn-sm"
            type="button"
            title="When each device is upgraded"
            onclick={exportPlan}
          >
            Export CSV
          </button>
        </span>
      </div>
      {#if onTarget.length > 0 && onTarget.length !== onTargetDismissed}
        <div class="on-target">
          <div class="on-target-head">
            <button
              class="fold names-fold"
              type="button"
              aria-expanded={onTargetOpen}
              onclick={() => (onTargetOpen = !onTargetOpen)}
            >
              {onTarget.length === 1 ? '1 device already runs' : `${onTarget.length.toLocaleString()} devices already run`}
              the target: no upgrade
            </button>
            <button class="dismiss" type="button" aria-label="Dismiss" title="Dismiss" onclick={dismissOnTarget}>×</button>
          </div>
          {#if onTargetOpen}
            <ul class="names">
              {#each onTarget as name (name)}
                <li><a class="mono" href={campaignDeviceHref(data.name, name)}>{name}</a></li>
              {/each}
            </ul>
          {/if}
        </div>
      {/if}
      {#if timelinePlan !== null && timelinePlan.windows.length > 0}
        {#if showPrepare}
          <PrepareBar {prepare} {now} />
        {/if}
        <PlanTimeline
          plan={timelinePlan}
          rows={rowsByName}
          prepare={showPrepare ? prepare : NO_PREPARE}
          {now}
          fitPlan={campaign.adminState === 'plan'}
          zoomKey={campaign.name}
          ondevice={(name) => goto(campaignDeviceHref(data.name, name))}
        >
          {#snippet controls()}
            {#if prepare.size > 0}
              <button
                class="chip"
                class:active={showPrepare}
                type="button"
                aria-pressed={showPrepare}
                onclick={() => setShowPrepare(!showPrepare)}
              >
                Prepare
              </button>
            {/if}
          {/snippet}
        </PlanTimeline>
      {/if}
    </section>
  {/if}

  {#if campaign.plan === null && campaign.devices.length > 0}
    <section class="card" aria-busy="true">
      <div class="grids-head">
        <h2 class="panel-title">Plan</h2>
        <span class="hint">Local time</span>
      </div>
      <div class="placeholder-plan">Planning…</div>
    </section>
  {/if}

  {#if failedRows.length > 0}
    <section class="card failed-card">
      <div class="failed-head">
        <h2 class="fold-heading">
          <button class="fold" type="button" aria-expanded={failedOpen} onclick={() => (failedOpen = !failedOpen)}>
            Failed or rolled back ({failedRows.length})
          </button>
        </h2>
        {#if retryable.length > 0}
          <AccessButton
            op="update"
            class="btn btn-secondary btn-sm"
            disabled={busy}
            title={retryable.length === 1
              ? `Try ${retryable[0].name} again`
              : `Try the ${retryable.length.toLocaleString()} failed devices again`}
            onclick={() => (confirmAction = 'try')}
          >
            Try again
          </AccessButton>
        {/if}
      </div>
      {#if failedOpen}
        <div class="failed-body">
          <DeviceStatusTable campaign={data.name} rows={failedRows.slice(0, FAILED_LIMIT)} {times} {now} />
          {#if failedRows.length > FAILED_LIMIT}
            <p class="rate">showing {FAILED_LIMIT} of {failedRows.length}</p>
          {/if}
        </div>
      {/if}
    </section>
  {/if}

  {#if planningForm}
    <section class="card">
      <h2 class="fold-heading">
        <button class="fold" type="button" aria-expanded={paceOpen} onclick={() => (paceOpen = !paceOpen)}>
          Schedule, pace and limits
        </button>
        {#if !paceOpen && planningDirty}
          <span class="hint">Unsaved changes</span>
        {/if}
      </h2>
      {#if paceOpen && schedulesError}
        <!-- The schedule field offers the schedules: without them it would
             call the campaign's one missing. -->
        <div class="pace-body">
          <LoadError message={schedulesError} />
        </div>
      {:else if paceOpen}
        <div class="pace-body">
          <PlanningFields
            {schedules}
            draft={planningForm}
            errors={planningErrors}
            disabled={planningSaving || !may(SOFTWARE, 'update')}
            installSeconds={planInstallSeconds(campaign.plan)}
            betweenNow={campaign.prepareBetween === null ? (campaign.plan?.prepareBetween ?? null) : null}
            capNow={campaign.prepareMaxBandwidth === null ? (campaign.plan?.prepareMaxBandwidth ?? null) : null}
            onchange={(next) => {
              planningEdit = next;
              planningMessage = null;
            }}
          />
          <div class="planning-actions">
            <span role="status">
              {#if planningMessage?.type === 'success'}
                <span class="save-ok">{planningMessage.text}</span>
              {/if}
            </span>
            <span role="alert">
              {#if planningMessage?.type === 'error'}
                <span class="save-error">{planningMessage.text}</span>
              {/if}
            </span>
            {#if !planningMessage && alsoTargetConcurrency !== null}
              <span class="save-ok">{alsoTargetConcurrency} at once also applies; saving sets it to 1.</span>
            {/if}
            <button
              class="btn btn-secondary"
              type="button"
              disabled={planningSaving || planningEdit === null}
              onclick={() => {
                planningEdit = null;
                planningMessage = null;
              }}
            >
              Reset
            </button>
            <AccessButton
              op="update"
              class="btn btn-primary"
              disabled={planningSaving || !planningDirty}
              onclick={savePlanning}
            >
              {planningSaving ? 'Saving…' : 'Save'}
            </AccessButton>
          </div>
        </div>
      {/if}
    </section>
  {/if}

  {#key data.name}
    <CampaignGroups
      campaign={data.name}
      members={campaign.devices}
      rows={campaign.deviceStatus}
      plan={campaign.plan}
      version={data.seq}
    />
  {/key}

  <section class="card" bind:this={devicesSection}>
    <h2 class="fold-heading">
      <button class="fold" type="button" aria-expanded={devicesOpen} onclick={() => (devicesOpen = !devicesOpen)}>
        Devices ({campaign.deviceStatus.length.toLocaleString()})
      </button>
    </h2>
    {#if devicesOpen}
      {#if campaign.deviceStatus.length === 0}
        <div class="empty-state">The campaign has no member devices.</div>
      {:else}
        <div class="filter-row">
          <button
            class="chip"
            class:active={filter === ''}
            type="button"
            aria-pressed={filter === ''}
            onclick={() => {
              filter = '';
              page = 1;
            }}
          >
            all {modelRows.length}
          </button>
          {#each KNOWN_STATUSES as status (status)}
            {#if statusCounts.get(status)}
              <button
                class="chip"
                class:active={filter === `status:${status}`}
                class:none={!chipCounts.get(`status:${status}`)}
                type="button"
                aria-pressed={filter === `status:${status}`}
                onclick={() => {
                  filter = `status:${status}`;
                  page = 1;
                }}
              >
                {STATUS_LABEL[status]} {chipCounts.get(`status:${status}`) ?? 0}
              </button>
            {/if}
          {/each}
          {#if campaign.plan !== null && campaign.plan.unplaced.length > 0}
            <button
              class="chip"
              class:active={filter === 'unplaced'}
              class:none={!chipCounts.get('unplaced')}
              type="button"
              aria-pressed={filter === 'unplaced'}
              onclick={() => {
                filter = 'unplaced';
                page = 1;
              }}
            >
              in no window {chipCounts.get('unplaced') ?? 0}
            </button>
          {/if}
          {#if held.byKind.size > 0}
            <span class="chip-sep" aria-hidden="true"></span>
            {#each HELD_KINDS as kind (kind)}
              {#if held.byKind.get(kind)}
                <button
                  class="chip held-chip"
                  class:active={filter === `held:${kind}`}
                  class:none={!chipCounts.get(`held:${kind}`)}
                  type="button"
                  aria-pressed={filter === `held:${kind}`}
                  onclick={() => {
                    filter = `held:${kind}`;
                    page = 1;
                  }}
                >
                  held: {HELD_KIND_LABEL[kind]} {chipCounts.get(`held:${kind}`) ?? 0}
                </button>
              {/if}
            {/each}
          {/if}
          {#if prepared.failed > 0}
            <button
              class="chip"
              class:active={filter === 'prepare-failed'}
              class:none={!chipCounts.get('prepare-failed')}
              type="button"
              aria-pressed={filter === 'prepare-failed'}
              onclick={() => {
                filter = 'prepare-failed';
                page = 1;
              }}
            >
              prepare failed {chipCounts.get('prepare-failed') ?? 0}
            </button>
          {/if}
          {#if models.length > 1 || modelFilter !== null}
            <select
              class="select compact model-select"
              aria-label="Model"
              bind:value={modelFilter}
              onchange={() => (page = 1)}
            >
              <option value={null}>All models</option>
              {#each models as m (m.model)}
                <option value={m.model}>{modelLabel(m)} · {m.count.toLocaleString()}</option>
              {/each}
            </select>
          {/if}
          <input
            class="input compact mono search"
            type="text"
            aria-label="Find device"
            placeholder="Find device"
            title="Matches part of a name, or a glob with * and ?"
            bind:value={searchText}
            oninput={() => (page = 1)}
          />
        </div>
        <DeviceStatusTable
          campaign={data.name}
          rows={paged.rows}
          select={rowSelection}
          prepare={prepare.size > 0 ? prepare : null}
          {now}
          {times}
        />
        <Pager page={paged.page} pageCount={paged.pageCount} onchange={(p) => (page = p)} />
        {#if chosen.length > 0}
          <div class="selection-bar">
            <span class="tn"><strong>{chosen.length.toLocaleString()}</strong> selected</span>
            {#if chosen.length > chosenShown}
              <span class="dim tn">{(chosen.length - chosenShown).toLocaleString()} hidden by the filter</span>
            {/if}
            {#if chosenShown < shownMembers.length}
              <button
                class="link-button tn"
                type="button"
                disabled={busy}
                onclick={() => (selected = new Set([...selected, ...shownMembers]))}
              >
                Select all {shownMembers.length.toLocaleString()}{shownMembers.length < memberSet.size ? ' matching' : ''}
              </button>
            {/if}
            <button class="link-button" type="button" disabled={busy} onclick={clearSelection}>Clear</button>
            <span class="spacer"></span>
            <AccessButton
              op="delete"
              class="btn btn-secondary btn-danger-ghost btn-sm"
              disabled={busy}
              onclick={() => (confirmAction = 'remove')}
            >
              Remove from campaign
            </AccessButton>
          </div>
        {/if}
      {/if}
    {/if}
  </section>

{/if}

<ConfirmDialog
  open={confirmAction !== null}
  title={confirmAction ? CONFIRMS[confirmAction].title : ''}
  message={confirmMessage}
  confirmLabel={confirmAction ? CONFIRMS[confirmAction].confirmLabel : ''}
  confirmClass={confirmAction ? CONFIRMS[confirmAction].confirmClass : 'btn-primary'}
  oncancel={() => (confirmAction = null)}
  onconfirm={handleConfirm}
/>

<style>
  .title {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 12px;
  }

  .summary {
    margin: 4px 0 0;
    color: var(--sw-text-secondary);
    font-size: var(--sw-text-md);
  }

  .limits {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin: 8px 0 0;
    padding: 0;
    list-style: none;
    font-size: var(--sw-text-xs);
    color: var(--sw-text-secondary);
  }

  .limits li {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .limits :global(svg) {
    color: var(--sw-text-muted);
  }

  .limits .warning,
  .limits .warning :global(svg) {
    color: var(--sw-warning);
  }

  .limits .danger,
  .limits .danger :global(svg) {
    color: var(--sw-danger-text);
  }

  /* One bar and one line of counts between the header and the plan. */
  .progress-line {
    margin: 0 0 16px;
  }

  /* Members that need no upgrade: nothing is wrong. */
  .on-target {
    margin: 0 0 12px;
    padding: 8px 14px;
    border-radius: var(--sw-radius-md);
    border: 1px solid rgb(var(--sw-success-rgb) / 0.25);
    background: var(--sw-success-dim);
    color: var(--sw-success);
    font-size: var(--sw-text-sm);
  }

  .chip-sep {
    width: 1px;
    align-self: stretch;
    background: var(--sw-border-default);
  }

  /* Same height as CampaignProgress's bar. */
  .placeholder-bar {
    height: 7px;
    border-radius: var(--sw-radius-xs);
    background: var(--sw-bg-deep);
  }

  .placeholder-plan {
    display: grid;
    place-items: center;
    min-height: 240px;
    border: 1px dashed var(--sw-border-subtle);
    border-radius: var(--sw-radius-md);
    font-size: var(--sw-text-sm);
    color: var(--sw-text-muted);
  }

  .failed-card {
    border-color: rgb(var(--sw-danger-rgb) / 0.35);
  }

  .failed-card .fold {
    color: var(--sw-danger-text);
  }

  .failed-card .fold:hover {
    color: var(--sw-accent-bright);
  }

  .failed-body {
    margin-top: 12px;
  }

  .failed-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .fold-heading {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin: 0;
    font-size: inherit;
  }

  .pace-body {
    margin-top: 16px;
  }

  .pace-body > :global(.load-error) {
    margin-bottom: 0;
  }

  .planning-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 8px;
  }

  .save-ok {
    font-size: var(--sw-text-xs);
    color: var(--sw-text-secondary);
  }

  .save-error {
    font-size: var(--sw-text-xs);
    color: var(--sw-danger-text);
  }

  .rate {
    margin: 10px 0 0;
    font-size: var(--sw-text-xs);
    color: var(--sw-text-muted);
  }

  .grids-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
  }

  .grids-head .panel-title {
    margin: 0;
  }

  .head-end {
    display: flex;
    align-items: baseline;
    gap: 12px;
  }

  .hint {
    font-size: var(--sw-text-xs);
    font-weight: 400;
    color: var(--sw-text-muted);
  }

  .on-target-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .dismiss {
    flex: none;
    padding: 2px 7px;
    background: none;
    border: none;
    border-radius: var(--sw-radius-sm);
    color: inherit;
    font: inherit;
    font-size: var(--sw-text-lg);
    line-height: 1;
    cursor: pointer;
  }

  .dismiss:hover {
    background: rgb(var(--sw-success-rgb) / 0.15);
  }

  .names-fold {
    min-height: 0;
    color: inherit;
    font-size: inherit;
    font-weight: inherit;
    text-align: left;
  }

  .names-fold:hover {
    color: inherit;
    text-decoration: underline;
  }

  .names {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 14px;
    max-height: 240px;
    overflow-y: auto;
    margin: 8px 0 2px;
    padding: 0;
    list-style: none;
  }

  /* Targets 24 px tall at least, 8 px apart, so a name is easy to hit. */
  .names a {
    display: inline-flex;
    align-items: center;
    min-height: 24px;
    color: var(--sw-text-secondary);
    font-size: var(--sw-text-xs);
    text-decoration: none;
  }

  .names a:hover {
    color: var(--sw-accent-bright);
    text-decoration: underline;
  }

  .filter-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin: 12px 0;
  }

  .search {
    width: auto;
    margin-left: auto;
  }

  /* A chip with none of the model picked stays in its place, faint. */
  .chip.none:not(.active) {
    color: var(--sw-text-muted);
    border-color: var(--sw-border-subtle);
    background: transparent;
  }

  /* The model and the search go to the end of the chips, together. */
  .model-select {
    width: auto;
    margin-left: auto;
  }

  .model-select + .search {
    margin-left: 0;
  }

  /* Sticks to the bottom of the view while a long page scrolls, above the
     stage chains of the rows under it. */
  .selection-bar {
    position: sticky;
    bottom: 0;
    z-index: 1;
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

  .dim {
    color: var(--sw-text-muted);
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

  .link-button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  @media (max-width: 720px) {
    .search {
      width: 100%;
      margin-left: 0;
    }
  }

  /* fleetmgr stopped answering: what is shown may be out of date. */
  .silent {
    margin: 0 0 var(--sw-space-3);
    padding: 10px 14px;
    border: 1px solid rgb(var(--sw-warning-rgb) / 0.35);
    border-radius: var(--sw-radius-md);
    background: var(--sw-warning-dim);
    color: var(--sw-text-primary);
    font-size: var(--sw-text-sm);
  }
</style>
