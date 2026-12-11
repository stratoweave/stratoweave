// What the logged-in user may do, from GET /access. The UI only locks:
// NACM refuses the requests anyway.

import { withLogin } from '#lib/core/login.ts';

type Fetch = typeof fetch;

export const FLEET = 'fleetmgr:fleet';
export const GROUPS = 'fleetmgr:redundancy-groups';
export const IMAGES = 'stratoweave-images:images';
export const SCHEDULES = 'maintenance:schedules';
export const SOFTWARE = 'software:software';

// The top-level nodes of the pages
const PAGE_NODES = [FLEET, GROUPS, IMAGES, SCHEDULES, SOFTWARE];

export const LOCKED = 'Your role cannot open this.';
export const LOCKED_CHANGE = 'Your role cannot change this.';
export const NO_ROLE = 'You have no role. Ask an admin to add you to a group.';

/** `full`: the user may do everything. `none`: the user may open no page.
 * `nodes`: the operations by module:name. */
export const access = $state({
  loaded: false,
  error: '',
  user: '',
  full: false,
  none: false,
  nodes: {} as Record<string, string[]>
});

/** Read what the user may do. On a 401, withLogin opens the login page. */
export async function loadAccess(fetchFn: Fetch = fetch): Promise<void> {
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

export function mayRead(node: string): boolean {
  return access.full || (access.nodes[node]?.includes('read') ?? false);
}

/** Whether the user may write node: a write needs create and update. */
export function mayChange(node: string): boolean {
  const operations = access.nodes[node] ?? [];
  return access.full || (operations.includes('create') && operations.includes('update'));
}

// What each page needs; the first match counts.
const PAGES: [RegExp, () => boolean][] = [
  [/^\/campaigns\/new$|^\/campaigns\/[^/]+\/add$/, () => mayChange(SOFTWARE) && mayRead(FLEET) && mayRead(IMAGES)],
  [/^\/campaigns(\/|$)/, () => mayRead(SOFTWARE)],
  [/^\/devices(\/|$)/, () => mayRead(FLEET)],
  [/^\/groups\/new$/, () => mayChange(GROUPS)],
  [/^\/groups(\/|$)/, () => mayRead(GROUPS)],
  [/^\/images\/new$/, () => mayChange(IMAGES)],
  [/^\/images(\/|$)/, () => mayRead(IMAGES)],
  [/^\/schedules\/new$/, () => mayChange(SCHEDULES)],
  [/^\/schedules(\/|$)/, () => mayRead(SCHEDULES)],
  [/^\/(config|apply)$/, () => access.full]
];

/** Whether the user may open the page at href. */
export function mayOpen(href: string): boolean {
  const path = href.split(/[?#]/)[0];
  const page = PAGES.find(([pattern]) => pattern.test(path));
  return page ? page[1]() : true;
}
