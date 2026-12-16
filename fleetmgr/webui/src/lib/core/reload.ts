import { refreshAll } from '$app/navigation';

import { rereadAccess } from '#lib/core/access.svelte.ts';
import { dropReadCache } from '#lib/core/restconf/client.ts';

/** Reload every page load from the server, the cached fleet included, and
 * what the user may do. */
export async function reload(): Promise<void> {
  dropReadCache();
  await Promise.all([rereadAccess(), refreshAll()]);
}
