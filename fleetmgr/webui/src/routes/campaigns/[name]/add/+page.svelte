<script lang="ts">
  import { tick } from 'svelte';
  import { goto } from '$app/navigation';

  import { errorText } from '#lib/core/errors.ts';
  import { asLeft } from '#lib/core/list-view.svelte.ts';
  import { onLoaded } from '#lib/core/loading.svelte.ts';
  import { restconfPatchJson } from '#lib/core/restconf/client.ts';
  import LoadError from '#lib/core/ui/LoadError.svelte';
  import Section from '#lib/core/ui/Section.svelte';
  import Steps from '#lib/core/ui/Steps.svelte';
  import {
    campaignPicks,
    memberImages,
    modelGroups,
    targetCounts,
    withPreselected
  } from '#lib/software/campaign-images.ts';
  import LeaveOutChecks from '#lib/software/LeaveOutChecks.svelte';
  import { campaignHref } from '#lib/software/links.ts';
  import { DATA_ROOT, addMembersPatch, type Device } from '#lib/software/model.ts';
  import ModelImages from '#lib/software/ModelImages.svelte';
  import SelectionBuilder from '#lib/software/SelectionBuilder.svelte';
  import { campaignOwners, emptySelection, type Selection } from '#lib/software/selection.ts';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();
  // null until the reads are in.
  let inventory = $state.raw<Awaited<typeof data.inventory> | null>(null);
  onLoaded(() => data.inventory, (value) => (inventory = value));
  let campaign = $derived(inventory?.campaign ?? null);
  let devices = $derived(inventory?.devices ?? []);
  let images = $derived(inventory?.images ?? []);

  const STEPS = ['Devices', 'Images'];

  let step = $state(1);
  /** The first card of the step shown. */
  let stepCard: HTMLElement | undefined = $state();
  // Held here, so that Back to the devices finds the filters as they were.
  let selection = $state<Selection>(emptySelection());
  let selected = $state<string[]>([]);
  // model -> image name, kept across Back and Next.
  let picks = $state<Record<string, string>>({});
  let leaveOnTarget = $state(true);
  let leaveNewer = $state(false);

  let devicesTouched = $state(false);
  let touched = $state(false);
  let adding = $state(false);
  let addError = $state('');

  // The campaign's own members, the freed ones too, are in it already:
  // added again, a member would only get a new image.
  let owners = $derived.by(() => {
    const out = campaignOwners(inventory?.campaigns ?? []);
    for (const name of campaign?.devices ?? []) out.set(name, data.name);
    return out;
  });
  let scheduleNames = $derived((inventory?.schedules ?? []).map((s) => s.name));
  let byName = $derived(new Map(devices.map((d) => [d.name, d])));
  let grouped = $derived(
    modelGroups(selected.map((n) => byName.get(n)).filter((d): d is Device => d !== undefined))
  );
  let counts = $derived(targetCounts(grouped.groups, picks, images));
  let members = $derived(
    memberImages(grouped.groups, picks, images, { onTarget: leaveOnTarget, newer: leaveNewer })
  );
  /** Every grouped device is left out: none would be added. */
  let allLeftOut = $derived(grouped.groups.length > 0 && members.length === 0);

  function devicesText(n: number): string {
    return n === 1 ? '1 device' : `${n.toLocaleString()} devices`;
  }

  /** Next and Back replace the card that had focus: focus goes to the
   * new step's heading instead of falling back to the page. */
  async function show(next: number): Promise<void> {
    step = next;
    await tick();
    const heading = stepCard?.querySelector<HTMLElement>('h2');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus();
  }

  /** Each model starts with the image the campaign's members of it
   * install, else with its default image; picks made before stay. */
  function toImages(): void {
    devicesTouched = true;
    if (selected.length === 0 || !campaign) return;
    const modelOf = (name: string) => byName.get(name)?.model ?? '';
    const start = campaignPicks(campaign.devices, campaign.images, modelOf, images);
    picks = withPreselected(grouped.groups, { ...start, ...picks }, images);
    void show(2);
  }

  async function add(): Promise<void> {
    touched = true;
    if (members.length === 0 || members.some((m) => !m.image)) return;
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
  <Steps steps={STEPS} current={step} />

  {#if step === 1}
    <section class="card" bind:this={stepCard}>
      <Section title="Devices">
        {#if inventory === null}
          <div class="empty-state" aria-busy="true">Loading devices…</div>
        {:else if inventory.loadError}
          <LoadError message={inventory.loadError} />
        {:else if devices.length === 0}
          <div class="empty-state">No devices in the inventory.</div>
        {:else}
          <SelectionBuilder
            inventory={devices}
            {owners}
            campaign={data.name}
            schedules={scheduleNames}
            bind:selection
            error={devicesTouched && selected.length === 0 ? 'Select at least one device.' : ''}
            onchange={(names) => (selected = names)}
          />
        {/if}
        <div class="editor-actions">
          <a class="btn btn-secondary" href={asLeft(campaignHref(data.name))}>Cancel</a>
          <button
            class="btn btn-primary"
            type="button"
            onclick={toImages}
            disabled={inventory === null || !!inventory.loadError}
          >
            Next: images ({devicesText(selected.length)})
          </button>
        </div>
      </Section>
    </section>
  {:else}
    <section class="card" bind:this={stepCard}>
      <Section title="Images" yangPath="software:software/upgrade-campaign/device/image">
        {#if grouped.groups.length === 0}
          <div class="empty-state">None of the selected devices has reported a model.</div>
        {:else}
          <ModelImages
            groups={grouped.groups}
            leftOut={grouped.leftOut}
            {images}
            {picks}
            showErrors={touched}
            onpick={(model, image) => (picks = { ...picks, [model]: image })}
          />
          <LeaveOutChecks {counts} bind:leaveOnTarget bind:leaveNewer />
        {/if}
        <!-- In place before any message, so that a screen reader reads it. -->
        <div role="alert">
          {#if addError}
            <div class="error-state status">{addError}</div>
          {/if}
        </div>
        <div class="editor-actions">
          <button class="btn btn-secondary" type="button" onclick={() => void show(1)}>Back</button>
          <button class="btn btn-primary" type="button" onclick={add} disabled={adding || members.length === 0}>
            {adding ? 'Adding…' : `Add ${devicesText(members.length)}`}
          </button>
        </div>
        {#if allLeftOut}
          <p class="field__meta field__meta--error all-left-out">
            Every selected device is left out above, so none would be added.
          </p>
        {/if}
      </Section>
    </section>
  {/if}
{/if}

<style>
  .summary {
    margin: 4px 0 0;
    color: var(--sw-text-secondary);
    font-size: var(--sw-text-md);
  }

  .all-left-out {
    text-align: right;
  }

  .editor-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 16px;
  }
</style>
