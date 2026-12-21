<script lang="ts">
  import { countDevices, type Change, type ModelUpgrade, type ReleaseLine } from '#lib/software/campaign-images.ts';
  import { devicesText } from '#lib/software/groups.ts';

  // What a new campaign will have, next to the form that creates it.
  interface Props {
    upgrades: ModelUpgrade[];
    /** How many selected devices have not reported a model. */
    noModel: number;
    /** The schedule that each device of the campaign is bound to; '' for
     * none. */
    bindings: string[];
    /** The schedules there are. */
    schedules: string[];
    defaultSchedule: string;
  }

  let { upgrades, noModel, bindings, schedules, defaultSchedule }: Props = $props();

  const CHANGES: Change[] = ['upgrade', 'unknown', 'downgrade', 'same'];
  const CHANGE_NOTE: Record<Change, string> = {
    upgrade: '',
    unknown: '',
    downgrade: 'downgrade',
    same: 'already on it'
  };

  /** Each model with its image, and the releases it installs over: one
   * row for each kind of change. */
  let installed = $derived(
    upgrades.flatMap(({ model, image, lines }) => {
      const rows = CHANGES.flatMap((change) => {
        const of = lines.filter((l) => l.included && l.change === change);
        if (of.length === 0) return [];
        const versions = of.map((l) => l.version || 'unknown');
        const from = versions.length === 1 ? versions[0] : `${versions[0]}–${versions[versions.length - 1]}`;
        return [{ change, from, count: of.reduce((n, l) => n + l.devices.length, 0) }];
      });
      return image !== null && rows.length > 0 ? [{ model, image, rows }] : [];
    })
  );

  /** Why the other selected devices are not in it. */
  let leftOut = $derived.by((): [string, number][] => {
    const out = (test: (line: ReleaseLine) => boolean) => countDevices(upgrades, (l) => !l.included && test(l));
    const rows: [string, number][] = [
      ['already on their image', out((l) => l.change === 'same')],
      ['on a newer release', out((l) => l.change === 'downgrade')],
      ['no image for their model', out((l) => l.change === null)],
      ['no model reported', noModel],
      ['not ticked', out((l) => l.change === 'upgrade' || l.change === 'unknown')]
    ];
    return rows.filter(([, n]) => n > 0);
  });

  /** Where the devices get their windows, most devices first. When none
   * has a schedule, the window is always open. */
  let windows = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const own of bindings) {
      const name = own || defaultSchedule;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const always = counts.size === 1 && counts.has('');
    return [...counts]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => {
        if (!name) return { name: 'no schedule', note: always ? 'always open' : 'no window', bad: !always, count };
        const missing = !schedules.includes(name);
        const note = missing ? 'missing, no window' : name === defaultSchedule ? 'default' : '';
        return { name, note, bad: missing, count };
      });
  });
</script>

{#snippet heading(title: string, count: number)}
  <h3 class="row">
    <span class="kick">{title}</span>
    <span class="dim tn">{devicesText(count)}</span>
  </h3>
{/snippet}

<section class="card review" aria-labelledby="review-title">
  <h2 class="panel-title" id="review-title">Review</h2>

  {@render heading('Upgrades', bindings.length)}
  <ul>
    {#each installed as { model, image, rows } (model)}
      <li class="model">
        <span class="mono">{model}</span>
        <span class="mono file">{image.name}</span>
        {#each rows as { change, from, count } (change)}
          <span class="row" class:warning={change === 'downgrade'}>
            <span>
              <span class="mono">{from}</span>
              <span aria-hidden="true">→</span><span class="sr-only">to</span>
              <span class="mono">{image.version}</span>
              {CHANGE_NOTE[change]}
            </span>
            <span class="tn">{count.toLocaleString()}</span>
          </span>
        {/each}
      </li>
    {/each}
  </ul>

  {#if leftOut.length > 0}
    {@render heading('Left out', leftOut.reduce((sum, [, n]) => sum + n, 0))}
    <ul>
      {#each leftOut as [why, count] (why)}
        <li class="row"><span>{why}</span><span class="tn">{count.toLocaleString()}</span></li>
      {/each}
    </ul>
  {/if}

  {@render heading('Windows', bindings.length)}
  <ul>
    {#each windows as w (w.name)}
      <li class="row" class:warning={w.bad}>
        <span>{w.name}{#if w.note}<span class:dim={!w.bad}>{`, ${w.note}`}</span>{/if}</span>
        <span class="tn">{w.count.toLocaleString()}</span>
      </li>
    {/each}
  </ul>
</section>

<style>
  /* Beside a longer form, it stays in view. */
  .review {
    position: sticky;
    top: 0;
    align-self: start;
    font-size: var(--sw-text-sm);
  }

  h3 {
    margin: 16px 0 4px;
    font-size: var(--sw-text-xs);
    font-weight: 500;
  }

  .panel-title + h3 {
    margin-top: 0;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .model + .model {
    margin-top: 10px;
  }

  .file {
    display: block;
    font-size: var(--sw-text-2xs);
    color: var(--sw-text-muted);
    overflow-wrap: anywhere;
  }

  .row {
    display: flex;
    justify-content: space-between;
    gap: 4px 16px;
    padding: 2px 0;
    color: var(--sw-text-secondary);
  }

  .row > :last-child {
    flex-shrink: 0;
  }

  .row.warning {
    color: var(--sw-warning);
  }

  .dim {
    color: var(--sw-text-muted);
  }
</style>
