// Where a device's upgrade run is, as the chain of its steps.

import { formatCountdown } from '#lib/core/time.ts';
import { STEPS, STEP_LABEL, type DeviceStatusRow, type Step } from './model';

/** not-needed: the device was already on the target, so no step ran.
 * skipped: an operator skipped the post-check, and the run went on.
 * unknown: the step ran or did not, and failed or did not, as for the
 * steps after the install of a freed member that rolled back. */
export type StepState = 'done' | 'running' | 'failed' | 'todo' | 'not-needed' | 'skipped' | 'unknown';
export type RollbackState = 'running' | 'done' | 'failed';

export interface StageView {
  steps: { step: Step; state: StepState }[];
  /** null when the run did not roll back. */
  rollback: RollbackState | null;
}

/** The steps before at are done, at is in state, the rest not reached. */
function chain(at: number, state: StepState, rollback: RollbackState | null = null): StageView {
  return {
    steps: STEPS.map((step, i) => ({ step, state: i < at ? 'done' : i === at ? state : 'todo' })),
    rollback
  };
}

/** The chain of a run that rolled back, with the rollback in state. The
 * post-check verdict tells a failed commit (pass or skipped) from a failed
 * post-check (fail) or one with no time left to run (not-run). A freed
 * member keeps no verdict, so its post-check and commit are unknown. */
function rolledBack(row: DeviceStatusRow, rollback: RollbackState): StageView {
  if (row.freed !== null) {
    const at = STEPS.indexOf('postcheck');
    return { steps: STEPS.map((step, i) => ({ step, state: i < at ? 'done' : 'unknown' })), rollback };
  }
  const committed = row.postcheck.verdict === 'pass' || row.postcheck.verdict === 'skipped';
  return chain(STEPS.indexOf(committed ? 'commit' : 'postcheck'), 'failed', rollback);
}

/** Whether the run failed and its rollback failed too: the device is in a
 * state nobody chose, and needs an operator. */
export function rollbackFailed(row: DeviceStatusRow): boolean {
  return row.status === 'failed' && row.stage === 'rollback';
}

/** Whether the member ran the target release before the campaign touched
 * it, so no step ran: up-to-date from the start, not at the end of a run. */
export function alreadyOnTarget(row: DeviceStatusRow): boolean {
  return row.status === 'up-to-date' && row.stage !== 'commit';
}

/** How the prepare ahead of a member that waits for its window stands:
 * done, running, or null when it has not started, failed, or waits to be
 * tried again: nothing runs then, also after a run that waited stopped
 * before its install. A prepare job left from another intent does not
 * count. */
function preparedAhead(row: DeviceStatusRow): 'done' | 'running' | null {
  const job = row.prepare;
  const current = !job.release || !row.targetRelease || job.release === row.targetRelease;
  if (row.status !== 'upgrade-needed' || !current) return null;
  return job.state === 'done' || job.state === 'running' ? job.state : null;
}

export function stageView(row: DeviceStatusRow): StageView {
  const view = runView(row);
  if (row.postcheck.verdict !== 'skipped') return view;
  return {
    ...view,
    steps: view.steps.map((s) => (s.step === 'postcheck' && s.state === 'done' ? { ...s, state: 'skipped' as const } : s))
  };
}

function runView(row: DeviceStatusRow): StageView {
  const { status, stage } = row;
  switch (status) {
    case 'succeeded':
      return chain(STEPS.length, 'todo');
    case 'up-to-date':
      // A run that ended here, or nothing to do from the start.
      if (!alreadyOnTarget(row)) return chain(STEPS.length, 'todo');
      return { steps: STEPS.map((step) => ({ step, state: 'not-needed' })), rollback: null };
    case 'rolled-back':
      return rolledBack(row, 'done');
    case 'in-progress':
    case 'failed': {
      const now = status === 'in-progress' ? 'running' : 'failed';
      if (stage === 'rollback') return rolledBack(row, now);
      if (stage !== null) return chain(STEPS.indexOf(stage), now);
      return chain(0, 'todo');
    }
    case 'upgrade-needed': {
      const ahead = preparedAhead(row);
      return ahead === 'done' ? chain(1, 'todo') : chain(0, ahead ?? 'todo');
    }
    default:
      return chain(0, 'todo');
  }
}

/** Whether the device's run waits to try its prepare again, after the
 * prepare failed for a transient reason. */
export function runWaits(row: DeviceStatusRow): boolean {
  return row.status === 'in-progress' && row.stage === 'prepare' && row.prepare.state === 'retrying';
}

/** How long past its timeout a post-check still counts as running: the
 * next poll brings its verdict. */
const VERDICT_WAIT = 10;

/** Seconds until the device rolls back because its post-check does not
 * pass; null until half of the post-check's timeout has passed. */
export function rollbackLeft(row: DeviceStatusRow, now = Date.now() / 1000): number | null {
  const { verdict, at, timeout } = row.postcheck;
  if (row.status !== 'in-progress' || verdict !== 'running' || at === null || timeout === null) return null;
  const left = at + timeout - now;
  return left > timeout / 2 || left < -VERDICT_WAIT ? null : Math.max(0, left);
}

export function rollbackText(left: number): string {
  return `post-check failing\u00a0· rolls back in ${formatCountdown(left)}`;
}

/** What the device does in the step that runs, as its job says: the
 * transfer of the prepare, the wait of a run to prepare again, the step of
 * the install, or at the commit when the commit window ends. A device that
 * waits for its window may prepare ahead of it. A prepare job for an
 * earlier prepare-attempt than prepareAttempt, the member's, says that an
 * ask to prepare again is on its way. Empty when its job says nothing. */
export function jobDetail(row: DeviceStatusRow, prepareAttempt = 0): string {
  const { status, stage, prepare, install } = row;
  if (status === 'upgrade-needed') {
    if (prepare.state !== null && prepare.prepareAttempt < prepareAttempt) return 'waits to prepare again';
    if (prepare.state === 'running') return prepare.message ? `preparing · ${prepare.message}` : 'preparing';
    if (prepare.state === 'retrying') return `prepare retrying: ${prepare.message}`;
    if (prepare.state === 'failed') return `prepare failed: ${prepare.message}`;
    return prepare.state === 'done' ? 'prepared' : '';
  }
  if (status !== 'in-progress') return '';
  if (runWaits(row)) return prepare.message ? `waiting to prepare again: ${prepare.message}` : 'waiting to prepare again';
  if (stage === 'prepare' && prepare.state === 'running') return prepare.message;
  if (stage === 'install' && install.state === 'running') return install.message;
  if (stage === 'commit' && install.state === 'done') return install.message;
  return '';
}

/** The percent of the image that the device has while its prepare
 * transfers it; null otherwise. */
export function jobProgress(row: DeviceStatusRow): number | null {
  const { status, stage, prepare } = row;
  const preparing = status === 'upgrade-needed' || (status === 'in-progress' && stage === 'prepare');
  return preparing && prepare.state === 'running' ? prepare.progress : null;
}

/** One line on what the device is doing or what stopped it; empty when
 * the status says it all. */
export function stageDetail(row: DeviceStatusRow): string {
  const left = rollbackLeft(row);
  if (left !== null) return rollbackText(left);
  const view = stageView(row);
  const doing = jobDetail(row);
  // A waiting member's job says how its prepare ahead stands, and a run
  // that waits says so instead of the step that runs.
  if (row.status === 'upgrade-needed' || runWaits(row)) return doing;
  const running = view.steps.find((s) => s.state === 'running');
  if (running) return `${STEP_LABEL[running.step]} running${doing ? ` · ${doing}` : ''}`;
  if (doing) return doing;
  if (view.steps[0].state === 'not-needed') return 'already on the target release';
  const failed = view.steps.find((s) => s.state === 'failed');
  // A rollback after unknown steps has only its reason.
  if (!failed) return view.rollback !== null ? row.reason : '';
  const why = row.reason || `${STEP_LABEL[failed.step]} failed`;
  return view.rollback === 'running' ? `rolling back: ${why}` : why;
}
