// Picking the image each selected device installs: one pick per hardware
// model, from the images that list the model, and which of the model's
// devices are in the campaign, by the release they run.

import { compareVersions, versionFromName, type CatalogImage } from '#lib/software/images.ts';
import type { Device } from '#lib/software/model.ts';

export interface ModelDevice {
  name: string;
  /** The release it last reported; '' when it has not. */
  version: string;
}

export interface ModelGroup {
  model: string;
  /** Sorted by name. */
  devices: ModelDevice[];
}

/** The devices by model, models sorted. Devices that have not reported a
 * model cannot be matched to an image; they are left out. */
export function modelGroups(devices: Device[]): { groups: ModelGroup[]; leftOut: string[] } {
  const byModel = new Map<string, ModelDevice[]>();
  const leftOut: string[] = [];
  for (const d of devices) {
    if (!d.model) {
      leftOut.push(d.name);
      continue;
    }
    const entry = { name: d.name, version: d.version };
    const list = byModel.get(d.model);
    if (list) list.push(entry);
    else byModel.set(d.model, [entry]);
  }
  const groups = [...byModel.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
    .map(([model, list]) => ({ model, devices: list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) }));
  return { groups, leftOut: leftOut.sort() };
}

/** What installing an image does to a device, from the release it last
 * reported: the device itself decides when the campaign reads it. 'unknown':
 * it has not reported one. */
export type Change = 'upgrade' | 'same' | 'downgrade' | 'unknown';

/** The devices of a model that run the same release. */
export interface ReleaseLine {
  /** '' when they have not reported one. */
  version: string;
  /** Sorted by name. */
  devices: string[];
  /** null without an image to compare with. */
  change: Change | null;
  /** Whether they are in the campaign. */
  included: boolean;
}

export interface ModelUpgrade {
  model: string;
  /** The images that list the model. */
  choices: CatalogImage[];
  /** The one picked; null for none. */
  image: CatalogImage | null;
  /** Oldest release first. */
  lines: ReleaseLine[];
}

/** model -> release -> whether its devices are in the campaign, where the
 * operator said so. */
export type Ticks = Record<string, Record<string, boolean>>;

function changeOf(from: string, to: string): Change {
  if (!from) return 'unknown';
  const order = compareVersions(from, to);
  return order === 0 ? 'same' : order > 0 ? 'downgrade' : 'upgrade';
}

/** Each model's image and what it does to the model's devices. A device
 * that runs its image already has nothing to install, and a downgrade is
 * seldom meant: both are out of the campaign until they are ticked. A pick
 * that no image of the model has counts as none. */
export function modelUpgrades(
  groups: ModelGroup[],
  picks: Record<string, string>,
  ticks: Ticks,
  images: CatalogImage[]
): ModelUpgrade[] {
  return groups.map((g) => {
    const choices = imagesFor(g.model, images);
    const image = choices.find((i) => i.name === picks[g.model]) ?? null;
    const byVersion = new Map<string, string[]>();
    for (const d of g.devices) {
      const list = byVersion.get(d.version);
      if (list) list.push(d.name);
      else byVersion.set(d.version, [d.name]);
    }
    const lines = [...byVersion]
      .sort((a, b) => compareVersions(a[0], b[0]))
      .map(([version, devices]): ReleaseLine => {
        const change = image === null ? null : changeOf(version, image.version);
        const included = ticks[g.model]?.[version] ?? (change !== 'same' && change !== 'downgrade');
        return { version, devices, change, included };
      });
    return { model: g.model, choices, image, lines };
  });
}

/** The models with devices in the campaign and no image for them. */
export function withoutImage(upgrades: ModelUpgrade[]): string[] {
  return upgrades.filter((u) => u.image === null && u.lines.some((l) => l.included)).map((u) => u.model);
}

/** The images that list model, by family, newest version first. */
export function imagesFor(model: string, images: CatalogImage[]): CatalogImage[] {
  return images
    .filter((i) => i.models.includes(model))
    .sort(
      (a, b) =>
        a.family.localeCompare(b.family) || compareVersions(b.version, a.version) || a.name.localeCompare(b.name)
    );
}

/** The image a model starts with: the default image of `family` that lists
 * it, else the default image that lists it when exactly one does; ''
 * otherwise. */
export function preselected(model: string, images: CatalogImage[], family = ''): string {
  const defaults = imagesFor(model, images).filter((i) => i.isDefault);
  const ofFamily = family ? defaults.find((i) => i.family === family) : undefined;
  return ofFamily?.name ?? (defaults.length === 1 ? defaults[0].name : '');
}

/** Picks for the models that have none, from their defaults; `families`
 * gives the family to take a model's from. The picks made before stay. */
export function withPreselected(
  groups: { model: string }[],
  picks: Record<string, string>,
  images: CatalogImage[],
  families: Record<string, string> = {}
): Record<string, string> {
  const next = { ...picks };
  for (const g of groups) {
    if (!next[g.model]) next[g.model] = preselected(g.model, images, families[g.model]);
  }
  return next;
}

/** The image the campaign's members of each model install, when they all
 * install the same one and it lists the model: what devices added to the
 * campaign start with. members and images are the campaign's, in its
 * order; modelOf gives a member's model. */
export function campaignPicks(
  members: string[],
  images: string[],
  modelOf: (name: string) => string,
  catalog: CatalogImage[]
): Record<string, string> {
  const byModel = new Map<string, Set<string>>();
  members.forEach((name, i) => {
    const model = modelOf(name);
    const image = images[i] ?? '';
    if (!model || !image) return;
    const set = byModel.get(model);
    if (set) set.add(image);
    else byModel.set(model, new Set([image]));
  });
  const picks: Record<string, string> = {};
  for (const [model, set] of byModel) {
    const [image] = set;
    if (set.size === 1 && imagesFor(model, catalog).some((i) => i.name === image)) picks[model] = image;
  }
  return picks;
}

/** The campaign's members, each with its image, by name. */
export function upgradeMembers(upgrades: ModelUpgrade[]): { name: string; image: string }[] {
  return upgrades
    .flatMap(({ image, lines }) =>
      image === null
        ? []
        : lines.filter((l) => l.included).flatMap((l) => l.devices.map((name) => ({ name, image: image.name })))
    )
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/** How many devices the lines that pass the test have. */
export function countDevices(upgrades: ModelUpgrade[], test: (line: ReleaseLine) => boolean): number {
  const lines = upgrades.flatMap((u) => u.lines).filter(test);
  return lines.reduce((n, l) => n + l.devices.length, 0);
}

/** The family of the image that the campaign's members of each model
 * install, when they all install the same one: a copy of the campaign
 * starts with that family's default. */
export function campaignFamilies(
  members: string[],
  images: string[],
  modelOf: (name: string) => string,
  catalog: CatalogImage[]
): Record<string, string> {
  const familyOf = new Map(catalog.map((i) => [i.name, i.family]));
  const picks = Object.entries(campaignPicks(members, images, modelOf, catalog));
  return Object.fromEntries(picks.map(([model, image]) => [model, familyOf.get(image) ?? '']));
}

export interface UpgradeCount {
  /** The members' hardware model; '' when they have not reported it. */
  model: string;
  /** The release they upgrade to: their image's version in the catalog, or
   * the one its name carries; '' when neither says. */
  version: string;
  /** The images they install. */
  images: string[];
  count: number;
}

/** A campaign's members by hardware model and the release they upgrade to,
 * most first. members and images are the campaign's, in its order; modelOf
 * gives a member's model. Members whose release is unknown count by image. */
export function upgradeCounts(
  members: string[],
  images: string[],
  modelOf: (name: string) => string,
  catalog: CatalogImage[]
): UpgradeCount[] {
  const versions = new Map(catalog.map((i) => [i.name, i.version]));
  const groups = new Map<string, UpgradeCount>();
  members.forEach((name, i) => {
    const image = images[i] ?? '';
    const model = modelOf(name);
    const version = versions.get(image) || versionFromName(image);
    const key = `${model}\0${version || image}`;
    let g = groups.get(key);
    if (g === undefined) groups.set(key, (g = { model, version, images: [], count: 0 }));
    if (!g.images.includes(image)) g.images.push(image);
    g.count++;
  });
  return [...groups.values()].sort(
    (a, b) => b.count - a.count || a.model.localeCompare(b.model) || compareVersions(a.version, b.version)
  );
}
