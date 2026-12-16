import { requirePage } from '#lib/core/access.svelte.ts';
import { errorText } from '#lib/core/errors.ts';
import { getListEntryPath, restconfGetCachedOrNull, restconfGetOrNull } from '#lib/core/restconf/client.ts';
import { campaignsByImage } from '#lib/software/image-tree.ts';
import {
  CAMPAIGN_IMAGES,
  FLEET_MODELS,
  IMAGES_ROOT,
  IMAGE_LIST_ROOT,
  parseCampaignConfigs,
  parseFleetModels,
  parseImageEntry,
  parseImages
} from '#lib/software/model.ts';

import type { PageLoad } from './$types';

// The list and the models the devices report feed the form's suggestions.
// The campaigns that name the image and the device models are shown when
// they can be read.
export const load: PageLoad = async ({ fetch, depends, params, route }) => {
  depends('data:images');
  await requirePage(fetch, route.id);

  try {
    const [entry, list, campaigns, fleetModels] = await Promise.all([
      restconfGetOrNull<unknown>(getListEntryPath(IMAGE_LIST_ROOT, params.name), fetch),
      restconfGetOrNull<unknown>(IMAGES_ROOT, fetch),
      restconfGetCachedOrNull<unknown>(CAMPAIGN_IMAGES, fetch).then(
        (json) => campaignsByImage(parseCampaignConfigs(json)).get(params.name) ?? [],
        () => [] as string[]
      ),
      restconfGetCachedOrNull<unknown>(FLEET_MODELS, fetch).then(parseFleetModels, () => [] as [string, number][])
    ]);
    return {
      name: params.name,
      image: parseImageEntry(entry),
      images: parseImages(list),
      campaigns,
      fleetModels,
      loadError: ''
    };
  } catch (loadError) {
    const message = errorText(loadError, 'Failed to load the image.');
    return {
      name: params.name,
      image: null,
      images: [],
      campaigns: [] as string[],
      fleetModels: [] as [string, number][],
      loadError: message
    };
  }
};
