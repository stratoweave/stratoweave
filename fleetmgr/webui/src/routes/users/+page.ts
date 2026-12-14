import { requirePage } from '#lib/core/access.svelte.ts';
import { errorText } from '#lib/core/errors.ts';
import { loadUsers, rolesOf } from '#lib/users/users.ts';

import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, depends, route }) => {
  depends('data:users');
  await requirePage(fetch, route.id);
  try {
    const { names, groups } = await loadUsers(fetch);
    return { users: names.map((name) => ({ name, roles: rolesOf(name, groups) })), loadError: '' };
  } catch (loadError) {
    return { users: [], loadError: errorText(loadError, 'Failed to load the users.') };
  }
};
