// A campaign's failure budget in whole devices, and how close its failures
// are to it.

export interface FailureBudget {
  /** The campaign's failure-budget, in percent of its members. */
  percent: number;
  /** The failures it allows, rounded down as the campaign rounds them:
   * 0.5 percent of 1000 members is 5. */
  allowed: number;
  failed: number;
  /** More have failed than it allows: the campaign starts no more devices. */
  over: boolean;
  /** Not over it, but two more failures, or a fifth of the budget, from it. */
  near: boolean;
}

/** null without a failure budget. */
export function failureBudget(percent: number | null, total: number, failed: number): FailureBudget | null {
  if (percent === null) return null;
  const allowed = Math.floor((total * Math.round(percent * 100)) / 10000);
  const over = failed > allowed;
  // The failure that stops the campaign is the one past what it allows.
  const left = allowed - failed + 1;
  const near = !over && allowed > 0 && left <= Math.max(2, Math.ceil(allowed / 5));
  return { percent, allowed, failed, over, near };
}

/** The budget as the campaign's header says it. */
export function budgetText(b: FailureBudget): string {
  if (b.over) return `${b.failed.toLocaleString()} failed, over the budget of ${b.allowed.toLocaleString()}`;
  if (b.allowed === 0) return 'No failures allowed';
  return `${b.failed.toLocaleString()} of ${b.allowed.toLocaleString()} allowed failures`;
}

/** The whole of it, for a tooltip. */
export function budgetTip(b: FailureBudget): string {
  const may = b.allowed === 1 ? '1 device may fail' : `${b.allowed.toLocaleString()} devices may fail`;
  const stop = b.over ? '. More have failed: no more devices start' : '';
  return `Failure budget ${b.percent}%: ${may}${stop}`;
}
