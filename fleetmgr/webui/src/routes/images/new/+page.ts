import { requirePage } from '#lib/core/access.svelte.ts';
import { errorText } from '#lib/core/errors.ts';
import { restconfGetCachedOrNull, restconfGetOrNull } from '#lib/core/restconf/client.ts';
import { FLEET_MODELS, IMAGES_ROOT, parseFleetModels, parseImages } from '#lib/software/model.ts';

import type { PageLoad } from './$types';

// ?folder= is the folder a new image's file goes into. ?file= is a file
// already in the image folder that the list lacks: the image gets that
// file, and starts with its file name as its name. The models the devices
// report feed the model suggestions when they can be read.
export const load: PageLoad = async ({ fetch, url, route }) => {
  await requirePage(fetch, route.id);
  const trim = (v: string | null) => (v ?? '').replace(/^\/+|\/+$/g, '');
  const folder = trim(url.searchParams.get('folder'));
  const file = trim(url.searchParams.get('file'));
  const fleetModels = restconfGetCachedOrNull<unknown>(FLEET_MODELS, fetch).then(
    parseFleetModels,
    () => [] as [string, number][]
  );
  try {
    const images = parseImages(await restconfGetOrNull<unknown>(IMAGES_ROOT, fetch));
    return { folder, file, images, fleetModels: await fleetModels, loadError: '' };
  } catch (loadError) {
    const message = errorText(loadError, 'Failed to load images.');
    return { folder, file, images: [], fleetModels: await fleetModels, loadError: message };
  }
};
