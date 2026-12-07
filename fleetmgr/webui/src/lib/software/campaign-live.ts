// The campaign page's live data: the loader's snapshot, kept fresh by one
// tick every FAST_MS that decides what to read. A campaign of up to
// FAST_ENTRY_LIMIT members gets its state node every tick; a larger one
// its counters every tick, and its state every slow gap, or half a gap
// after the last one when `failed` moved. The config comes every slow gap
// with content=config, which is also how an outside change or a deletion
// shows. The slow gap is SLOW_MS, or SLOW_COST times the last state read
// when that is longer: at 100k members the state is 22 MB and takes the
// server over a second, during which it answers no other read. Without
// published state a small campaign's tick reads the whole entry, which
// tells a campaign that has not reported yet from one that was deleted; a
// large one reads its counters until they appear.
//
// Every read takes a sequence number when it starts. What it brings back
// is used only if it is newer than what is shown of its kind, started
// after the page's last write, and is for the campaign still on the page;
// reads that can no longer count are aborted.
//
// When SILENT_TICKS ticks in a row get no answer, the view says so: what
// it shows is the last that fleetmgr said. A hidden tab does not tick, so
// it never counts as silent.

import { nextSeq } from '#lib/core/polling/poller.ts';
import { withSignal } from '#lib/core/restconf/client.ts';
import { FAST_ENTRY_LIMIT, fetchCampaignEntry, fetchCampaignState, fetchCounters } from './counters';
import type { CampaignConfig, CampaignCounters, StateParts } from './model';

export const FAST_MS = 1500;
export const SLOW_MS = 12_000;
export const SLOW_COST = 20;
/** Ticks in a row without an answer before the page says it has none. */
export const SILENT_TICKS = 3;

export interface LiveView {
  name: string;
  /** undefined until a read succeeds; null when there is no such campaign. */
  config: CampaignConfig | null | undefined;
  /** The sequence number of the newest read that got through. */
  seq: number;
  /** null while the campaign has published no state. */
  state: StateParts | null;
  counters: CampaignCounters | null;
  /** When fleetmgr last answered a read, ms; null before it has. */
  answeredAt: number | null;
  /** SILENT_TICKS ticks in a row got no answer: what is shown may be out
   * of date. */
  silent: boolean;
}

interface Stamped<T> {
  seq: number;
  value: T;
}

function sameConfig(a: CampaignConfig | null | undefined, b: CampaignConfig | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (Object.keys(a) as (keyof CampaignConfig)[]).every((key) => {
    const x = a[key];
    const y = b[key];
    return Array.isArray(x) && Array.isArray(y) ? x.length === y.length && x.every((v, i) => v === y[i]) : x === y;
  });
}

export class CampaignLive {
  private name = '';
  private config: Stamped<CampaignConfig | null | undefined> = { seq: 0, value: undefined };
  private state: Stamped<StateParts | null> = { seq: 0, value: null };
  private counters: Stamped<CampaignCounters | null> = { seq: 0, value: null };
  /** Reads that started before this are dropped: they may predate a write. */
  private barrier = 0;
  private aborter = new AbortController();
  private stateRead: Promise<void> | null = null;
  /** When the last state and config reads started, ms. */
  private stateAt = 0;
  private configAt = 0;
  private slowGap = SLOW_MS;
  private lastFailed: number | null = null;
  private failedMoved = false;
  private disposed = false;
  /** Ticks in a row without an answer, and when the last answer came. */
  private silentTicks = 0;
  private answeredAt: number | null = null;

  constructor(
    private readonly onchange: (view: LiveView) => void,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly clock: () => number = Date.now
  ) {}

  /** The loader's data: on open, after navigation or a refresh.
   * `config` undefined means the load failed: what is shown stays and the
   * ticks keep trying. Another campaign starts from nothing. */
  load(name: string, seq: number, config: CampaignConfig | null | undefined, state: StateParts | null): void {
    if (this.disposed) return;
    if (name !== this.name) this.reset(name);
    if (config !== undefined && seq >= this.barrier) {
      const t = this.clock();
      this.silentTicks = 0;
      this.answeredAt = t;
      if (this.applyConfig(seq, config)) this.configAt = t;
      if (this.applyState(seq, state)) this.stateAt = t;
    }
    this.emit();
  }

  /** One round of reads. Never rejects. */
  async tick(): Promise<void> {
    const name = this.name;
    const config = this.config.value;
    if (this.disposed || name === '' || config === null) return;
    const signal = this.aborter.signal;
    let answered = false;
    try {
      const large = config !== undefined && config.devices.length > FAST_ENTRY_LIMIT;
      if (config === undefined || (this.state.value === null && !large)) {
        await this.readEntry(name, false, signal);
        answered = true;
      } else {
        const t = this.clock();
        const reads: Promise<void>[] = [];
        if (this.state.value === null) reads.push(this.awaitState(name, signal));
        else reads.push(this.stateDue(config, t) ? this.readState() : this.readCounters(name, signal));
        if (t - this.configAt >= this.slowGap) reads.push(this.readEntry(name, true, signal));
        answered = (await Promise.allSettled(reads)).some((r) => r.status === 'fulfilled');
      }
    } catch {
      // keep what is shown; the next tick tries again
    }
    // Reads cancelled by a write or by another campaign say nothing of
    // the server.
    if (!signal.aborted && name === this.name) this.heard(answered);
  }

  /** Counts the ticks without an answer; the view changes when the page
   * becomes silent or hears again. */
  private heard(answered: boolean): void {
    const wasSilent = this.silentTicks >= SILENT_TICKS;
    if (answered) {
      this.silentTicks = 0;
      this.answeredAt = this.clock();
    } else {
      this.silentTicks += 1;
    }
    if ((this.silentTicks >= SILENT_TICKS) !== wasSilent) this.emit();
  }

  /** A write went through: drop and cancel the reads that started before
   * it. The page calls reload right after. */
  wrote(): void {
    this.barrier = nextSeq();
    this.abortReads();
  }

  /** Read the whole entry now and show it. Never rejects: on a failure
   * the ticks try again. */
  async reload(): Promise<void> {
    if (this.disposed || this.name === '') return;
    try {
      await this.readEntry(this.name, false, this.aborter.signal);
    } catch {
      // keep what is shown
    }
  }

  dispose(): void {
    this.disposed = true;
    this.abortReads();
  }

  view(): LiveView {
    const counters =
      this.counters.seq > this.state.seq ? this.counters.value : (this.state.value?.counters ?? null);
    return {
      name: this.name,
      config: this.config.value,
      seq: Math.max(this.config.seq, this.state.seq, this.counters.seq),
      state: this.state.value,
      counters,
      answeredAt: this.answeredAt,
      silent: this.silentTicks >= SILENT_TICKS
    };
  }

  private reset(name: string): void {
    this.abortReads();
    this.name = name;
    this.config = { seq: 0, value: undefined };
    this.state = { seq: 0, value: null };
    this.counters = { seq: 0, value: null };
    this.barrier = 0;
    this.stateAt = 0;
    this.configAt = 0;
    this.slowGap = SLOW_MS;
    this.lastFailed = null;
    this.failedMoved = false;
    this.silentTicks = 0;
    this.answeredAt = null;
  }

  private abortReads(): void {
    this.aborter.abort();
    this.aborter = new AbortController();
    this.stateRead = null;
  }

  private current(name: string, seq: number): boolean {
    return !this.disposed && name === this.name && seq >= this.barrier;
  }

  private stateDue(config: CampaignConfig, t: number): boolean {
    if (config.devices.length <= FAST_ENTRY_LIMIT) return true;
    const since = t - this.stateAt;
    return since >= this.slowGap || (this.failedMoved && since >= this.slowGap / 2);
  }

  /** The state node. Whoever asks while it is in flight gets the same read. */
  private readState(): Promise<void> {
    if (this.stateRead !== null) return this.stateRead;
    const name = this.name;
    const signal = this.aborter.signal;
    const seq = nextSeq();
    const started = this.clock();
    this.stateAt = started;
    this.failedMoved = false;
    const read = (async () => {
      const parts = await fetchCampaignState(name, withSignal(signal, this.fetchFn));
      if (!this.current(name, seq)) return;
      this.slowGap = Math.max(SLOW_MS, SLOW_COST * (this.clock() - started));
      if (parts === null) {
        // Gone: not published any more, or the campaign was deleted.
        await this.readEntry(name, false, signal);
        return;
      }
      if (this.applyState(seq, parts)) this.emit();
    })();
    this.stateRead = read;
    const done = () => {
      if (this.stateRead === read) this.stateRead = null;
    };
    read.then(done, done);
    return read;
  }

  private async readCounters(name: string, signal: AbortSignal): Promise<void> {
    const seq = nextSeq();
    const counters = await fetchCounters(name, withSignal(signal, this.fetchFn));
    if (!this.current(name, seq)) return;
    if (counters === null) {
      await this.readEntry(name, false, signal);
      return;
    }
    if (this.applyCounters(seq, counters)) this.emit();
  }

  /** A large campaign without published state: its counters show when it
   * has some, then the state is read. */
  private async awaitState(name: string, signal: AbortSignal): Promise<void> {
    const counters = await fetchCounters(name, withSignal(signal, this.fetchFn));
    if (counters !== null && name === this.name) await this.readState();
  }

  /** The entry, config only or with its state. A 404 means the campaign
   * was deleted. */
  private async readEntry(name: string, configOnly: boolean, signal: AbortSignal): Promise<void> {
    const seq = nextSeq();
    this.configAt = this.clock();
    const entry = await fetchCampaignEntry(name, configOnly, withSignal(signal, this.fetchFn));
    if (!this.current(name, seq)) return;
    this.applyConfig(seq, entry === null ? null : entry.config);
    if (!configOnly && entry !== null && this.applyState(seq, entry.state)) this.stateAt = this.clock();
    this.emit();
  }

  private applyConfig(seq: number, value: CampaignConfig | null): boolean {
    if (seq <= this.config.seq) return false;
    // An unchanged config keeps its object, so nothing on the page redraws.
    this.config = { seq, value: sameConfig(this.config.value, value) ? (this.config.value ?? null) : value };
    return true;
  }

  private applyState(seq: number, value: StateParts | null): boolean {
    if (seq <= this.state.seq) return false;
    const newest = seq > this.counters.seq;
    this.state = { seq, value };
    if (newest && value?.counters) this.observe(value.counters);
    return true;
  }

  private applyCounters(seq: number, value: CampaignCounters): boolean {
    if (seq <= this.counters.seq || seq <= this.state.seq) return false;
    this.counters = { seq, value };
    this.observe(value);
    return true;
  }

  /** Failure tracking, from counters newer than any before. */
  private observe(c: CampaignCounters): void {
    if (this.lastFailed !== null && c.failed !== this.lastFailed) this.failedMoved = true;
    this.lastFailed = c.failed;
  }

  private emit(): void {
    if (!this.disposed) this.onchange(this.view());
  }
}

/** What a screen reader is told of the campaign as polled: the changes in
 * these, and nothing else. */
export interface LiveFacts {
  /** running, planned or paused. */
  mode: string;
  failed: number;
  overBudget: boolean;
  /** Running with no device in flight or left to go. */
  idle: boolean;
  /** What to say when it goes idle. */
  idleText: string;
}

export const ANNOUNCE_GAP_MS = 15_000;

/** The changes worth announcing from one reading to a later one. */
export function liveChanges(from: LiveFacts, to: LiveFacts): string[] {
  const lines: string[] = [];
  if (to.mode !== from.mode) lines.push(`Campaign ${to.mode}.`);
  if (to.failed > from.failed) {
    const more = to.failed - from.failed;
    lines.push(
      `${more.toLocaleString()} more ${more === 1 ? 'device' : 'devices'} failed, ${to.failed.toLocaleString()} in all.`
    );
  }
  if (to.overBudget && !from.overBudget) lines.push('Failure budget exceeded: no more devices start.');
  if (to.idle && !from.idle) lines.push(to.idleText);
  return lines;
}

/** Says the polled changes at most once every gap, each time all that
 * changed since it last spoke: a burst of failures is one announcement,
 * and a change undone in between is none. */
export class Announcer {
  /** The facts as last told, or as first read. */
  private told: LiveFacts | null = null;
  private latest: LiveFacts | null = null;
  private spokeAt = -Infinity;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly say: (text: string) => void,
    private readonly gap: number = ANNOUNCE_GAP_MS,
    private readonly clock: () => number = Date.now
  ) {}

  /** The facts as now shown. The first ones after a reset say nothing. */
  update(facts: LiveFacts): void {
    this.latest = facts;
    if (this.told === null) {
      this.told = facts;
      return;
    }
    if (this.timer !== null) return;
    // Fewer failures, or work again, are not told, but count from here.
    if (liveChanges(this.told, facts).length === 0) {
      this.told = facts;
      return;
    }
    this.timer = setTimeout(() => this.speak(), Math.max(0, this.spokeAt + this.gap - this.clock()));
  }

  /** Another campaign: its first facts say nothing. */
  reset(): void {
    this.dispose();
    this.told = null;
    this.latest = null;
  }

  dispose(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private speak(): void {
    this.timer = null;
    if (this.told === null || this.latest === null) return;
    const lines = liveChanges(this.told, this.latest);
    this.told = this.latest;
    if (lines.length === 0) return;
    this.spokeAt = this.clock();
    this.say(lines.join(' '));
  }
}
