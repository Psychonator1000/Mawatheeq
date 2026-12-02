// A delivery's payment orders read by every office computer that helps (owner, 25 November 2026: «this is truly
// unacceptable. the reason we made the app was to make it flexible to use and faster to work with … if you're going to
// sacrifice quality then I'd rather not»): the orders wait on the server (`order_readings`); each computer that helps
// takes the next one nobody is reading, fetches its PDF from «أوامر الأداء», reads it exactly as any order is read
// (lib/order-reading.ts) and saves it, then says how it went. A computer helps once someone on it chooses to (it adds
// orders, or presses «المساعدة في القراءة»), until it stops or the tab is closed; it never starts on its own.
import { useSyncExternalStore } from 'react';
import { departmentRequest } from './local-auth';
import { readFile, type Store } from './file-room';
import { capacity, orderReading } from './order-reading';
import { steadySleep } from './steady';

export type SharedDelivery = { delivery: string; waiting: number; reading: number; computers: number; done: number; failed: number };
export type SharedFile = { file: string; status: 'waiting' | 'taken' | 'done' | 'failed'; error?: string | null };
type State = { joined: boolean; deliveries: SharedDelivery[] };

const JOINED = 'mawatheeq-order-share';
const call = <T>(action: string, data: Record<string, unknown> = {}) => departmentRequest<T>(action, { workspace: 'collections', ...data });
/** This computer, told apart from the others reading (kept in this browser). */
export function device() {
  let d = localStorage.getItem('mawatheeq-device');
  if (!d) { d = crypto.randomUUID(); localStorage.setItem('mawatheeq-device', d); }
  return d;
}

let state: State = { joined: typeof sessionStorage !== 'undefined' && sessionStorage.getItem(JOINED) === '1', deliveries: [] };
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach(l => l()); };

let store: Store | null = null, looping = false, wake: (() => void) | null = null;
// Waits that keep their time in a hidden tab (lib/steady.ts), cut short when one of its orders is done.
const sleep = (ms: number) => new Promise<void>(r => { let over = false; const go = () => { if (!over) { over = true; wake = null; r(); } }; wake = go; void steadySleep(ms).then(go); });
// This computer's own orders from the shared list still to read: kept to one more than it reads at once, so the next
// one is fetched while the others are read.
const ownOpen = () => orderReading.get().items.filter(i => i.job && (i.status === 'waiting' || i.status === 'reading')).length;
orderReading.subscribe(() => { if (wake && ownOpen() <= capacity().lanes) wake(); });

async function loop() {
  if (looping) return; looping = true;
  try {
    while (state.joined && store) {
      if (ownOpen() > capacity().lanes) { await sleep(30000); continue; }
      const job = await call<{ id: string | null; delivery?: string; file?: string }>('reading_take', { device: device() }).catch(() => null);
      if (!job?.id || !job.delivery || !job.file) { void refresh(); await sleep(job ? 20000 : 30000); continue; }
      try {
        const blob = await readFile(store, { name: job.file, size: 0, modified: 0, root: 'orders', dir: [job.delivery] });
        orderReading.start([new File([blob], job.file, { type: 'application/pdf' })], undefined, job.delivery, job.id);
      } catch {
        // Not reachable from here (the office computer away, the file moved): given back for another computer.
        await call('reading_release', { id: job.id }).catch(() => {}); await sleep(15000);
      }
    }
  } finally { looping = false; }
}

/** The folders of this computer, as «الملفات» reaches them: helping goes on (or starts again after a reload) with them. */
export function shareStore(s: Store | null) { store = s; if (s && state.joined) void loop(); }
/** This computer helps read the orders waiting. */
export function joinReading() { sessionStorage.setItem(JOINED, '1'); set({ joined: true }); void loop(); }
/** Stops helping: the orders it took but has not started on are given back at once; the one being read is finished. */
export async function leaveReading() {
  sessionStorage.removeItem(JOINED); set({ joined: false }); wake?.();
  const back = orderReading.get().items.filter(i => i.job && i.status === 'waiting');
  if (back.length) { orderReading.remove(back.map(i => i.id)); await Promise.all(back.map(i => call('reading_release', { id: i.job }).catch(() => {}))); }
}
/** Adds a delivery's orders to the shared list and has this computer help. */
export async function addOrders(delivery: string, files: string[]) {
  let added = 0;
  for (let i = 0; i < files.length; i += 500) added += (await call<{ added: number }>('reading_add', { delivery, files: files.slice(i, i + 500) })).added;
  // What was just added is asked for afresh, not answered from the last five seconds.
  filesAsked.delete(delivery); lastAsked = 0;
  joinReading(); void refresh();
  return added;
}
/** The orders of one delivery on the shared list. */
const filesAsked = new Map<string, { at: number; got: Promise<SharedFile[]> }>();
export const sharedFiles = (delivery: string) => {
  const was = filesAsked.get(delivery);
  if (was && Date.now() - was.at < 5000) return was.got;
  const got = call<{ files: SharedFile[] }>('reading_state', { delivery }).then(r => r.files);
  filesAsked.set(delivery, { at: Date.now(), got }); return got;
};

// Asked of the server at most once in five seconds, whoever asks and however often (owner, 2 December 2026: something
// asked 28 and then 67 times a second while orders were read, and the page rebuilt itself each time an answer came):
// a call within the five seconds waits for one trailing question; an answer that changes nothing changes nothing on
// the page.
let lastAsked = 0, asking: Promise<void> | null = null, trailing: ReturnType<typeof setTimeout> | undefined;
function refresh(): Promise<void> {
  const wait = lastAsked + 5000 - Date.now();
  if (asking) return asking;
  if (wait > 0) { if (!trailing) trailing = setTimeout(() => { trailing = undefined; void refresh(); }, wait); return Promise.resolve(); }
  lastAsked = Date.now();
  asking = call<{ deliveries: SharedDelivery[] }>('reading_state').then(r => {
    if (r && JSON.stringify(r.deliveries) !== JSON.stringify(state.deliveries)) set({ deliveries: r.deliveries });
  }, () => {}).finally(() => { asking = null; });
  return asking;
}
let timer: ReturnType<typeof setInterval> | undefined;
/** The deliveries being read and whether this computer helps; looked at again every 15 seconds while shown. */
// One subscription for the life of the page, not a new one at each drawing (owner, 2 December 2026: a new one at each
// drawing asked the server again each time, and its answer drew the page again: 28 questions a second, nonstop, and a
// page that kept rebuilding itself while orders were read).
const subscribe = (l: () => void) => {
  listeners.add(l);
  if (listeners.size === 1) { void refresh(); timer = setInterval(() => void refresh(), 15000); }
  return () => { listeners.delete(l); if (!listeners.size) clearInterval(timer); };
};
const snapshot = () => state;
export function useSharedReading() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
