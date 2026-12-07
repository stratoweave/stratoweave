// The top keeps the login in a session cookie, and the browser sends it with
// every request, so requests need nothing of their own. The login page is
// src/login.html, which the top serves without a login. A 401 means the
// login has ended: Log out in another tab, the idle timeout, or a restart of
// the top. The tab then goes to the login page, which comes back to the same
// page after the next login.

type Fetch = typeof fetch;

/** Go to the login page, which comes back to this page after the login. */
export function toLoginPage(): void {
  location.assign(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
}

/** `fetchFn` that goes to the login page when the top answers 401. */
export function withLogin(fetchFn: Fetch = fetch): Fetch {
  return async (input, init) => {
    const response = await fetchFn(input, init);
    if (response.status === 401) toLoginPage();
    return response;
  };
}

/** The name of the user who is logged in. */
export async function loggedInUser(fetchFn: Fetch = fetch): Promise<string> {
  const response = await withLogin(fetchFn)('/session', { headers: { accept: 'application/json' } });
  if (!response.ok) return '';
  const session = (await response.json()) as { user?: unknown };
  return typeof session.user === 'string' ? session.user : '';
}
