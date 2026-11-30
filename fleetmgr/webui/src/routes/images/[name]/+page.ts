import { errorText } from '#lib/core/errors.ts';
import { getListEntryPath, restconfGetCachedOrNull, restconfGetOrNull } from '#lib/core/restconf/client.ts';
import { campaignsByImage } from '#lib/software/image-tree.ts';
import {
  CAMPAIGN_IMAGES,
  IMAGES_ROOT,
  IMAGE_LIST_ROOT,
  parseCampaignConfigs,
  parseImageEntry,
  parseImages
} from '#lib/software/model.ts';

import type { PageLoad } from './$types';

// The list feeds the form's OS and model suggestions. The campaigns that
// name the image are shown when they can be read.
export const load: PageLoad = async ({ fetch, depends, params }) => {
  depends('data:images');

  try {
    const [entry, list, campaigns] = await Promise.all([
      restconfGetOrNull<unknown>(getListEntryPath(IMAGE_LIST_ROOT, params.name), fetch),
      restconfGetOrNull<unknown>(IMAGES_ROOT, fetch),
      restconfGetCachedOrNull<unknown>(CAMPAIGN_IMAGES, fetch).then(
        (json) => campaignsByImage(parseCampaignConfigs(json)).get(params.name) ?? [],
        () => [] as string[]
      )
    ]);
    return { name: params.name, image: parseImageEntry(entry), images: parseImages(list), campaigns, loadError: '' };
  } catch (loadError) {
    const message = errorText(loadError, 'Failed to load the image.');
    return { name: params.name, image: null, images: [], campaigns: [] as string[], loadError: message };
  }
};
