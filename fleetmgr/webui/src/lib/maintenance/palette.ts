// Colours that tell schedules apart on the calendar. A fixed order: each
// colour after the third is picked to stand furthest from the ones before
// it, also with colour-blind vision, and all keep clear of the status
// colours (green, red, amber, cyan) the rest of the UI reserves. Colours
// are assigned by name order; every block also carries its schedule's
// name, so identity never rests on colour alone.

const SCHEDULE_COLORS = [
  '#9085e9', // violet
  '#d55181', // magenta
  '#3987e5', // blue
  '#c3cf42', // lime
  '#696713', // olive
  '#faa9c1', // pink
  '#c68206', // ochre
  '#844da2', // purple
  '#8cb180', // sage
  '#acb8fe' // periwinkle
];

/** Schedules beyond the palette share this and rely on their label. */
export const SCHEDULE_COLOR_OTHER = '#6b7a99';

export function scheduleColors(names: string[]): Map<string, string> {
  const sorted = [...new Set(names)].sort((a, b) => a.localeCompare(b));
  return new Map(sorted.map((name, i) => [name, SCHEDULE_COLORS[i] ?? SCHEDULE_COLOR_OTHER]));
}
