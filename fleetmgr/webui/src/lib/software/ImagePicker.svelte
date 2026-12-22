<script lang="ts">
  import { restconfGetOrNull } from '#lib/core/restconf/client.ts';
  import AccessLink from '#lib/core/ui/AccessLink.svelte';
  import { focusFirstError } from '#lib/core/ui/focus.ts';
  import Section from '#lib/core/ui/Section.svelte';
  import StepBar from '#lib/core/ui/StepBar.svelte';
  import {
    countDevices,
    withPreselected,
    withoutImage,
    type Change,
    type ModelUpgrade,
    type ReleaseLine,
    type Ticks
  } from '#lib/software/campaign-images.ts';
  import { devicesText } from '#lib/software/groups.ts';
  import type { CatalogImage } from '#lib/software/images.ts';
  import { IMAGES_ROOT, parseImages } from '#lib/software/model.ts';
  import { firstFew } from '#lib/software/selection.ts';

  // The step that gives each selected model its image, and shows what that
  // does to the model's devices: the release they run and the one they get.
  interface Props {
    upgrades: ModelUpgrade[];
    /** The selected devices that have not reported a model. */
    noModel: string[];
    /** model -> image name. Held by the page, with the ticks, so that the
     * steps before and after find both. */
    picks: Record<string, string>;
    ticks: Ticks;
    nextLabel: string;
    busy?: boolean;
    /** Why what the step goes on with failed. */
    error?: string;
    /** The image list was read again. */
    onimages: (images: CatalogImage[]) => void;
    onback: () => void;
    onnext: () => void;
  }

  let {
    upgrades,
    noModel,
    picks = $bindable(),
    ticks = $bindable(),
    nextLabel,
    busy = false,
    error = '',
    onimages,
    onback,
    onnext
  }: Props = $props();

  const uid = $props.id();
  const CHANGE_TEXT: Record<Change, string> = {
    upgrade: 'Upgrade',
    same: 'Already on it',
    downgrade: 'Downgrade',
    unknown: 'Release not reported'
  };

  let card: HTMLElement | undefined = $state();
  let touched = $state(false);
  /** The lines whose devices are listed under them. */
  let shown = $state<Record<string, boolean>>({});

  let members = $derived(countDevices(upgrades, (l) => l.included));
  let leftOut = $derived(countDevices(upgrades, (l) => !l.included) + noModel.length);
  let downgrades = $derived(countDevices(upgrades, (l) => l.included && l.change === 'downgrade'));
  let missing = $derived(withoutImage(upgrades));
  let blocked = $derived(
    missing.length > 0
      ? `No image for ${firstFew(missing, 3)}. Pick or add one, or leave the devices out.`
      : members === 0
        ? 'Every selected device is left out.'
        : ''
  );

  function pick(model: string, image: string): void {
    picks = { ...picks, [model]: image };
    // The ticks were for what the image before did.
    reset(model);
  }

  function tick(model: string, lines: ReleaseLine[], on: boolean): void {
    const changed = Object.fromEntries(lines.map((l) => [l.version, on]));
    ticks = { ...ticks, [model]: { ...ticks[model], ...changed } };
  }

  function reset(model: string): void {
    const next = { ...ticks };
    delete next[model];
    ticks = next;
  }

  let rereading = false;

  // An image that was missing may have been added in another tab. Coming
  // back to this one can give both events, for one read.
  async function rereadImages(): Promise<void> {
    if (rereading || document.hidden) return;
    rereading = true;
    try {
      const images = parseImages(await restconfGetOrNull<unknown>(IMAGES_ROOT));
      onimages(images);
      picks = withPreselected(upgrades, picks, images);
    } catch {
      // The list stays as it was read before.
    } finally {
      rereading = false;
    }
  }

  function next(): void {
    touched = true;
    if (blocked) void focusFirstError(card ?? null);
    else onnext();
  }
</script>

<svelte:window onfocus={rereadImages} />
<svelte:document onvisibilitychange={rereadImages} />

<section class="card" bind:this={card}>
  <Section title="Images" yangPath="software:software/upgrade-campaign/device/image">
    {#if upgrades.length === 0}
      <div class="empty-state">None of the selected devices has reported a model.</div>
    {/if}
    {#each upgrades as { model, choices, image, lines }, m (model)}
      {@const out = lines.every((l) => !l.included)}
      {@const failed = touched && image === null && !out}
      <section class="model" aria-labelledby={`${uid}-${m}`}>
        <div class="head">
          <h3 class="mono" id={`${uid}-${m}`}>{model}</h3>
          <div class="image">
            {#if choices.length === 0}
              <span class={out ? 'dim' : 'warning'}>No image lists this model.</span>
              <!-- In a new tab, so that the campaign stays as it is here.
                   The way out of the error: a refused Next focuses it. -->
              <AccessLink
                class="link-button"
                href="/images/new"
                target="_blank"
                data-error-focus={failed ? '' : undefined}
              >
                Add an image<span class="sr-only"> (opens in a new tab)</span>
              </AccessLink>
            {:else}
              <select
                class="select mono"
                class:has-error={failed}
                aria-label={`Image for ${model}`}
                aria-invalid={failed ? 'true' : undefined}
                value={image?.name ?? ''}
                onchange={(e) => pick(model, e.currentTarget.value)}
              >
                {#if image === null}
                  <option value="">Pick an image</option>
                {/if}
                {#each choices as choice (choice.name)}
                  <option value={choice.name}>{choice.name}{choice.isDefault ? ' (default)' : ''}</option>
                {/each}
              </select>
            {/if}
            {#if image === null}
              {#if out}
                <span class="dim">Left out</span>
                <button class="link-button" type="button" onclick={() => reset(model)}>Put back</button>
              {:else}
                <button class="link-button" type="button" onclick={() => tick(model, lines, false)}>
                  Leave out
                </button>
              {/if}
            {/if}
          </div>
        </div>
        <ul>
          {#each lines as line, i (line.version)}
            {@const key = `${model} ${line.version}`}
            <li class:out={!line.included}>
              {#snippet releases()}
                <span class="mono">{line.version || 'unknown'}</span>
                {#if image}
                  <span class="arrow" aria-hidden="true">→</span><span class="sr-only">to</span>
                  <span class="mono">{image.version}</span>
                {/if}
              {/snippet}
              {#if image}
                <label class="releases">
                  <input
                    type="checkbox"
                    checked={line.included}
                    onchange={(e) => tick(model, [line], e.currentTarget.checked)}
                  />
                  {@render releases()}
                </label>
              {:else}
                <span class="releases bare">{@render releases()}</span>
              {/if}
              <span class="change {line.change}">
                {#if line.change}
                  {CHANGE_TEXT[line.change]}{#if !line.included}<span class="dim">{' · left out'}</span>{/if}
                {/if}
              </span>
              <button
                class="fold count tn"
                type="button"
                aria-expanded={shown[key] === true}
                aria-controls={`${uid}-${m}-${i}`}
                onclick={() => (shown = { ...shown, [key]: !shown[key] })}
              >
                {devicesText(line.devices.length)}
              </button>
              <p class="names mono" id={`${uid}-${m}-${i}`} hidden={!shown[key]}>
                {#if shown[key]}{firstFew(line.devices, 1000)}{/if}
              </p>
            </li>
          {/each}
        </ul>
      </section>
    {/each}
    {#if noModel.length > 0}
      <details class="no-model">
        <summary>Left out: {devicesText(noModel.length)} without a reported model</summary>
        <p class="names mono">{firstFew(noModel, 1000)}</p>
      </details>
    {/if}
  </Section>
</section>

<StepBar error={error || (touched ? blocked : '')}>
  <span class="tn" role="status">
    <strong>{members.toLocaleString()}</strong>
    {members === 1 ? 'device' : 'devices'}{#if leftOut > 0}<span class="dim">, {leftOut.toLocaleString()} left out</span>{/if}
  </span>
  {#if downgrades > 0}
    <span class="warning tn">{downgrades.toLocaleString()} downgrade{downgrades === 1 ? '' : 's'}</span>
  {/if}
  {#if missing.length > 0 && !touched}
    <span class="warning tn">
      {missing.length.toLocaleString()}
      {missing.length === 1 ? 'model needs' : 'models need'} an image
    </span>
  {/if}
  {#snippet actions()}
    <button class="btn btn-secondary" type="button" disabled={busy} onclick={onback}>Back</button>
    <button class="btn btn-primary" type="button" disabled={busy} onclick={next}>{nextLabel}</button>
  {/snippet}
</StepBar>

<style>
  /* The image and what it does line up across the models. */
  .head,
  li {
    display: grid;
    grid-template-columns: 17rem minmax(0, 1fr) minmax(7rem, auto);
    align-items: center;
    gap: 0 16px;
  }

  .model + .model {
    padding-top: 16px;
    border-top: 1px solid var(--sw-border-subtle);
  }

  h3 {
    font-size: var(--sw-text-md);
    overflow-wrap: anywhere;
  }

  .image {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 16px;
    grid-column: 2 / -1;
    min-height: 38px;
    font-size: var(--sw-text-sm);
  }

  .image .select {
    flex: 0 1 480px;
    font-size: var(--sw-text-xs);
  }

  ul {
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
  }

  li {
    min-height: 34px;
    font-size: var(--sw-text-sm);
  }

  .releases {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0 8px;
  }

  label.releases {
    cursor: pointer;
  }

  /* Under the text of the lines that have a box. */
  .bare {
    padding-left: 21px;
  }

  .arrow {
    color: var(--sw-text-muted);
  }

  li.out .releases,
  .dim {
    color: var(--sw-text-muted);
  }

  .change {
    color: var(--sw-text-secondary);
  }

  .change.same {
    color: var(--sw-success);
  }

  .change.downgrade,
  .warning {
    color: var(--sw-warning);
  }

  .count {
    font-size: inherit;
    font-weight: 500;
  }

  .names {
    grid-column: 1 / -1;
    margin: 0;
    padding: 0 0 8px 21px;
    font-size: var(--sw-text-xs);
    color: var(--sw-text-muted);
    overflow-wrap: anywhere;
  }

  .no-model {
    padding-top: 16px;
    border-top: 1px solid var(--sw-border-subtle);
    font-size: var(--sw-text-sm);
    color: var(--sw-text-secondary);
  }

  .no-model summary {
    cursor: pointer;
  }

  @media (max-width: 720px) {
    .head {
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
    }

    .image {
      grid-column: 1;
    }

    li {
      grid-template-columns: minmax(0, 1fr) auto;
      padding: 4px 0;
    }

    .change {
      grid-column: 1 / -1;
      grid-row: 2;
      padding-left: 21px;
    }

    .change:empty {
      display: none;
    }
  }
</style>
