// What the logged-in user may do, from GET /access. The UI only locks:
// NACM refuses the requests anyway.

import { error } from '@sveltejs/kit';
import { createContext } from 'svelte';
import type { PageRouteId } from '$app/types';

import { withLogin } from '#lib/core/login.ts';

type Fetch = typeof fetch;

export const FLEET = 'fleetmgr:fleet';
export const GROUPS = 'fleetmgr:redundancy-groups';
export const IMAGES = 'stratoweave-images:images';
export const SCHEDULES = 'maintenance:schedules';
export const SOFTWARE = 'software:software';
export const USERS = 'stratoweave-users:users';
export const NACM = 'ietf-netconf-acm:nacm';
export const DEVICE_LOGS = 'stratoweave-api:device-logs';
export const LAYERS = 'stratoweave-api:layers';

/** The NACM operations, as GET /access names them. */
export type Operation = 'read' | 'create' | 'update' | 'delete';

// The top-level nodes of the pages
const PAGE_NODES = [FLEET, GROUPS, IMAGES, LAYERS, SCHEDULES, SOFTWARE];

export const LOCKED = 'Your role cannot open this.';
export const LOCKED_PAGE = 'Your role cannot open this page.';
export const LOCKED_CHANGE = 'Your role cannot change this.';
export const NO_ROLE = 'You have no role. Ask an admin to add you to a group.';

/** `full`: the user may do everything, except on nodes such as LAYERS that
 * need a rule. `none`: the user may open no page. `nodes`: the operations by
 * module:name. */
export const access = $state({
  loaded: false,
  error: '',
  user: '',
  full: false,
  none: false,
  nodes: {} as Record<string, string[]>
});

let reading: Promise<void> | null = null;

/** Read what the user may do, unless it is read or being read. */
export function readAccess(fetchFn: Fetch = fetch): Promise<void> {
  reading ??= loadAccess(fetchFn);
  return reading;
}

/** Read what the user may do again. */
export function rereadAccess(): Promise<void> {
  reading = loadAccess(fetch);
  return reading;
}

/** On a 401, withLogin opens the login page. */
async function loadAccess(fetchFn: Fetch): Promise<void> {
  let answer: { user?: unknown; 'full-access'?: unknown; nodes?: unknown };
  try {
    const response = await withLogin(fetchFn)('/access', { headers: { accept: 'application/json' } });
    if (response.status === 401) return;
    if (!response.ok) {
      access.error = `Your role could not be read. The server answered ${response.status}.`;
      return;
    }
    answer = await response.json();
  } catch {
    access.error = 'The server did not answer.';
    return;
  }
  const nodes: Record<string, string[]> = {};
  if (typeof answer.nodes === 'object' && answer.nodes !== null) {
    for (const [node, operations] of Object.entries(answer.nodes)) {
      if (Array.isArray(operations)) nodes[node] = operations.filter((o): o is string => typeof o === 'string');
    }
  }
  access.user = typeof answer.user === 'string' ? answer.user : '';
  access.full = answer['full-access'] === true;
  access.none = !access.full && PAGE_NODES.every((node) => !nodes[node]?.includes('read'));
  access.nodes = nodes;
  access.error = '';
  access.loaded = true;
}

export function may(node: string, operation: Operation): boolean {
  return access.nodes[node]?.includes(operation) ?? false;
}

// Picking a campaign's devices needs the fleet and the images.
const mayPickDevices = () => may(SOFTWARE, 'create') && may(FLEET, 'read') && may(IMAGES, 'read');
const mayReadUsers = () => may(USERS, 'read') && may(NACM, 'read');

// What each page needs. Keyed on the route ids, so svelte-check fails for a
// page without a rule.
const PAGES: Record<PageRouteId, () => boolean> = {
  '/': () => true,
  '/apply': () => access.full,
  '/campaigns': () => may(SOFTWARE, 'read'),
  '/campaigns/[name]': () => may(SOFTWARE, 'read'),
  '/campaigns/[name]/add': mayPickDevices,
  '/campaigns/[name]/devices/[device]': () => may(SOFTWARE, 'read'),
  '/campaigns/new': mayPickDevices,
  '/config': () => may(LAYERS, 'read'),
  '/devices': () => may(FLEET, 'read'),
  '/devices/[name]': () => may(FLEET, 'read'),
  '/groups': () => may(GROUPS, 'read'),
  '/groups/[name]': () => may(GROUPS, 'read'),
  '/groups/new': () => may(GROUPS, 'create'),
  '/images': () => may(IMAGES, 'read'),
  '/images/[name]': () => may(IMAGES, 'read'),
  '/images/new': () => may(IMAGES, 'create'),
  '/schedules': () => may(SCHEDULES, 'read'),
  '/schedules/[name]': () => may(SCHEDULES, 'read'),
  '/schedules/freezes': () => may(SCHEDULES, 'read'),
  '/schedules/new': () => may(SCHEDULES, 'create'),
  '/users': mayReadUsers,
  '/users/[name]': mayReadUsers,
  '/users/new': () => may(USERS, 'create') && may(NACM, 'update')
};

/** Whether the user may open the page of route, a route id or the path of
 * a route without parameters. Only full access opens one with no rule. */
export function mayOpen(route: string): boolean {
  const rule = PAGES[route.split(/[?#]/)[0] as PageRouteId];
  return rule ? rule() : access.full;
}

/** For a page's load, before it reads: a 403 when the user may not open the
 * page. */
export async function requirePage(fetchFn: Fetch, route: string | null): Promise<void> {
  await readAccess(fetchFn);
  if (access.loaded && route !== null && !mayOpen(route)) error(403, LOCKED_PAGE);
}

const [getNode, setNode, hasNode] = createContext<string>();

/** Set the top-level node that the AccessButtons below change. */
export function setAccessNode(node: string): void {
  setNode(node);
}

/** The node set above, if any. Call it while the component starts. */
export function accessNode(): string | undefined {
  return hasNode() ? getNode() : undefined;
}
