// Window occurrences of a maintenance schedule on the absolute clock, the
// way fleetmgr's planner generates them (fleetmgr/src/fleetmgr/cfs.act,
// occurrences): each rule opens at its local time of day on its date, or
// else on its listed weekdays, every day when none are listed, up to
// PLANNER_DAYS days ahead, and a window open for any part of a frozen day
// is left out. The calendar cuts them into the viewer's local days.

import type { Freeze, MaintenanceWindow, Schedule } from '#lib/software/model.ts';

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
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(t);
  // Date.UTC rolls 2026-02-30 over into March.
  if (d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() !== Number(m[2]) - 1) return null;
  return Math.round(t / 1000 / DAY);
}

/** Days since 1970-01-01 -> YYYY-MM-DD. */
export function dayDate(day: number): string {
  return new Date(day * DAY * 1000).toISOString().slice(0, 10);
}

/** The weekday of a date, monday zero. */
export function dateWeekday(day: number): number {
  return weekdayOf(day * DAY);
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
 * not more than `days` days. With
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
    const weekdays = dayIndexes(rule.days);
    const once = rule.date ? dateDay(rule.date) : null;
    if (rule.date && once === null) continue;
    const back = Math.min(Math.floor(rule.duration / DAY) + 1, days);
    for (let k = -back; k < days; k++) {
      const localDay = day0 + k * DAY;
      if (once !== null) {
        if (Math.floor(localDay / DAY) !== once) continue;
      } else if (weekdays.length > 0 && !weekdays.includes(weekdayOf(localDay))) continue;
      const start = localDay + rule.at - off;
      const end = start + rule.duration;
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
 * midnight before `t`. Built from Date so a daylight-saving switch keeps
 * the days on midnight. */
export function localDays(t: number, count: number): DayColumn[] {
  const first = new Date(t * 1000);
  first.setHours(0, 0, 0, 0);
  const out: DayColumn[] = [];
  for (let i = 0; i < count; i++) {
    const s = new Date(first);
    s.setDate(first.getDate() + i);
    const e = new Date(first);
    e.setDate(first.getDate() + i + 1);
    out.push({ start: Math.floor(s.getTime() / 1000), end: Math.floor(e.getTime() / 1000) });
  }
  return out;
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
 * moves them all; the day move applies to the dragged weekday only, and
 * only onto a weekday the rule does not have yet. A daily rule stays
 * daily. */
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
  const once = rule.date ? dateDay(rule.date) : null;
  if (once !== null) return { ...rule, at, date: dayDate(once + carry + dayMove) };
  if (rule.days.length === 0) return { ...rule, at, days: [] };
  const dragged = weekdayOf(occStart + utcOffset * 60);
  const others = dayIndexes(rule.days)
    .filter((i) => i !== dragged)
    .map((i) => mod(i + carry, 7));
  let moved = mod(dragged + carry + dayMove, 7);
  if (others.includes(moved)) moved = mod(dragged + carry, 7);
  return { ...rule, at, days: daysFromIndexes([...others, moved]) };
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
  const start = Math.min(to, occEnd - SNAP_S);
  return { ...moveRule(rule, utcOffset, occStart, start - occStart, 0), duration: occEnd - start };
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
    days: [WEEKDAYS[weekdayOf(local)]]
  };
}
