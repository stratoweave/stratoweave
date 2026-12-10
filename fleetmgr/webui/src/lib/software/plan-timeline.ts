// Layout for the plan timeline: the plan's windows on a wall-clock axis,
// and inside each window one cell per device in a column at its start,
// real once released, estimated before. Pure functions over the parsed
// plan; the component draws what comes out.
//
// The work splits by what it depends on, so clock ticks and status polls
// stay cheap: devices are sorted once per plan change, the geometry (axis,
// lanes, columns) is redone when the plan's times, the width or the zoom
// change, colours when statuses change, and the clock only moves the
// marker.

import { gutter } from './cells';
import {
  deviceDuration,
  deviceStart,
  type DeviceStatusRow,
  type KnownStatus,
  type PlanDevice,
  type PlanWindow
} from './model';

const HOUR = 3600;

/** Long idle stretches between windows collapse to a break this wide. */
const BREAK_W = 44;
/** A gap that would draw narrower than this stays at true scale. */
const BREAK_MIN_PX = BREAK_W * 1.5;
/** Px per hour below which the windows are too narrow to read. */
const MIN_HOUR_PX = 8;
/** A window's band stops this far before its end, so one that starts
 * right after another does not touch it. */
export const WINDOW_GAP = 6;

const MAX_SIZE = 14;
const MIN_SIZE = 3;

/** Whether w is the window a campaign without schedules runs through:
 * it opens at launch, which the controller sends as 0. */
export function opensAtLaunch(w: PlanWindow): boolean {
  return w.start <= 0;
}

/** Where a window's band starts on the axis: its start, or for one that
 * opens at launch its first device's start less a small margin, so the
 * axis does not reach back to 1970. */
export function windowStart(w: PlanWindow): number {
  if (!opensAtLaunch(w) || w.devices.length === 0) return w.start;
  let first = Infinity;
  let last = -Infinity;
  for (const d of w.devices) {
    first = Math.min(first, deviceStart(d));
    last = Math.max(last, deviceStart(d) + deviceDuration(d));
  }
  return first - Math.max(60, Math.round((last - first) * 0.05));
}

/** Where a window's band ends on the axis: its end, or for an open window
 * the last finish plus a small margin. */
export function windowEnd(w: PlanWindow): number {
  if (w.end !== null) return w.end;
  const start = windowStart(w);
  let last = start;
  for (const d of w.devices) last = Math.max(last, deviceStart(d) + deviceDuration(d));
  return Math.max(start + 60, last + Math.max(60, Math.round((last - start) * 0.05)));
}

function sameDevice(a: PlanDevice, b: PlanDevice): boolean {
  return (
    a.name === b.name &&
    a.estimatedStart === b.estimatedStart &&
    a.estimatedDuration === b.estimatedDuration &&
    a.started === b.started &&
    a.finished === b.finished
  );
}

/** Whether two plans hold the same devices at the same times, which is
 * all the geometry is built from. */
export function sameWindows(a: PlanWindow[], b: PlanWindow[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const wa = a[i];
    const wb = b[i];
    if (
      wa.start !== wb.start ||
      wa.end !== wb.end ||
      wa.schedule !== wb.schedule ||
      wa.devices.length !== wb.devices.length
    ) {
      return false;
    }
    for (let j = 0; j < wa.devices.length; j++) {
      if (!sameDevice(wa.devices[j], wb.devices[j])) return false;
    }
  }
  return true;
}

/** Returns the windows it is given, or the ones it returned last when
 * those are the same: every state poll parses a new plan, and only one
 * whose times changed should rebuild the geometry. */
export function holdWindows(): (windows: PlanWindow[]) => PlanWindow[] {
  let held: PlanWindow[] | null = null;
  return (windows) => {
    if (held === null || !sameWindows(held, windows)) held = windows;
    return held;
  };
}

export interface OrderedWindow {
  w: PlanWindow;
  /** windowStart(w). */
  start: number;
  /** windowEnd(w). */
  end: number;
  /** The devices in the order cells fill: by start, then name. */
  devices: PlanDevice[];
  /** Each device's start, in that order. */
  starts: Float64Array;
}

const byName = new Intl.Collator().compare;

/** The windows by start, each with its devices sorted once; every cell
 * size and zoom tried afterwards walks this order. */
export function orderWindows(windows: PlanWindow[]): OrderedWindow[] {
  return [...windows]
    .sort((a, b) => a.start - b.start)
    .map((w) => {
      const keyed = w.devices.map((d) => ({ d, start: deviceStart(d) }));
      keyed.sort((a, b) => a.start - b.start || byName(a.d.name, b.d.name));
      return {
        w,
        start: windowStart(w),
        end: windowEnd(w),
        devices: keyed.map((k) => k.d),
        starts: Float64Array.from(keyed, (k) => k.start)
      };
    });
}

export interface Span {
  start: number;
  end: number;
}

export interface Segment {
  start: number;
  end: number;
  /** Pixel x of start and end. */
  x: number;
  xEnd: number;
}

export interface Break {
  from: number;
  to: number;
  x: number;
  width: number;
}

export interface Axis {
  segments: Segment[];
  breaks: Break[];
  /** Total width in px, padding included. */
  width: number;
  pxPerHour: number;
  xOf: (t: number) => number;
}

/** Merge overlapping or touching spans. */
function merge(spans: Span[]): Span[] {
  const sorted = [...spans].sort((a, b) => a.start - b.start || a.end - b.end);
  const out: Span[] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
    else out.push({ ...s });
  }
  return out;
}

/** How long a stretch the axis keeps for now when no window holds it: a
 * fiftieth of the windows' time, a minute to an hour, so the marker
 * crosses about 2% of the axis before the axis moves on. */
export function anchorStep(spans: Span[]): number {
  const total = merge(spans).reduce((acc, s) => acc + s.end - s.start, 0);
  return Math.min(HOUR, Math.max(60, Math.round(total / 50)));
}

/** Where the axis's stretch for now starts: null while a window holds now,
 * else now rounded down to `step`. It changes once per step, so a clock
 * ticking inside it leaves the axis as it is. */
export function nowAnchor(spans: Span[], now: number, step: number): number | null {
  for (const s of spans) {
    if (s.start <= now && now <= s.end) return null;
  }
  return Math.floor(now / step) * step;
}

/** The spans the axis covers: the windows, and the stretch for now. */
export function axisSpans(spans: Span[], anchor: number | null, step: number): Span[] {
  return anchor === null ? spans : [...spans, { start: anchor, end: anchor + step }];
}

/** Scale (px per hour) that fits everything into `width`. Gaps count as
 * breaks first; a second pass keeps the short ones at true scale. When
 * that gives less than MIN_HOUR_PX, the breaks take most of `width`: the
 * windows then get at least as many px as the breaks, and the axis is
 * wider than `width` and scrolls. */
export function fitScale(spans: Span[], width: number, padLeft: number, padRight: number): number {
  const merged = merge(spans);
  const hours = merged.reduce((acc, s) => acc + (s.end - s.start) / HOUR, 0);
  const gaps = merged.slice(1).map((s, i) => (s.start - merged[i].end) / HOUR);
  const room = Math.max(120, width - padLeft - padRight);
  const scaleFor = (windowsPx: (breaks: number) => number) => {
    let scale = windowsPx(gaps.length) / Math.max(hours, 1 / 60);
    for (let pass = 0; pass < 2; pass++) {
      let trueHours = hours;
      let breaks = 0;
      for (const g of gaps) {
        if (g * scale <= BREAK_MIN_PX) trueHours += g;
        else breaks++;
      }
      scale = windowsPx(breaks) / Math.max(trueHours, 1 / 60);
    }
    return scale;
  };
  const fits = scaleFor((breaks) => room - breaks * BREAK_W);
  if (fits >= MIN_HOUR_PX) return fits;
  return Math.max(1, fits, scaleFor((breaks) => Math.max(room - breaks * BREAK_W, breaks * BREAK_W)));
}

export function buildAxis(spans: Span[], pxPerHour: number, padLeft: number, padRight: number): Axis {
  const merged = merge(spans);
  const segments: Segment[] = [];
  const breaks: Break[] = [];
  let x = padLeft;
  merged.forEach((s, i) => {
    if (i > 0) {
      const prev = merged[i - 1];
      const gapPx = ((s.start - prev.end) / HOUR) * pxPerHour;
      if (gapPx <= BREAK_MIN_PX) {
        x += gapPx;
      } else {
        breaks.push({ from: prev.end, to: s.start, x, width: BREAK_W });
        x += BREAK_W;
      }
    }
    const xEnd = x + ((s.end - s.start) / HOUR) * pxPerHour;
    segments.push({ start: s.start, end: s.end, x, xEnd });
    x = xEnd;
  });
  const width = x + padRight;

  function xOf(t: number): number {
    const first = segments[0];
    if (t <= first.start) return first.x - ((first.start - t) / HOUR) * pxPerHour;
    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];
      if (t <= s.end) return s.x + ((t - s.start) / HOUR) * pxPerHour;
      const next = segments[i + 1];
      if (next && t < next.start) {
        return s.xEnd + ((t - s.end) / (next.start - s.end)) * (next.x - s.xEnd);
      }
    }
    const last = segments[segments.length - 1];
    return last.xEnd + ((t - last.end) / HOUR) * pxPerHour;
  }

  return { segments, breaks, width, pxPerHour, xOf };
}

export interface Placed {
  w: PlanWindow;
  /** The window's devices in fill order, and each one's x at its start. */
  devices: PlanDevice[];
  xs: Float64Array;
  x: number;
  xEnd: number;
  lane: number;
}

/** Windows, in start order, stacked into lanes so overlapping ones sit
 * above each other; a lane's windows are at least minGap px apart. */
export function assignLanes(windows: OrderedWindow[], axis: Axis, minGap: number): Placed[] {
  const laneEnds: number[] = [];
  return windows.map((o) => {
    const x = axis.xOf(o.start);
    const xEnd = axis.xOf(o.end);
    let lane = laneEnds.findIndex((e) => e + minGap <= x);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(xEnd);
    } else {
      laneEnds[lane] = xEnd;
    }
    const xs = new Float64Array(o.starts.length);
    for (let i = 0; i < xs.length; i++) xs[i] = Math.round(axis.xOf(o.starts[i]));
    return { w: o.w, devices: o.devices, xs, x, xEnd, lane };
  });
}

export interface Column {
  /** Pixel x of the column. */
  x: number;
  /** The column holds devices[first] to devices[first + count - 1] of its
   * window, top to bottom. */
  first: number;
  count: number;
}

export interface WindowCells {
  /** The window's devices in fill order. */
  devices: PlanDevice[];
  cols: Column[];
  /** Rows in the tallest column. */
  rows: number;
  /** Devices drawn later than their start because the column at their
   * start was full and they spilled into the next. */
  displaced: number;
}

function rowsCap(size: number, pitch: number, maxStack: number): number {
  return Math.max(1, Math.floor((maxStack + gutter(size)) / pitch));
}

/** Where each device of a window wants its cell. A cell may start no
 * later than a cell before the band's end; when later starts are planned,
 * the window's starts are scaled onto that room. Clamping them instead
 * piled every start in the window's last WINDOW_GAP + size px into its
 * last column. */
function cellX(p: Placed, size: number): (x: number) => number {
  const maxX = p.xEnd - WINDOW_GAP - size;
  let last = p.x;
  for (const x of p.xs) last = Math.max(last, Math.min(p.xEnd, x));
  const k = last > maxX ? Math.max(0, maxX - p.x) / (last - p.x) : 1;
  return (x) => Math.max(p.x, Math.min(maxX, Math.round(p.x + (x - p.x) * k)));
}

/** Cells for one window: a column opens at a device's start and takes
 * every later start that falls within one pitch of it, so starts a cell's
 * width apart share a column instead of overlapping. A full column spills
 * into the next, so a crowded window degrades into a packed fill. */
function layoutCells(p: Placed, size: number, pitch: number, cap: number): WindowCells {
  const at = cellX(p, size);
  const cols: Column[] = [];
  let rows = 0;
  let displaced = 0;
  let col: Column | null = null;
  for (let i = 0; i < p.xs.length; i++) {
    const wanted = at(p.xs[i]);
    if (col === null || wanted >= col.x + pitch || col.count >= cap) {
      const x: number = col === null ? wanted : Math.max(wanted, col.x + pitch);
      if (x !== wanted) displaced++;
      col = { x, first: i, count: 0 };
      cols.push(col);
    }
    col.count++;
    if (col.count > rows) rows = col.count;
  }
  return { devices: p.devices, cols, rows, displaced };
}

/** layoutCells with columns taller than `cap` when spills would carry
 * cells past the window's end: the least cap that keeps them inside. */
function fitCells(p: Placed, size: number, pitch: number, cap: number): WindowCells {
  const lastX = Math.max(p.x, p.xEnd - WINDOW_GAP - size);
  const fits = (c: WindowCells) => c.cols.length === 0 || c.cols[c.cols.length - 1].x <= lastX;
  const first = layoutCells(p, size, pitch, cap);
  if (fits(first)) return first;
  // A cap of all the devices never spills, so hi always fits.
  let lo = cap;
  let hi = p.xs.length;
  let best: WindowCells | null = null;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    const c = layoutCells(p, size, pitch, mid);
    if (fits(c)) {
      hi = mid;
      best = c;
    } else {
      lo = mid;
    }
  }
  return best ?? layoutCells(p, size, pitch, hi);
}

/** layoutCells' walk without building anything: whether some device
 * would be displaced at this size. */
function displaces(p: Placed, size: number, pitch: number, cap: number): boolean {
  const at = cellX(p, size);
  let open = false;
  let colX = 0;
  let count = 0;
  for (let i = 0; i < p.xs.length; i++) {
    const wanted = at(p.xs[i]);
    if (!open || wanted >= colX + pitch || count >= cap) {
      if (open && wanted < colX + pitch) return true;
      open = true;
      colX = wanted;
      count = 0;
    }
    count++;
  }
  return false;
}

/** The largest cell from MAX_SIZE down whose columns stay under maxStack
 * px with no device displaced; failing that, the smallest cell, with
 * spills and taller columns. Columns open at a device's own start, so
 * evenly spaced rounds merge evenly at any size. */
export function fitCellSize(placed: Placed[], maxStack: number): number {
  for (let size = MAX_SIZE; size >= MIN_SIZE; size--) {
    const pitch = size + gutter(size);
    const cap = rowsCap(size, pitch, maxStack);
    if (!placed.some((p) => displaces(p, size, pitch, cap))) return size;
  }
  return MIN_SIZE;
}

export interface CellLayout {
  size: number;
  pitch: number;
  windows: WindowCells[];
}

export function layoutAt(placed: Placed[], size: number, maxStack: number): CellLayout {
  const pitch = size + gutter(size);
  const cap = rowsCap(size, pitch, maxStack);
  return { size, pitch, windows: placed.map((p) => fitCells(p, size, pitch, cap)) };
}

export interface Fit {
  axis: Axis;
  placed: Placed[];
  /** The cell size this zoom gives. */
  size: number;
}

/** Fits of the windows into `width`, one per zoom, made when first asked
 * for and kept: picking the zoom tries several, and the chosen one is
 * then laid out without trying it again. */
export function fitter(
  windows: OrderedWindow[],
  spans: Span[],
  width: number,
  padLeft: number,
  padRight: number,
  maxStack: number
): (zoom: number) => Fit {
  const scale = fitScale(spans, width, padLeft, padRight);
  const fits = new Map<number, Fit>();
  return (zoom) => {
    let fit = fits.get(zoom);
    if (fit === undefined) {
      const axis = buildAxis(spans, scale * zoom, padLeft, padRight);
      const placed = assignLanes(windows, axis, WINDOW_GAP);
      fit = { axis, placed, size: fitCellSize(placed, maxStack) };
      fits.set(zoom, fit);
    }
    return fit;
  };
}

/** The least zoom whose cells are at least `readable` px; a crowded plan
 * can stay small at every zoom, then the least zoom with the largest
 * cells, so zooming in never costs the overview for nothing. */
export function pickZoom(zooms: number[], readable: number, fit: (zoom: number) => Fit): number {
  let best = { zoom: zooms[0], size: 0 };
  for (const zoom of zooms) {
    const size = fit(zoom).size;
    if (size >= readable) return zoom;
    if (size > best.size) best = { zoom, size };
  }
  return best.zoom;
}

/** Cells as one SVG path per kind, a square per cell, so a grid of any size
 * is a few nodes. kindOf gives a device's kind by its name. */
export function cellPaths<K extends string>(
  grids: { cells: WindowCells; gy: number }[],
  kindOf: (name: string) => K,
  size: number,
  pitch: number
): Partial<Record<K, string>> {
  const parts: Partial<Record<K, string[]>> = {};
  for (const { cells, gy } of grids) {
    for (const col of cells.cols) {
      for (let row = 0; row < col.count; row++) {
        const kind = kindOf(cells.devices[col.first + row].name);
        const y = gy + row * pitch;
        (parts[kind] ??= []).push(`M${col.x} ${y}h${size}v${size}h${-size}z`);
      }
    }
  }
  const out: Partial<Record<K, string>> = {};
  for (const [kind, d] of Object.entries(parts) as [K, string[]][]) out[kind] = d.join('');
  return out;
}

/** Index of the column covering pixel x, or -1. Columns are in x order. */
export function columnAt(cols: Column[], x: number, size: number): number {
  let lo = 0;
  let hi = cols.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = cols[mid];
    if (x < c.x) hi = mid - 1;
    else if (x >= c.x + size) lo = mid + 1;
    else return mid;
  }
  return -1;
}

/** The device in column `col`, row `row` of a window, if there is one. */
export function cellAt(layout: WindowCells, col: number, row: number): PlanDevice | null {
  const c = layout.cols[col];
  return c !== undefined && row >= 0 && row < c.count ? layout.devices[c.first + row] : null;
}

/** A cell: the window as laid out, its column and its row. */
export interface CellPos {
  win: number;
  col: number;
  row: number;
}

/** Every column of cells, left to right; columns at the same x keep the
 * order of their windows. */
function columnOrder(layouts: WindowCells[]): { win: number; col: number }[] {
  return layouts
    .flatMap((l, win) => l.cols.flatMap((c, col) => (c.count > 0 ? [{ win, col, x: c.x }] : [])))
    .sort((a, b) => a.x - b.x || a.win - b.win)
    .map(({ win, col }) => ({ win, col }));
}

/** Where a device's cell is. */
export function cellOf(layouts: WindowCells[], name: string): CellPos | null {
  for (let win = 0; win < layouts.length; win++) {
    const l = layouts[win];
    for (let col = 0; col < l.cols.length; col++) {
      const c = l.cols[col];
      for (let row = 0; row < c.count; row++) {
        if (l.devices[c.first + row].name === name) return { win, col, row };
      }
    }
  }
  return null;
}

/** The first cell at or right of x, else the first cell: where the keys
 * start when no device is picked. */
export function firstCellFrom(layouts: WindowCells[], x: number): CellPos | null {
  const order = columnOrder(layouts);
  const at = order.find((o) => layouts[o.win].cols[o.col].x >= x) ?? order[0];
  return at === undefined ? null : { ...at, row: 0 };
}

/** The cell a key moves to: up and down within the column, left and right
 * to the column before or after, across windows, keeping the row as far as
 * that column reaches; Home and End to the first and the last cell. null
 * when there is none that way, or for another key. */
export function cellStep(layouts: WindowCells[], at: CellPos, key: string): CellPos | null {
  const column = layouts[at.win]?.cols[at.col];
  if (column === undefined) return null;
  const order = columnOrder(layouts);
  switch (key) {
    case 'ArrowUp':
      return at.row > 0 ? { ...at, row: at.row - 1 } : null;
    case 'ArrowDown':
      return at.row + 1 < column.count ? { ...at, row: at.row + 1 } : null;
    case 'ArrowLeft':
    case 'ArrowRight': {
      const i = order.findIndex((o) => o.win === at.win && o.col === at.col);
      const next = order[i + (key === 'ArrowRight' ? 1 : -1)];
      if (i < 0 || next === undefined) return null;
      return { ...next, row: Math.min(at.row, layouts[next.win].cols[next.col].count - 1) };
    }
    case 'Home':
      return order.length > 0 ? { ...order[0], row: 0 } : null;
    case 'End': {
      const last = order[order.length - 1];
      return last === undefined ? null : { ...last, row: layouts[last.win].cols[last.col].count - 1 };
    }
    default:
      return null;
  }
}

const TICK_STEPS = [60, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800];

/** The smallest tick step that keeps ticks at least minPx apart. */
export function tickStep(pxPerHour: number, minPx = 72): number {
  for (const s of TICK_STEPS) {
    if ((s / HOUR) * pxPerHour >= minPx) return s;
  }
  return TICK_STEPS[TICK_STEPS.length - 1];
}

/** Seconds the local clock is ahead of UTC at t. */
function localOffset(t: number): number {
  return -new Date(t * 1000).getTimezoneOffset() * 60;
}

/** Tick times: multiples of `step` on the local clock inside each
 * segment. A tick that would sit on top of the previous one is skipped. */
export function axisTicks(axis: Axis, step: number): number[] {
  const out: number[] = [];
  let lastX = -Infinity;
  for (const s of axis.segments) {
    const off = localOffset(s.start);
    for (let t = Math.ceil((s.start + off) / step) * step - off; t <= s.end; t += step) {
      const x = axis.xOf(t);
      if (x - lastX < 24) continue;
      out.push(t);
      lastX = x;
    }
  }
  return out;
}

const DONE = new Set<KnownStatus>(['succeeded', 'failed', 'rolled-back', 'not-started', 'up-to-date']);

/** Share of a window's devices that have settled, 0..1. */
export function windowDone(w: PlanWindow, rows: Map<string, DeviceStatusRow>): number {
  if (w.devices.length === 0) return 0;
  let done = 0;
  for (const d of w.devices) {
    if (DONE.has(rows.get(d.name)?.status ?? 'pending')) done++;
  }
  return done / w.devices.length;
}
