import { useEffect, useRef } from 'react';

/**
 * The browser's Back and a phone's back gesture go back inside the app (owner, 28 December 2026: «going back from this page
 * should take me to that page»): from the open case to the whole list, from a workspace's page to the one before it, and
 * from a workspace to choosing one. Each of these places is written in the browser's own entry (`history.state.at`), so Back
 * and Forward only have to read it.
 *
 * `over`: something opened over a page ('' while closed). Opening it is one step; another in its place is not a new one, and
 * closing it by its own button takes the step back.
 */
type Place = { value: string; go: (value: string) => void | false; over: boolean };
const places = new Map<string, Place>();
const at = () => (history.state as { at?: Record<string, string> } | null)?.at;
const now = () => ({ ...(history.state || {}), at: Object.fromEntries([...places].map(([k, p]) => [k, p.value])) });
const stamp = () => history.replaceState(now(), '');
/** One press is one step: a page that settles on another by itself while it opens takes its place, not a step of its own. */
let pressed = false;
/** The last step was to another place, by a press since which nothing else was pressed: a case that opens there by itself
 * belongs to that press («فتح القضية» in a folder), so one step back is the folder again. */
let carried = false;
const press = () => { pressed = true; carried = false; arriving = null; };
/** Where Back into another workspace is to land, until that workspace has opened. Nothing else reads an old entry: after a
 * reload or another person's sign-in the app's own memory says what opens. */
let arriving: Record<string, string> | null = null;
/** `by`: the opening that made this step; closing it takes back that step and no other. */
const step = (by?: string) => { pressed = false; carried = !by; history.pushState({ ...now(), by }, ''); };
const madeBy = () => (history.state as { by?: string } | null)?.by;

let swiped = false;
/** The browser is showing its own movement for this step back (a swipe on a phone): the page adds none. */
export const backShown = () => swiped;

function onPop(e: PopStateEvent) {
  pressed = carried = false;
  const then = at();
  // A new address of the app's own (#…): it holds where everything else stands.
  if (!then) { stamp(); return; }
  swiped = !!(e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition;
  // The workspace first: when it changes, the pages of the one left go with it.
  for (const [k, p] of [...places].sort(([a], [b]) => +(b === 'space') - +(a === 'space'))) {
    const to = then[k]; if (to === undefined || to === p.value) continue;
    // Not left yet (it asks about unsaved edits first): the step is put back, for the next Back.
    if (p.go(to) === false) { step(p.over ? k : undefined); carried = false; if (k === 'space') break; }
    else if (k === 'space') { arriving = then; break; }
  }
  swiped = false;
}

export function useBack(key: string, value: string | null, go: (value: string) => void | false, over = false) {
  const last = useRef(go); useEffect(() => { last.current = go; });
  useEffect(() => {
    if (value === null) return;
    const p = places.get(key);
    if (!p) {
      if (!places.size) { addEventListener('popstate', onPop); addEventListener('click', press, true); addEventListener('keydown', press, true); }
      const was = arriving?.[key], place: Place = { value, go: v => last.current(v), over }; places.set(key, place);
      // Reached by Back from another workspace: the page it stood on.
      if (was !== undefined && was !== value && !over) { arriving = null; last.current(was); return; }
      // Open from the start (the folder left open comes back with its page): what is under it is a step of its own, or Back
      // would skip it. After the page's own step, which this same moment makes.
      if (over && value && (pressed || carried)) queueMicrotask(() => { if (places.get(key) !== place || !place.value) return; const open = place.value; place.value = ''; stamp(); place.value = open; step(key); });
      else stamp();
      return;
    }
    const before = p.value; if (before === value) return;
    p.value = value;
    if (at()?.[key] === value) return;
    if (!over) { if (pressed) step(); else stamp(); }
    else if (!before) { if (carried) stamp(); else step(key); }
    else if (value) stamp();
    else if (madeBy() === key && at()?.[key] === before) history.back();
    else stamp();
  }, [key, value, over]);
  useEffect(() => () => { places.delete(key); if (!places.size) { removeEventListener('popstate', onPop); removeEventListener('click', press, true); removeEventListener('keydown', press, true); } }, [key]);
}
