// The columns that device tables show, as picked in their column menu: one
// choice for every device table, kept per browser.

import { COLUMNS, type Column, type ColumnKey } from '#lib/software/device-columns.ts';

const STORE = 'fleetmgr.devices.columns';

let choices = $state<Partial<Record<ColumnKey, boolean>>>(stored());

function stored(): Partial<Record<ColumnKey, boolean>> {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? '{}');
  } catch {
    return {};
  }
}

/** The columns a column menu offers, each with whether it shows. Groups
 * only when the fleet has redundancy groups. */
export function offeredColumns(hasGroups: boolean): (Column & { shown: boolean })[] {
  return COLUMNS.filter((c) => c.key !== 'groups' || hasGroups).map((c) => ({
    ...c,
    shown: choices[c.key] ?? !c.off
  }));
}

export function showColumn(key: ColumnKey, shown: boolean): void {
  choices[key] = shown;
  try {
    localStorage.setItem(STORE, JSON.stringify(choices));
  } catch {
    // Without storage the choice lasts while the page is open.
  }
}
