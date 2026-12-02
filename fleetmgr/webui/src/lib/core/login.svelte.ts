// The UI logs in with HTTP Basic, like any client of the server. The login
// form keeps the user name and password in sessionStorage, and every request
// sends them. sessionStorage belongs to the tab: a reload keeps the login, a
// new tab asks for it again. The browser also saves it on disk with the tab,
// so a tab that is reopened, or restored after a restart, is still logged in
// until Log out. With X-Requested-With the server answers a refused login
// without the Basic challenge, so the browser shows no login dialog of its
// own: the UI shows its login form instead.

type Fetch = typeof fetch;

const STORE = 'fleetmgr.login';
// A small read that only a logged-in user gets.
const CHECK_PATH = '/restconf/yang-library-version';

export const LOGIN_REFUSED = 'The server refused your login. Log in again.';

interface Stored {
  user: string;
  /** The Authorization header for the user and password. */
  authorization: string;
}

function readStored(): Stored | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(STORE) ?? 'null') as Partial<Stored> | null;
    if (typeof value?.user === 'string' && typeof value.authorization === 'string') {
      return { user: value.user, authorization: value.authorization };
    }
  } catch {
    // No storage, or not ours.
  }
  return null;
}

function writeStored(value: Stored | null): void {
  try {
    if (value) sessionStorage.setItem(STORE, JSON.stringify(value));
    else sessionStorage.removeItem(STORE);
  } catch {
    // Without storage the login lasts until the page reloads.
  }
}

let stored = readStored();

/** `user` is who is logged in, '' while the login form shows; `name` is the
 * name the form starts with. `refused` says the server refused the login in
 * use. The page stays open under the form then, so that a new login goes on
 * where it left off. */
export const login = $state({ user: stored?.user ?? '', name: stored?.user ?? '', refused: false });

function forget(refused: boolean): void {
  stored = null;
  writeStored(null);
  login.user = '';
  login.refused = refused;
}

/** RFC 7617 with UTF-8, as the server's challenge asks. */
function basicAuthorization(user: string, password: string): string {
  let binary = '';
  for (const byte of new TextEncoder().encode(`${user}:${password}`)) binary += String.fromCharCode(byte);
  return `Basic ${btoa(binary)}`;
}

/** The headers that log a request in, or null while no one is logged in. */
export function loginHeaders(): Record<string, string> | null {
  return stored ? { authorization: stored.authorization, 'x-requested-with': 'XMLHttpRequest' } : null;
}

/** The server refused the login that `headers` sent: show the login form,
 * unless the user has logged in again since. */
export function loginRefused(headers: Record<string, string>): void {
  if (stored?.authorization === headers.authorization) forget(true);
}

/** `fetchFn` with the login on every request. A refused login shows the
 * login form; while no one is logged in, a request gets a 401 without going
 * to the server. */
export function withLogin(fetchFn: Fetch = fetch): Fetch {
  return async (input, init) => {
    const added = loginHeaders();
    if (!added) return new Response('Login required', { status: 401 });
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    for (const [name, value] of Object.entries(added)) headers.set(name, value);
    const response = await fetchFn(input, { ...init, headers });
    if (response.status === 401) loginRefused(added);
    return response;
  };
}

/** Log in as user when the server takes the password. `reload` reads the
 * page again, logged in, before it shows. Returns why not, or '' when it
 * did. */
export async function logIn(user: string, password: string, reload: () => Promise<void>): Promise<string> {
  const authorization = basicAuthorization(user, password);
  let response: Response;
  try {
    response = await fetch(CHECK_PATH, {
      headers: { accept: 'application/yang-data+json', authorization, 'x-requested-with': 'XMLHttpRequest' }
    });
  } catch {
    return 'The server did not answer.';
  }
  if (response.status === 401) return 'Wrong user name or password.';
  if (!response.ok) return `The server answered ${response.status}.`;
  stored = { user, authorization };
  writeStored(stored);
  login.name = user;
  await reload();
  // A read of the reload was refused, as when the password changed just now.
  if (stored?.authorization !== authorization) return LOGIN_REFUSED;
  login.user = user;
  login.refused = false;
  return '';
}

/** Forget the login and show the login form, in place of the page. */
export function logOut(): void {
  forget(false);
}
