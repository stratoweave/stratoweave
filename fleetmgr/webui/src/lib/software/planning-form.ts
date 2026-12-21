// A campaign's schedule, pace and limits: the default schedule, the
// deadline, how many devices upgrade at the same time, whether they
// prepare ahead, when and at what bandwidth, the days of notice its
// members get before their window, its failure budget, its close margin
// and its stagger, as the campaign page edits them.
//
// The pace comes from a deadline or from a number of devices at once, not
// both. The model takes both, with target-concurrency as a floor under the
// deadline's pace and a default of 10, so pacing by the deadline sends
// target-concurrency 1, the slowest pace, and pacing by concurrency sends
// no deadline. The controller then goes above one device at once only as
// far as the deadline needs, up to max-concurrency.

import { restconfPatchJson, rewriteListEntry } from '#lib/core/restconf/client.ts';
import {
  CAMPAIGN_LIST_ROOT,
  DATA_ROOT,
  DEFAULT_CLOSE_MARGIN,
  DEFAULT_MAX_CONCURRENCY,
  DEFAULT_STAGGER,
  DEFAULT_TARGET_CONCURRENCY,
  type CampaignConfig,
  type CampaignJson,
  type CampaignPlan
} from './model';
import { formatClock, formatDuration, toLocalInput } from '#lib/core/time.ts';

export type PaceBy = 'deadline' | 'concurrency';

/** Prepare between windows: as the plan decides, or set on or off. */
export type BetweenWindows = 'auto' | 'on' | 'off';

export interface PlanningDraft {
  /** Schedule name; '' for none. */
  defaultSchedule: string;
  paceBy: PaceBy;
  /** `datetime-local` text on the viewer's clock; '' for none. */
  deadline: string;
  /** Devices at once as typed; '' for the model default. */
  targetConcurrency: string;
  maxConcurrency: string;
  /** Days as typed; '' for none. */
  notificationPeriod: string;
  /** Percent as typed; '' for no budget. */
  failureBudget: string;
  /** Percents as typed; '' for the model default. */
  closeMargin: string;
  stagger: string;
  allowStaging: boolean;
  prepareFirst: boolean;
  prepareBetween: BetweenWindows;
  prepareDuring: boolean;
  /** Mbit/s as typed; '' for the image list's. */
  prepareMaxBandwidth: string;
}

export interface Planning {
  defaultSchedule: string;
  /** Seconds since the Unix epoch. */
  deadline: number | null;
  targetConcurrency: number;
  maxConcurrency: number;
  /** Days; 0 for none. */
  notificationPeriod: number;
  /** Percent; null for no budget. */
  failureBudget: number | null;
  /** Percents. */
  closeMargin: number;
  stagger: number;
  /** Members copy their image before their window. */
  allowStaging: boolean;
  /** When they may: before the first window, between windows (null: as
   * the plan decides) and during windows. */
  prepareFirst: boolean;
  prepareBetween: boolean | null;
  prepareDuring: boolean;
  /** Bits/s; null for the image list's. */
  prepareMaxBandwidth: number | null;
}

/** The model's defaults, which a new campaign starts with. */
export const DEFAULT_PLANNING: Planning = {
  defaultSchedule: '',
  deadline: null,
  targetConcurrency: DEFAULT_TARGET_CONCURRENCY,
  maxConcurrency: DEFAULT_MAX_CONCURRENCY,
  notificationPeriod: 0,
  failureBudget: null,
  closeMargin: DEFAULT_CLOSE_MARGIN,
  stagger: DEFAULT_STAGGER,
  allowStaging: false,
  prepareFirst: true,
  prepareBetween: null,
  prepareDuring: false,
  prepareMaxBandwidth: null
};

const UINT32_MAX = 4294967295;
const UINT16_MAX = 65535;

const NOTICE_ERROR = `A whole number of days, 0 to ${UINT16_MAX}.`;

export const BANDWIDTH_ERROR = 'A bandwidth in Mbit/s above 0, with at most six decimals.';

/** Mbit/s as typed -> bits/s; '' is null, the image list's. undefined when
 * it does not parse or is not above 0. */
export function bandwidthBits(text: string): number | null | undefined {
  const t = text.trim();
  if (!t) return null;
  if (!/^\d+(\.\d{1,6})?$/.test(t)) return undefined;
  const bits = Math.round(Number(t) * 1e6);
  return bits >= 1 && Number.isSafeInteger(bits) ? bits : undefined;
}

/** Bits/s as Mbit/s for an input, without trailing zeros. */
export function bandwidthInput(bits: number): string {
  return String(bits / 1e6);
}

/** Bits/s as text, as "1 Gbit/s" or "62.5 Mbit/s". */
export function bandwidthText(bits: number): string {
  const units: [number, string][] = [
    [1e9, 'Gbit/s'],
    [1e6, 'Mbit/s'],
    [1e3, 'kbit/s']
  ];
  for (const [scale, unit] of units) {
    if (bits >= scale) return `${Number((bits / scale).toFixed(1)).toLocaleString()} ${unit}`;
  }
  return `${bits.toLocaleString()} bit/s`;
}

function betweenOf(value: boolean | null): BetweenWindows {
  return value === null ? 'auto' : value ? 'on' : 'off';
}

/** Notice as typed -> whole days; '' is 0, no notice. null when it does
 * not parse or does not fit the model's uint16. */
function noticeDays(text: string): number | null {
  const t = text.trim();
  if (!t) return 0;
  return /^\d+$/.test(t) && Number(t) <= UINT16_MAX ? Number(t) : null;
}

export function planningOf(c: CampaignConfig): Planning {
  return {
    defaultSchedule: c.defaultSchedule,
    deadline: c.deadline,
    targetConcurrency: c.targetConcurrency,
    maxConcurrency: c.maxConcurrency,
    notificationPeriod: c.notificationPeriod,
    failureBudget: c.failureBudget,
    closeMargin: c.closeMargin,
    stagger: c.stagger,
    allowStaging: c.allowStaging,
    prepareFirst: c.prepareFirst,
    prepareBetween: c.prepareBetween,
    prepareDuring: c.prepareDuring,
    prepareMaxBandwidth: c.prepareMaxBandwidth
  };
}

export function planningDraft(p: Planning): PlanningDraft {
  const paceBy: PaceBy = p.deadline === null ? 'concurrency' : 'deadline';
  return {
    defaultSchedule: p.defaultSchedule,
    paceBy,
    deadline: p.deadline === null ? '' : toLocalInput(p.deadline),
    // Switching to concurrency starts from the default, not from the 1 that
    // pacing by the deadline stores.
    targetConcurrency:
      paceBy === 'deadline' || p.targetConcurrency === DEFAULT_TARGET_CONCURRENCY ? '' : String(p.targetConcurrency),
    maxConcurrency: p.maxConcurrency === DEFAULT_MAX_CONCURRENCY ? '' : String(p.maxConcurrency),
    notificationPeriod: p.notificationPeriod === 0 ? '' : String(p.notificationPeriod),
    failureBudget: p.failureBudget === null ? '' : String(p.failureBudget),
    closeMargin: p.closeMargin === DEFAULT_CLOSE_MARGIN ? '' : String(p.closeMargin),
    stagger: p.stagger === DEFAULT_STAGGER ? '' : String(p.stagger),
    allowStaging: p.allowStaging,
    prepareFirst: p.prepareFirst,
    prepareBetween: betweenOf(p.prepareBetween),
    prepareDuring: p.prepareDuring,
    prepareMaxBandwidth: p.prepareMaxBandwidth === null ? '' : bandwidthInput(p.prepareMaxBandwidth)
  };
}

/** The form for a copy of a campaign: as the campaign has it, but a
 * deadline that has passed is left to fill in. */
export function copyDraft(p: Planning, now: number): PlanningDraft {
  const draft = planningDraft(p);
  return p.deadline !== null && p.deadline <= now ? { ...draft, deadline: '' } : draft;
}

/** What Copy hands the New campaign page: the campaign's devices, its
 * schedule, pace and limits, and the image each device installed. */
export function copyState(c: CampaignConfig): App.PageState {
  return { devices: c.devices, copy: { campaign: c.name, planning: planningOf(c), images: c.images } };
}

/** Errors by field: deadline, target-concurrency, max-concurrency,
 * notification-period, failure-budget, close-margin, stagger,
 * prepare-max-bandwidth; only the pace field in use is checked, and the
 * bandwidth only with prepare ahead. A deadline must lie ahead of `now`,
 * unless it is the one `saved` already holds. */
export function validatePlanningDraft(
  draft: PlanningDraft,
  now: number,
  saved?: PlanningDraft
): Record<string, string> {
  const errors: Record<string, string> = {};
  const counts: ['target-concurrency' | 'max-concurrency', string][] = [['max-concurrency', draft.maxConcurrency]];
  if (draft.paceBy === 'deadline') {
    const t = Date.parse(draft.deadline);
    if (!draft.deadline) {
      errors['deadline'] = 'A deadline is required.';
    } else if (Number.isNaN(t)) {
      errors['deadline'] = 'A date and time.';
    } else if (t / 1000 <= now && draft.deadline !== saved?.deadline) {
      errors['deadline'] = 'The deadline is in the past.';
    }
  } else {
    counts.push(['target-concurrency', draft.targetConcurrency]);
  }
  for (const [key, text] of counts) {
    const t = text.trim();
    if (t && (!/^\d+$/.test(t) || Number(t) < 1 || Number(t) > UINT32_MAX)) {
      errors[key] = 'A whole number of devices, 1 or more.';
    }
  }
  if (noticeDays(draft.notificationPeriod) === null) errors['notification-period'] = NOTICE_ERROR;
  const budget = draft.failureBudget.trim();
  if (budget && (!/^\d+(\.\d{1,2})?$/.test(budget) || Number(budget) > 100)) {
    errors['failure-budget'] = 'A percent from 0 to 100, with at most two decimals.';
  }
  const margin = draft.closeMargin.trim();
  if (margin && (!/^\d+$/.test(margin) || Number(margin) < 100 || Number(margin) > UINT16_MAX)) {
    errors['close-margin'] = `A whole percent, 100 to ${UINT16_MAX}.`;
  }
  const stagger = draft.stagger.trim();
  if (stagger && (!/^\d+$/.test(stagger) || Number(stagger) > 100)) {
    errors['stagger'] = 'A whole percent, 0 to 100.';
  }
  if (draft.allowStaging && bandwidthBits(draft.prepareMaxBandwidth) === undefined) {
    errors['prepare-max-bandwidth'] = BANDWIDTH_ERROR;
  }
  return errors;
}

/** A valid draft as values; a '' number is the model default. Only the
 * pace field in use counts. */
export function planningFromDraft(draft: PlanningDraft): Planning {
  const byDeadline = draft.paceBy === 'deadline';
  return {
    defaultSchedule: draft.defaultSchedule,
    deadline: byDeadline && draft.deadline ? Math.floor(Date.parse(draft.deadline) / 1000) : null,
    targetConcurrency: byDeadline ? 1 : draft.targetConcurrency.trim() ? Number(draft.targetConcurrency) : DEFAULT_TARGET_CONCURRENCY,
    maxConcurrency: draft.maxConcurrency.trim() ? Number(draft.maxConcurrency) : DEFAULT_MAX_CONCURRENCY,
    notificationPeriod: draft.notificationPeriod.trim() ? Number(draft.notificationPeriod) : 0,
    failureBudget: draft.failureBudget.trim() ? Number(draft.failureBudget) : null,
    closeMargin: draft.closeMargin.trim() ? Number(draft.closeMargin) : DEFAULT_CLOSE_MARGIN,
    stagger: draft.stagger.trim() ? Number(draft.stagger) : DEFAULT_STAGGER,
    allowStaging: draft.allowStaging,
    prepareFirst: draft.prepareFirst,
    prepareBetween: draft.prepareBetween === 'auto' ? null : draft.prepareBetween === 'on',
    prepareDuring: draft.prepareDuring,
    prepareMaxBandwidth: bandwidthBits(draft.prepareMaxBandwidth) ?? null
  };
}

/** The plan's mean install estimate in seconds, rounded up like the
 * planner's; null when nothing is placed. */
export function planInstallSeconds(plan: CampaignPlan | null): number | null {
  const estimates = (plan?.windows ?? []).flatMap((w) => w.devices.map((d) => d.estimatedDuration));
  if (estimates.length === 0) return null;
  return Math.ceil(estimates.reduce((a, b) => a + b, 0) / estimates.length);
}

/** The draft's devices at once as devices per hour, at the plan's install
 * estimate. A max below the target counts as the target. '' while a
 * number does not parse. */
export function perHourText(draft: PlanningDraft, installSeconds: number): string {
  const count = (text: string, fallback: number): number | null => {
    const t = text.trim();
    if (!t) return fallback;
    return /^\d+$/.test(t) && Number(t) >= 1 ? Number(t) : null;
  };
  const max = count(draft.maxConcurrency, DEFAULT_MAX_CONCURRENCY);
  if (max === null) return '';
  const hourly = (n: number) => Math.round((n * 3600) / installSeconds);
  const devices = (n: number) => `${n.toLocaleString()} device${n === 1 ? '' : 's'}`;
  const install = `an estimated ${formatDuration(installSeconds)} per install`;
  if (draft.paceBy === 'deadline') {
    return `At most ${max.toLocaleString()} at once, about ${devices(hourly(max))} per hour at ${install}.`;
  }
  const target = count(draft.targetConcurrency, DEFAULT_TARGET_CONCURRENCY);
  if (target === null) return '';
  const head = `At ${install}, ${target.toLocaleString()} at once is about ${devices(hourly(target))} per hour`;
  if (max <= target) return `${head}.`;
  return `${head}, up to ${hourly(max).toLocaleString()} per hour at ${max.toLocaleString()} when a window falls behind.`;
}

/** The stored pace in a few words: "10 at once, up to 50", or the
 * deadline with the most at once it may take. */
export function paceText(p: Planning): string {
  const target = p.targetConcurrency.toLocaleString();
  const max = p.maxConcurrency.toLocaleString();
  if (p.deadline !== null) {
    // Pacing by the deadline stores 1; a campaign set up elsewhere may
    // keep a higher floor.
    const floor = p.targetConcurrency > 1 ? `, at least ${target} at once` : '';
    return `deadline ${formatClock(p.deadline)}${floor}, up to ${max} at once`;
  }
  return p.maxConcurrency > p.targetConcurrency ? `${target} at once, up to ${max}` : `${target} at once`;
}

type RemovableLeaf =
  | 'default-schedule'
  | 'deadline'
  | 'failure-budget'
  | 'prepare-between-windows'
  | 'prepare-max-bandwidth';

/** The leaves a save sets and the ones it removes. */
export function planningChanges(saved: Planning, next: Planning): { set: Partial<CampaignJson>; remove: RemovableLeaf[] } {
  const set: Partial<CampaignJson> = {};
  const remove: RemovableLeaf[] = [];
  if (next.defaultSchedule !== saved.defaultSchedule) {
    if (next.defaultSchedule) set['default-schedule'] = next.defaultSchedule;
    else remove.push('default-schedule');
  }
  // The input holds whole minutes, so an untouched deadline compares equal.
  const minute = (t: number | null) => (t === null ? null : Math.floor(t / 60));
  if (minute(next.deadline) !== minute(saved.deadline)) {
    if (next.deadline !== null) set.deadline = next.deadline;
    else remove.push('deadline');
  }
  if (next.targetConcurrency !== saved.targetConcurrency) set['target-concurrency'] = next.targetConcurrency;
  if (next.maxConcurrency !== saved.maxConcurrency) set['max-concurrency'] = next.maxConcurrency;
  if (next.notificationPeriod !== saved.notificationPeriod) set['notification-period'] = next.notificationPeriod;
  if (next.failureBudget !== saved.failureBudget) {
    // decimal64 is a string in RFC 7951 JSON.
    if (next.failureBudget !== null) set['failure-budget'] = String(next.failureBudget);
    else remove.push('failure-budget');
  }
  if (next.closeMargin !== saved.closeMargin) set['close-margin'] = next.closeMargin;
  if (next.stagger !== saved.stagger) set.stagger = next.stagger;
  // false merges as well as true: the leaf defaults to false.
  if (next.allowStaging !== saved.allowStaging) set['allow-staging'] = next.allowStaging;
  // The prepare settings show only with prepare ahead; without it, they
  // stay as the campaign has them.
  if (!next.allowStaging) return { set, remove };
  if (next.prepareFirst !== saved.prepareFirst) set['prepare-before-first-window'] = next.prepareFirst;
  if (next.prepareBetween !== saved.prepareBetween) {
    if (next.prepareBetween !== null) set['prepare-between-windows'] = next.prepareBetween;
    else remove.push('prepare-between-windows');
  }
  if (next.prepareDuring !== saved.prepareDuring) set['prepare-during-windows'] = next.prepareDuring;
  if (next.prepareMaxBandwidth !== saved.prepareMaxBandwidth) {
    // uint64 is a string in RFC 7951 JSON.
    if (next.prepareMaxBandwidth !== null) set['prepare-max-bandwidth'] = String(next.prepareMaxBandwidth);
    else remove.push('prepare-max-bandwidth');
  }
  return { set, remove };
}

/** Setting leaves is a merge. Removing one rewrites the entry as read,
 * minus its state. */
export async function saveCampaignPlanning(name: string, saved: Planning, next: Planning): Promise<void> {
  const { set, remove } = planningChanges(saved, next);
  if (remove.length === 0) {
    await restconfPatchJson(DATA_ROOT, { 'software:software': { 'upgrade-campaign': [{ name, ...set }] } });
    return;
  }
  await rewriteListEntry(CAMPAIGN_LIST_ROOT, name, (entry) => {
    const config: Record<string, unknown> = { ...entry, ...set };
    delete config.state;
    for (const leaf of remove) delete config[leaf];
    return config;
  });
}
