import { requirePage } from '#lib/core/access.svelte.ts';
import { errorText } from '#lib/core/errors.ts';
import { restconfGetOrNull } from '#lib/core/restconf/client.ts';
import { SCHEDULES_ROOT, parseSchedules, parseSharedFreezes } from '#lib/software/model.ts';

import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, route }) => {
  await requirePage(fetch, route.id);
  try {
    const json = await restconfGetOrNull<unknown>(SCHEDULES_ROOT, fetch);
    const schedules = parseSchedules(json);
    return { existingNames: schedules.map((s) => s.name), sharedFreezes: parseSharedFreezes(json), loadError: '' };
  } catch (loadError) {
    const message = errorText(loadError, 'Failed to load schedules.');
    return { existingNames: [], sharedFreezes: [], loadError: message };
  }
};
