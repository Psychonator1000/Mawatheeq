import { flushSync } from 'react-dom';
import { glideAllowed, markGlideSlow } from './appearance';
import { backShown } from './back';

/**
 * One page turns into the next (owner, 28 December 2026: «make a seamless transition from this to this», «the entire app
 * should be this way», and of a first try where the other pages only faded: «I expected more»). What stands on both sides
 * moves from its old place to its new one, and what is new comes from the side that was pressed: a page lower on the bar
 * from below, a tab further along from its own side. What did not change does not move.
 *
 * The browser does the drawing (its view transitions) from the parts named below; the page itself is already in its new
 * shape underneath, so nothing waits for the movement, and a press during it ends it. Only while it lasts are the parts
 * named: a page at rest carries nothing of this. The movement's looks are in components/desk.css.
 */
export type Turn = /** another page, or another part of this one */ 'page' | /** a record opened beside its list, or closed */ 'record' | /** another tab, record or file inside what is open */ 'inside' | /** a workspace chosen, or left */ 'space';
export type Way = 'down' | 'up' | 'next' | 'prev';

/** How a part is drawn: `turn` old out and new in, from the side of the movement; `same` once, only moved; `still` the frame, as it is; `float` over the page; `grow` a box that becomes another. */
type Kind = '' | 'turn' | 'same' | 'still' | 'float' | 'grow' | 'turn near';
type Part = { name: string; el: HTMLElement; kind: Kind };

const FRAME: [string, string][] = [['dk-bar', '.dk-bar'], ['dk-top', '.dk-top']];
/** A record beside its list: the head, the table and the narrow list stand on both sides. */
const RECORD: [string, string, Kind][] = [
  ['dk-page', '.dk-page>.workspace', ''], ['dk-over', '.dk-over:not([hidden])', ''],
  ['dk-rolls', '.dk-tl nav', ''], ['dk-counts', '.dk-counts', ''],
  ['dk-pane', '.beside>.dk-slot', ''],
  ['dk-card', '.dk-table:not(.kept),.beside>.dk-swap>.dk-list>ul,.dk-files>.dk-list>ul', ''],
  ['dk-foot', '.dk-foot,.dk-swap>.dk-list>.dk-pages', ''],
  ['dk-title', '.dk-lh h1,h1.dk-wt', 'same'], ['dk-hi', '.dk-lh .dk-hi', 'same'], ['dk-find', '.dk-lh .dk-find', 'same'], ['dk-seg', '.dk-lh .dk-seg', 'same'],
];
/** What is chosen: the section and the page on the bar, the line of a list, the tab. Its ground (`::before`) slides to the next one. */
const AT = '.dk-sec.at>.dk-main,.dk-strip>.on', CUR = '.dk-sec.open .dk-subs .cur', MARKS = [AT, CUR, '.dk-list li.on', '.dk-tabs .dk-tab:is([data-state=active],.cur)'];
const GROUP = '[role=group],[role=tablist],.work-chips,.department-tabs,.segmented,.view-switch,.dk-seg', CHOSEN = '[aria-pressed=true],[aria-selected=true],[aria-checked=true],.on,.primary';
/** What is open beside the list, or over the page. */
const PANE = '.dk-over:not([hidden]) .dk-pane,.dk-slot .dk-pane,.dk-slot .dk-room';
const FLOATS = '[data-slot=dialog-overlay],[data-slot=alert-dialog-overlay],[data-slot=sheet-overlay],[role=dialog],[role=alertdialog],.chat-panel,.mailroom,.float-file,.dk-shade';
/** The names, which are in the table and in the narrow list alike: they carry the case's id. */
const LINES = '[data-glide]';

const all = (selector: string, from: ParentNode = document) => [...from.querySelectorAll<HTMLElement>(selector)];
const seen = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < innerHeight && el.checkVisibility(); };
const first = (selector: string) => all(selector).find(seen);
const phone = () => matchMedia('(max-width:900px)').matches;
const CLEAR = /^(transparent|rgba\(.*, 0\))$/;
const painted = (el: HTMLElement) => !CLEAR.test(getComputedStyle(el).backgroundColor);

/** The page as the eye takes it: its head, its numbers, its white card…, each a part of its own; never more than a dozen. */
function blocks(): { el: HTMLElement; role: string }[] {
  const out: { el: HTMLElement; role: string }[] = [], root = first('.dk-page>.workspace,.dk-choose'); if (!root) return out;
  const tall = root.clientHeight * .5, holds = (el: HTMLElement) => !!group && el !== group && el.contains(group);
  const walk = (box: HTMLElement, depth: number) => {
    for (const el of box.children as Iterable<HTMLElement>) {
      if (out.length > 11 || el === group || el.matches('.sr-only,script,style')) continue;
      if (getComputedStyle(el).display === 'contents') { walk(el, depth); continue; }
      if (!seen(el) || getComputedStyle(el).position === 'fixed') continue;
      // The card that holds the pressed tabs stays, with the tabs; what they turn is in it.
      const high = el.offsetHeight > tall, whole = !holds(el) && (!high || depth > 6 || !el.firstElementChild || el.matches('table,ul,ol,form,article') || (painted(el) && el.offsetWidth < root.clientWidth - 8));
      if (!whole) { walk(el, depth + 1); continue; }
      out.push({ el, role: el.querySelector('h1') || el.matches('h1') ? 'head' : el.matches('.sum-boxes,.stats,.dk-tl,.dk-w-strip') ? 'counts' : high ? 'card' : '' });
    }
  };
  walk(root, 0); return out;
}

/** A day, a month or another period before or after the one shown. */
const STEPS = /^(السابق|التالي|(?!الصفحة)\S+ (السابقة?|التالية?))/;
/** What a button says, without its arrow. */
const says = (b: Element) => (b.getAttribute('aria-label') || b.textContent || '').replace(/^[^\u0621-\u064a]+/, '').trim();
/** The side the pressed button lies on, from the one chosen now: that is where the new comes from. */
function side(): Way | undefined {
  const b = (window.event?.target as Element | null)?.closest?.('button,a,[role=tab],tr,li'); if (!b || b.closest('.dk-bar')) return;
  const word = says(b);
  if (/^(السابق|\S+ السابق|رجوع)/.test(word)) return 'prev';
  if (/^(التالي|\S+ التالي)/.test(word)) return 'next';
  const at = b.closest(GROUP + ',ul,tbody')?.querySelector(CHOSEN); if (!at || at === b || at.contains(b)) return;
  const a = at.getBoundingClientRect(), c = b.getBoundingClientRect(), x = c.x + c.width / 2 - a.x - a.width / 2, y = c.y + c.height / 2 - a.y - a.height / 2;
  return Math.abs(y) > Math.abs(x) ? (y > 0 ? 'down' : 'up') : x < 0 ? 'next' : 'prev';
}
/** Where the bar stands: its section, and the page under it. */
const barAt = () => { const at = first(AT), r = at?.getBoundingClientRect(), c = first(CUR)?.getBoundingClientRect(); return r ? { foot: !!at!.closest('.dk-strip'), x: r.x, y: r.y, page: c?.y ?? r.y } : null; };
/** A page lower on the bar comes from below; at the foot of a phone, one further along from its side. */
function barWay(a: ReturnType<typeof barAt>, b: ReturnType<typeof barAt>): Way | undefined {
  if (!a || !b || a.foot !== b.foot) return;
  if (a.foot) return Math.abs(b.x - a.x) < 4 ? undefined : b.x < a.x ? 'next' : 'prev';
  const d = Math.abs(b.y - a.y) > 4 ? b.y - a.y : b.page - a.page; return Math.abs(d) < 4 ? undefined : d > 0 ? 'down' : 'up';
}

let named: Part[] = [], group: HTMLElement | null = null;
const clear = () => { for (const { el } of named) { el.style.removeProperty('view-transition-name'); el.style.removeProperty('view-transition-class'); } named = []; };

/** The parts of what the page shows now. `was`: the parts of the other side, once the page has changed. */
function parts(turn: Turn, was?: Part[]): Part[] {
  const out: Part[] = [], names = new Set<string>(), taken = new Set<HTMLElement>();
  const add = (name: string, el: HTMLElement | undefined, kind: Kind) => { if (!el || names.has(name) || taken.has(el)) return; names.add(name); taken.add(el); out.push({ name, el, kind }); };
  const before = (name: string) => was?.find(p => p.name === name);
  if (turn === 'record') {
    // On a phone the record is a page of its own, over the list: it slides over it, and back.
    if (phone()) { add('dk-page', first('.dk-page>.workspace'), ''); add('dk-over', first('.dk-over:not([hidden])'), ''); add('dk-pane', first('.beside>.dk-slot'), ''); }
    else for (const [name, selector, kind] of RECORD) add(name, first(selector), kind);
    // The head is the same head only under the same title; another page's fades into place.
    const title = (p?: Part) => p?.el.firstChild?.textContent || '';
    if (was && title(out.find(p => p.name === 'dk-title')) !== headline) for (const p of out) if (p.kind === 'same') p.kind = '';
    headline = title(out.find(p => p.name === 'dk-title'));
    // A line half under the edge of its list stays in the list's own picture: on its own it would be drawn whole, over the edge.
    for (const box of phone() ? [] : all('.dk-table:not(.kept),.dk-list>ul').filter(seen)) {
      const r = box.getBoundingClientRect(), top = r.top + (box.querySelector('thead')?.getBoundingClientRect().height || 0);
      for (const el of all(LINES, box)) { const q = el.getBoundingClientRect(); if (q.top >= top - 1 && q.bottom <= r.bottom + 1 && q.width) add('g-' + el.dataset.glide, el, 'same'); }
    }
  } else if (turn === 'inside') {
    // Only what the press changed is drawn; the head, the tabs and the list stay as they are.
    const pane = first(PANE), body = pane?.querySelector<HTMLElement>('.dk-body') || undefined, info = pane?.querySelector<HTMLElement>('.dk-info') || undefined, view = pane?.querySelector<HTMLElement>('.dk-view') || undefined;
    const who = pane?.querySelector<HTMLElement>('.dk-who') || undefined; if (whole && !(who && body)) add('dk-record', pane, 'turn');
    else { if (whole) { add('dk-who', who, 'turn'); add('dk-steps', pane!.querySelector<HTMLElement>('.dk-steps') || undefined, 'turn'); } add('dk-inside', body, 'turn'); add('dk-info', info, ''); add('dk-view', view, 'turn'); }
  } else if (turn === 'space') {
    // The chosen pillar becomes the bar, and the bar the pillar it came from.
    add('dk-bar', first('.dk-bar') || pillar(), 'grow');
    const chooser = first('.dk-choose'); if (chooser) { add('dk-a', first('.chooser-bar>div:not(.chooser-account)'), 'turn'); add('dk-b', first('.workspace-pillars'), 'turn'); add('dk-c', first('.workspace-footnote'), 'turn'); }
    // The page as one sheet: what it shows may still be on its way, and a part that is replaced would end the movement.
    else add('dk-n', first('.dk-page'), 'turn');
    add('dk-top', first('.dk-top'), 'still');
  } else {
    let n = 0;
    for (const { el, role } of blocks()) { const old = was?.find(p => p.el === el); add(old ? old.name : role && !names.has('dk-' + role) ? 'dk-' + role : (was ? 'dk-n' : 'dk-o') + n++, el, group && !el.contains(group) && el.closest('.panel,.card,section')?.contains(group) ? 'turn near' : 'turn'); }
    add('dk-over', first('.dk-over:not([hidden])'), 'turn');
  }
  // A phone's open menu goes back to the side it came from.
  if (!was) add('dk-away', first('.dk-bar.menu>.dk-in'), '');
  if (turn !== 'space') { for (const [name, selector] of FRAME) add(name, first(selector), 'still'); }
  all(FLOATS).filter(seen).forEach((el, i) => add('dk-float-' + i, el, 'float'));
  // What reads the same on both sides stays where it is, or only moves there.
  if (was) for (const p of out) if (p.kind.startsWith('turn') && before(p.name)?.el === p.el && words.get(p.name) === p.el.textContent) p.kind = 'same';
  return out;
}
let headline = '', whole = false;
const words = new Map<string, string | null>();
const pillar = () => { const b = (window.event?.target as Element | null)?.closest?.('.workspace-option') as HTMLElement | null; return b && seen(b) ? b : first('.workspace-option.open'); };

/** `s1`, `s2`…: the parts lower on the page come a moment after those over them. */
function name(list: Part[]) {
  clear(); named = list;
  const turning = list.filter(p => p.kind.startsWith('turn')).map(p => ({ p, y: p.el.getBoundingClientRect().top })).sort((a, b) => a.y - b.y);
  for (const { name, el, kind } of list) {
    el.style.setProperty('view-transition-name', name); if (!kind) continue;
    const step = kind.startsWith('turn') ? Math.min(3, turning.findIndex(t => t.p.el === el)) : 0;
    el.style.setProperty('view-transition-class', kind + (step ? ' s' + step : ''));
  }
}

const able = () => !!document.startViewTransition && CSS.supports('view-transition-class', 'same') && 'ViewTransition' in window && 'types' in ViewTransition.prototype;
/** Boxes that change size keep their own ground while they do. */
function fill(was: Set<string>) {
  for (const { name, el, kind } of named) {
    if (!was.has(name) || !(['dk-card', 'dk-find'].includes(name) || kind === 'grow')) continue;
    const { backgroundColor, borderRadius } = getComputedStyle([el, ...all(':scope>*', el)].find(painted) || el);
    document.documentElement.animate({ backgroundColor: [backgroundColor, backgroundColor], borderRadius: [borderRadius, borderRadius] }, { pseudoElement: `::view-transition-group(${name})`, duration: kind === 'grow' ? 460 : 400 });
  }
}

/** Where each mark stands, and its slide from there to what is chosen now, under the names, which stay in place. */
const marksAt = () => MARKS.map(m => { const el = first(m), r = el?.getBoundingClientRect(); return r && el ? { el, x: r.right, y: r.top, w: r.width, h: r.height, ink: getComputedStyle(el).color } : null; });
function slideMarks(was: ReturnType<typeof marksAt>) {
  marksAt().forEach((to, i) => {
    const from = was[i]; if (!from || !to || from.el === to.el) return;
    // A page of another section: its own ground only comes in, the section's slides.
    if (MARKS[i] === CUR && from.el.parentElement !== to.el.parentElement) { to.el.animate({ opacity: [0, 1] }, { pseudoElement: '::before', duration: 260, delay: 120, fill: 'backwards' }); return; }
    if (MARKS[i] === MARKS[2] && from.el.parentElement !== to.el.parentElement) return;
    // Tabs lie side by side and differ in width; the bar and the lists only go up and down, also while the bar widens.
    const tab = !!to.el.closest('.dk-tabs'), foot = !!to.el.closest('.dk-strip');
    to.el.animate({ transform: [tab ? `translateX(${from.x - to.x}px) scaleX(${from.w / to.w})` : `translate(${foot ? from.x - to.x : 0}px,${foot ? 0 : from.y - to.y}px)`, 'none'] }, { pseudoElement: '::before', duration: 400, easing: 'cubic-bezier(.3,.7,.1,1)' });
    // A name takes the colour that goes with the ground as the ground comes under it, and leaves it as the ground goes.
    if (MARKS[i] === AT) { const plain = getComputedStyle(from.el).color; to.el.animate({ color: [plain, plain, to.ink], offset: [0, .2, .5] }, { duration: 400 }); from.el.animate({ color: [from.ink, from.ink, plain], offset: [0, .08, .3] }, { duration: 400 }); }
  });
}

/** The chosen tab, chip or number of a group, and the slide of its ground to the one chosen now: a ground of its own, under the names, for as long as it moves. */
type Ground = { box: HTMLElement; el: HTMLElement; r: DOMRect; ink: string } | null;
const chosen = (box: HTMLElement | null | undefined): Ground => { const el = box?.isConnected ? all(CHOSEN, box).find(b => seen(b) && painted(b)) : undefined; return el && box ? { box, el, r: el.getBoundingClientRect(), ink: getComputedStyle(el).color } : null; };
function slideGround(was: Ground) {
  const to = chosen(was?.box); if (!was || !to || was.el === to.el || !was.el.isConnected) return;
  const { box, el, r } = to, at = box.getBoundingClientRect(), look = getComputedStyle(el), ground = document.createElement('span'), time = { duration: 380, easing: 'cubic-bezier(.3,.7,.1,1)' };
  ground.ariaHidden = 'true'; ground.className = 'dk-ground';
  Object.assign(ground.style, { left: r.x - at.x - box.clientLeft + box.scrollLeft + 'px', top: r.y - at.y - box.clientTop + box.scrollTop + 'px', width: r.width + 'px', height: r.height + 'px', background: look.backgroundColor, borderRadius: look.borderRadius, boxShadow: look.boxShadow });
  const plain = getComputedStyle(was.el).color, none = 'transparent';
  el.animate({ backgroundColor: [none, none], boxShadow: ['none', 'none'], borderColor: [none, none] }, time.duration);
  el.animate({ color: [plain, plain, to.ink], offset: [0, .15, .4] }, time.duration); was.el.animate({ color: [was.ink, was.ink, plain], offset: [0, .08, .3] }, time.duration);
  if (getComputedStyle(box).position === 'static') box.style.position = 'relative'; box.classList.add('dk-sliding'); box.append(ground);
  const end = () => { ground.remove(); if (!box.querySelector(':scope>.dk-ground')) { box.classList.remove('dk-sliding'); if (box.style.position === 'relative') box.style.removeProperty('position'); } };
  ground.animate({ transform: [`translate(${was.r.x - r.x}px,${was.r.y - r.y}px) scale(${was.r.width / r.width},${was.r.height / r.height})`, 'none'] }, time).finished.then(end, end);
}

/** How far the new comes from, and the curve it comes on: as in components/desk.css. */
const FROM: Record<Way, string> = { down: '0,90px', up: '0,-90px', next: '-120px,0', prev: '120px,0' };
/**
 * The page's own content often comes while the page is still moving in (its loading shapes give way to it), and the browser
 * then ends the movement. What has come goes on from where the movement was.
 */
function arrive(way: Way, start: number, grown?: DOMRect) {
  const done = new Set<HTMLElement>(), page = first('.dk-page');
  for (const box of [page, page?.firstElementChild as HTMLElement | null]) if (box && box.scrollHeight <= box.clientHeight) box.animate({ overflow: ['clip', 'clip'] }, Math.max(1, 480 - performance.now() + start));
  const bar = grown && first('.dk-bar'), r = bar?.getBoundingClientRect();
  if (bar && r) bar.animate({ transformOrigin: ['0 0', '0 0'], transform: [`translate(${grown.x - r.x}px,${grown.y - r.y}px) scale(${grown.width / r.width},${grown.height / r.height})`, 'none'] }, { duration: 420, delay: start - performance.now(), easing: 'cubic-bezier(.3,.7,.1,1)' });
  const tick = () => {
    const at = performance.now() - start; if (at > 420 || moving || drawing) return;
    for (const { el } of blocks()) { if (done.has(el)) continue; done.add(el); el.animate({ transform: [`translate(${FROM[way]})`, 'none'] }, { duration: 460, delay: -at, easing: 'cubic-bezier(.22,.72,.2,1)' }); if (at < 180) el.animate({ opacity: [0, 1] }, { duration: 180, delay: -at }); }
    requestAnimationFrame(tick);
  };
  tick();
}

/** Under the mouse the bar is wide. While the page moves the browser sees no mouse over it: it is held wide until the mouse, still there or not, is seen again. */
let held: HTMLElement | null = null, point = { x: 0, y: 0 };
const drop = () => { removeEventListener('pointermove', drop, true); held?.classList.remove('wide'); held = null; };
const follow = (e: PointerEvent) => { point = { x: e.clientX, y: e.clientY }; };
function holdWide() {
  const e = window.event; if (e instanceof MouseEvent) point = { x: e.clientX, y: e.clientY };
  removeEventListener('pointermove', drop, true);
  if (!held) { held = first('.dk-bar:hover:not(.wide,.menu)') || null; held?.classList.add('wide'); }
  if (held) addEventListener('pointermove', follow, true);
}
function letGo() {
  removeEventListener('pointermove', follow, true); if (!held) return;
  if (held.contains(document.elementFromPoint(point.x, point.y))) addEventListener('pointermove', drop, true); else drop();
}

let queue: (() => void)[] | null = null, drawing = false, stopped = false, moving: ViewTransition | null = null;
export const inMotion = () => !!moving;
type How = { /** The side the new comes from, where the press does not say it. */ way?: Way; /** The whole record changes, not a part of it. */ whole?: boolean };
/** Runs a change of what the page shows, and moves the page to it. At once, with no movement, where that is not wanted or not possible. */
export function glide(run: () => void, turn: Turn = 'page', how: How = {}) {
  if (drawing) { run(); return; }
  // Two changes of one press (a case closed and another page opened) are one movement.
  if (queue) { queue.push(run); return; }
  if (!able() || document.hidden || backShown() || !document.querySelector('.dk,.dk-choose') || !glideAllowed()) { run(); return; }
  const mine = queue = [run], from = performance.now();
  moving?.skipTransition();
  whole = !!how.whole; stopped = false; const b = (window.event?.target as Element | null)?.closest?.('button,[role=tab]');
  group = b?.closest<HTMLElement>(GROUP) || (b && STEPS.test(says(b)) ? b.parentElement : null);
  let way = side(); const bar = barAt(), marks = marksAt(), ground = chosen(group), was = parts(turn), had = new Set(was.map(p => p.name));
  const grown = was.find(p => p.kind === 'grow')?.el.getBoundingClientRect();
  holdWide();
  words.clear(); for (const p of was) if (p.kind.startsWith('turn')) words.set(p.name, p.el.textContent);
  name(was);
  const t = moving = document.startViewTransition(() => {
    queue = null; drawing = true;
    try { flushSync(() => { for (const f of mine) f(); }); } finally { drawing = false; }
    way = how.way || (turn === 'record' ? first(PANE) ? 'next' : 'prev' : barWay(bar, barAt())) || way;
    t.types.add(way || (turn === 'page' ? 'down' : 'next'));
    name(parts(turn, was)); slideMarks(marks); slideGround(ground);
  });
  let start = 0;
  t.ready.then(() => { start = performance.now(); fill(had); measure(from); }, () => { /* skipped: another movement took its place */ });
  void t.finished.finally(() => { if (moving !== t) return; letGo(); moving = null; clear(); if (start && !stopped && (turn === 'page' || turn === 'space') && performance.now() - start < 380) arrive(way || 'down', start, how.way === 'next' ? grown : undefined); });
}
/** Another record opened from its list: beside it for the first time, or in the place of the one that was open. */
export const opening = (run: () => void, way?: Way) => glide(run, first(PANE) ? 'inside' : 'record', { whole: true, way });
/**
 * A press during the movement: the browser gives it to the page as a whole, not to what is under the pointer. The movement
 * ends there, and the press goes to the button or line it was meant for.
 */
function pressed(e: PointerEvent) {
  const t = moving; if (!t || e.button) return;
  stopped = true; t.skipTransition();
  addEventListener('click', c => void t.finished.then(() => {
    const to = document.elementFromPoint(c.clientX, c.clientY); if (!to || to === c.target) return;
    const at = { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, clientX: c.clientX, clientY: c.clientY, ctrlKey: c.ctrlKey, metaKey: c.metaKey, shiftKey: c.shiftKey };
    to.dispatchEvent(new PointerEvent('pointerdown', { ...at, pointerType: e.pointerType, isPrimary: true })); to.dispatchEvent(new MouseEvent('mousedown', at));
    to.closest<HTMLElement>('button,a,input,textarea,select,[tabindex]')?.focus({ preventScroll: true });
    to.dispatchEvent(new PointerEvent('pointerup', { ...at, pointerType: e.pointerType, isPrimary: true })); to.dispatchEvent(new MouseEvent('mouseup', at)); to.dispatchEvent(new MouseEvent('click', at));
  }), { capture: true, once: true });
}

/* ── Lines of a list: sorted, filtered or unfolded, each goes to its new place ── */
const LISTS = '.dk-page :is(tbody>tr,ul>li)', NOT = '.dk-bar,.dk-menu,[role=dialog],[role=listbox],.dk-subs';
/** What rearranges a list: its heads, its numbers, its chips and pages, and a line that unfolds. */
const REARRANGE = '.sum-chip,.chip,.dk-counts button,.dk-seg button,th button,.sort-head,.dk-pages button,.pagination button,.dk-page :is(tbody,ul) [aria-expanded]';
const rows = () => { const out = new Map<HTMLElement, number>(); for (const el of all(LISTS)) { if (out.size > 80) break; const r = el.getBoundingClientRect(); if (r.height > 1 && r.bottom > 0 && !el.closest(NOT)) out.set(el, Math.min(r.top, innerHeight + 30)); } return out; };
function rearranged(e: MouseEvent) {
  const b = (e.target as Element | null)?.closest?.(REARRANGE); if (!b || drawing || document.hidden || !document.querySelector('.dk') || !glideAllowed()) return;
  const was = rows(), way = b.closest('.dk-pages,.pagination') ? side() : undefined, ground = chosen(b.closest<HTMLElement>(GROUP + ',.sum-boxes,.dk-counts'));
  requestAnimationFrame(() => {
    if (moving) return; slideGround(ground);
    const now = new Map([...rows()].filter(([, y]) => y < innerHeight)), ease = 'cubic-bezier(.3,.7,.1,1)'; let n = 0;
    if (![...now.keys()].some(el => !was.has(el)) && [...now].every(([el, y]) => Math.abs(y - was.get(el)!) < 2)) return;
    for (const [el, y] of now) {
      const old = was.get(el);
      if (old !== undefined && !way) { if (Math.abs(old - y) > 1) { const ground = getComputedStyle(el.closest('.dk-table,.panel,.dk-list>ul') || el).backgroundColor; el.animate({ transform: [`translateY(${old - y}px)`, 'none'], backgroundColor: [ground, ground] }, { duration: 420, easing: ease }); } continue; }
      const x = way === 'next' ? -44 : way === 'prev' ? 44 : 0;
      el.animate({ opacity: [0, 1], transform: [`translate(${x}px,${x ? 0 : 14}px)`, 'none'] }, { duration: 320, delay: Math.min(n++, 12) * 10, easing: ease, fill: 'backwards' });
    }
  });
}

/* ── Tabs, days and months of any page: the page turns, whichever page it is ── */
const TURNS = '.dk-page :is([role=group],[role=tablist],.work-chips,.department-tabs,.segmented) button';
let replayed = false;
function turned(e: MouseEvent) {
  if (replayed || drawing || queue || e.button || e.detail > 1) return;
  const b = (e.target as Element | null)?.closest?.<HTMLButtonElement>('.dk-page button'); if (!b || b.disabled || b.matches('[aria-haspopup],[aria-expanded],[type=submit]') || b.closest(REARRANGE + ',' + NOT + ',.dk-slot,.dk-over,.dk-files,form')) return;
  const step = STEPS.test(says(b));
  if (!step && !(b.matches(TURNS) && b.closest(GROUP)?.querySelector(CHOSEN) && !b.matches(CHOSEN))) return;
  if (!able() || document.hidden || backShown() || !glideAllowed()) return;
  // The press itself waits for the picture of the page as it was: one frame.
  e.preventDefault(); e.stopImmediatePropagation();
  glide(() => { replayed = true; try { b.click(); } finally { replayed = false; } });
}
if (typeof window !== 'undefined') { addEventListener('pointerdown', pressed, true); addEventListener('click', turned, true); addEventListener('click', rearranged, true); }

/** `glide` around a function that is given what was picked. */
export const gliding = <A extends unknown[]>(f: (...a: A) => void, turn: Turn = 'page', how: How = {}) => (...a: A) => glide(() => f(...a), turn, how);

/** A computer that draws the movement in jerks goes without it for a week. */
let jerky = 0;
function measure(from: number) {
  const start = performance.now(), frames: number[] = []; let last = start;
  const tick = (t: number) => { frames.push(t - last); last = t; if (t - start < 220) requestAnimationFrame(tick); else { frames.shift(); const slow = frames.length < 5 || start - from > 1500; jerky = slow ? jerky + 1 : 0; if (jerky >= 3) markGlideSlow(); } };
  requestAnimationFrame(tick);
}
