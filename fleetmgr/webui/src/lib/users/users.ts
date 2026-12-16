// The users in /users and their roles: the NACM groups that list them.
// /users takes only a hash of a password, so the browser makes a bcrypt hash.
import { hash, truncates } from 'bcryptjs';

import { withLogin } from '#lib/core/login.ts';
import {
  getListEntryPath,
  restconfDelete,
  restconfGetOrNull,
  restconfPatchJson,
  rewriteListEntry,
  wrapListEntryBody
} from '#lib/core/restconf/client.ts';

const USER_LIST_ROOT = 'data/stratoweave-users:users/user';
// Only the names: the rest holds the password hashes.
const USER_NAMES = 'data/stratoweave-users:users?fields=user(name)';
const GROUPS_ROOT = 'data/ietf-netconf-acm:nacm/groups';
const GROUP_LIST_ROOT = `${GROUPS_ROOT}/group`;

// As core hashes the bootstrap password; /users takes a cost of 10 to 12.
const BCRYPT_COST = 10;
const NAME_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9._@-]*$/;

export interface Group {
  name: string;
  users: string[];
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

/** The user names, sorted, and the NACM groups. */
export async function loadUsers(fetchFn: typeof fetch = fetch): Promise<{ names: string[]; groups: Group[] }> {
  const [users, groups] = await Promise.all([
    restconfGetOrNull<{ 'stratoweave-users:users'?: { user?: { name?: unknown }[] } }>(USER_NAMES, fetchFn),
    restconfGetOrNull<{ 'ietf-netconf-acm:groups'?: { group?: { name?: unknown; 'user-name'?: unknown }[] } }>(
      GROUPS_ROOT,
      fetchFn
    )
  ]);
  const names = strings((users?.['stratoweave-users:users']?.user ?? []).map((u) => u.name));
  return {
    names: names.sort((a, b) => a.localeCompare(b)),
    groups: (groups?.['ietf-netconf-acm:groups']?.group ?? []).flatMap((g) =>
      typeof g.name === 'string' ? [{ name: g.name, users: strings(g['user-name']) }] : []
    )
  };
}

/** The groups that list user: its roles. */
export function rolesOf(user: string, groups: Group[]): string[] {
  return groups.filter((g) => g.users.includes(user)).map((g) => g.name);
}

export function nameError(name: string, taken: string[]): string {
  if (!name) return 'Enter a name.';
  if (name.length > 64) return 'At most 64 characters.';
  if (!NAME_PATTERN.test(name)) return 'Letters, digits, _ . @ and -, not starting with . @ or -.';
  if (taken.includes(name)) return `${name} already exists.`;
  return '';
}

export function passwordError(password: string, required: boolean): string {
  if (!password) return required ? 'Enter a password.' : '';
  // bcrypt ignores the rest.
  if (truncates(password)) return 'At most 72 bytes.';
  return '';
}

/** Add user name with password, in group role, or in none for ''. */
export async function createUser(name: string, password: string, role: string): Promise<void> {
  // The write merges: it would give a user that someone else just added
  // this password.
  if ((await restconfGetOrNull(`${getListEntryPath(USER_LIST_ROOT, name)}?fields=name`)) !== null) {
    throw new Error(`${name} already exists.`);
  }
  const user = { name, password: await hash(password, BCRYPT_COST) };
  await restconfPatchJson('data', {
    'stratoweave-users:users': { user: [user] },
    ...(role ? { 'ietf-netconf-acm:nacm': { groups: { group: [{ name: role, 'user-name': [name] }] } } } : {})
  });
}

export async function setPassword(name: string, password: string): Promise<void> {
  const user = { name, password: await hash(password, BCRYPT_COST) };
  await restconfPatchJson(getListEntryPath(USER_LIST_ROOT, name), wrapListEntryBody(USER_LIST_ROOT, user));
}

/** Change the password of the user who is logged in. The top checks the
 * current password, and takes the hash of the new one: it never sees the new
 * password. NACM does not check this write, so it needs no role. */
export async function changeOwnPassword(current: string, password: string): Promise<void> {
  const response = await withLogin()('/password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ 'current-password': current, password: await hash(password, BCRYPT_COST) })
  });
  if (response.status === 403) throw new Error('The current password is wrong.');
  if (!response.ok) {
    throw new Error(`${(await response.text()) || response.statusText} (${response.status})`);
  }
}

/** Leave user name in group role only, or in no group for ''. */
export async function setRole(name: string, role: string, groups: Group[]): Promise<void> {
  for (const group of groups) {
    const member = group.name === role;
    if (group.users.includes(name) === member) continue;
    await rewriteListEntry(GROUP_LIST_ROOT, group.name, (entry) => {
      const users = strings(entry['user-name']);
      if (users.includes(name) === member) return null;
      const next = member ? [...users, name] : users.filter((u) => u !== name);
      const { 'user-name': _, ...rest } = entry;
      return next.length > 0 ? { ...rest, 'user-name': next } : rest;
    });
  }
}

/** Delete user name. Its groups go first: a group left with the name
 * would give its role to a new user of that name. */
export async function deleteUser(name: string, groups: Group[]): Promise<void> {
  await setRole(name, '', groups);
  await restconfDelete(getListEntryPath(USER_LIST_ROOT, name));
}
