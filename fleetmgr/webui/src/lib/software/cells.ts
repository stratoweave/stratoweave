// The palette of the plan timeline's device cells, which the progress bar
// shares for the states it has in common.

import type { DeviceStatusRow } from './model';
import type { PrepareState, PrepareView } from './prepare';

/** What a cell shows of its device: its status, or why the campaign holds
 * it when it waits. */
export type CellKind =
  | 'upgraded'
  | 'up-to-date'
  | 'in-progress'
  | 'failed'
  | 'rolled-back'
  | 'waiting'
  | 'not-answered'
  | 'held'
  | 'down';

/** Each kind's cell fill. The design tokens go by var(), so they follow
 * app.css and must be set through CSS, not an SVG presentation attribute;
 * the rest are the cells' own. Waiting and not answered stay dim: most
 * members wait before a run, and brighter they would read as one heavy
 * block. */
export const CELL_COLOR: Record<CellKind, string> = {
  upgraded: 'var(--sw-success)',
  // Done like upgraded, but dimmer: the device was on the target release
  // already.
  'up-to-date': '#15803d',
  'in-progress': 'var(--sw-accent)',
  failed: 'var(--sw-danger)',
  // Failed's red, but striped: see STRIPED.
  'rolled-back': 'var(--sw-danger)',
  // A device that needs the upgrade and waits for its turn.
  waiting: '#1d2c49',
  // A device that has not said whether it needs the upgrade.
  'not-answered': '#2e3f63',
  // Held behind a member of its groups, or by the failure budget.
  held: '#b45309',
  // Held because it, or its flotilla, cannot be reached.
  down: '#64748b'
};

export const CELL_LABEL: Record<CellKind, string> = {
  upgraded: 'upgraded',
  'up-to-date': 'up to date',
  'in-progress': 'in progress',
  failed: 'failed',
  'rolled-back': 'rolled back',
  waiting: 'waiting',
  'not-answered': 'not answered',
  held: 'held',
  down: 'down'
};

/** The legend's order. */
export const CELL_KINDS = Object.keys(CELL_COLOR) as CellKind[];

/** The kinds drawn as stripes of their colour over a dim fill of it, not
 * solid. A rolled back device is back on its old release, a failed one may
 * need a hand. Every solid colour near failed's red looked like failed, or
 * like amber or violet that other cells use, for colour-blind eyes most.
 * Stripes tell them apart without a colour of their own. */
export const STRIPED: ReadonlySet<string> = new Set<CellKind>(['rolled-back']);

/** A striped kind's stripes: diagonal, of its colour, on a tile this wide,
 * over its colour at this opacity. The cells' SVG pattern and the CSS of
 * swatches and bars draw the same. */
export const STRIPE = { tile: 4, width: 1.4, dim: 0.35 } as const;

/** A colour's stripes as a CSS background. */
export function stripesCss(color: string): string {
  const dim = `color-mix(in srgb, ${color} ${STRIPE.dim * 100}%, transparent)`;
  // The stripes of the pattern lie this far apart, across them.
  const step = STRIPE.tile / Math.SQRT2;
  return `repeating-linear-gradient(135deg, ${color} 0 ${STRIPE.width}px, ${dim} ${STRIPE.width}px ${step}px)`;
}

/** A cell kind's fill as a CSS background, for a swatch or a bar. */
export function cellFillCss(kind: CellKind): string {
  return STRIPED.has(kind) ? stripesCss(CELL_COLOR[kind]) : CELL_COLOR[kind];
}

/** A member's cell: down or held when the campaign holds it for that, its
 * status otherwise. A member the state does not mention yet has not
 * answered. */
export function cellKind(row: DeviceStatusRow | undefined): CellKind {
  if (row === undefined) return 'not-answered';
  if (row.held === 'down' || row.held === 'flotilla-down') return 'down';
  if (row.held !== null && row.held !== 'not-answered') return 'held';
  switch (row.status) {
    case 'succeeded':
      return 'upgraded';
    case 'up-to-date':
    case 'in-progress':
    case 'failed':
    case 'rolled-back':
      return row.status;
    // Counted as failed: an earlier attempt failed its rollback.
    case 'not-started':
      return 'failed';
    case 'upgrade-needed':
      return 'waiting';
    default:
      return 'not-answered';
  }
}

/** Gutter width for a cell size: 1 px up to 8 px cells, then an eighth. */
export function gutter(size: number): number {
  return Math.max(1, Math.round(size / 8));
}

// Preparing ahead, in a violet the rest of the page does not use. Its
// states differ by lightness, so they read without hue: scheduled sits
// near the waiting navy, released dims once the window run takes over,
// prepared clears 3:1 against the grid and preparing is the lightest.
// Amber is a failed prepare: a warning only, as the device copies its
// image in its window instead. A lighter amber is a prepare that failed for
// a transient reason and that the device tries again.
export const PREPARE_COLOR: Record<PrepareState, string> = {
  scheduled: '#262b52',
  preparing: '#ddd6fe',
  retrying: '#fcd34d',
  prepared: '#7b6fd6',
  failed: '#f59e0b',
  released: '#463f86'
};

/** What a waiting member's cell shows instead when it prepares ahead and
 * its prepare has started: whether its image is ready for its window. */
export type ReadyKind = 'prepared' | 'preparing' | 'prepare-retrying' | 'prepare-failed';

export const READY_COLOR: Record<ReadyKind, string> = {
  prepared: PREPARE_COLOR.prepared,
  preparing: PREPARE_COLOR.preparing,
  'prepare-retrying': PREPARE_COLOR.retrying,
  'prepare-failed': PREPARE_COLOR.failed
};

export const READY_LABEL: Record<ReadyKind, string> = {
  prepared: 'ready: image prepared',
  preparing: 'preparing',
  'prepare-retrying': 'prepare retrying',
  'prepare-failed': 'prepare failed, copies in its window'
};

/** The legend's order, after the cell kinds. */
export const READY_KINDS = Object.keys(READY_COLOR) as ReadyKind[];

/** A prepare's ready kind; null before it starts and once the member's
 * window run has. */
export function readyKind(view: PrepareView | undefined): ReadyKind | null {
  switch (view?.state) {
    case 'prepared':
    case 'preparing':
      return view.state;
    case 'retrying':
      return 'prepare-retrying';
    case 'failed':
      return 'prepare-failed';
    default:
      return null;
  }
}
