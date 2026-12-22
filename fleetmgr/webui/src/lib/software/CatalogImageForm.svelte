<script lang="ts">
  import { untrack } from 'svelte';
  import { goto } from '$app/navigation';

  import { IMAGES, may, setAccessNode } from '#lib/core/access.svelte.ts';
  import { errorText } from '#lib/core/errors.ts';
  import { nameError, pathError } from '#lib/core/image-file.ts';
  import { leaveNotice } from '#lib/core/notice.ts';
  import {
    getListEntryPath,
    restconfGetOrNull,
    restconfPatchJson,
    restconfPutJson,
    wrapListEntryBody
  } from '#lib/core/restconf/client.ts';
  import AccessButton from '#lib/core/ui/AccessButton.svelte';
  import ConfirmDialog from '#lib/core/ui/ConfirmDialog.svelte';
  import FieldText from '#lib/core/ui/FieldText.svelte';
  import FileDrop from '#lib/core/ui/FileDrop.svelte';
  import { focusFirstError } from '#lib/core/ui/focus.ts';
  import LoadError from '#lib/core/ui/LoadError.svelte';
  import TokenSelect from '#lib/core/ui/TokenSelect.svelte';
  import { deleteImage } from '#lib/software/delete-image.ts';
  import { baseName, folderHref, joinPath, parentOf } from '#lib/software/image-tree.ts';
  import { campaignHref } from '#lib/software/links.ts';
  import {
    IMAGE_FILE_TYPES,
    OS_NAMES,
    checksumsLabel,
    checksumsText,
    familyFromName,
    deviceCountLabel,
    imageErrors,
    imageFromFileName,
    modelSuggestions,
    otherDefaults,
    parseChecksums,
    previousImage,
    sizeText,
    versionFromName,
    withChecksumError,
    withDraftError,
    withModelsOf,
    type CatalogImage,
    type ImageErrors,
    type TypedImage
  } from '#lib/software/images.ts';
  import {
    DATA_ROOT,
    IMAGES_ROOT,
    IMAGE_LIST_ROOT,
    defaultsClearPatch,
    imageCreatePatch,
    imageToJson,
    parseImages
  } from '#lib/software/model.ts';

  interface Props {
    /** null adds a new image. */
    image: CatalogImage | null;
    /** Every image, for the name check and the suggestions. */
    images: CatalogImage[];
    /** Given, a new image can also come from dropped or chosen files.
     * `typed` is what this form held, for the file of the same name. */
    onfiles?: (files: File[], typed: TypedImage | null) => void;
    /** The folder a new image's file goes into; '' for the top. */
    folder?: string;
    /** For a new image, a file already in the image folder: the image gets
     * it, and starts with its file name as its name. */
    file?: string;
    /** Why `images` could not be read. A save reads them again, so the
     * form works without them; only its checks and suggestions miss them. */
    loadError?: string;
    /** The campaigns that name the image. */
    campaigns?: string[];
    /** The models the devices report, with how many report each. */
    fleetModels?: [string, number][];
  }

  let {
    image,
    images,
    onfiles,
    folder = '',
    file = '',
    loadError = '',
    campaigns = [],
    fleetModels = []
  }: Props = $props();

  const uid = $props.id();
  const isNew = untrack(() => image === null);
  const op = isNew ? 'create' : 'update';
  setAccessNode(IMAGES);
  const stored = untrack(() => image?.name ?? null);
  // The file a new image already has; '' when its name places it.
  const given = untrack(() => (image ? image.file : file));
  // Where Cancel and a delete go back to: the folder of the image's file.
  const back = untrack(() => folderHref(given ? parentOf(given) : folder));
  // Only an upload sets the size; an edit keeps it.
  const size = untrack(() => image?.size ?? null);

  let name = $state(untrack(() => image?.name ?? baseName(file)));
  let os = $state(untrack(() => image?.os ?? ''));
  let version = $state(untrack(() => image?.version ?? ''));
  let models = $state<string[]>(untrack(() => [...(image?.models ?? [])]));
  let family = $state(untrack(() => image?.family ?? ''));
  let isDefault = $state(untrack(() => image?.isDefault ?? false));
  let checksumText = $state(untrack(() => checksumsText(image?.checksums ?? [])));
  let modelDraft = $state('');
  // A new image takes its OS, version and family from the name until they
  // are typed.
  let osTyped = $state(!isNew);
  let versionTyped = $state(!isNew);
  let familyTyped = $state(!isNew);
  // Names read again just before an add, for one added since this page loaded.
  let lateNames = $state<string[]>([]);
  let touched = $state(false);
  let saving = $state(false);
  let deleting = $state(false);
  let confirmDelete = $state(false);
  // Files that would take the place of what is typed here, until confirmed.
  let pendingFiles = $state.raw<File[] | null>(null);
  let statusMessage = $state('');
  let form: HTMLElement | null = $state(null);

  let modelOptions = $derived(modelSuggestions(images, fleetModels));
  let osOptions = $derived([...new Set([...OS_NAMES, ...images.map((i) => i.os)])]);
  let familyOptions = $derived([...new Set(images.map((i) => i.family).filter((f) => f))]);

  let checksums = $derived(parseChecksums(checksumText));
  // What is typed, as it would be saved. A new image's file is the one it
  // was given, or else its name in the folder it is added in.
  let current = $derived<CatalogImage>({
    name: stored ?? name.trim(),
    file: given || (name.trim() ? joinPath(folder, name.trim()) : ''),
    os: os.trim(),
    version: version.trim(),
    models,
    family: family.trim(),
    isDefault,
    checksums: checksums.checksums,
    size
  });
  let taken = $derived(new Set([...images.map((i) => i.name), ...lateNames]));
  let errors = $derived.by(() => {
    const e = imageErrors(current, isNew ? taken : null);
    const bad = isNew && !e.name && current.name ? nameError(current.name) || pathError(current.file) : '';
    return withChecksumError(withDraftError(bad ? { ...e, name: bad } : e, modelDraft), checksums.error);
  });
  let shown = $derived(touched ? errors : ({} as ImageErrors));
  let modelsMeta = $derived(shown.models ?? (modelDraft.trim() ? 'Press Enter to add it.' : ''));
  let previous = $derived(previousImage(current, images));
  // The default this image takes over; saving clears it.
  let replaces = $derived(isDefault ? otherDefaults(current, images).map((i) => i.name) : []);
  let defaultMeta = $derived(replaces.length > 0 ? `Replaces ${replaces.join(', ')} as the default.` : '');
  // An OS, version or family taken from the name comes back from the name.
  let typedAnything = $derived(
    !!name.trim() ||
      (osTyped && !!os.trim()) ||
      (versionTyped && !!version.trim()) ||
      (familyTyped && !!family.trim()) ||
      isDefault ||
      models.length > 0 ||
      !!modelDraft.trim() ||
      !!checksumText.trim()
  );

  function setName(next: string): void {
    name = next;
    if (!osTyped) os = imageFromFileName(next.trim()).os;
    if (!versionTyped) version = versionFromName(next.trim());
    if (!familyTyped) family = familyFromName(next.trim());
  }

  // A file handed over fills in what its name carries.
  if (isNew && untrack(() => file)) setName(baseName(untrack(() => file)));

  // Files take this page over, one row each. What is typed here goes to the
  // row of the same name; with no such row it would be lost, so ask first.
  function takeFiles(files: File[]): void {
    const typed = { ...current, models: [...models], draft: modelDraft, checksumText };
    if (files.some((f) => f.name === typed.name)) onfiles?.(files, typed);
    else if (typedAnything) pendingFiles = files;
    else onfiles?.(files, null);
  }

  function takePendingFiles(): void {
    const files = pendingFiles;
    pendingFiles = null;
    if (files) onfiles?.(files, null);
  }

  async function save(): Promise<void> {
    touched = true;
    if (Object.keys(errors).length > 0) {
      await focusFirstError(form);
      return;
    }
    const saved = current;
    try {
      saving = true;
      statusMessage = '';
      // The list as it is now: for the name check, and for the default this
      // image takes over.
      const list = parseImages(await restconfGetOrNull<unknown>(IMAGES_ROOT));
      const clear = saved.isDefault ? otherDefaults(saved, list).map((i) => i.name) : [];
      if (stored === null) {
        // A PATCH merges into an image of the same name rather than fail.
        if (list.some((i) => i.name === saved.name)) {
          lateNames = list.map((i) => i.name);
          saving = false;
          await focusFirstError(form);
          return;
        }
        // One write adds the image and clears the old default.
        await restconfPatchJson(DATA_ROOT, imageCreatePatch([saved], clear));
      } else {
        // The old default goes first, so that the family never has two.
        if (clear.length > 0) await restconfPatchJson(DATA_ROOT, defaultsClearPatch(clear));
        // PUT replaces the whole entry, so a removed model disappears.
        await restconfPutJson(
          getListEntryPath(IMAGE_LIST_ROOT, stored),
          wrapListEntryBody(IMAGE_LIST_ROOT, imageToJson(saved))
        );
      }
      leaveNotice(stored === null ? `Added image ${saved.name}.` : `Saved image ${saved.name}.`);
      // To the folder of its file. Not a preload made before the write
      // (hovering Cancel makes one).
      await goto(folderHref(parentOf(saved.file)), { refreshAll: true });
    } catch (saveError) {
      statusMessage = errorText(saveError, 'Failed to save the image.');
    } finally {
      saving = false;
    }
  }

  async function remove(): Promise<void> {
    confirmDelete = false;
    if (stored === null) return;
    try {
      deleting = true;
      statusMessage = '';
      await deleteImage({ name: stored, file: given });
      leaveNotice(`Deleted image ${stored}.`);
      await goto(back, { refreshAll: true });
    } catch (deleteError) {
      statusMessage = errorText(deleteError, 'Failed to delete the image.');
    } finally {
      deleting = false;
    }
  }
</script>

<div class="page-header">
  <div>
    <h1 class:mono={!isNew}>{isNew ? 'Add image' : stored}</h1>
    {#if campaigns.length > 0}
      <p
        class="used-by"
        title="A campaign keeps the image and its version for the devices it has let prepare or released: a save that changes the version fails."
      >
        Used by
        {#each campaigns as c, i (c)}{#if i > 0},{' '}{/if}<a class="mono" href={campaignHref(c)}>{c}</a>{/each}
      </p>
    {/if}
  </div>
  <div class="page-actions">
    {#if !isNew}
      <AccessButton
        op="delete"
        class="btn btn-secondary btn-danger-ghost"
        disabled={saving || deleting}
        onclick={() => (confirmDelete = true)}
      >
        Delete
      </AccessButton>
    {/if}
    {#if isNew && onfiles}
      <FileDrop onfiles={takeFiles} route="/images/new" disabled={saving} accept={IMAGE_FILE_TYPES} />
    {/if}
    <a class="btn btn-secondary" href={back}>Cancel</a>
    <AccessButton {op} class="btn btn-primary" disabled={saving || deleting} onclick={save}>
      {saving ? 'Saving…' : isNew ? 'Add image' : 'Save'}
    </AccessButton>
  </div>
</div>

<!-- In place before any message, so that a screen reader reads each one. -->
<div role="alert">
  {#if statusMessage}
    <div class="error-state status">{statusMessage}</div>
  {/if}
</div>

{#if loadError}
  <LoadError message={loadError} />
{/if}

<fieldset bind:this={form} class="card form" disabled={!may(IMAGES, op)}>
  <FieldText
    label="Name"
    required={isNew}
    value={name}
    error={shown.name}
    mono={true}
    disabled={!isNew}
    help={current.file && current.file !== current.name ? `Its file: ${current.file}` : ''}
    placeholder="e.g. c1100-universalk9.17.18.03a.SPA.bin"
    onchange={setName}
    ontouch={() => (touched = true)}
  />
  <div class="grid">
    <FieldText
      label="OS"
      required={true}
      value={os}
      error={shown.os}
      suggestions={osOptions}
      placeholder="e.g. IOS XE"
      onchange={(v) => {
        osTyped = true;
        os = v;
      }}
      ontouch={() => (touched = true)}
    />
    <FieldText
      label="Version"
      required={true}
      value={version}
      error={shown.version}
      mono={true}
      placeholder="e.g. 17.18.03a"
      onchange={(v) => {
        versionTyped = true;
        version = v;
      }}
      ontouch={() => (touched = true)}
    />
  </div>
  <div class="field">
    <label class="field__label" for={`${uid}-models`}>
      Models <span class="field__required" aria-hidden="true">*</span>
    </label>
    <TokenSelect
      id={`${uid}-models`}
      options={modelOptions}
      selected={models}
      label="Models"
      placeholder="add model"
      countLabel={deviceCountLabel}
      required={true}
      invalid={!!shown.models}
      describedby={modelsMeta ? `${uid}-models-meta` : undefined}
      bind:draft={modelDraft}
      onchange={(next) => (models = next)}
    >
      {#if previous && previous.models.some((m) => !models.includes(m))}
        <button
          class="btn btn-secondary"
          type="button"
          title={previous.name}
          onclick={() => previous && (models = withModelsOf(models, previous))}
        >
          Copy models from {previous.version}
        </button>
      {/if}
    </TokenSelect>
    <small id={`${uid}-models-meta`} class="field__meta" class:field__meta--error={!!shown.models}>
      {modelsMeta || ' '}
    </small>
  </div>
  <div class="grid">
    <FieldText
      label="Family"
      required={isDefault}
      value={family}
      error={shown.family}
      suggestions={familyOptions}
      mono={true}
      placeholder="e.g. c1100-universalk9"
      onchange={(v) => {
        familyTyped = true;
        family = v;
      }}
      ontouch={() => (touched = true)}
    />
    <div class="field">
      <span class="field__label">Default</span>
      <label class="default-toggle">
        <input
          type="checkbox"
          bind:checked={isDefault}
          aria-describedby={defaultMeta ? `${uid}-default-meta` : undefined}
        />
        <span>Default of {family.trim() || 'its family'}</span>
      </label>
      <small id={`${uid}-default-meta`} class="field__meta">{defaultMeta || ' '}</small>
    </div>
  </div>
  <FieldText
    label="Checksum"
    value={checksumText}
    error={shown.checksum}
    help={checksumsLabel(checksums.checksums)}
    mono={true}
    placeholder="MD5, SHA-256 or SHA-512"
    onchange={(v) => (checksumText = v)}
    ontouch={() => (touched = true)}
  />
  {#if size !== null}
    <div class="field">
      <span class="field__label">Size</span>
      <span class="size">{sizeText(size)}</span>
    </div>
  {/if}
</fieldset>

<ConfirmDialog
  open={confirmDelete}
  title="Delete image"
  message={`Delete ${stored} and its file?`}
  confirmLabel="Delete"
  confirmClass="btn-danger"
  oncancel={() => (confirmDelete = false)}
  onconfirm={remove}
/>

<ConfirmDialog
  open={pendingFiles !== null}
  title="Add these files instead?"
  message={name.trim()
    ? `No file is named ${name.trim()}, so what is typed in this form is not kept.`
    : 'What is typed in this form is not kept.'}
  confirmLabel="Add the files"
  cancelLabel="Keep this form"
  confirmClass="btn-primary"
  oncancel={() => (pendingFiles = null)}
  onconfirm={takePendingFiles}
/>

<style>
  .used-by {
    margin: 4px 0 0;
    font-size: var(--sw-text-sm);
    color: var(--sw-text-secondary);
  }

  .used-by a {
    color: var(--sw-accent-bright);
    text-decoration: none;
  }

  .used-by a:hover {
    color: var(--sw-accent);
  }

  .form {
    max-width: 820px;
    display: grid;
    gap: 6px;
  }

  .grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 12px;
  }

  .size {
    font-size: var(--sw-text-sm);
  }

  /* As tall as a text input, so that it lines up with Family. */
  .default-toggle {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 38px;
    font-size: var(--sw-text-sm);
    cursor: pointer;
    overflow-wrap: anywhere;
  }
</style>
