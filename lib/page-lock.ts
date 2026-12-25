import { useLayoutEffect } from 'react';

let holders = 0;
/** Holds the page behind a full-screen window still. Counted, so closing one window never frees the page under another. */
export function usePageLock(on: boolean) {
  useLayoutEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    holders++; root.classList.add('page-locked');
    return () => { if (!--holders) root.classList.remove('page-locked'); };
  }, [on]);
}
