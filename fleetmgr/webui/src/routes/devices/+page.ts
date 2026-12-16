import { requirePage } from '#lib/core/access.svelte.ts';
import { errorText } from '#lib/core/errors.ts';
import { restconfGetCachedOrNull, restconfGetOrNull } from '#lib/core/restconf/client.ts';
import {
  FLEET_LIST,
  FLEET_STATES_MS,
  SCHEDULES_ROOT,
  parseFleet,
  parseSchedules,
  type Device,
  type Schedule
} from '#lib/software/model.ts';

import type { PageLoad } from './$types';

async function loadFleet(
  fetch: typeof globalThis.fetch
): Promise<{ devices: Device[]; schedules: Schedule[]; loadError: string }> {
  try {
    // The small read first: the top answers GETs one at a time, and the
    // fleet list takes about 1 s at 100k devices. A cached list older than
    // the page's poll would take back what the poll showed.
    const [schedules, fleet] = await Promise.all([
      restconfGetOrNull<unknown>(SCHEDULES_ROOT, fetch),
      restconfGetCachedOrNull<unknown>(FLEET_LIST, fetch, FLEET_STATES_MS)
    ]);
    return { devices: parseFleet(fleet).devices, schedules: parseSchedules(schedules), loadError: '' };
  } catch (loadError) {
    return { devices: [], schedules: [], loadError: errorText(loadError, 'Failed to load devices.') };
  }
}

// The fleet is not awaited: the page shows at once and fills in when it
// arrives. The filters in the URL are the page's own: read here, each
// change of one would read the fleet again.
export const load: PageLoad = async ({ fetch, depends, route }) => {
  depends('data:software');
  await requirePage(fetch, route.id);
  return { fleet: loadFleet(fetch) };
};
