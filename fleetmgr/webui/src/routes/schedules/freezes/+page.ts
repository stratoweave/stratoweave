import { errorText } from '#lib/core/errors.ts';
import { restconfGetOrNull } from '#lib/core/restconf/client.ts';
import { SCHEDULES_ROOT, parseSchedules, parseSharedFreezes } from '#lib/software/model.ts';

import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, depends }) => {
  depends('data:schedules');
  try {
    const json = await restconfGetOrNull<unknown>(SCHEDULES_ROOT, fetch);
    return { schedules: parseSchedules(json), freezes: parseSharedFreezes(json), loadError: '' };
  } catch (loadError) {
    return { schedules: [], freezes: [], loadError: errorText(loadError, 'Failed to load the freeze dates.') };
  }
};
