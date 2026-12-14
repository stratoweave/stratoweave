import { requirePage } from '#lib/core/access.svelte.ts';
import { errorText } from '#lib/core/errors.ts';
import { loadUsers } from '#lib/users/users.ts';

import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, depends, params, route }) => {
  depends('data:users');
  await requirePage(fetch, route.id);
  try {
    const { names, groups } = await loadUsers(fetch);
    return { name: params.name, exists: names.includes(params.name), names, groups, loadError: '' };
  } catch (loadError) {
    const message = errorText(loadError, 'Failed to load the user.');
    return { name: params.name, exists: false, names: [], groups: [], loadError: message };
  }
};
