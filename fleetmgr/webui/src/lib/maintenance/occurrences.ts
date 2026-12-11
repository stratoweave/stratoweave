// Window occurrences of a maintenance schedule on the absolute clock, the
// way fleetmgr's planner generates them (fleetmgr/src/fleetmgr/cfs.act,
// occurrences). Each rule opens at its local time of day on its date.
// Without a date it opens on its days of the month. Without those it opens
// on its listed weekdays, every day when none are listed, and only in its
// week of the month when it has one. It opens only from its first date to
// its last, up to PLANNER_DAYS days ahead. A window open for any part of a
// frozen day is left out. The calendar cuts the windows into the viewer's
// local days.

import type { Freeze, MaintenanceWindow, Schedule, Week } from '#lib/software/model.ts';

/** How far ahead the planner generates occurrences, in days (SUPPLY_DAYS
 * in src/fleet_ctl.act). */
export const PLANNER_DAYS = 730;

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

const DAY = 86400;

export interface Occurrence {
  schedule: string;
  rule: MaintenanceWindow;
  /** Seconds since the Unix epoch. */
  start: number;
  end: number;
}

function mod(a: number, b: number): number {
  return ((a % b) + b) % b;
}

/** Local seconds -> weekday index, monday zero (1970-01-01 was a
 * Thursday). */
function weekdayOf(local: number): number {
  return mod(Math.floor(local / DAY) + 3, 7);
}

/** A date YYYY-MM-DD as days since 1970-01-01; null when it is not a
 * date. */
export function dateDay(text: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return null;
  // Not Date.UTC: it takes the years 0 to 99 as 1900 to 1999.
  const d = new Date(0);
  d.setUTCFullYear(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  // 2026-02-30 rolls over into March.
  if (d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() !== Number(m[2]) - 1) return null;
  return Math.round(d.getTime() / 1000 / DAY);
}

/** Days since 1970-01-01 -> YYYY-MM-DD. */
export function dayDate(day: number): string {
  return new Date(day * DAY * 1000).toISOString().slice(0, 10);
}

/** A date YYYY-MM-DD `n` days later; the text itself when it is not a
 * date. */
function shiftDate(text: string, n: number): string {
  const day = dateDay(text);
  return day === null || n === 0 ? text : dayDate(day + n);
}

/** The weekday of a date, monday zero. */
export function dateWeekday(day: number): number {
  return weekdayOf(day * DAY);
}

/** Whether a rule repeats monthly. */
export function isMonthly(rule: MaintenanceWindow): boolean {
  return !rule.date && (rule.monthDays.length > 0 || rule.week !== '');
}

/** Whether a date is in the week of its month: first is days 1 to 7,
 * second 8 to 14, third 15 to 21, fourth 22 to 28 and last the last seven
 * days. */
function inWeek(day: number, week: Week): boolean {
  const d = new Date(day * DAY * 1000);
  const date = d.getUTCDate();
  if (week === 'last') {
    const monthDays = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    return date > monthDays - 7;
  }
  return Math.floor((date - 1) / 7) === ['first', 'second', 'third', 'fourth'].indexOf(week);
}

/** Whether a rule opens on a local day, frozen days aside. */
export function opensOn(rule: MaintenanceWindow, day: number): boolean {
  const first = rule.firstDate ? dateDay(rule.firstDate) : null;
  const last = rule.lastDate ? dateDay(rule.lastDate) : null;
  if ((rule.firstDate && first === null) || (rule.lastDate && last === null)) return false;
  if ((first !== null && day < first) || (last !== null && day > last)) return false;
  if (rule.date) return dateDay(rule.date) === day;
  if (rule.monthDays.length > 0) return rule.monthDays.includes(new Date(day * DAY * 1000).getUTCDate());
  const days = dayIndexes(rule.days);
  if (days.length > 0 && !days.includes(dateWeekday(day))) return false;
  return rule.week === '' || inWeek(day, rule.week);
}

/** A frozen stretch on the absolute clock. */
export interface FrozenSpan {
  schedule: string;
  freeze: Freeze;
  /** A freeze of all schedules. */
  shared: boolean;
  /** Seconds since the Unix epoch: the first day's local midnight and the
   * midnight after the last day. */
  start: number;
  end: number;
}

/** The schedule's freezes and those of all schedules on the absolute
 * clock; null when one has a day that does not exist, which freezes every
 * day. A freeze that ends before it starts freezes nothing. */
export function frozenSpans(schedule: Schedule): FrozenSpan[] | null {
  const off = schedule.utcOffset * 60;
  const out: FrozenSpan[] = [];
  const all = [
    ...schedule.freezes.map((freeze) => ({ freeze, shared: false })),
    ...schedule.sharedFreezes.map((freeze) => ({ freeze, shared: true }))
  ];
  for (const { freeze, shared } of all) {
    const first = dateDay(freeze.start);
    const last = dateDay(freeze.end);
    if (first === null || last === null) return null;
    if (first > last) continue;
    out.push({ schedule: schedule.name, freeze, shared, start: first * DAY - off, end: (last + 1) * DAY - off });
  }
  return out;
}

/** A rule's weekdays as indexes, monday zero; unknown names are dropped. */
function dayIndexes(days: string[]): number[] {
  return days.map((d) => WEEKDAYS.indexOf(d as Weekday)).filter((i) => i >= 0);
}

/** The occurrences whose local day lies within `days` days of the
 * schedule's local day of `from`, and those that opened on an earlier day
 * and may still be open then, in start order: as the planner does, each
 * rule reaches back as many days as its window lasts, and one more, but
 * not more than PLANNER_DAYS days, whatever `days` is. With
 * `closedBefore`, occurrences already closed at that time are left out,
 * as the planner leaves out the ones closed now. An occurrence open for
 * any part of a frozen day is left out. Rules that open at the same time
 * give one occurrence, the longest, as in the planner. */
export function occurrences(
  schedule: Schedule,
  from: number,
  days = PLANNER_DAYS,
  closedBefore?: number
): Occurrence[] {
  const frozen = frozenSpans(schedule);
  if (frozen === null) return [];
  const off = schedule.utcOffset * 60;
  const localFrom = from + off;
  const day0 = localFrom - mod(localFrom, DAY);
  const out: Occurrence[] = [];
  for (const rule of schedule.windows) {
    const back = Math.min(Math.floor(rule.duration / DAY) + 1, PLANNER_DAYS);
    for (let k = -back; k < days; k++) {
      const localDay = day0 + k * DAY;
      if (!opensOn(rule, Math.floor(localDay / DAY))) continue;
      const start = localDay + rule.at - off;
      const end = start + rule.duration;
      if (k < 0 && end <= from) continue;
      if (frozen.some((f) => start < f.end && end > f.start)) continue;
      if (closedBefore !== undefined && end <= closedBefore) continue;
      out.push({ schedule: schedule.name, rule, start, end });
    }
  }
  out.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: Occurrence[] = [];
  for (const o of out) {
    if (merged.length > 0 && merged[merged.length - 1].start === o.start) merged[merged.length - 1] = o;
    else merged.push(o);
  }
  return merged;
}

export interface DayColumn {
  /** Local midnight, seconds since the Unix epoch. */
  start: number;
  end: number;
}

/** `count` calendar days of the viewer's clock, starting at the local
 * midnight `from` days after the one before `t`. Each day is built from
 * its own date, so a daylight-saving switch keeps the days on midnight.
 * Where a switch skips midnight, that day starts at the first time it
 * has. */
export function localDays(t: number, count: number, from = 0): DayColumn[] {
  const at = new Date(t * 1000);
  const midnight = (i: number) =>
    Math.floor(new Date(at.getFullYear(), at.getMonth(), at.getDate() + from + i).getTime() / 1000);
  const out: DayColumn[] = [];
  for (let i = 0; i < count; i++) out.push({ start: midnight(i), end: midnight(i + 1) });
  return out;
}

/** How many of the viewer's local days `t` is after `now`'s. */
export function dayOffset(now: number, t: number): number {
  const a = new Date(now * 1000);
  const b = new Date(t * 1000);
  const days = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  return Math.round(days / 1000 / DAY);
}

/** The calendar's first day, in days after today, of the `days`-day page
 * that shows time `t`. The pages start on today's weekday, as the first
 * one does; none starts before today. */
export function pageStart(now: number, t: number, days = 7): number {
  return Math.max(0, Math.floor(dayOffset(now, t) / days) * days);
}

/** The first time at or after `from` that a window of the schedules
 * opens, of those the planner has at `now`; null when none does. */
export function nextOpening(schedules: Schedule[], from: number, now: number): number | null {
  let first: number | null = null;
  for (const s of schedules) {
    const o = occurrences(s, now, PLANNER_DAYS).find((x) => x.start >= from);
    if (o && (first === null || o.start < first)) first = o.start;
  }
  return first;
}

/** The first time at or after `from` that a freeze of the schedules
 * starts, theirs or one of all schedules; null when none does. */
export function nextFreezeStart(schedules: Schedule[], from: number): number | null {
  let first: number | null = null;
  for (const span of schedules.flatMap((s) => frozenSpans(s) ?? [])) {
    if (span.start >= from && (first === null || span.start < first)) first = span.start;
  }
  return first;
}

/** Where time `t` sits in a day column, in hours from its midnight on the
 * viewer's wall clock: on a daylight-saving day the hour lines keep their
 * times. The end of the day is 24. */
export function hourOf(t: number, day: DayColumn): number {
  if (t >= day.end) return 24;
  const d = new Date(Math.max(t, day.start) * 1000);
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}

/** The time at `hours` on a day column's wall clock, within the day. */
export function timeOfHour(day: DayColumn, hours: number): number {
  if (hours <= hourOf(day.start, day)) return day.start;
  const d = new Date(day.start * 1000);
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, Math.round(hours * 3600)).getTime() / 1000;
  return Math.min(Math.max(t, day.start), day.end);
}

export interface Block {
  occurrence: Occurrence;
  /** The part inside the day. */
  start: number;
  end: number;
  day: number;
  /** Overlapping blocks of one day sit side by side. */
  lane: number;
  lanes: number;
}

/** Every occurrence cut at the day boundaries: one block per day it
 * touches, in start order per day. */
export function dayBlocks(occs: Occurrence[], days: DayColumn[]): Block[] {
  const out: Block[] = [];
  days.forEach((day, di) => {
    const blocks: Block[] = [];
    for (const o of occs) {
      const a = Math.max(o.start, day.start);
      const b = Math.min(o.end, day.end);
      if (b <= a) continue;
      blocks.push({ occurrence: o, start: a, end: b, day: di, lane: 0, lanes: 1 });
    }
    blocks.sort((x, y) => x.start - y.start || x.end - y.end);
    const laneEnds: number[] = [];
    for (const b of blocks) {
      let lane = laneEnds.findIndex((e) => e <= b.start);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(b.end);
      } else {
        laneEnds[lane] = b.end;
      }
      b.lane = lane;
    }
    for (const b of blocks) b.lanes = laneEnds.length;
    out.push(...blocks);
  });
  return out;
}

export interface FrozenBlock {
  /** The schedules it freezes: one, or for a freeze of all schedules
   * those whose zone puts it here. */
  schedules: string[];
  freeze: Freeze;
  shared: boolean;
  /** Where the frozen span starts, also when the day cuts it. */
  spanStart: number;
  /** The part inside the day. */
  start: number;
  end: number;
  day: number;
}

/** Every schedule's frozen spans cut at the calendar's day boundaries. A
 * freeze of all schedules is one block for the schedules that share a
 * zone, not one per schedule. */
export function frozenBlocks(schedules: Schedule[], days: DayColumn[]): FrozenBlock[] {
  const spans: { schedules: string[]; freeze: Freeze; shared: boolean; start: number; end: number }[] = [];
  const sharedAt = new Map<string, string[]>();
  for (const span of schedules.flatMap((s) => frozenSpans(s) ?? [])) {
    const key = `${span.freeze.id}@${span.start}`;
    const names = span.shared ? sharedAt.get(key) : undefined;
    if (names) {
      names.push(span.schedule);
      continue;
    }
    const entry = { ...span, schedules: [span.schedule] };
    if (span.shared) sharedAt.set(key, entry.schedules);
    spans.push(entry);
  }
  const out: FrozenBlock[] = [];
  days.forEach((day, di) => {
    for (const span of spans) {
      const a = Math.max(span.start, day.start);
      const b = Math.min(span.end, day.end);
      if (b > a) out.push({ ...span, spanStart: span.start, start: a, end: b, day: di });
    }
  });
  return out;
}

/** All schedules' occurrences over the calendar's days, from one local
 * day before the first (a schedule far east or west of the viewer opens
 * its day earlier or later) to one after the last. */
export function calendarOccurrences(schedules: Schedule[], days: DayColumn[]): Occurrence[] {
  if (days.length === 0) return [];
  const from = days[0].start - DAY;
  const count = days.length + 2;
  return schedules
    .flatMap((s) => occurrences(s, from, count))
    .filter((o) => o.end > days[0].start && o.start < days[days.length - 1].end)
    .sort((a, b) => a.start - b.start || a.end - b.end);
}

// Editing on the calendar: a rule moves and resizes in steps of a quarter
// hour, on the absolute clock (every UTC offset is a whole number of
// quarter hours, so the grid is the same in any zone).

export const SNAP_S = 900;

export function snapTime(t: number): number {
  return Math.round(t / SNAP_S) * SNAP_S;
}

function daysFromIndexes(indexes: Iterable<number>): Weekday[] {
  const set = new Set(indexes);
  return WEEKDAYS.filter((_, i) => set.has(i));
}

/** The rule after its occurrence opening at `occStart` moved by `shift`
 * seconds and `dayMove` days. A one-time rule moves its date. Every
 * weekday of a rule shares the opening time, so a shift past midnight
 * moves them all, and its first and last date with them. The day move
 * applies to the dragged weekday only, and only onto a weekday the rule
 * does not have yet. A rule on that weekday alone moves its first and
 * last date along; a rule on more days stretches them to keep the
 * dragged window. A daily rule stays daily. A monthly rule keeps its
 * days: its time moves within the day. */
export function moveRule(
  rule: MaintenanceWindow,
  utcOffset: number,
  occStart: number,
  shift: number,
  dayMove: number
): MaintenanceWindow {
  const raw = rule.at + shift;
  const carry = Math.floor(raw / DAY);
  const at = mod(raw, DAY);
  const shifted = (n: number) => ({ firstDate: shiftDate(rule.firstDate, n), lastDate: shiftDate(rule.lastDate, n) });
  const once = rule.date ? dateDay(rule.date) : null;
  if (once !== null) return { ...rule, ...shifted(carry + dayMove), at, date: dayDate(once + carry + dayMove) };
  if (isMonthly(rule)) return { ...rule, at: Math.min(Math.max(raw, 0), DAY - SNAP_S) };
  if (rule.days.length === 0) return { ...rule, ...shifted(carry), at, days: [] };
  const dragged = weekdayOf(occStart + utcOffset * 60);
  const others = dayIndexes(rule.days)
    .filter((i) => i !== dragged)
    .map((i) => mod(i + carry, 7));
  if (others.length === 0) {
    return { ...rule, ...shifted(carry + dayMove), at, days: daysFromIndexes([mod(dragged + carry + dayMove, 7)]) };
  }
  const turn = others.includes(mod(dragged + carry + dayMove, 7)) ? 0 : dayMove;
  // The dragged window's new day stays within the dates.
  const day = Math.floor((occStart + utcOffset * 60) / DAY) + carry + turn;
  const { firstDate, lastDate } = shifted(carry);
  const first = dateDay(firstDate);
  const last = dateDay(lastDate);
  return {
    ...rule,
    firstDate: first !== null && day < first ? dayDate(day) : firstDate,
    lastDate: last !== null && day > last ? dayDate(day) : lastDate,
    at,
    days: daysFromIndexes([...others, mod(dragged + carry + turn, 7)])
  };
}

/** The rule after one edge of its occurrence opening at `occStart` moved
 * to `to`: the opening edge keeps the closing time, the closing edge keeps
 * the opening time, and the window stays at least a quarter hour long. */
export function resizeRule(
  rule: MaintenanceWindow,
  utcOffset: number,
  occStart: number,
  edge: 'start' | 'end',
  to: number
): MaintenanceWindow {
  const occEnd = occStart + rule.duration;
  if (edge === 'end') {
    return { ...rule, duration: Math.max(SNAP_S, to - occStart), days: [...rule.days] };
  }
  const moved = moveRule(rule, utcOffset, occStart, Math.min(to, occEnd - SNAP_S) - occStart, 0);
  // A monthly rule's opening stays within its day, so it may not have gone
  // all the way.
  const start = occStart + (isMonthly(rule) ? moved.at - rule.at : Math.min(to, occEnd - SNAP_S) - occStart);
  return { ...moved, duration: Math.max(SNAP_S, occEnd - start) };
}

/** A rule on one weekday for a span dragged out on the calendar. Its id
 * is 0: the editor gives it one. */
export function ruleForSpan(start: number, end: number, utcOffset: number): MaintenanceWindow {
  const local = start + utcOffset * 60;
  return {
    id: 0,
    description: '',
    at: mod(local, DAY),
    date: '',
    duration: end - start,
    days: [WEEKDAYS[weekdayOf(local)]],
    monthDays: [],
    week: '',
    firstDate: '',
    lastDate: ''
  };
}
