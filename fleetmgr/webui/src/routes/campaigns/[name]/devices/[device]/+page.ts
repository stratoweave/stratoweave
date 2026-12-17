import { requirePage } from '#lib/core/access.svelte.ts';
import { errorText } from '#lib/core/errors.ts';
import { getListEntryPath, restconfGetOrNull } from '#lib/core/restconf/client.ts';
import { loadDeviceCampaign } from '#lib/software/device-campaigns.ts';
import { DEVICE_FIELDS, FLEET_DEVICE_LIST_ROOT, parseDeviceEntry } from '#lib/software/model.ts';

import type { PageLoad } from './$types';

/** Whether the device writes debug dumps: its debug/dump, true by default. */
function dumpOn(entry: unknown): boolean {
  const devices = (entry as { 'fleetmgr:device'?: { debug?: { dump?: unknown } }[] } | null)?.['fleetmgr:device'];
  return devices?.[0]?.debug?.dump !== false;
}

/** device null when the fleet has no such device. */
async function loadDevice(name: string, fetch: typeof globalThis.fetch) {
  try {
    const entry = await restconfGetOrNull<unknown>(
      `${getListEntryPath(FLEET_DEVICE_LIST_ROOT, name)}?fields=${DEVICE_FIELDS};debug/dump`,
      fetch
    );
    return { device: parseDeviceEntry(entry), dumpOn: dumpOn(entry), loadError: '' };
  } catch (loadError) {
    return { device: null, dumpOn: false, loadError: errorText(loadError, 'Failed to load the device.') };
  }
}

// Not awaited: the page shows at once and fills in when both are in, in a
// few ms.
export const load: PageLoad = async ({ fetch, depends, params, route }) => {
  depends('data:campaign-device');
  await requirePage(fetch, route.id);
  return {
    campaignName: params.name,
    deviceName: params.device,
    device: loadDevice(params.device, fetch),
    campaign: loadDeviceCampaign(params.name, params.device, fetch)
  };
};
