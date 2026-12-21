<script lang="ts">
  import { tick } from 'svelte';
  import { goto } from '$app/navigation';

  import { errorText } from '#lib/core/errors.ts';
  import { asLeft } from '#lib/core/list-view.svelte.ts';
  import { onLoaded } from '#lib/core/loading.svelte.ts';
  import { restconfPatchJson } from '#lib/core/restconf/client.ts';
  import Steps from '#lib/core/ui/Steps.svelte';
  import {
    campaignPicks,
    modelGroups,
    modelUpgrades,
    upgradeMembers,
    withPreselected,
    type Ticks
  } from '#lib/software/campaign-images.ts';
  import DevicePicker from '#lib/software/DevicePicker.svelte';
  import { devicesText } from '#lib/software/groups.ts';
  import ImagePicker from '#lib/software/ImagePicker.svelte';
  import { campaignHref } from '#lib/software/links.ts';
  import { DATA_ROOT, addMembersPatch } from '#lib/software/model.ts';
  import { campaignOwners, emptyFilter, type DeviceFilter } from '#lib/software/selection.ts';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
  // null until the reads are in.
  let inventory = $state.raw<Awaited<typeof data.inventory> | null>(null);
  onLoaded(() => data.inventory, (value) => (inventory = value));
  let campaign = $derived(inventory?.campaign ?? null);
  let images = $derived(inventory?.images ?? []);

  const STEPS = ['Select devices', 'Choose images'];

  let step = $state(1);
  let body: HTMLElement | undefined = $state();

  // What each step holds is kept here, so that going back finds it.
  let filter = $state<DeviceFilter>(emptyFilter());
  let selected = $state.raw(new Set<string>());
  // model -> image name.
  let picks = $state<Record<string, string>>({});
  let ticks = $state<Ticks>({});

  let adding = $state(false);
  let addError = $state('');

  // The campaign's own members, the freed ones too, are in it already:
  // added again, a member would only get a new image.
  let owners = $derived.by(() => {
    const out = campaignOwners(inventory?.campaigns ?? []);
    for (const name of campaign?.devices ?? []) out.set(name, data.name);
    return out;
  });
  let chosen = $derived(
    (inventory?.devices ?? []).filter((d) => selected.has(d.name) && !owners.has(d.name))
  );
  let grouped = $derived(modelGroups(chosen));
  let upgrades = $derived(modelUpgrades(grouped.groups, picks, ticks, images));
  let members = $derived(upgradeMembers(upgrades));

  /** The step shown before went with the focus: focus goes to the new
   * step's heading instead of falling back to the page. */
  async function show(next: number): Promise<void> {
    step = next;
    addError = '';
    await tick();
    const heading = body?.querySelector<HTMLElement>('h2');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus();
  }

  /** Each model starts with the image the campaign's members of it
   * install, else with its default image; picks made before stay. */
  function toImages(): void {
    if (!campaign) return;
    const models = new Map((inventory?.devices ?? []).map((d) => [d.name, d.model]));
    const start = campaignPicks(campaign.devices, campaign.images, (name) => models.get(name) ?? '', images);
    picks = withPreselected(grouped.groups, { ...start, ...picks }, images);
    void show(2);
  }

  async function add(): Promise<void> {
    try {
      adding = true;
      addError = '';
      await restconfPatchJson(DATA_ROOT, addMembersPatch(data.name, members));
      await goto(asLeft(campaignHref(data.name)), { refreshAll: true });
    } catch (error) {
      addError = errorText(error, 'Failed to add the devices.');
    } finally {
      adding = false;
    }
  }
</script>

<div class="page-header">
  <div>
    <h1>Add devices to {data.name}</h1>
    {#if campaign?.adminState === 'run'}
      <p class="summary">The campaign runs: the devices take the first window it can use.</p>
    {/if}
  </div>
</div>

{#if inventory !== null && !inventory.loadError && campaign === null}
  <section class="card">
    <div class="empty-state">No campaign named {data.name}.</div>
  </section>
{:else}
  <Steps steps={STEPS} current={step} onpick={show} />

  <div bind:this={body}>
    {#if step === 1}
      <DevicePicker
        devices={inventory?.devices ?? null}
        loadError={inventory?.loadError}
        {owners}
        schedules={(inventory?.schedules ?? []).map((s) => s.name)}
        bind:filter
        bind:selected
        {chosen}
        cancelHref={asLeft(campaignHref(data.name))}
        onnext={toImages}
      />
    {:else}
      <ImagePicker
        {upgrades}
        noModel={grouped.leftOut}
        bind:picks
        bind:ticks
        nextLabel={adding ? 'Adding…' : `Add ${devicesText(members.length)}`}
        busy={adding}
        error={addError}
        onimages={(next) => (images = next)}
        onback={() => show(1)}
        onnext={add}
      />
    {/if}
  </div>
{/if}

<style>
  .summary {
    margin: 4px 0 0;
    color: var(--sw-text-secondary);
    font-size: var(--sw-text-md);
  }
</style>
