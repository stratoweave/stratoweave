import { requirePage } from '#lib/core/access.svelte.ts';
import { errorText } from '#lib/core/errors.ts';
import { restconfGetCachedOrNull, restconfGetOrNull } from '#lib/core/restconf/client.ts';
import { groupRows } from '#lib/software/groups.ts';
import { FLEET_LIST, REDUNDANCY_GROUPS_ROOT, parseFleet, parseGroupPolicies } from '#lib/software/model.ts';

import type { PageLoad } from './$types';

// The groups come from the fleet, where devices name them, and from their
// entries under /redundancy-groups.
export const load: PageLoad = async ({ fetch, depends, route }) => {
  depends('data:groups');
  await requirePage(fetch, route.id);

  try {
    const [fleet, groups] = await Promise.all([
      restconfGetCachedOrNull<unknown>(FLEET_LIST, fetch),
      restconfGetOrNull<unknown>(REDUNDANCY_GROUPS_ROOT, fetch)
    ]);
    return { rows: groupRows(parseFleet(fleet).devices, parseGroupPolicies(groups)), loadError: '' };
  } catch (loadError) {
    return { rows: [], loadError: errorText(loadError, 'Failed to load the redundancy groups.') };
  }
};
