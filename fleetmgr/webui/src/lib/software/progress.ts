// A campaign's members split into disjoint shares for its progress bar.

import type { CampaignCounters } from './model';

export interface Progress {
  total: number;
  /** Upgraded by this campaign. */
  upgraded: number;
  /** On the target release before the campaign upgraded them. */
  upToDate: number;
  inProgress: number;
  /** Failed, and not rolled back. */
  failed: number;
  /** Failed and rolled back: back on the old release. */
  rolledBack: number;
  /** Held while waiting, except for being down or not having answered. */
  held: number;
  /** Held because the device or its flotilla cannot be reached. */
  down: number;
  /** Held because they have not said whether they need the upgrade. */
  notAnswered: number;
  /** Need the upgrade and wait for their turn. */
  waiting: number;
}

/** The counts that only the rows tell: of the failed members, those that
 * rolled back, and of the held ones, those that are down or have not
 * answered. */
export interface RowCounts {
  rolledBack?: number;
  down?: number;
  notAnswered?: number;
}

/** The shares from the counters, which stay live between reads of the
 * rows in a large campaign, split further by the counts of the last rows
 * read. The held counter counts the not-answered members, and can count a
 * held member that is up to date, so held is cut to what the other
 * counters leave. */
export function progressOf(c: CampaignCounters, rows: RowCounts = {}): Progress {
  const upToDate = Math.min(c.upToDate, c.succeeded);
  const rolledBack = Math.min(rows.rolledBack ?? 0, c.failed);
  const heldAll = Math.min(c.held, c.remainder);
  const unanswered = Math.min(rows.notAnswered ?? 0, heldAll);
  const down = Math.min(rows.down ?? 0, heldAll - unanswered);
  return {
    total: c.total,
    upgraded: c.succeeded - upToDate,
    upToDate,
    inProgress: c.inProgress,
    failed: c.failed - rolledBack,
    rolledBack,
    held: heldAll - unanswered - down,
    down,
    notAnswered: unanswered,
    waiting: c.remainder - heldAll
  };
}
