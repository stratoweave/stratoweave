<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { invalidate } from '$app/navigation';

  import { IMAGES, may, setAccessNode } from '#lib/core/access.svelte.ts';
  import { errorText } from '#lib/core/errors.ts';
  import { restconfPatchJson } from '#lib/core/restconf/client.ts';
  import { takeNotice } from '#lib/core/notice.ts';
  import AccessButton from '#lib/core/ui/AccessButton.svelte';
  import AccessLink from '#lib/core/ui/AccessLink.svelte';
  import FileDrop from '#lib/core/ui/FileDrop.svelte';
  import LoadError from '#lib/core/ui/LoadError.svelte';
  import ImageDrive from '#lib/software/ImageDrive.svelte';
  import { addImageFiles } from '#lib/software/image-files.ts';
  import { buildTree } from '#lib/software/image-tree.ts';
  import { IMAGE_FILE_TYPES } from '#lib/software/images.ts';
  import { DATA_ROOT, DEFAULT_PREPARE_MAX_BANDWIDTH, imageListPatch } from '#lib/software/model.ts';
  import { BANDWIDTH_ERROR, bandwidthBits, bandwidthInput } from '#lib/software/planning-form.ts';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  setAccessNode(IMAGES);
  const uid = $props.id();
  const URL_BASE_TIP =
    'Devices fetch an image from this URL followed by its file path. In an scp URL the path starts in the login\'s home folder; // after the host starts it at /. A device with the SCP adapter gets its images sent instead.';
  const BANDWIDTH_TIP = 'The most that the prepares of one campaign use together, for a campaign that sets none.';
  let dragging = $state(false);
  let statusMessage = $state<{ type: 'success' | 'error'; text: string } | null>(null);
  let drive: ReturnType<typeof ImageDrive> | undefined = $state();
  // What the add or edit page that sent us here did. Taken now, shown once
  // the status region is in place, so that a screen reader reads it.
  const notice = takeNotice();

  let tree = $derived(buildTree(data.images, data.listing));
  let addHref = $derived(data.folder ? `/images/new?${new URLSearchParams({ folder: data.folder })}` : '/images/new');

  // Where devices fetch the images from, and the prepares' bandwidth in
  // Mbit/s, as typed here until saved.
  let urlBase = $state(untrack(() => data.urlBase));
  let bandwidth = $state(untrack(() => bandwidthShown(data.prepareMaxBandwidth)));
  let savingSettings = $state(false);
  // bits/s, the default for empty, undefined when it does not parse. A
  // DELETE of a leaf fails upstream, so empty stores the default.
  let bandwidthValue = $derived.by(() => {
    const bits = bandwidthBits(bandwidth);
    return bits === null ? DEFAULT_PREPARE_MAX_BANDWIDTH : bits;
  });
  let urlBaseChanged = $derived(urlBase.trim() !== data.urlBase);
  let bandwidthChanged = $derived(
    bandwidthValue !== undefined && bandwidthValue !== (data.prepareMaxBandwidth ?? DEFAULT_PREPARE_MAX_BANDWIDTH)
  );
  let bandwidthError = $derived(bandwidthValue === undefined ? BANDWIDTH_ERROR : '');
  // Its password shows as dots while the field is not being edited. Only
  // typing changes urlBase, so the dots are never saved.
  let editingUrlBase = $state(false);

  /** scp://admin:••••@host//images/ for scp://admin:secret@host//images/. */
  function maskPassword(url: string): string {
    const m = /^((?:[a-z][a-z0-9+.-]*:\/\/)?)([^/]*)@/i.exec(url);
    const colon = m ? m[2].indexOf(':') : -1;
    if (!m || colon < 0 || colon === m[2].length - 1) return url;
    return `${m[1]}${m[2].slice(0, colon)}:••••@${url.slice(m[0].length)}`;
  }

  function bandwidthShown(bits: number | null): string {
    return bits === null ? '' : bandwidthInput(bits);
  }

  async function saveSettings(): Promise<void> {
    if (bandwidthValue === undefined) return;
    const saved = [urlBaseChanged ? 'the image URL base' : '', bandwidthChanged ? 'the prepare bandwidth' : ''].filter(Boolean);
    try {
      savingSettings = true;
      statusMessage = null;
      await restconfPatchJson(
        DATA_ROOT,
        imageListPatch({
          urlBase: urlBaseChanged ? urlBase.trim() : undefined,
          prepareMaxBandwidth: bandwidthChanged ? bandwidthValue : undefined
        })
      );
      statusMessage = { type: 'success', text: `Saved ${saved.join(' and ')}.` };
      await invalidate('data:images');
      urlBase = data.urlBase;
      bandwidth = bandwidthShown(data.prepareMaxBandwidth);
    } catch (saveError) {
      statusMessage = { type: 'error', text: errorText(saveError, `Failed to save ${saved.join(' and ')}.`) };
    } finally {
      savingSettings = false;
    }
  }

  onMount(() => {
    if (notice) statusMessage = { type: 'success', text: notice };
  });

  // What a change did belongs to the folder it was made in.
  let shownFolder = untrack(() => data.folder);
  $effect(() => {
    if (data.folder === shownFolder) return;
    shownFolder = data.folder;
    statusMessage = null;
  });
</script>

<div class="page-header">
  <div>
    <h1>Images</h1>
  </div>
  <div class="page-actions">
    <AccessButton
      op="create"
      class="btn btn-secondary"
      disabled={!!data.loadError || !tree.filesOn}
      onclick={() => drive?.newFolder()}
    >
      New folder
    </AccessButton>
    <!-- An upload checks its names against the list, so it needs the list. -->
    <FileDrop
      onfiles={(files) => void addImageFiles(files, data.folder)}
      route="/images/new"
      bind:dragging
      disabled={!!data.loadError}
      accept={IMAGE_FILE_TYPES}
    />
    <AccessLink class="btn btn-primary" href={addHref}>Add image</AccessLink>
  </div>
</div>

<!-- In place before any message, so that a screen reader reads each one. -->
<div role="status">
  {#if statusMessage}
    <div class={statusMessage.type === 'error' ? 'error-state status' : 'success-banner status'}>
      {statusMessage.text}
    </div>
  {/if}
</div>

{#if data.loadError}
  <LoadError message={data.loadError} />
{:else}
  {#if data.filesError}
    <LoadError message={data.filesError} />
  {/if}

  <section class="card settings">
    <div class="field url-field">
      <label class="field__label" for={`${uid}-url-base`} title={URL_BASE_TIP}>Image URL base</label>
      <input
        id={`${uid}-url-base`}
        class="input mono"
        placeholder="e.g. scp://user:password@host//srv/images/"
        title={URL_BASE_TIP}
        aria-describedby={`${uid}-url-base-tip`}
        value={editingUrlBase ? urlBase : maskPassword(urlBase)}
        disabled={!may(IMAGES, 'update')}
        onfocus={() => (editingUrlBase = true)}
        onblur={() => (editingUrlBase = false)}
        oninput={(e) => (urlBase = e.currentTarget.value)}
      />
      <span id={`${uid}-url-base-tip`} class="sr-only">{URL_BASE_TIP}</span>
    </div>
    <div class="field">
      <label class="field__label" for={`${uid}-bandwidth`} title={BANDWIDTH_TIP}>Prepare bandwidth (Mbit/s)</label>
      <input
        id={`${uid}-bandwidth`}
        class="input mono"
        class:has-error={!!bandwidthError}
        placeholder={`${bandwidthInput(DEFAULT_PREPARE_MAX_BANDWIDTH)} (default)`}
        title={BANDWIDTH_TIP}
        aria-invalid={bandwidthError ? 'true' : undefined}
        aria-describedby={`${bandwidthError ? `${uid}-bandwidth-error ` : ''}${uid}-bandwidth-tip`}
        value={bandwidth}
        disabled={!may(IMAGES, 'update')}
        oninput={(e) => (bandwidth = e.currentTarget.value)}
      />
      <span id={`${uid}-bandwidth-tip`} class="sr-only">{BANDWIDTH_TIP}</span>
    </div>
    <AccessButton
      op="update"
      class="btn btn-primary"
      disabled={savingSettings || !!bandwidthError || !(urlBaseChanged || bandwidthChanged)}
      onclick={saveSettings}
    >
      {savingSettings ? 'Saving…' : 'Save'}
    </AccessButton>
    {#if bandwidthError}
      <small id={`${uid}-bandwidth-error`} class="field__meta field__meta--error bandwidth-error">{bandwidthError}</small>
    {/if}
  </section>

  <!-- A folder of its own each: selection, search and paging start over. -->
  {#key data.folder}
    <ImageDrive
      bind:this={drive}
      folder={data.folder}
      {tree}
      inUse={data.inUse}
      filesFailed={!!data.filesError}
      {dragging}
      onstatus={(s) => (statusMessage = s)}
    />
  {/key}
{/if}

<style>
  /* The button level with the inputs, below the fields' labels; an error
     on a line of its own, so that nothing moves. */
  .settings {
    display: grid;
    grid-template-columns: minmax(0, 640px) 13rem auto;
    justify-content: start;
    align-items: end;
    gap: 6px 12px;
    margin-bottom: 16px;
  }

  .bandwidth-error {
    grid-column: 2 / -1;
  }

  @media (max-width: 720px) {
    .settings {
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .url-field {
      grid-column: 1 / -1;
    }

    .bandwidth-error {
      grid-column: 1 / -1;
    }
  }
</style>
