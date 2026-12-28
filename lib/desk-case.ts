import { useSyncExternalStore } from 'react';

// The case open in the new cases page, kept apart from the page itself: opening one redraws the list's shape and the case
// alone. The case is drawn once in a holder of its own and moved to wherever it shows (beside the list, or over another
// page of the workspace), so moving it never loses what was typed in it.
type Hold = {
  /** The case open now ('' for none). */ id: string;
  /** The case takes the whole page, the list folded away. */ wide: boolean;
  /** Beside the list on «القضايا», and over the other pages. */ page: HTMLElement | null; over: HTMLElement | null;
};
let hold: Hold = { id: '', wide: false, page: null, over: null };
const watchers = new Set<() => void>();
export const setDeskCase = (next: Partial<Hold>) => {
  if ((Object.keys(next) as (keyof Hold)[]).every(k => hold[k] === next[k])) return;
  hold = { ...hold, ...next }; for (const w of watchers) w();
};
const watch = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };
export const useDeskCase = () => useSyncExternalStore(watch, () => hold, () => hold);
export const deskCase = () => hold;

/** What the open case answers to: leaving it (it asks first while it has unsaved edits) and showing one of its tabs. */
type Open = { leave: (label: string, run: () => void) => void; tab: (tab: string) => void };
let open: Open | null = null;
export const holdDeskCase = (o: Open) => { open = o; return () => { if (open === o) open = null; }; };
/** Leaves the open case for something else; runs at once when none is open or nothing in it is unsaved. */
export const leaveDeskCase = (run: () => void, label = 'المتابعة دون حفظ') => { if (open) open.leave(label, run); else run(); };
export const showDeskTab = (tab: string) => open?.tab(tab);
