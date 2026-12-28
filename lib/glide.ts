import { flushSync } from 'react-dom';
import { glideAllowed, markGlideSlow } from './appearance';
import { backShown } from './back';

/**
 * One page turns into the next (owner, 28 December 2026: «make a seamless transition from this to this», «the entire app
 * should be this way»). What stands on both sides moves from its old place to its new one, what left fades out, and what is
 * new comes in; what did not change does not move. The browser does the drawing (its view transitions) from the parts named
 * below; the page itself is already in its new shape underneath, so nothing waits for the movement, and a press during it ends it.
 *
 * Only while it lasts are the parts named: a page at rest carries nothing of this. The movement's looks are in desk.css.
 */
// `same`: the same thing on both sides, so it is drawn once and only moves; `still`: the frame. `float`, below: what lies over the page.
const PARTS: [name: string, selector: string, kind?: 'same' | 'still'][] = [
  ['dk-page', '.dk-page>.workspace'],
  ['dk-over', '.dk-over:not([hidden])'],
  ['dk-rolls', '.dk-tl nav'], ['dk-counts', '.dk-counts'],
  ['dk-pane', '.beside>.dk-slot'],
  ['dk-card', '.dk-table:not(.kept),.beside>.dk-swap>.dk-list>ul,.dk-files>.dk-list>ul'],
  ['dk-foot', '.dk-foot,.dk-swap>.dk-list>.dk-pages'],
  ['dk-title', '.dk-lh h1,h1.dk-wt', 'same'], ['dk-hi', '.dk-lh .dk-hi', 'same'], ['dk-find', '.dk-lh .dk-find', 'same'], ['dk-seg', '.dk-lh .dk-seg', 'same'],
  ['dk-bar', '.dk-bar', 'still'], ['dk-top', '.dk-top', 'still'],
];
const FLOATS = '[data-slot=dialog-overlay],[data-slot=alert-dialog-overlay],[data-slot=sheet-overlay],[role=dialog],[role=alertdialog],.chat-panel,.mailroom,.float-file,.dk-shade';
/** The names, which are in the table and in the narrow list alike: they carry the case's id. */
const LINES = '[data-glide]';

let named: HTMLElement[] = [], before = new Set<string>(), title = '';
const clear = () => { for (const el of named) { el.style.removeProperty('view-transition-name'); el.style.removeProperty('view-transition-class'); } named = []; };
/** `after`: the page is in its new shape. The head is the same head only under the same title; another page's fades into place. */
function name(after = false) {
  const was = title; clear(); if (!after) before = new Set();
  title = '';
  const set = (el: HTMLElement, n: string, kind = '') => { el.style.setProperty('view-transition-name', n); if (kind) el.style.setProperty('view-transition-class', kind); named.push(el); if (!after) before.add(n); };
  const seen = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && el.checkVisibility(); };
  for (const [n, selector, kind] of PARTS) { const el = [...document.querySelectorAll<HTMLElement>(selector)].find(seen); if (!el) continue; if (n === 'dk-title') title = el.firstChild?.textContent || ''; set(el, n, kind); }
  if (after && title !== was) for (const el of named) if (el.style.getPropertyValue('view-transition-class') === 'same') el.style.removeProperty('view-transition-class');
  document.querySelectorAll<HTMLElement>(FLOATS).forEach((el, i) => { if (seen(el)) set(el, 'dk-float-' + i, 'float'); });
  // A line half under the edge of its list stays in the list's own picture: on its own it would be drawn whole, over the edge.
  for (const box of document.querySelectorAll<HTMLElement>('.dk-table:not(.kept),.dk-list>ul')) {
    if (!seen(box)) continue;
    const r = box.getBoundingClientRect(), top = r.top + (box.querySelector('thead')?.getBoundingClientRect().height || 0);
    for (const el of box.querySelectorAll<HTMLElement>(LINES)) { const q = el.getBoundingClientRect(); if (q.top >= top - 1 && q.bottom <= r.bottom + 1 && q.width) set(el, 'g-' + el.dataset.glide, 'same'); }
  }
}

const able = () => !!document.startViewTransition && CSS.supports('view-transition-class', 'same');
/** White boxes that change size keep their white while they do. */
function fill() {
  for (const n of ['dk-card', 'dk-find']) {
    if (!before.has(n)) continue; const el = named.find(x => x.style.getPropertyValue('view-transition-name') === n); if (!el) continue;
    const { backgroundColor, borderRadius } = getComputedStyle(el);
    document.documentElement.animate({ backgroundColor: [backgroundColor, backgroundColor], borderRadius: [borderRadius, borderRadius] }, { pseudoElement: `::view-transition-group(${n})`, duration: 320 });
  }
}

let queue: (() => void)[] | null = null, drawing = false, moving: ViewTransition | null = null;
/** Runs a change of what the page shows, and moves the page to it. At once, with no movement, where that is not wanted or not possible. */
export function glide(run: () => void) {
  if (drawing) { run(); return; }
  // Two changes of one press (a case closed and another page opened) are one movement.
  if (queue) { queue.push(run); return; }
  if (!able() || document.hidden || backShown() || !document.querySelector('.dk,.dk-choose') || !glideAllowed()) { run(); return; }
  const mine = queue = [run], from = performance.now();
  moving?.skipTransition(); name();
  const t = moving = document.startViewTransition(() => {
    queue = null; drawing = true;
    try { flushSync(() => { for (const f of mine) f(); }); } finally { drawing = false; }
    name(true);
  });
  t.ready.then(() => { fill(); measure(from); }, () => { /* skipped: another movement took its place */ });
  void t.finished.finally(() => { if (moving === t) { moving = null; clear(); } });
}
/**
 * A press during the movement: the browser gives it to the page as a whole, not to what is under the pointer. The movement
 * ends there, and the press goes to the button or line it was meant for.
 */
function pressed(e: PointerEvent) {
  const t = moving; if (!t || e.button) return;
  t.skipTransition();
  addEventListener('click', c => void t.finished.then(() => {
    const to = document.elementFromPoint(c.clientX, c.clientY); if (!to || to === c.target) return;
    const at = { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, clientX: c.clientX, clientY: c.clientY, ctrlKey: c.ctrlKey, metaKey: c.metaKey, shiftKey: c.shiftKey };
    to.dispatchEvent(new PointerEvent('pointerdown', { ...at, pointerType: e.pointerType, isPrimary: true })); to.dispatchEvent(new MouseEvent('mousedown', at));
    to.closest<HTMLElement>('button,a,input,textarea,select,[tabindex]')?.focus({ preventScroll: true });
    to.dispatchEvent(new PointerEvent('pointerup', { ...at, pointerType: e.pointerType, isPrimary: true })); to.dispatchEvent(new MouseEvent('mouseup', at)); to.dispatchEvent(new MouseEvent('click', at));
  }), { capture: true, once: true });
}
if (typeof window !== 'undefined') addEventListener('pointerdown', pressed, true);

/** `glide` around a function that is given what was picked. */
export const gliding = <A extends unknown[]>(f: (...a: A) => void) => (...a: A) => glide(() => f(...a));

/** A computer that draws the movement in jerks goes without it for a week. */
let jerky = 0;
function measure(from: number) {
  const start = performance.now(), frames: number[] = []; let last = start;
  const tick = (t: number) => { frames.push(t - last); last = t; if (t - start < 220) requestAnimationFrame(tick); else { frames.shift(); const slow = frames.length < 5 || start - from > 1500; jerky = slow ? jerky + 1 : 0; if (jerky >= 3) markGlideSlow(); } };
  requestAnimationFrame(tick);
}
