<script lang="ts">
  import { tick } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';

  import { errorText } from '#lib/core/errors.ts';
  import { onLoaded } from '#lib/core/loading.svelte.ts';
  import { restconfPatchJson } from '#lib/core/restconf/client.ts';
  import FieldText from '#lib/core/ui/FieldText.svelte';
  import { focusFirstError } from '#lib/core/ui/focus.ts';
  import Section from '#lib/core/ui/Section.svelte';
  import StepBar from '#lib/core/ui/StepBar.svelte';
  import Steps from '#lib/core/ui/Steps.svelte';
  import {
    campaignFamilies,
    countDevices,
    modelGroups,
    modelUpgrades,
    upgradeMembers,
    withPreselected,
    withoutImage,
    type Ticks
  } from '#lib/software/campaign-images.ts';
  import CampaignReview from '#lib/software/CampaignReview.svelte';
  import DevicePicker from '#lib/software/DevicePicker.svelte';
  import ImagePicker from '#lib/software/ImagePicker.svelte';
  import { campaignHref } from '#lib/software/links.ts';
  import { DATA_ROOT, campaignCreatePatch, campaignNameError } from '#lib/software/model.ts';
  import {
    DEFAULT_PLANNING,
    copyDraft,
    planningChanges,
    planningDraft,
    planningFromDraft,
    validatePlanningDraft
  } from '#lib/software/planning-form.ts';
  import PlanningFields from '#lib/software/PlanningFields.svelte';
  import { campaignOwners, emptyFilter, type DeviceFilter } from '#lib/software/selection.ts';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const STEPS = ['Select devices', 'Choose images', 'Configure and review'];

  let step = $state(1);
  let body: HTMLElement | undefined = $state();

  // What each step holds is kept here, so that going back finds it. The
  // devices page gives the devices that were selected there, and Copy the
  // devices of a campaign: they are listed as pasted names, and selected.
  // Else none is selected. Copy also gives the campaign's settings.
  const given = page.state.devices ?? [];
  const copy = page.state.copy;
  let filter = $state<DeviceFilter>({ ...emptyFilter(), names: given.join('\n') });
  let selected = $state.raw(new Set(given));

  // null until the reads are in.
  let inventory = $state.raw<Awaited<typeof data.inventory> | null>(null);
  onLoaded(() => data.inventory, (value) => (inventory = value));
  let campaigns = $derived(inventory?.campaigns ?? []);
  let schedules = $derived(inventory?.schedules ?? []);
  let images = $derived(inventory?.images ?? []);
  // model -> image name.
  let picks = $state<Record<string, string>>({});
  let ticks = $state<Ticks>({});
  let name = $state('');
  let draft = $state(copy ? copyDraft(copy.planning, Date.now() / 1000) : planningDraft(DEFAULT_PLANNING));

  let touched = $state(false);
  let creating = $state(false);
  let createError = $state('');

  let owners = $derived(campaignOwners(campaigns));
  let chosen = $derived(
    (inventory?.devices ?? []).filter((d) => selected.has(d.name) && !owners.has(d.name))
  );
  let grouped = $derived(modelGroups(chosen));
  let upgrades = $derived(modelUpgrades(grouped.groups, picks, ticks, images));
  let members = $derived(upgradeMembers(upgrades));
  let downgrades = $derived(countDevices(upgrades, (l) => l.included && l.change === 'downgrade'));
  let bindings = $derived.by(() => {
    const schedule = new Map(chosen.map((d) => [d.name, d.schedule]));
    return members.map((m) => schedule.get(m.name) ?? '');
  });

  let errors = $derived.by((): Record<string, string> => {
    const out = validatePlanningDraft(draft, Date.now() / 1000);
    // Just switched to a deadline: none is typed yet.
    if (!touched && !draft.deadline) delete out['deadline'];
    const nameError = campaignNameError(name, campaigns.map((c) => c.name));
    if (touched && nameError) out['name'] = nameError;
    return out;
  });

  /** The step shown before went with the focus: focus goes to the new
   * step's heading instead of falling back to the page. */
  async function show(next: number): Promise<void> {
    step = next;
    createError = '';
    await tick();
    const heading = body?.querySelector<HTMLElement>('h2');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus();
  }

  /** Each model starts with its default image; for a copy, the default of
   * the family that the campaign copied installed on it. */
  function toImages(): void {
    const models = new Map((inventory?.devices ?? []).map((d) => [d.name, d.model]));
    const families = copy ? campaignFamilies(given, copy.images, (name) => models.get(name) ?? '', images) : {};
    picks = withPreselected(grouped.groups, picks, images, families);
    void show(2);
  }

  async function create(): Promise<void> {
    touched = true;
    if (Object.keys(errors).length > 0) {
      await focusFirstError(body ?? null);
      return;
    }
    // A refresh can take a device or an image away.
    if (members.length === 0 || withoutImage(upgrades).length > 0) {
      createError = 'The devices or images have changed. Go back and check them.';
      return;
    }
    try {
      creating = true;
      createError = '';
      const campaign = name.trim();
      const settings = planningChanges(DEFAULT_PLANNING, planningFromDraft(draft)).set;
      await restconfPatchJson(DATA_ROOT, campaignCreatePatch({ name: campaign, devices: members, settings }));
      await goto(campaignHref(campaign), { refreshAll: true });
    } catch (error) {
      createError = errorText(error, 'Failed to create the campaign.');
    } finally {
      creating = false;
    }
  }
</script>

<div class="page-header">
  <div>
    <h1>New campaign</h1>
    {#if copy}
      <p>Copy of {copy.campaign}</p>
    {/if}
  </div>
</div>

<Steps steps={STEPS} current={step} onpick={show} />

<div bind:this={body}>
  {#if step === 1}
    <DevicePicker
      devices={inventory?.devices ?? null}
      loadError={inventory?.loadError}
      {owners}
      schedules={schedules.map((s) => s.name)}
      bind:filter
      bind:selected
      {chosen}
      cancelHref="/campaigns"
      onnext={toImages}
    />
  {:else if step === 2}
    <ImagePicker
      {upgrades}
      noModel={grouped.leftOut}
      bind:picks
      bind:ticks
      nextLabel="Next: configure"
      onimages={(next) => (images = next)}
      onback={() => show(1)}
      onnext={() => show(3)}
    />
  {:else}
    <div class="columns">
      <section class="card">
        <Section title="Campaign" yangPath="software:software/upgrade-campaign">
          <div class="form">
            <FieldText
              label="Name"
              required={true}
              value={name}
              error={errors['name']}
              yangType="string"
              placeholder="e.g. xe-1718-emea"
              onchange={(v) => (name = v)}
            />
            <PlanningFields
              {schedules}
              {draft}
              {errors}
              members={{ total: members.length, unbound: bindings.filter((b) => !b).length }}
              onchange={(next) => (draft = next)}
            />
          </div>
        </Section>
      </section>
      <CampaignReview
        {upgrades}
        noModel={grouped.leftOut.length}
        {bindings}
        schedules={schedules.map((s) => s.name)}
        defaultSchedule={draft.defaultSchedule}
      />
    </div>
    <StepBar error={createError}>
      <span class="tn"><strong>{members.length.toLocaleString()}</strong> {members.length === 1 ? 'device' : 'devices'}</span>
      {#if downgrades > 0}
        <span class="warning tn">{downgrades.toLocaleString()} downgrade{downgrades === 1 ? '' : 's'}</span>
      {/if}
      <span class="dim">Nothing starts until you run the campaign.</span>
      {#snippet actions()}
        <button class="btn btn-secondary" type="button" disabled={creating} onclick={() => show(2)}>Back</button>
        <button class="btn btn-primary" type="button" disabled={creating} onclick={create}>
          {creating ? 'Creating…' : 'Create plan'}
        </button>
      {/snippet}
    </StepBar>
  {/if}
</div>

<style>
  .columns {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 330px;
    gap: 0 16px;
  }

  @media (max-width: 1180px) {
    .columns {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .form {
    display: grid;
    gap: 12px;
  }

  .warning {
    color: var(--sw-warning);
  }

  .dim {
    color: var(--sw-text-muted);
  }
</style>
