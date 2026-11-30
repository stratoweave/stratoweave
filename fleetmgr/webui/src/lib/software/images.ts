// The software image list: images keyed by name, each with the OS it runs,
// the hardware models it is for, its version and its family. A family has
// at most one default image.

export type ChecksumAlgorithm = 'md5' | 'sha256' | 'sha512';

export interface Checksum {
  algorithm: ChecksumAlgorithm;
  digest: string;
}

export interface CatalogImage {
  name: string;
  /** Path of its file in the image folder, e.g. iosxe/17.18/x.bin: the
   * entry's file leaf, or its name when it has none. */
  file: string;
  os: string;
  models: string[];
  version: string;
  family: string;
  isDefault: boolean;
  checksums: Checksum[];
  /** Bytes; null when unknown. */
  size: number | null;
}

export type SortKey = 'name' | 'os' | 'family' | 'models' | 'version';

export const OS_NAMES = ['IOS XE', 'IOS XR', 'NX-OS', 'Junos', 'EOS'];

/** What the file chooser offers: the image files of those systems. */
export const IMAGE_FILE_TYPES = '.bin,.pkg,.iso,.tar,.tgz,.swi';

/** Release-aware: 17.9.4a before 17.12.3, 7.11.2 before 23.4R2. */
export function compareVersions(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function compareModels(a: string[], b: string[]): number {
  return [...a].sort().join(' ').localeCompare([...b].sort().join(' '), undefined, { numeric: true });
}

export function compareBy(key: SortKey, a: CatalogImage, b: CatalogImage): number {
  switch (key) {
    case 'name':
      return a.name.localeCompare(b.name, undefined, { numeric: true });
    case 'os':
      return a.os.localeCompare(b.os);
    case 'family':
      return a.family.localeCompare(b.family, undefined, { numeric: true });
    case 'models':
      return compareModels(a.models, b.models);
    case 'version':
      return compareVersions(a.version, b.version);
  }
}

/** Sorted by key; within one OS or family the newest version comes first,
 * then the name keeps equal rows in a stable order. */
export function sortImages(images: CatalogImage[], key: SortKey, ascending: boolean): CatalogImage[] {
  const sign = ascending ? 1 : -1;
  return [...images].sort(
    (a, b) =>
      sign * compareBy(key, a, b) ||
      (key === 'os' || key === 'family' ? -compareBy('version', a, b) : 0) ||
      compareBy('name', a, b)
  );
}

export function matchesFilter(image: CatalogImage, text: string): boolean {
  const t = text.trim().toLowerCase();
  if (!t) return true;
  return [image.name, image.os, image.version, image.family, ...image.models].some((v) =>
    v.toLowerCase().includes(t)
  );
}

/** Where the version is in an IOS XE style name: the run of dot-separated
 * parts that start with a digit, at least two of them, after at least one
 * other part. */
function versionRun(parts: string[]): { start: number; end: number } | null {
  const start = parts.findIndex((p) => /^\d/.test(p));
  if (start <= 0) return null;
  let end = start;
  while (end < parts.length && /^\d/.test(parts[end])) end++;
  return end - start >= 2 ? { start, end } : null;
}

/** The version an IOS XE style name carries, e.g. 17.18.03a. */
export function versionFromName(name: string): string {
  const parts = name.split('.');
  const run = versionRun(parts);
  return run ? parts.slice(run.start, run.end).join('.') : '';
}

/** The family an IOS XE style name carries: what comes before the version,
 * e.g. c8000v-universalk9. */
export function familyFromName(name: string): string {
  const parts = name.split('.');
  const run = versionRun(parts);
  return run ? parts.slice(0, run.start).join('.') : '';
}

const IOS_XE_IMAGE = /^([A-Za-z0-9][\w-]*)\.(\d+\.\d+\.\d+[a-z]?)\.SPA\.bin$/;

/** The OS and version an image file name carries. Only IOS XE names are
 * recognized for now, <family>.<version>.SPA.bin; any other name leaves
 * both empty rather than guess. */
export function imageFromFileName(name: string): { os: string; version: string } {
  const xe = IOS_XE_IMAGE.exec(name);
  return xe ? { os: 'IOS XE', version: xe[2] } : { os: '', version: '' };
}

/** The newest image of the same family with an older version, to copy
 * models from; null when there is none. */
export function previousImage(image: CatalogImage, images: CatalogImage[]): CatalogImage | null {
  const family = image.family.trim();
  if (!family) return null;
  let previous: CatalogImage | null = null;
  for (const i of images) {
    if (i.family !== family || compareVersions(i.version, image.version) >= 0) continue;
    if (previous === null || compareVersions(i.version, previous.version) > 0) previous = i;
  }
  return previous;
}

/** The default images of `image`'s family other than `image` itself. */
export function otherDefaults(image: CatalogImage, images: CatalogImage[]): CatalogImage[] {
  const family = image.family.trim();
  if (!family) return [];
  return images.filter((i) => i.isDefault && i.family === family && i.name !== image.name);
}

/** `models` plus those of `from` it lacks. */
export function withModelsOf(models: string[], from: CatalogImage): string[] {
  return [...models, ...from.models.filter((m) => !models.includes(m))];
}

const ALGORITHM_BY_LENGTH: Record<number, ChecksumAlgorithm> = { 32: 'md5', 64: 'sha256', 128: 'sha512' };

const ALGORITHM_NAMES: Record<ChecksumAlgorithm, string> = { md5: 'MD5', sha256: 'SHA-256', sha512: 'SHA-512' };

/** The checksums pasted in one field, separated by spaces. The number of hex
 * digits tells the algorithm. `error` is '' when every one is recognized. */
export function parseChecksums(text: string): { checksums: Checksum[]; error: string } {
  const checksums: Checksum[] = [];
  for (const digest of text.split(/\s+/).filter((d) => d)) {
    const algorithm = /^[0-9a-fA-F]+$/.test(digest) ? ALGORITHM_BY_LENGTH[digest.length] : undefined;
    if (!algorithm) {
      return { checksums, error: 'Not an MD5 (32 hex digits), SHA-256 (64) or SHA-512 (128) checksum.' };
    }
    if (checksums.some((c) => c.algorithm === algorithm)) {
      return { checksums, error: `Two ${ALGORITHM_NAMES[algorithm]} checksums.` };
    }
    checksums.push({ algorithm, digest: digest.toLowerCase() });
  }
  return { checksums, error: '' };
}

/** The checksums as the field shows them. */
export function checksumsText(checksums: Checksum[]): string {
  return checksums.map((c) => c.digest).join(' ');
}

/** Which checksums the field holds, e.g. "SHA-512" or "MD5, SHA-512". */
export function checksumsLabel(checksums: Checksum[]): string {
  return checksums.map((c) => ALGORITHM_NAMES[c.algorithm]).join(', ');
}

/** An image as typed in a form, with a model typed but not added yet and
 * the checksum field as typed. */
export interface TypedImage extends CatalogImage {
  draft: string;
  checksumText: string;
}

export type ImageErrors = Partial<Record<'name' | 'os' | 'version' | 'family' | 'models' | 'checksum', string>>;

/** What keeps an image from being saved. `taken` holds the names already in
 * the list; null skips the name, which an edit does not change. */
export function imageErrors(image: CatalogImage, taken: Set<string> | null): ImageErrors {
  const e: ImageErrors = {};
  const name = image.name.trim();
  if (taken !== null) {
    if (!name) e.name = 'Required.';
    else if (taken.has(name)) e.name = 'An image of this name already exists.';
  }
  if (!image.os.trim()) e.os = 'Required.';
  if (!image.version.trim()) e.version = 'Required.';
  if (image.isDefault && !image.family.trim()) e.family = 'Required for a default image.';
  if (image.models.length === 0) e.models = 'At least one model.';
  return e;
}

/** A model typed but not added yet keeps the image from being saved, so
 * that it is not lost. */
export function withDraftError(errors: ImageErrors, draft: string): ImageErrors {
  const d = draft.trim();
  return d ? { ...errors, models: `Press Enter to add ${d}, or clear the field.` } : errors;
}

/** A checksum that is not recognized keeps the image from being saved. */
export function withChecksumError(errors: ImageErrors, error: string): ImageErrors {
  return error ? { ...errors, checksum: error } : errors;
}

/** A file size for people, e.g. "700 MiB (734,003,200 bytes)". */
export function sizeText(bytes: number): string {
  const exact = `${bytes.toLocaleString()} bytes`;
  let value = bytes;
  let unit = '';
  for (const next of ['KiB', 'MiB', 'GiB', 'TiB']) {
    if (value < 1024) break;
    value /= 1024;
    unit = next;
  }
  if (!unit) return exact;
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${unit} (${exact})`;
}

/** What a model's count in a pick list means. */
export function deviceCountLabel(count: number): string {
  return count === 1 ? 'on 1 device' : `on ${count.toLocaleString()} devices`;
}

/** Models in use, most used first, for pick lists. */
export function knownModels(images: CatalogImage[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const i of images) for (const m of i.models) counts.set(m, (counts.get(m) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** The models to pick from: those the devices report, from parseFleetModels,
 * with how many report each, then those only images list, most used first. */
export function modelSuggestions(
  images: CatalogImage[],
  fleetModels: [string, number][]
): { value: string; count?: number }[] {
  const reported = new Set(fleetModels.map(([m]) => m));
  return [
    ...fleetModels.map(([value, count]) => ({ value, count })),
    ...knownModels(images)
      .filter(([m]) => !reported.has(m))
      .map(([value]) => ({ value }))
  ];
}
