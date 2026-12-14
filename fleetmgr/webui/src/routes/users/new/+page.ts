import { requirePage } from '#lib/core/access.svelte.ts';
import { errorText } from '#lib/core/errors.ts';
import { loadUsers } from '#lib/users/users.ts';

import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, route }) => {
  await requirePage(fetch, route.id);
  try {
    return { ...(await loadUsers(fetch)), loadError: '' };
  } catch (loadError) {
    return { names: [], groups: [], loadError: errorText(loadError, 'Failed to load the users.') };
  }
};
