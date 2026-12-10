// The schedule editor's draft: a window the way a calendar event is typed
// (starts, ends, repeat), validated into the model's time of day, date,
// duration, weekdays, days of the month, week of the month and first and
// last date, and turned into the YANG-JSON the API takes.

import type {
  Campaign,
  Device,
  Freeze,
  FreezeJson,
  MaintenanceWindow,
  Schedule,
  ScheduleJson,
  Week
} from '#lib/software/model.ts';
import { formatDuration, formatTimeOfDay, formatUtcOffset } from '#lib/core/time.ts';
import { WEEKDAYS, dateDay, dateWeekday, dayDate, isMonthly, opensOn, type Weekday } from './occurrences';

const DAY = 86400;

/** How a window repeats. The model has a date, days of the month or
 * weekdays: an empty list is every day, the presets are fixed lists, and
 * monthly takes days of the month or weekdays of a week of the month. */
export type Repeat = 'once' | 'daily' | 'weekdays' | 'weekends' | 'weekly' | 'monthly';

export const REPEAT_OPTIONS: { value: Repeat; label: string }[] = [
  { value: 'once', label: 'Does not repeat' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekdays', label: 'Every weekday' },
  { value: 'weekends', label: 'Every weekend' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' }
];

/** A monthly window opens on days of the month, '', or on its weekdays of
 * a week of the month. */
export const MONTH_OPTIONS: { value: Week | ''; label: string }[] = [
  { value: '', label: 'Dates' },
  { value: 'first', label: 'First' },
  { value: 'second', label: 'Second' },
  { value: 'third', label: 'Third' },
  { value: 'fourth', label: 'Fourth' },
  { value: 'last', label: 'Last' }
];

const PRESET_DAYS: Record<'weekdays' | 'weekends', Weekday[]> = {
  weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'],
  weekends: ['sat', 'sun']
};

const DAY_NAMES: Record<Weekday, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun'
};

function sameDays(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((d) => b.includes(d));
}

/** The repeat a stored weekday list reads as. */
export function repeatOf(days: string[]): Repeat {
  if (days.length === 0) return 'daily';
  if (sameDays(days, PRESET_DAYS.weekdays)) return 'weekdays';
  if (sameDays(days, PRESET_DAYS.weekends)) return 'weekends';
  return 'weekly';
}

/** The weekday list a repeat stores; monthly stores its weekdays only
 * with a week. */
export function daysOfRepeat(repeat: Repeat, days: string[], week: Week | '' = ''): string[] {
  if (repeat === 'daily' || repeat === 'once' || (repeat === 'monthly' && week === '')) return [];
  if (repeat === 'weekly' || repeat === 'monthly') return WEEKDAYS.filter((d) => days.includes(d));
  return [...PRESET_DAYS[repeat]];
}

export interface WindowDraft {
  /** The model's key, also the row identity while editing. */
  id: number;
  /** The optional label as typed. */
  label: string;
  repeat: Repeat;
  /** Picked weekdays; 'weekly', and 'monthly' with a week, use them, the
   * others keep them for a switch back. */
  days: string[];
  /** Picked days of the month; 'monthly' without a week uses them. */
  monthDays: number[];
  /** Week of the month; '' for days of the month. Only 'monthly' uses
   * it, with the picked weekdays, or every day of the week without any. */
  week: Week | '';
  /** Local date YYYY-MM-DD; only 'once' uses it. */
  date: string;
  /** First and last local day the window opens on, YYYY-MM-DD; '' for no
   * bound. A stored value that is not a date stays as it is. */
  firstDate: string;
  lastDate: string;
  /** Local time of day, HH:MM. */
  at: string;
  /** Local time of day the window closes, HH:MM, endDay days after it
   * opens. */
  end: string;
  endDay: number;
  /** The last length that parsed: a new start keeps it, as a calendar
   * moves an event. */
  duration: number | null;
}

/** A freeze row: dates YYYY-MM-DD as the date inputs give them. */
export interface FreezeDraft {
  id: number;
  label: string;
  start: string;
  end: string;
}

export interface ScheduleDraft {
  name: string;
  /** Minutes east of UTC. */
  utcOffset: number;
  windows: WindowDraft[];
  freezes: FreezeDraft[];
}

/** A draft row for a window of the model. */
export function windowDraft(w: MaintenanceWindow): WindowDraft {
  const endAbs = w.at + w.duration;
  return {
    id: w.id,
    label: w.description,
    repeat: w.date ? 'once' : isMonthly(w) ? 'monthly' : repeatOf(w.days),
    days: [...w.days],
    monthDays: [...w.monthDays],
    // Days of the month win over a week, as in the planner.
    week: w.date || w.monthDays.length > 0 ? '' : w.week,
    date: w.date,
    firstDate: w.firstDate,
    lastDate: w.lastDate,
    at: formatTimeOfDay(w.at),
    end: formatTimeOfDay(endAbs % DAY),
    endDay: Math.floor(endAbs / DAY),
    duration: w.duration
  };
}

export function newWindowDraft(id: number, at = 79200): WindowDraft {
  return windowDraft({
    id,
    description: '',
    at,
    date: '',
    duration: 4 * 3600,
    days: [],
    monthDays: [],
    week: '',
    firstDate: '',
    lastDate: ''
  });
}

export function freezeDraft(f: Freeze): FreezeDraft {
  return { id: f.id, label: f.description, start: f.start, end: f.end };
}

/** The lowest id no window, or no freeze, has yet. */
export function freeWindowId(windows: { id: number }[]): number {
  const used = new Set(windows.map((w) => w.id));
  let id = 1;
  while (used.has(id)) id++;
  return id;
}

/** The viewer's current offset when the model allows it. */
function browserOffset(): number {
  const off = -new Date().getTimezoneOffset();
  return off >= OFFSET_MIN && off <= OFFSET_MAX ? off : 0;
}

export function emptyDraft(): ScheduleDraft {
  return { name: '', utcOffset: browserOffset(), windows: [newWindowDraft(1)], freezes: [] };
}

export function draftFromSchedule(s: Schedule): ScheduleDraft {
  return {
    name: s.name,
    utcOffset: s.utcOffset,
    windows: s.windows.map(windowDraft),
    freezes: s.freezes.map(freezeDraft)
  };
}

/** "22:00", "7:30", "12:07:18" -> seconds after midnight; null when
 * unparsable. The model counts seconds, so seconds are accepted. */
export function parseTimeOfDay(text: string): number | null {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  const sec = Number(m[3] ?? '0');
  if (h > 23 || min > 59 || sec > 59) return null;
  return h * 3600 + min * 60 + sec;
}

/** The window's length from its start and end; null when either does
 * not parse. Zero or less when it ends before it starts. */
export function draftDuration(w: Pick<WindowDraft, 'at' | 'end' | 'endDay'>): number | null {
  const at = parseTimeOfDay(w.at);
  const end = parseTimeOfDay(w.end);
  if (at === null || end === null) return null;
  return w.endDay * DAY + end - at;
}

/** A new start: the end moves along and the length stays. */
export function withStart(w: WindowDraft, text: string): WindowDraft {
  const at = parseTimeOfDay(text);
  if (at === null || w.duration === null || w.duration <= 0) return { ...w, at: text };
  const endAbs = at + w.duration;
  return { ...w, at: text, end: formatTimeOfDay(endAbs % DAY), endDay: Math.floor(endAbs / DAY) };
}

/** A new end time: an end at or before the start is on the next day,
 * unless a later day is picked. */
export function withEnd(w: WindowDraft, text: string): WindowDraft {
  const at = parseTimeOfDay(w.at);
  const end = parseTimeOfDay(text);
  let endDay = w.endDay;
  if (at !== null && end !== null && endDay <= 1) endDay = end <= at ? 1 : 0;
  return withLength({ ...w, end: text, endDay });
}

export function withEndDay(w: WindowDraft, endDay: number): WindowDraft {
  return withLength({ ...w, endDay });
}

function withLength(w: WindowDraft): WindowDraft {
  const duration = draftDuration(w);
  return duration !== null && duration > 0 ? { ...w, duration } : w;
}

/** A new repeat. Does not repeat starts on `date` unless the row has a
 * date, and drops the first and last date. Weekly starts from the days of a preset, or else the days picked
 * before. With none, it starts on the weekday of the row's date, or of
 * `date`. Monthly starts on the day of the month of the row's date, or
 * else of `date`. */
export function withRepeat(w: WindowDraft, repeat: Repeat, date: string): WindowDraft {
  let days = w.days;
  let monthDays = w.monthDays;
  if (repeat === 'weekly' && w.repeat !== 'weekly') {
    if (w.repeat === 'weekdays' || w.repeat === 'weekends') days = daysOfRepeat(w.repeat, w.days);
    const day = dateDay(w.repeat === 'once' ? w.date : date);
    if (days.length === 0 && day !== null) days = [WEEKDAYS[dateWeekday(day)]];
  }
  if (repeat === 'monthly' && monthDays.length === 0) {
    const from = w.repeat === 'once' && dateDay(w.date) !== null ? w.date : date;
    monthDays = [Number(from.slice(8, 10))].filter((d) => d >= 1 && d <= 31);
  }
  const bounds = repeat === 'once' && w.repeat !== 'once' ? { firstDate: '', lastDate: '' } : {};
  return { ...w, repeat, days, monthDays, date: repeat === 'once' && !w.date ? date : w.date, ...bounds };
}

/** A new week of the month: weekdays need one picked, the one of `date` by
 * default. */
export function withWeek(w: WindowDraft, week: Week | '', date: string): WindowDraft {
  const day = dateDay(date);
  const days = week !== '' && w.days.length === 0 && day !== null ? [WEEKDAYS[dateWeekday(day)]] : w.days;
  return { ...w, week, days };
}

export function withMonthDayToggled(w: WindowDraft, day: number): WindowDraft {
  const monthDays = w.monthDays.includes(day) ? w.monthDays.filter((d) => d !== day) : [...w.monthDays, day];
  return { ...w, monthDays: monthDays.sort((a, b) => a - b) };
}

/** Today's local date in a schedule's zone. */
export function todayDate(now: number, utcOffset: number): string {
  return dayDate(Math.floor((now + utcOffset * 60) / DAY));
}

/** The local date in a schedule's zone of the next time a window at
 * `at` opens: today while its time is ahead, else tomorrow. */
export function nextDate(now: number, utcOffset: number, at: number | null): string {
  const local = now + utcOffset * 60;
  const today = Math.floor(local / DAY);
  return dayDate(at !== null && at > local - today * DAY ? today : today + 1);
}

export function withDayToggled(w: WindowDraft, day: string): WindowDraft {
  const days = w.days.includes(day) ? w.days.filter((d) => d !== day) : [...w.days, day];
  return { ...w, days: WEEKDAYS.filter((d) => days.includes(d)) };
}

/** A window changed on the calendar. A preset stays when the days still
 * match it, else the window turns weekly. */
export function withRule(w: WindowDraft, rule: MaintenanceWindow): WindowDraft {
  const next = windowDraft(rule);
  const repeat = w.repeat === 'weekly' && rule.days.length > 0 ? 'weekly' : next.repeat;
  return { ...next, id: w.id, label: w.label, repeat };
}

/** Options for the end's day: the same day up to a week later, more when
 * a stored window is longer. */
export function endDayOptions(endDay: number): { value: string; label: string }[] {
  const last = Math.max(6, endDay);
  const out: { value: string; label: string }[] = [];
  for (let d = 0; d <= last; d++) {
    out.push({ value: String(d), label: d === 0 ? 'same day' : d === 1 ? 'next day' : `${d} days later` });
  }
  return out;
}

// The model's range for utc-offset: UTC-12:00 to UTC+14:00.
const OFFSET_MIN = -720;
const OFFSET_MAX = 840;
// duration is a uint32.
const DURATION_MAX = 4294967295;

// The offsets in use around the world, in minutes east of UTC.
const OFFSETS = [
  -720, -660, -600, -570, -540, -480, -420, -360, -300, -240, -210, -180, -120, -60, 0, 60, 120, 180, 210, 240, 270,
  300, 330, 345, 360, 390, 420, 480, 525, 540, 570, 600, 630, 660, 720, 765, 780, 825, 840
];

/** Time zone options; a stored offset outside the usual ones is kept. */
export function utcOffsetOptions(current: number): { value: string; label: string }[] {
  const all = OFFSETS.includes(current) ? OFFSETS : [...OFFSETS, current].sort((a, b) => a - b);
  return all.map((m) => ({ value: String(m), label: `UTC${formatUtcOffset(m)}` }));
}

export interface DraftValidation {
  ok: boolean;
  /** By field: name, window.<id>.at, window.<id>.date, window.<id>.end,
   * window.<id>.days, window.<id>.firstDate, window.<id>.lastDate,
   * freeze.<id>.start, freeze.<id>.end. */
  errors: Record<string, string>;
  warnings: string[];
}

/** Whether the first to last dates of two rules share a day; no bound is
 * open-ended. */
function datesOverlap(a: MaintenanceWindow, b: MaintenanceWindow): boolean {
  const lo = (x: MaintenanceWindow) => dateDay(x.firstDate) ?? -Infinity;
  const hi = (x: MaintenanceWindow) => dateDay(x.lastDate) ?? Infinity;
  return Math.max(lo(a), lo(b)) <= Math.min(hi(a), hi(b));
}

/** "1st", "2nd", "11th", "23rd". */
function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
}

/** "a, b and c". */
function listText(items: string[]): string {
  return items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : (items[0] ?? '');
}

/** "every day", "on Fri", "on weekdays". */
function weekdaysWhen(days: string[]): string {
  if (days.length === 7) return 'every day';
  const text = daysText(days);
  return `on ${/^Week/.test(text) ? text.toLowerCase() : text}`;
}

/** "Window 2 opens at the same time as window 1 on Fri." when window i
 * opens on a day at the same time as an earlier one of its kind; the
 * planner would count only the longer. '' when it does not. A one-time
 * window may open with a repeating one, and a monthly one with a weekly
 * one or a monthly one of the other kind. Then the longer counts that
 * day, e.g. a long window for one weekend a month. */
function sameStartError(windows: (MaintenanceWindow | null)[], i: number): string {
  const w = windows[i];
  if (!w) return '';
  const days = (x: MaintenanceWindow) => (x.days.length === 0 ? [...WEEKDAYS] : x.days);
  const same = (j: number, when: string) =>
    `Window ${i + 1} opens at the same time as window ${j + 1}${when ? ` ${when}` : ''}.`;
  for (let j = 0; j < i; j++) {
    const o = windows[j];
    if (!o || o.at !== w.at) continue;
    if (w.date || o.date) {
      if (w.date === o.date) return same(j, '');
      continue;
    }
    if (isMonthly(w) !== isMonthly(o) || !datesOverlap(w, o)) continue;
    if (w.monthDays.length > 0 || o.monthDays.length > 0) {
      const common = w.monthDays.filter((d) => o.monthDays.includes(d));
      if (common.length > 0) return same(j, `on the ${listText(common.map(ordinal))}`);
      continue;
    }
    if (w.week !== o.week) continue;
    const common = WEEKDAYS.filter((d) => days(w).includes(d) && days(o).includes(d));
    if (common.length === 0) continue;
    return same(j, `${w.week ? `in the ${w.week} week ` : ''}${weekdaysWhen(common)}`);
  }
  return '';
}

/** Why a window with first or last dates opens on none of its days, and
 * on which field; null when it opens. The planner would make no window
 * of it. */
function neverOpensError(w: MaintenanceWindow | null): { field: 'date' | 'lastDate'; text: string } | null {
  if (!w) return null;
  if (w.date) {
    const day = dateDay(w.date);
    return day !== null && !opensOn(w, day) ? { field: 'date', text: 'Not within its From and until dates.' } : null;
  }
  const first = dateDay(w.firstDate);
  const last = dateDay(w.lastDate);
  if (first === null || last === null) return null;
  // Every repeat opens at least once a year.
  for (let day = first; day <= Math.min(last, first + 366); day++) if (opensOn(w, day)) return null;
  return { field: 'lastDate', text: 'It repeats on none of these days.' };
}

// /schedules/new and /schedules/freezes are pages, not schedules.
const RESERVED_NAMES = ['new', 'freezes'];

/** Why a picked date YYYY-MM-DD does not do; '' when it does. A date
 * input takes a typed 27 as the year 0027. */
function dateError(text: string): string {
  if (dateDay(text) === null) return `${text} is not a date.`;
  return text < '2000' ? 'A year like 2027.' : '';
}

/** By field: freeze.<id>.start, freeze.<id>.end. */
export function freezeErrors(freezes: FreezeDraft[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const f of freezes) {
    const startError = f.start ? dateError(f.start) : 'Pick the first day.';
    const endError = f.end ? dateError(f.end) : 'Pick the last day.';
    if (startError) errors[`freeze.${f.id}.start`] = startError;
    if (endError) errors[`freeze.${f.id}.end`] = endError;
    else if (!startError && f.end < f.start) errors[`freeze.${f.id}.end`] = 'Ends before it starts.';
  }
  return errors;
}

export function validateScheduleDraft(
  draft: ScheduleDraft,
  existingNames: string[],
  isNew: boolean
): DraftValidation {
  const errors: Record<string, string> = {};
  const warnings: string[] = [];
  // An existing name is the key: it cannot change, so it is not checked.
  const name = draft.name.trim();
  if (isNew) {
    if (!name) {
      errors['name'] = 'A name is required.';
    } else if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) {
      errors['name'] = 'Letters, digits, dots, dashes and underscores; it becomes part of a URL.';
    } else if (existingNames.includes(name)) {
      errors['name'] = `${name} already exists.`;
    } else if (RESERVED_NAMES.includes(name)) {
      errors['name'] = `${name} is the name of a page.`;
    }
  }
  const parsed = draft.windows.map(draftWindow);
  draft.windows.forEach((w, i) => {
    if (w.repeat === 'once') {
      const dateErr = w.date ? dateError(w.date) : 'Pick the date.';
      if (dateErr) errors[`window.${w.id}.date`] = dateErr;
    }
    if (parseTimeOfDay(w.at) === null) {
      errors[`window.${w.id}.at`] = 'A time of day like 22:00.';
    } else {
      const clash = sameStartError(parsed, i);
      if (clash) errors[`window.${w.id}.at`] = clash;
    }
    const duration = draftDuration(w);
    if (parseTimeOfDay(w.end) === null) {
      errors[`window.${w.id}.end`] = 'A time of day like 02:00.';
    } else if (duration !== null && duration <= 0) {
      errors[`window.${w.id}.end`] = 'Ends before it starts.';
    } else if (duration !== null && duration > DURATION_MAX) {
      errors[`window.${w.id}.end`] = `At most ${formatDuration(DURATION_MAX)}.`;
    }
    if (w.repeat === 'weekly' && w.days.length === 0) {
      errors[`window.${w.id}.days`] = 'Pick at least one day.';
    }
    if (w.repeat === 'monthly' && w.week === '' && w.monthDays.length === 0) {
      errors[`window.${w.id}.days`] = 'Pick at least one date.';
    }
    const firstError = w.firstDate ? dateError(w.firstDate) : '';
    const lastError = w.lastDate ? dateError(w.lastDate) : '';
    if (firstError) errors[`window.${w.id}.firstDate`] = firstError;
    if (lastError) errors[`window.${w.id}.lastDate`] = lastError;
    else if (!firstError && w.firstDate && w.lastDate && w.lastDate < w.firstDate) {
      errors[`window.${w.id}.lastDate`] = 'Ends before it starts.';
    }
    const never = neverOpensError(parsed[i]);
    if (never) errors[`window.${w.id}.${never.field}`] ??= never.text;
  });
  Object.assign(errors, freezeErrors(draft.freezes));
  if (draft.windows.length === 0) {
    warnings.push('Without windows the schedule offers no time: campaigns defaulting to it and devices bound to it plan nothing.');
  }
  return { ok: Object.keys(errors).length === 0, errors, warnings };
}

/** The draft row as a window of the model; null while it does not
 * parse. */
export function draftWindow(w: WindowDraft): MaintenanceWindow | null {
  const at = parseTimeOfDay(w.at);
  const duration = draftDuration(w);
  if (at === null || duration === null || duration <= 0) return null;
  const monthly = w.repeat === 'monthly';
  const week = monthly ? w.week : '';
  const days = daysOfRepeat(w.repeat, w.days, week);
  if (w.repeat === 'weekly' && days.length === 0) return null;
  if (monthly && week === '' && w.monthDays.length === 0) return null;
  const once = w.repeat === 'once';
  if (once && dateDay(w.date) === null) return null;
  // A bound that is not a date opens the window never, as in the planner;
  // the row stays out of the preview until it is fixed.
  const { firstDate, lastDate } = w;
  if ((firstDate && dateDay(firstDate) === null) || (lastDate && dateDay(lastDate) === null)) return null;
  if (firstDate && lastDate && lastDate < firstDate) return null;
  return {
    id: w.id,
    description: w.label.trim(),
    at,
    date: once ? w.date : '',
    duration,
    days,
    monthDays: monthly && week === '' ? [...w.monthDays].sort((a, b) => a - b) : [],
    week,
    firstDate,
    lastDate
  };
}

/** The freeze row as a freeze of the model; null while it does not
 * parse. */
export function draftFreeze(f: FreezeDraft): Freeze | null {
  const first = dateDay(f.start);
  const last = dateDay(f.end);
  if (first === null || last === null || last < first) return null;
  return { id: f.id, description: f.label.trim(), start: f.start, end: f.end };
}

/** The draft as a parsed schedule. Rows that do not parse are left out,
 * so a half-typed draft still previews. */
export function draftToSchedule(draft: ScheduleDraft): Schedule {
  const windows: MaintenanceWindow[] = [];
  for (const w of draft.windows) {
    const window = draftWindow(w);
    if (window !== null) windows.push(window);
  }
  windows.sort((a, b) => a.at - b.at || a.id - b.id);
  return {
    name: draft.name.trim(),
    utcOffset: draft.utcOffset,
    windows,
    freezes: draftFreezes(draft.freezes),
    sharedFreezes: []
  };
}

/** The freeze rows that parse, as freezes of the model. */
export function draftFreezes(rows: FreezeDraft[]): Freeze[] {
  const freezes: Freeze[] = [];
  for (const f of rows) {
    const freeze = draftFreeze(f);
    if (freeze !== null) freezes.push(freeze);
  }
  freezes.sort((a, b) => a.start.localeCompare(b.start) || a.id - b.id);
  return freezes;
}

/** The draft as a save would store it, to tell an edited draft from the
 * one loaded: a row compares by value where it parses, as typed where it
 * does not, and the rows in any order. */
export function draftKey(draft: ScheduleDraft): string {
  const rows = draft.windows.map((w) =>
    JSON.stringify(
      draftWindow(w) ?? [
        w.id,
        w.label,
        w.at.trim(),
        w.end.trim(),
        w.endDay,
        w.repeat,
        w.days,
        w.monthDays,
        w.week,
        w.date,
        w.firstDate,
        w.lastDate
      ]
    )
  );
  return JSON.stringify([draft.name.trim(), draft.utcOffset, rows.sort(), freezesKey(draft.freezes)]);
}

/** The freeze rows as a save would store them, in any order. */
export function freezesKey(rows: FreezeDraft[]): string {
  return JSON.stringify(rows.map((f) => JSON.stringify(draftFreeze(f) ?? [f.id, f.label, f.start, f.end])).sort());
}

/** The draft row a rule of draftToSchedule(draft) came from. */
export function rowOfRule(draft: ScheduleDraft, rule: MaintenanceWindow): WindowDraft | undefined {
  return draft.windows.find((w) => w.id === rule.id);
}

/** The wire entry. The offset is always sent: a PUT replaces the entry,
 * and an omitted leaf would fall back to the model default. */
export function scheduleToJson(s: Schedule): ScheduleJson {
  const json: ScheduleJson = {
    name: s.name,
    'utc-offset': s.utcOffset,
    window: s.windows.map((w) => {
      const entry: NonNullable<ScheduleJson['window']>[number] = { id: w.id, at: w.at, duration: w.duration };
      if (w.description) entry.description = w.description;
      if (w.date) entry.date = w.date;
      if (w.days.length > 0) entry.day = [...w.days];
      if (w.monthDays.length > 0) entry['month-day'] = [...w.monthDays];
      if (w.week) entry.week = w.week;
      if (w.firstDate) entry['first-date'] = w.firstDate;
      if (w.lastDate) entry['last-date'] = w.lastDate;
      return entry;
    })
  };
  if (s.freezes.length > 0) json.freeze = s.freezes.map(freezeToJson);
  return json;
}

export function freezeToJson(f: Freeze): FreezeJson {
  const entry: FreezeJson = { id: f.id, start: f.start, end: f.end };
  if (f.description) entry.description = f.description;
  return entry;
}

/** Creation merges into the datastore root under the module wrapper: the
 * backend rejects a PATCH whose target does not exist yet. */
export function scheduleCreatePatch(s: Schedule): { 'maintenance:schedules': { schedule: ScheduleJson[] } } {
  return { 'maintenance:schedules': { schedule: [scheduleToJson(s)] } };
}

/** "Every day", "Weekdays", "Weekends", "Tue–Thu", "Mon, Wed". */
export function daysText(days: string[]): string {
  const count = WEEKDAYS.filter((d) => days.includes(d)).length;
  if (count === 0 || count === 7) return 'Every day';
  const repeat = repeatOf(days);
  if (repeat === 'weekdays') return 'Weekdays';
  if (repeat === 'weekends') return 'Weekends';
  return dayListText(days);
}

/** "Mon–Fri", "Sat, Sun", "Mon, Wed". */
function dayListText(days: string[]): string {
  const idx = WEEKDAYS.map((d, i) => (days.includes(d) ? i : -1)).filter((i) => i >= 0);
  // Runs of three or more days read as a range.
  const parts: string[] = [];
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1] === idx[j] + 1) j++;
    if (j - i >= 2) {
      parts.push(`${DAY_NAMES[WEEKDAYS[idx[i]]]}–${DAY_NAMES[WEEKDAYS[idx[j]]]}`);
    } else {
      for (let k = i; k <= j; k++) parts.push(DAY_NAMES[WEEKDAYS[idx[k]]]);
    }
    i = j + 1;
  }
  return parts.join(', ');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Sat 5 Dec 2026"; the text itself when it is not a date. */
export function dateText(date: string): string {
  const day = dateDay(date);
  if (day === null) return date;
  const [y, m, d] = date.split('-').map(Number);
  return `${DAY_NAMES[WEEKDAYS[dateWeekday(day)]]} ${d} ${MONTHS[m - 1]} ${y}`;
}

/** "Monthly 1, 15", "Second Tue", "Last Sat, Sun", "First week". */
function monthText(w: MaintenanceWindow): string {
  if (w.monthDays.length > 0) return `Monthly ${w.monthDays.join(', ')}`;
  const week = w.week.charAt(0).toUpperCase() + w.week.slice(1);
  const count = WEEKDAYS.filter((d) => w.days.includes(d)).length;
  return count === 0 || count === 7 ? `${week} week` : `${week} ${dayListText(w.days)}`;
}

/** " from 1 Jan 2027 until 30 Jun 2027", " until 30 Jun 2027"; '' without
 * bounds. */
function datesText(w: MaintenanceWindow): string {
  return (
    (w.firstDate ? ` from ${shortDateText(w.firstDate)}` : '') + (w.lastDate ? ` until ${shortDateText(w.lastDate)}` : '')
  );
}

/** "Tue–Thu 22:00–02:00", "Fri 20:00 – Sun 08:00", "Every day
 * 22:00–06:00 +2 days", "Sat 5 Dec 2026 02:00–08:00", "Second Tue
 * 22:00–02:00 from 1 Jan 2027". An end before the start reads as the next
 * day; a later end is spelled out. */
export function windowText(w: MaintenanceWindow): string {
  const endAbs = w.at + w.duration;
  const endDay = Math.floor(endAbs / DAY);
  const end = formatTimeOfDay(endAbs % DAY);
  const days = w.date ? dateText(w.date) : isMonthly(w) ? monthText(w) : daysText(w.days);
  const bounds = w.date ? '' : datesText(w);
  if (endDay === 0 || (endDay === 1 && endAbs % DAY < w.at)) return `${days} ${formatTimeOfDay(w.at)}–${end}${bounds}`;
  const once = w.date ? dateDay(w.date) : null;
  const one =
    once !== null
      ? dateWeekday(once)
      : w.days.length === 1 && w.monthDays.length === 0
        ? WEEKDAYS.indexOf(w.days[0] as Weekday)
        : -1;
  if (one >= 0) return `${days} ${formatTimeOfDay(w.at)} – ${DAY_NAMES[WEEKDAYS[(one + endDay) % 7]]} ${end}${bounds}`;
  return `${days} ${formatTimeOfDay(w.at)}–${end} +${endDay} day${endDay === 1 ? '' : 's'}${bounds}`;
}

/** "5 Dec 2026"; the text itself when it is not a date. */
function shortDateText(date: string): string {
  if (dateDay(date) === null) return date;
  const [y, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "20 Dec 2026 – 4 Jan 2027", "5 Dec 2026". */
export function freezeDaysText(f: Freeze): string {
  return f.start === f.end ? shortDateText(f.start) : `${shortDateText(f.start)} – ${shortDateText(f.end)}`;
}

/** freezeDaysText after the label, if any: "year end: 20 Dec 2026 – 4 Jan
 * 2027". */
export function freezeText(f: Freeze): string {
  return f.description ? `${f.description}: ${freezeDaysText(f)}` : freezeDaysText(f);
}

/** windowText after the label, if any: "weeknights: Mon–Fri 22:00–01:00". */
export function labelledWindowText(w: MaintenanceWindow): string {
  return w.description ? `${w.description}: ${windowText(w)}` : windowText(w);
}

/** One window with the schedule's zone: "weeknights: Tue–Thu 22:00–02:00
 * UTC+01:00". */
export function ruleText(w: MaintenanceWindow, utcOffset: number): string {
  return `${labelledWindowText(w)} UTC${formatUtcOffset(utcOffset)}`;
}

/** Every window of a schedule, joined with a middle dot, the zone once at
 * the end unless left out. */
export function scheduleRulesText(s: Schedule, withZone = true): string {
  if (s.windows.length === 0) return 'no windows';
  const text = s.windows.map(windowText).join(' · ');
  return withZone ? `${text} UTC${formatUtcOffset(s.utcOffset)}` : text;
}

export interface ScheduleUsage {
  /** Devices bound to the schedule on their inventory entry. */
  boundDevices: number;
  /** Campaigns naming it as their default. */
  defaultOf: string[];
}

export function scheduleUsage(name: string, devices: Device[], campaigns: Campaign[]): ScheduleUsage {
  return {
    boundDevices: devices.filter((d) => d.schedule === name).length,
    defaultOf: campaigns.filter((c) => c.defaultSchedule === name).map((c) => c.name)
  };
}

/** "The campaign a", "The campaigns a and b", "The campaigns a, b, c and
 * 2 more": the start of a sentence. */
export function campaignsText(names: string[]): string {
  const shown = names.length > 3 ? [...names.slice(0, 3), `${(names.length - 3).toLocaleString()} more`] : names;
  const list = shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : (shown[0] ?? '');
  return `The campaign${names.length === 1 ? '' : 's'} ${list}`;
}

/** What re-plans when a schedule changes: "The campaign fleet-upgrade and
 * 300 bound devices use it, and their windows change."; '' when nothing
 * uses it. */
export function usageChangeText(usage: ScheduleUsage): string {
  const users: string[] = [];
  if (usage.defaultOf.length > 0) users.push(campaignsText(usage.defaultOf));
  const n = usage.boundDevices;
  if (n > 0) users.push(`${n.toLocaleString()} bound device${n === 1 ? '' : 's'}`);
  if (users.length === 0) return '';
  const one = usage.defaultOf.length + n === 1;
  return `${users.join(' and ')} ${one ? 'uses' : 'use'} it, and ${one ? 'its' : 'their'} windows change.`;
}
