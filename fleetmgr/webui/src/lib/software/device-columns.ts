// The columns of a device table besides the name, and the table's order.

import { CONNECTION_LABEL, connectionState } from '#lib/software/device-state.ts';
import type { Device } from '#lib/software/model.ts';

export type ColumnKey =
  | 'connection'
  | 'type'
  | 'model'
  | 'version'
  | 'serial'
  | 'address'
  | 'schedule'
  | 'groups'
  | 'description';

export interface Column {
  key: ColumnKey;
  label: string;
  /** What it says of a device; '' for nothing. */
  text: (device: Device) => string;
  /** Off until the user turns it on. */
  off?: boolean;
}

export const COLUMNS: Column[] = [
  { key: 'connection', label: 'Connection', text: (d) => CONNECTION_LABEL[connectionState(d.connection)], off: true },
  { key: 'type', label: 'Type', text: (d) => d.type },
  { key: 'model', label: 'Model', text: (d) => d.model },
  { key: 'version', label: 'Version', text: (d) => d.version },
  { key: 'serial', label: 'Serial number', text: (d) => d.serialNumber },
  { key: 'address', label: 'Address', text: (d) => d.address },
  { key: 'schedule', label: 'Schedule', text: (d) => d.schedule },
  { key: 'groups', label: 'Groups', text: (d) => d.groups.join(', ') },
  { key: 'description', label: 'Description', text: (d) => d.description, off: true }
];

/** Numbers in names and releases count as numbers: ce2 before ce10. */
export const compareText = new Intl.Collator(undefined, { numeric: true }).compare;

/** The devices by a column, or by name for any other key; a '-' before the
 * key turns the order around. Devices with nothing in the column come last,
 * and equal ones stay in the order they came in. */
export function sortDevices(devices: Device[], sort: string): Device[] {
  const down = sort.startsWith('-');
  const key = down ? sort.slice(1) : sort;
  const text = COLUMNS.find((c) => c.key === key)?.text ?? ((d: Device) => d.name);
  return devices
    .map((device) => ({ device, text: text(device) }))
    .sort((a, b) => {
      if (!a.text || !b.text) return Number(!a.text) - Number(!b.text);
      return down ? compareText(b.text, a.text) : compareText(a.text, b.text);
    })
    .map((row) => row.device);
}

/** How `sort` orders the column `key`, or the name for 'name'. */
export function sortOrder(sort: string, key: string): 'ascending' | 'descending' | 'none' {
  return sort === key ? 'ascending' : sort === `-${key}` ? 'descending' : 'none';
}

/** The sort after a click on the head of the column `key`: up first, then
 * down. */
export function nextSort(sort: string, key: string): string {
  return sortOrder(sort, key) === 'ascending' ? `-${key}` : key;
}
