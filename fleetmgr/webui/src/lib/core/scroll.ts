// The pages scroll in the layout's main element, not in the window, so
// SvelteKit does not keep where they were.

import { afterNavigate, snapshot } from '$app/navigation';

/** How long Back waits for a page to fill in up to where it was. */
const FILL_MS = 10_000;

const main = () => document.getElementById('main');

export function scrollToTop(): void {
  main()?.scrollTo({ top: 0, behavior: 'instant' });
}

/** A new page opens at its top. Back, Forward and a reload go to where the
 * page was. Call while the layout initializes. */
export function keepScroll(): void {
  let goingBack: { top: number; end: () => void } | null = null;

  // A page shows before its data is in, so it may be too short at first:
  // scroll again each time it grows, until the user does something.
  function goBackTo(top: number): void {
    goingBack?.end();
    const scroller = main();
    const content = scroller?.firstElementChild;
    if (!scroller || !content || top === 0) return;

    const scroll = (): void => scroller.scrollTo({ top, behavior: 'instant' });
    const growth = new ResizeObserver(scroll);
    const listeners = new AbortController();
    const end = (): void => {
      growth.disconnect();
      listeners.abort();
      clearTimeout(timer);
      goingBack = null;
    };
    const timer = setTimeout(end, FILL_MS);
    const options = { capture: true, passive: true, signal: listeners.signal };
    for (const type of ['pointerdown', 'touchmove', 'keydown']) addEventListener(type, end, options);
    // A sideways swipe goes back, and can outlast the page it left.
    const wheel = (e: WheelEvent): void => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) end();
    };
    addEventListener('wheel', wheel, options);
    goingBack = { top, end };
    growth.observe(content);
    scroll();
  }

  afterNavigate(({ from, to, type }) => {
    if (type === 'enter') return;
    // A list whose filters changed stays where it is.
    if (type !== 'link' && from?.url.pathname === to?.url.pathname) return;
    goingBack?.end();
    scrollToTop();
  });
  // Restored after the callbacks of afterNavigate.
  snapshot({ id: 'scroll', capture: () => goingBack?.top ?? main()?.scrollTop ?? 0, restore: goBackTo });
}
