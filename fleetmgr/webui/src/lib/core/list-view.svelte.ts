// A list's filters, sort order and page in the URL, so that Back, a reload
// and a shared link show the list as it was.

import { afterNavigate, goto, snapshot } from '$app/navigation';
import { navigating, page } from '$app/state';

import { scrollToTop } from '#lib/core/scroll.ts';

/** Its fields are the parameters of the URL. A list is the parameter any
 * number of times; its default is empty. */
type View = Record<string, string | number | null | string[]>;

/** How long a change waits before it goes into the URL: Safari takes only
 * 100 changes of the URL in 30 s. */
const WAIT_MS = 250;

/** The query each list was left with, by its path. */
const lastQuery = new Map<string, string>();

/** The path of a list with the filters, sort order and page it was left
 * with, for a link back to it. */
export function asLeft(path: string): string {
  return path + (lastQuery.get(path) ?? '');
}

/** The view of this page's list, to read and to change. A field at its
 * default is not in the URL. Call while the component initializes. */
export function listView<V extends View>(defaults: V): V {
  const path = page.url.pathname;
  const view = $state(fromQuery(page.url.searchParams));
  const query = $derived(toQuery(view));
  /** The query in the URL. */
  let written = page.url.search;

  function fromQuery(params: Pick<URLSearchParams, 'get' | 'getAll'>): V {
    const out: View = { ...defaults };
    for (const [name, value] of Object.entries(defaults)) {
      if (Array.isArray(value)) {
        out[name] = params.getAll(name);
        continue;
      }
      const text = params.get(name);
      if (text === null) continue;
      if (typeof value !== 'number') out[name] = text;
      else if (/^[1-9]\d*$/.test(text)) out[name] = Number(text);
    }
    return out as V;
  }

  function toQuery(from: V): string {
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries(defaults)) {
      const now = from[name];
      if (Array.isArray(now)) for (const item of now) params.append(name, item);
      else if (now !== value) params.set(name, String(now));
    }
    const text = params.toString();
    return text && `?${text}`;
  }

  $effect(() => {
    if (query === written) return;
    let timer = setTimeout(write, WAIT_MS);
    function write(): void {
      // A goto now would cancel the navigation under way.
      if (navigating.to) {
        timer = setTimeout(write, WAIT_MS);
        return;
      }
      written = query;
      void goto(path + query, { replace: true, reset: false });
    }
    return () => clearTimeout(timer);
  });

  // A link from the list to itself, such as the search's "Show all",
  // replaces the view.
  afterNavigate(({ to }) => {
    if (!to || to.url.search === written) return;
    written = to.url.search;
    Object.assign(view, fromQuery(to.url.searchParams));
    scrollToTop();
  });

  // Back also restores what was typed just before the list was left.
  snapshot({
    id: 'view',
    capture: () => {
      lastQuery.set(path, query);
      return $state.snapshot(view);
    },
    restore: (value) => Object.assign(view, value)
  });

  return view;
}
