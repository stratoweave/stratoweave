import { rewriteListEntry } from '#lib/core/restconf/client.ts';
import { CAMPAIGN_LIST_ROOT } from '#lib/software/model.ts';

/** The campaign entry as read, without the members named and without its
 * state; null when it has none of them. */
export function withoutMembers(entry: Record<string, unknown>, names: string[]): Record<string, unknown> | null {
  const gone = new Set(names);
  const members = (entry.device as { name: string }[] | undefined) ?? [];
  const left = members.filter((m) => !gone.has(m.name));
  if (left.length === members.length) return null;
  const config: Record<string, unknown> = { ...entry, device: left };
  delete config.state;
  if (left.length === 0) delete config.device;
  return config;
}

/** Removes the members named from the campaign in one write: a PUT of the
 * whole entry without them, so that the campaign plans again once. A DELETE
 * per member would plan it again for each. */
export function removeMembers(campaign: string, names: string[]): Promise<void> {
  return rewriteListEntry(CAMPAIGN_LIST_ROOT, campaign, (entry) => withoutMembers(entry, names));
}

/** What the dialog asks before members are removed; `upgrading` of them
 * are in progress. */
export function removeText(campaign: string, names: string[], upgrading: number): string {
  if (names.length === 1) {
    const now = upgrading > 0 ? ' It upgrades now: it stops before its install, or finishes if it is past it.' : '';
    return `Remove ${names[0]} from ${campaign}? Its target is withdrawn.${now}`;
  }
  const now =
    upgrading > 0
      ? ` ${upgrading.toLocaleString()} of them upgrade now: each stops before its install, or finishes if it is past it.`
      : '';
  return `Remove the ${names.length.toLocaleString()} selected devices from ${campaign}? Their targets are withdrawn.${now}`;
}
