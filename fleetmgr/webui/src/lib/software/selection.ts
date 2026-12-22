import { compareText } from '#lib/software/device-columns.ts';
import { CONNECTION_LABEL, connectionState } from '#lib/software/device-state.ts';
import type { Device } from '#lib/software/model.ts';

// Filtering device lists, and picking a campaign's devices. Members are
// leafrefs into the fleet, so a selection ends as a list of names from the
// inventory ("no range expansion" is the model's stated philosophy — the UI
// does the expanding).

/** The filters that take any number of values. */
export const FACETS = ['type', 'model', 'version', 'connection', 'schedule', 'group'] as const;
export type Facet = (typeof FACETS)[number];

/** What a device list shows: every condition must hold. The fields are the
 * parameters of the devices page's URL. */
export interface DeviceFilter {
  /** Part of a name, address, serial number or description, or a glob
   * with * and ?. */
  search: string;
  /** Each is any of its values; empty is all. '' stands for the devices
   * without one. A connection is a `ConnectionState`. */
  type: string[];
  model: string[];
  version: string[];
  connection: string[];
  schedule: string[];
  group: string[];
  /** Names pasted, by line or comma; when there are any, only these. Only
   * the device picker has them. */
  names?: string;
}

/** No filter: every device. Without pasted names, the fields that the
 * devices page keeps in its URL. */
export function emptyFilter(): Omit<DeviceFilter, 'names'> {
  return { search: '', type: [], model: [], version: [], connection: [], schedule: [], group: [] };
}

/** Whether the filter leaves any device out. */
export function isFiltering(f: DeviceFilter): boolean {
  return f.search.trim() !== '' || FACETS.some((facet) => f[facet].length > 0) || pastedNames(f.names ?? '').length > 0;
}

/** The names in a pasted list, each once; a line that starts with # is a
 * comment. */
export function pastedNames(text: string): string[] {
  const names = text
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.startsWith('#'));
  return [...new Set(names)];
}

/** A name test for `pattern`: a substring, or a glob when it contains *
 * or ?; case-insensitive, and empty matches every name. */
export function nameMatcher(pattern: string): (name: string) => boolean {
  if (!pattern) return () => true;
  if (pattern.includes('*') || pattern.includes('?')) {
    const rx = new RegExp(
      `^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*').replaceAll('?', '.')}$`,
      'i'
    );
    return (name) => rx.test(name);
  }
  const needle = pattern.toLowerCase();
  return (name) => name.toLowerCase().includes(needle);
}

/** What a search for devices looks in. */
export function searchTexts(device: Device): string[] {
  return [device.name, device.address, ...device.hosts, device.serialNumber, device.description];
}

/** What a search found in a device whose name does not match, and whether
 * one of the columns shows it; null when the name matches. */
export function searchHit(
  device: Device,
  found: (text: string) => boolean,
  columns: { text: (device: Device) => string }[]
): { text: string; shown: boolean } | null {
  if (found(device.name)) return null;
  const texts = searchTexts(device);
  const shown = columns.some((c) => texts.includes(c.text(device)) && found(c.text(device)));
  return { text: texts.find(found) ?? '', shown };
}

/** A device's values for a filter; '' when it has none. */
function valuesOf(device: Device, facet: Facet): string[] {
  switch (facet) {
    case 'connection':
      return [connectionState(device.connection)];
    case 'group':
      return device.groups.length > 0 ? device.groups : [''];
    default:
      return [device[facet]];
  }
}

/** The devices that pass the filter, in their order; `skip` leaves that
 * filter out. */
export function filterDevices(devices: Device[], filter: DeviceFilter, skip?: Facet): Device[] {
  const matches = nameMatcher(filter.search.trim());
  const pasted = pastedNames(filter.names ?? '');
  const listed = pasted.length > 0 ? new Set(pasted) : null;
  const picked = FACETS.filter((f) => f !== skip && filter[f].length > 0).map((f) => [f, new Set(filter[f])] as const);
  return devices.filter(
    (d) =>
      (listed === null || listed.has(d.name)) &&
      picked.every(([facet, values]) => valuesOf(d, facet).some((v) => values.has(v))) &&
      searchTexts(d).some(matches)
  );
}

const CONNECTION_ORDER: string[] = Object.keys(CONNECTION_LABEL);

/** What a filter's menu lists: each value that the devices have, with the
 * rest of the filter applied, and how many have it; with the values picked,
 * which may have none. '' first, then the newest release first, the
 * connection states in their order and the rest by name. */
export function facetOptions(devices: Device[], filter: DeviceFilter, facet: Facet): [string, number][] {
  const counts = new Map<string, number>();
  for (const d of filterDevices(devices, filter, facet)) {
    for (const v of valuesOf(d, facet)) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  for (const v of filter[facet]) if (!counts.has(v)) counts.set(v, 0);
  return [...counts].sort(([a], [b]) => {
    if (facet === 'connection') return CONNECTION_ORDER.indexOf(a) - CONNECTION_ORDER.indexOf(b);
    if (!a || !b) return Number(a !== '') - Number(b !== '');
    return facet === 'version' ? compareText(b, a) : compareText(a, b);
  });
}

/** The first n names, and how many more there are. */
export function firstFew(names: string[], n: number): string {
  const more = names.length - n;
  return names.slice(0, n).join(', ') + (more > 0 ? ` and ${more.toLocaleString()} more` : '');
}

/** device name -> owning campaign, from every campaign's member list. A
 * member that its campaign has freed has no owner: another campaign can
 * take it. */
export function campaignOwners(
  campaigns: { name: string; devices: string[]; deviceStatus: { device: string; freed: number | null }[] }[]
): Map<string, string> {
  const owners = new Map<string, string>();
  for (const campaign of campaigns) {
    const freed = new Set(campaign.deviceStatus.filter((r) => r.freed !== null).map((r) => r.device));
    for (const device of campaign.devices) {
      if (!owners.has(device) && !freed.has(device)) owners.set(device, campaign.name);
    }
  }
  return owners;
}
