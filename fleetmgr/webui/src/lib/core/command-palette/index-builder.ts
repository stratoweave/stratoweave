import { restconfGetCachedOrNull } from '#lib/core/restconf/client.ts';
import { devicesText, groupRows } from '#lib/software/groups.ts';
import {
  CAMPAIGN_SETTINGS,
  FLEET_LIST,
  IMAGES_ROOT,
  REDUNDANCY_GROUPS_ROOT,
  SCHEDULES_ROOT,
  parseCampaigns,
  parseFleet,
  parseGroupPolicies,
  parseImages,
  parseSchedules
} from '#lib/software/model.ts';
import { nameMatcher, searchTexts } from '#lib/software/selection.ts';

import type { PaletteEntry } from './types';

/** Matches shown per group. Rendering every match freezes the page at 30k
 * devices; the rest is one "show all" row. */
export const GROUP_LIMIT = 8;

export const NAVIGATION: PaletteEntry[] = [
  { id: 'nav:campaigns', label: 'Campaigns', href: '/campaigns' },
  { id: 'nav:campaigns:new', label: 'New campaign', href: '/campaigns/new' },
  { id: 'nav:images', label: 'Images', href: '/images' },
  { id: 'nav:images:new', label: 'Add image', href: '/images/new' },
  { id: 'nav:devices', label: 'Devices', href: '/devices' },
  { id: 'nav:groups', label: 'Redundancy groups', href: '/groups' },
  { id: 'nav:groups:new', label: 'New group', href: '/groups/new' },
  { id: 'nav:schedules', label: 'Schedules', href: '/schedules' },
  { id: 'nav:schedules:new', label: 'New schedule', href: '/schedules/new' },
  { id: 'nav:users', label: 'Users', href: '/users' },
  { id: 'nav:users:new', label: 'Add user', href: '/users/new' }
];

export interface PaletteSource {
  category: string;
  /** The list page the "show all" row opens for a query. */
  listHref: (query: string) => string;
  load: () => Promise<PaletteEntry[]>;
}

function entries(route: string, items: { name: string; description?: string; also?: string[] }[]): PaletteEntry[] {
  return items
    .map((item) => ({
      id: `${route}:${item.name}`,
      label: item.name,
      description: item.description || undefined,
      also: item.also,
      href: `/${route}/${encodeURIComponent(item.name)}`
    }))
    .sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
}

// Reads go through the shared read cache, so the palette and the devices
// and new-campaign pages fetch the fleet list once per 30 s between them.
export const SOURCES: PaletteSource[] = [
  {
    category: 'Campaigns',
    listHref: () => '/campaigns',
    load: async () => {
      const campaigns = parseCampaigns(await restconfGetCachedOrNull<unknown>(CAMPAIGN_SETTINGS));
      return entries('campaigns', campaigns.map((c) => ({ name: c.name, description: c.adminState })));
    }
  },
  {
    category: 'Images',
    listHref: () => '/images',
    load: async () => {
      const images = parseImages(await restconfGetCachedOrNull<unknown>(IMAGES_ROOT));
      return entries('images', images.map((i) => ({ name: i.name, description: i.version })));
    }
  },
  {
    category: 'Devices',
    listHref: (query) => (query ? `/devices?search=${encodeURIComponent(query)}` : '/devices'),
    load: async () => {
      const { devices } = parseFleet(await restconfGetCachedOrNull<unknown>(FLEET_LIST));
      return entries(
        'devices',
        devices.map((d) => ({ name: d.name, description: d.address, also: searchTexts(d) }))
      );
    }
  },
  {
    category: 'Redundancy groups',
    listHref: () => '/groups',
    load: async () => {
      const [fleet, groups] = await Promise.all([
        restconfGetCachedOrNull<unknown>(FLEET_LIST),
        restconfGetCachedOrNull<unknown>(REDUNDANCY_GROUPS_ROOT)
      ]);
      const rows = groupRows(parseFleet(fleet).devices, parseGroupPolicies(groups));
      return entries('groups', rows.map((r) => ({ name: r.name, description: devicesText(r.members.length) })));
    }
  },
  {
    category: 'Schedules',
    listHref: () => '/schedules',
    load: async () => {
      const schedules = parseSchedules(await restconfGetCachedOrNull<unknown>(SCHEDULES_ROOT));
      return entries('schedules', schedules);
    }
  }
];

/** The first `limit` entries that match the query the way the devices page
 * searches (substring, or a glob with * and ?), exact and prefix matches of
 * the label first, and the number of matches. An entry that another text
 * found shows that text. */
export function searchEntries(
  all: PaletteEntry[],
  query: string,
  limit = GROUP_LIMIT
): { entries: PaletteEntry[]; total: number } {
  const q = query.trim();
  const match = nameMatcher(q);
  const needle = q.toLowerCase();
  const exact: PaletteEntry[] = [];
  const prefix: PaletteEntry[] = [];
  const rest: PaletteEntry[] = [];
  let total = 0;
  for (const entry of all) {
    const byLabel = match(entry.label);
    const other = byLabel ? undefined : entry.also?.find(match);
    if (!byLabel && other === undefined) continue;
    total++;
    const label = entry.label.toLowerCase();
    const bucket = label === needle ? exact : label.startsWith(needle) ? prefix : rest;
    if (bucket.length < limit) bucket.push(other === undefined ? entry : { ...entry, description: other });
  }
  return { entries: [...exact, ...prefix, ...rest].slice(0, limit), total };
}
