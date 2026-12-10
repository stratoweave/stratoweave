<script lang="ts">
  import { CELL_LABEL, cellFillCss, type CellKind } from '#lib/software/cells.ts';
  import type { CampaignCounters } from '#lib/software/model.ts';
  import { progressOf, type RowCounts } from '#lib/software/progress.ts';

  interface Props {
    counters: CampaignCounters | null;
    /** What the last rows read split further; without rows, rolled back
     * counts as failed, and down and not answered as held. */
    rows?: RowCounts;
    /** compact: the bar alone; otherwise the bar over one line of counts. */
    compact?: boolean;
  }

  let { counters, rows = {}, compact = false }: Props = $props();

  interface Segment {
    kind: CellKind;
    n: number;
    hint: string;
    pulse?: boolean;
    /** Listed in the legend only while it counts any member. */
    situational?: boolean;
  }

  // The plan timeline's kinds, in its order and colours: this legend is the
  // key to its cells too. It lists the usual entries, zero or not, so they
  // do not shift as a count crosses zero, and the situational ones while
  // they count any member; the bar only draws the non-empty ones.
  let segments = $derived.by((): Segment[] => {
    if (counters === null) return [];
    const p = progressOf(counters, rows);
    return [
      { kind: 'upgraded', n: p.upgraded, hint: 'upgraded by this campaign' },
      {
        kind: 'up-to-date',
        n: p.upToDate,
        hint: 'ran the target release already: nothing to install',
        situational: true
      },
      { kind: 'in-progress', n: p.inProgress, hint: 'upgrading now', pulse: true },
      { kind: 'failed', n: p.failed, hint: 'failed: may need a hand' },
      { kind: 'rolled-back', n: p.rolledBack, hint: 'rolled back: back on its old release', situational: true },
      {
        kind: 'held',
        n: p.held,
        hint: 'may not start now: behind a group member, vetoed or over the failure budget',
        situational: true
      },
      { kind: 'down', n: p.down, hint: 'held: the device or its flotilla cannot be reached', situational: true },
      {
        kind: 'not-answered',
        n: p.notAnswered,
        hint: 'has not said whether it needs the upgrade',
        situational: true
      },
      { kind: 'waiting', n: p.waiting, hint: 'needs the upgrade and waits for its turn' }
    ];
  });
  let bars = $derived(segments.filter((s) => s.n > 0));
  let listed = $derived(segments.filter((s) => s.n > 0 || !s.situational));
  let label = $derived(segments.map((s) => `${s.n} ${CELL_LABEL[s.kind]}`).join(', '));

  function width(n: number, total: number): string {
    return total > 0 ? `${(n / total) * 100}%` : '0%';
  }
</script>

{#if counters !== null}
  {@const total = counters.total}
  <div class="progress">
    <div
      class="bar"
      role="img"
      aria-label={`${total} devices: ${label}`}
    >
      {#each bars as s, i (s.kind)}
        <div
          class="seg"
          class:pulse={s.pulse}
          class:separated={i < bars.length - 1}
          style:width={width(s.n, total)}
          style:background={cellFillCss(s.kind)}
          title={s.hint}
        ></div>
      {/each}
    </div>
    {#if !compact}
      <div class="legend">
        {#each listed as s (s.kind)}
          <div class="entry" class:empty={s.n === 0} title={s.hint}>
            <span class="swatch" style:background={cellFillCss(s.kind)}></span>
            <span class="name">{CELL_LABEL[s.kind]}</span>
            <span class="n tn">{s.n.toLocaleString()}</span>
          </div>
        {/each}
      </div>
    {/if}
  </div>
{/if}

<style>
  .progress {
    display: grid;
    gap: 8px;
  }

  .bar {
    display: flex;
    height: 7px;
    border-radius: var(--sw-radius-xs);
    overflow: hidden;
    background: var(--sw-bg-deep);
  }

  .seg {
    height: 100%;
    transition: width 0.4s ease;
  }

  .seg.separated {
    border-right: 1px solid var(--sw-bg-deep);
  }

  .seg.pulse {
    animation: seg-pulse 1.6s ease-in-out infinite;
  }

  .legend {
    display: flex;
    gap: 4px 18px;
    flex-wrap: wrap;
  }

  .entry {
    display: flex;
    align-items: baseline;
    gap: 6px;
  }

  .swatch {
    width: 9px;
    height: 9px;
    border-radius: var(--sw-radius-xs);
    align-self: center;
  }

  /* A zero entry recedes by colour, not opacity, so it keeps 4.5:1. */
  .entry.empty .name,
  .entry.empty .n {
    color: var(--sw-text-muted);
    font-weight: 400;
  }

  .entry.empty .swatch {
    opacity: 0.5;
  }

  .name {
    font-size: var(--sw-text-sm);
    color: var(--sw-text-secondary);
  }

  .n {
    font-size: var(--sw-text-sm);
    font-weight: 600;
    color: var(--sw-text-primary);
  }

  @keyframes seg-pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.55;
    }
  }
</style>
