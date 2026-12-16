import { requirePage } from '#lib/core/access.svelte.ts';
import { errorText } from '#lib/core/errors.ts';
import { restconfGetCachedOrNull, restconfGetOrNull } from '#lib/core/restconf/client.ts';
import { fetchCampaignEntry } from '#lib/software/counters.ts';
import {
  CAMPAIGN_OWNERS,
  FLEET_LIST,
  IMAGES_ROOT,
  SCHEDULES_ROOT,
  parseCampaigns,
  parseFleet,
  parseImages,
  parseSchedules
} from '#lib/software/model.ts';

import type { PageLoad } from './$types';

async function loadInventory(name: string, fetch: typeof globalThis.fetch) {
  try {
    // Small reads first: the top answers GETs one at a time, and the fleet
    // list takes over 3 s at 100k devices.
    const [images, schedules, entry, software, fleet] = await Promise.all([
      restconfGetOrNull<unknown>(IMAGES_ROOT, fetch),
      restconfGetOrNull<unknown>(SCHEDULES_ROOT, fetch),
      fetchCampaignEntry(name, true, fetch),
      restconfGetOrNull<unknown>(CAMPAIGN_OWNERS, fetch),
      restconfGetCachedOrNull<unknown>(FLEET_LIST, fetch)
    ]);
    return {
      campaign: entry?.config ?? null,
      devices: parseFleet(fleet).devices,
      campaigns: parseCampaigns(software),
      schedules: parseSchedules(schedules),
      images: parseImages(images),
      loadError: ''
    };
  } catch (loadError) {
    const message = errorText(loadError, 'Failed to load inventory.');
    return { campaign: null, devices: [], campaigns: [], schedules: [], images: [], loadError: message };
  }
}

// Not awaited: the page shows at once and fills in when the reads are in.
export const load: PageLoad = async ({ fetch, params, route }) => {
  await requirePage(fetch, route.id);
  return {
    name: params.name,
    inventory: loadInventory(params.name, fetch)
  };
};
