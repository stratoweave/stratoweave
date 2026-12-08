// When each member of a plan starts and is done: its real times once the
// controller released it, else the planner's estimates.

import { clockLabel, formatClock, formatDayClock, sameLocalDay } from '#lib/core/time.ts';
import { deviceDuration, deviceStart, type CampaignPlan } from './model';

export interface DeviceTimes {
  start: number;
  end: number;
  /** Whether start is the real start, not an estimate. */
  started: boolean;
  /** Whether end is the real finish, not an estimate. */
  finished: boolean;
}

/** The plan's members by name. A member in no window has no times. */
export function planTimes(plan: CampaignPlan | null): Map<string, DeviceTimes> {
  const out = new Map<string, DeviceTimes>();
  for (const w of plan?.windows ?? []) {
    for (const d of w.devices) {
      const start = deviceStart(d);
      out.set(d.name, {
        start,
        end: start + deviceDuration(d),
        started: d.started !== null,
        finished: d.finished !== null
      });
    }
  }
  return out;
}

/** The clock, with the weekday when it is not today and the date when it
 * is a week or more away. */
function at(t: number, now: number): string {
  return Math.abs(t - now) < 6 * 86400 ? formatDayClock(t, now) : formatClock(t, now);
}

/** "08:40–08:46" for a member that is done, "09:24–~09:30" for one that
 * runs, "~Tue 10:40–11:05" for one that waits: ~ marks an estimate. */
export function whenText(t: DeviceTimes, now: number): string {
  const end = sameLocalDay(t.end, t.start) ? clockLabel(t.end) : at(t.end, now);
  if (!t.started) return `~${at(t.start, now)}–${end}`;
  return `${at(t.start, now)}–${t.finished ? '' : '~'}${end}`;
}
