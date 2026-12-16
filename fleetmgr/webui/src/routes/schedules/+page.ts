import { requirePage } from '#lib/core/access.svelte.ts';
import { errorText } from '#lib/core/errors.ts';
import { restconfGetCachedOrNull, restconfGetOrNull } from '#lib/core/restconf/client.ts';
import {
  CAMPAIGN_SETTINGS,
  FLEET_SCHEDULES,
  SCHEDULES_ROOT,
  parseCampaigns,
  parseFleet,
  parseSchedules
} from '#lib/software/model.ts';

import type { PageLoad } from './$types';

async function loadSchedules(fetch: typeof globalThis.fetch) {
  try {
    return { schedules: parseSchedules(await restconfGetOrNull<unknown>(SCHEDULES_ROOT, fetch)), loadError: '' };
  } catch (loadError) {
    return { schedules: [], loadError: errorText(loadError, 'Failed to load schedules.') };
  }
}

// The fleet and the campaigns are for the usage columns: which devices are
// bound to a schedule and which campaigns default to it.
async function loadUsage(fetch: typeof globalThis.fetch) {
  try {
    const [software, fleet] = await Promise.all([
      restconfGetOrNull<unknown>(CAMPAIGN_SETTINGS, fetch),
      restconfGetCachedOrNull<unknown>(FLEET_SCHEDULES, fetch)
    ]);
    return { devices: parseFleet(fleet).devices, campaigns: parseCampaigns(software), loadError: '' };
  } catch (loadError) {
    return { devices: [], campaigns: [], loadError: errorText(loadError, 'Failed to load the schedule usage.') };
  }
}

// Not awaited, and the schedules apart and first: the calendar shows
// before the schedule bindings, which take over 1 s at 100k devices.
export const load: PageLoad = async ({ fetch, depends, route }) => {
  depends('data:schedules');
  await requirePage(fetch, route.id);
  const schedules = loadSchedules(fetch);
  return { schedules, usage: loadUsage(fetch) };
};
