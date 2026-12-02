// Reading payment-order PDFs in the background (owner, 11 November 2026: «what if I have something to do?»): the
// orders are read one after another on this computer while the person keeps working; a small bar on the page shows how
// far it has got, and the orders read are checked and saved when the person chooses. The reading lives here, outside
// any one page, so moving between the collections pages does not stop it; and the queue is kept in this browser's own
// storage (lib/order-store.ts), so a reload or a closed tab picks up where it was (owner, 12 November 2026).
import { useSyncExternalStore } from 'react';
import type { DocumentData } from './document-fields';
import { pagesText } from './order-import';
import { cachedUser } from './boot-cache';
import { dropOrders, loadOrders, putOrders, type StoredOrder } from './order-store';

export type OrderItem = {
  id: string; file: File; status: 'waiting' | 'reading' | 'ready' | 'failed'; progress: number; message: string;
  data?: DocumentData; client?: string; skip: boolean; error?: string;
  /** A file already saved that lacks only what one page carries: just that page is read (owner, 14 November 2026). */
  only?: Only;
  /** Saved as a collection file once read, recording this delivery (a folder of «أوامر الأداء» read whole from «الملفات»). */
  delivery?: string;
  /** Taken from the orders shared between the office's computers (lib/order-share.ts): told how it went. */
  job?: string;
};
export type Only = { pages: number[]; auto: string; need: string[] };
type State = { items: OrderItem[]; running: boolean; open: boolean };

// The order, the court receipt, the office's bundle list and the account statement are the first four pages. Nothing is
// read from the bundle list (checked on real orders, 12 November 2026), so it is read only when the other three leave a
// field missing (an order whose pages come in another order). Each page's numbers pass (an extra reading of dates and
// codes, a third of the time) runs only when the page's own numbers are still missing after the main reading.
const PAGES = 4, FIRST = [1, 2, 4], SPARE = [3], LATER = [5, 6, 7, 8], ALL = [...FIRST, ...SPARE, ...LATER].sort((a, b) => a - b);
const STATEMENT: (keyof DocumentData)[] = ['phone', 'statementDate'];
const NUMBERS: Record<number, (keyof DocumentData)[]> = { 1: ['civilId', 'orderNumber', 'amount'], 2: ['receiptDate', 'receiptNumber', 'receiptFee'], 4: ['statementDate', 'phone'] };
const EXPECTED: (keyof DocumentData)[] = ['company', 'defendant', 'civilId', 'amount', 'orderNumber', 'receiptDate', 'receiptNumber', 'receiptFee', 'statementDate', 'phone'];
const empty = (d: DocumentData, k: keyof DocumentData) => !String(d[k] ?? '').trim();
let state: State = { items: [], running: false, open: false };
let stopper: AbortController | null = null;
const listeners = new Set<() => void>();
/** What the orders of each delivery saved as they were read gave (shown once the reading stops). */
const saved = new Map<string, { made: number; completed: number; same: number }>();
const tally = (delivery: string, r: 'made' | 'completed' | 'same') => { const t = saved.get(delivery) || { made: 0, completed: 0, same: 0 }; t[r]++; saved.set(delivery, t); };
const set = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach(l => l()); };
/** Tells the shared list how an order taken from it went: read and saved, not read, or given back unread. */
const report = (job: string, data: Record<string, unknown>, action = 'reading_done') =>
  void import('./local-auth').then(m => m.departmentRequest(action, { workspace: 'collections', id: job, ...data })).catch(() => {});

// What is kept of each order: its file always, what was read once it was read, and the person's choices on it.
const added = new Map<string, number>();
const stored = (i: OrderItem): StoredOrder => ({
  id: i.id, user: cachedUser()?.id || '', at: added.get(i.id) ?? Date.now(), name: i.file.name, type: i.file.type, lastModified: i.file.lastModified, file: i.file,
  status: i.status === 'reading' ? 'waiting' : i.status, data: i.data, client: i.client, skip: i.skip, error: i.error, only: i.only, delivery: i.delivery, job: i.job,
});
const keep = (ids: string[]) => { const list = state.items.filter(i => ids.includes(i.id)).map(stored); if (list[0]?.user) void putOrders(list); };

export function patchOrder(id: string, v: Partial<OrderItem>) {
  set({ items: state.items.map(i => i.id === id ? { ...i, ...v } : i) });
  // Progress is not worth a write; a finished reading, a failure or the person's choices are.
  if (v.status === 'ready' || v.status === 'failed' || 'client' in v || 'skip' in v || 'data' in v) keep([id]);
}

// How many orders are read at once, each with its own engines (about 300 MB each): three or four on a strong computer
// (8 or 12 cores and 8 GB), two on an ordinary one (4 cores, 4 GB), one on a weaker one so the page stays smooth.
// The resolution stays the same everywhere: a lower one misread digits in the tests.
// A page that died while reading (owner, 2 December 2026: «every few seconds the entire page reloads and rebuilds
// itself»): the browser ran out of memory with several orders read at once, and the page came back from nothing. The
// reading marks the page as busy while it reads and clears the mark when the page is closed or reloaded normally; a mark
// still there when the page starts means it did not close normally, and this visit reads one order at a time.
const ALIVE = 'mawatheeq.reading-alive', ONE = 'mawatheeq.reading-one';
export const crashedWhileReading = (() => {
  if (typeof window === 'undefined') return false;
  try {
    const was = Number(sessionStorage.getItem(ALIVE) || 0); sessionStorage.removeItem(ALIVE);
    if (was && Date.now() - was < 120000) { sessionStorage.setItem(ONE, '1'); return true; }
    addEventListener('pagehide', () => { try { sessionStorage.removeItem(ALIVE); } catch { /* nothing kept */ } });
  } catch { /* no storage */ }
  return false;
})();
if (typeof window !== 'undefined') addEventListener('pagehide', () => { try { sessionStorage.removeItem(ALIVE); } catch { /* nothing kept */ } });
const markAlive = () => { try { sessionStorage.setItem(ALIVE, String(Date.now())); } catch { /* no storage */ } };
/** How many files this computer reads at once: one engine each (more cores and memory, more at once). */
export function capacity() {
  const cores = navigator.hardwareConcurrency || 2, memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  let one = false; try { one = sessionStorage.getItem(ONE) === '1'; } catch { /* no storage */ }
  if (one) return { lanes: 1 };
  return { lanes: memory >= 8 && cores >= 12 ? 4 : memory >= 8 && cores >= 8 ? 3 : cores >= 4 && memory >= 4 ? 2 : 1 };
}

// The reading gives way to the person (owner, 12 November 2026: «if I move around while uploading, the app is super
// slow»): drawing a page and handing it to the engine run on the same thread as the app, so before each such step the
// reading waits until the person has been still for a moment (no click, key, scroll or touch for 0.8 s) and the browser
// is idle; a person busy without a pause still lets it move on every few seconds, so it never stops altogether.
let lastInput = 0;
if (typeof window !== 'undefined') for (const t of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'])
  window.addEventListener(t, () => { lastInput = performance.now(); }, { capture: true, passive: true });
const idle = () => new Promise<void>(r => { const w = window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(() => r(), { timeout: 1500 }); else setTimeout(r, 50); });
async function giveWay() {
  // Nobody is using a page in the background, and there the browser runs its waits only every few seconds or once a
  // minute: the reading goes straight on (owner, 25 November 2026: «left it for half an hour and now it's recounting?»;
  // 13 of 189 orders in 50 minutes, stalled while the tab was hidden).
  if (document.hidden) return;
  const start = performance.now();
  while (performance.now() - lastInput < 800 && performance.now() - start < 4000) await new Promise(r => setTimeout(r, 200));
  await idle();
}

async function run() {
  if (state.running) return;
  const { extractPDF, createOcrEngine } = await import('./pdf-reader'); const { extractFields, civilIdSex, civilIdNationality, civilIdAddressNumber, withCardAddressNumber, statementNationality, sureSex, looksLikeCard } = await import('./document-fields');
  const ctrl = new AbortController(); stopper = ctrl; set({ running: true });
  const beat = setInterval(markAlive, 5000); markAlive();
  if (crashedWhileReading) void import('sonner').then(m => m.toast('توقفت الصفحة أثناء قراءة الأوامر (نفدت ذاكرة المتصفح على الأرجح). يقرأ هذا الجهاز الآن أمراً واحداً في كل مرة حتى تُغلق الصفحة.', { id: 'reading-one', duration: 10000 }));
  const { lanes } = capacity();
  // Each lane keeps its own two engines for all the orders it reads, and takes the next order still waiting
  // (marked as being read at once, so no two lanes take the same one).
  const lane = async () => {
    const engine = createOcrEngine();
    try {
      for (let item = state.items.find(i => i.status === 'waiting'); item && !ctrl.signal.aborted; item = state.items.find(i => i.status === 'waiting')) {
        const it = item;
        markAlive();
        patchOrder(it.id, { status: 'reading', progress: 0, message: 'تجهيز القراءة…' });
        try {
          // The numbers pass runs on any page still missing its numbers; a page past the usual four is read as a statement.
          const name = it.file.name, wantNumbers = (page: number, text: string) => { const f = extractFields(text, name); return (NUMBERS[page] || NUMBERS[4]).some(k => empty(f, k)); };
          const read = (list: number[], from: number, to: number) => extractPDF(it.file, (p, message) => patchOrder(it.id, { progress: Math.min(99, from + p * (to - from) / 100), message }), ctrl.signal, PAGES, engine, { pages: list, wantNumbers, pause: giveWay });
          // A saved file missing a few fields: the pages they are on alone, then the other pages they can be on (owner,
          // 15 November 2026: «I already scanned it again so why still no read»: the statement was past page 4).
          if (it.only) {
            let part = await read(it.only.pages, 0, 60), got = extractFields(pagesText(part), name);
            const found = () => it.only!.need.every(k => !empty(got, k as keyof DocumentData));
            if (!found()) { part = [...part, ...await read(ALL.filter(p => !it.only!.pages.includes(p)), 60, 100)].sort((a, b) => a.page - b.page); got = extractFields(pagesText(part), name); }
            patchOrder(it.id, { status: 'ready', progress: 100, data: { ...got, orderAuto: got.orderAuto || it.only.auto } }); continue;
          }
          let pages = await read(FIRST, 0, 80);
          let data = extractFields(pagesText(pages), name);
          if (EXPECTED.some(k => empty(data, k))) {
            pages = [...pages, ...await read(SPARE, 80, 90)].sort((a, b) => a.page - b.page); data = extractFields(pagesText(pages), name);
          }
          // A statement placed after the fourth page (an extra page before it): the pages after, up to the eighth.
          if (STATEMENT.some(k => empty(data, k))) {
            pages = [...pages, ...await read(LATER, 90, 100)].sort((a, b) => a.page - b.page); data = extractFields(pagesText(pages), name);
          }
          // «السيد» or «السيدة» from the debtor's civil ID card, the bundle's last document before the two pages of the power
          // of attorney (owner, 24 November 2026: learnt from 189 of the office's orders); the page before it if not there.
          // The nationality from the same card when the order's own line was unreadable (owner, 25 November 2026).
          for (const card of [[-3], [-2]]) {
            if ((data.defendantGender && data.nationality) || !(data.company || data.defendant)) break;
            const got = await extractPDF(it.file, () => {}, ctrl.signal, PAGES, engine, { pages: card, english: true, pause: giveWay }).catch(() => []);
            const text = pagesText(got), sex = sureSex(civilIdSex(text, true), data.defendant), nation = civilIdNationality(text), number = civilIdAddressNumber(text);
            if (sex && !data.defendantGender) data = { ...data, defendantGender: sex };
            // The card's nationality over the order's when nothing else backs the order (no statement naming the same
            // country), and the card's address number over a digit or two misread on the order (owner, 25 November 2026).
            if (nation && nation !== data.nationality && (!data.nationality || !statementNationality(pagesText(pages)))) data = { ...data, nationality: nation };
            if (number) data = { ...data, address: withCardAddressNumber(data.address, number) };
            // The card was there (read or not): the page after it is the power of attorney; the first name decides, as before.
            if (sex || nation || looksLikeCard(text)) break;
          }
          // Nothing read (every page timed out on a busy computer, or an unreadable scan) is a failure to read again, not
          // an order to save: an empty reading used to be saved as an empty file (owner, 12 November 2026).
          if (!data.company && !data.defendant && !String(data.amount || '').trim()) {
            const why = pages.find(p => p.warning)?.warning || '';
            throw new Error(/وقتاً طويلاً/.test(why) ? 'انتهت مهلة القراءة على هذا الجهاز. أعد قراءته.' : 'لم يُقرأ شيء من هذا الملف. أعد قراءته أو راجع جودة المسح.');
          }
          patchOrder(it.id, { status: 'ready', progress: 100, data });
          // A delivery read whole from «الملفات»: saved as its collection file at once; left here to check when it fails.
          if (it.delivery) {
            try { const r = await (await import('./order-auto')).saveReadOrder(data, it.file.name, it.delivery); tally(it.delivery, r); if (it.job) report(it.job, { outcome: r }); orderReading.remove([it.id]); }
            catch (e) { patchOrder(it.id, { error: 'لم يُحفظ تلقائياً: ' + (e as Error).message }); if (it.job) report(it.job, { error: 'لم يُحفظ تلقائياً: ' + (e as Error).message }); }
          }
        } catch (e) {
          if (ctrl.signal.aborted) { patchOrder(it.id, { status: 'waiting', progress: 0, message: 'أُوقفت القراءة' }); break; }
          patchOrder(it.id, { status: 'failed', error: (e as Error).message });
          if (it.job) report(it.job, { error: (e as Error).message });
        }
      }
    } finally { await engine.close(); }
  };
  try { await Promise.all(Array.from({ length: lanes }, lane)); }
  finally {
    clearInterval(beat); try { sessionStorage.removeItem(ALIVE); } catch { /* nothing kept */ }
    stopper = null; set({ running: false });
    // What each delivery read whole gave, once the reading stops.
    if (saved.size) {
      const { toast } = await import('sonner'), n = (k: number) => k === 1 ? 'ملف واحد' : k === 2 ? 'ملفان' : k % 100 >= 3 && k % 100 <= 10 ? `${k} ملفات` : `${k} ملفاً`;
      for (const [delivery, t] of saved) toast.success(`«${delivery}»: ${[t.made && `أُنشئ ${n(t.made)}`, t.completed && `اكتمل ${n(t.completed)}`, t.same && `${n(t.same)} كان مكتملاً`].filter(Boolean).join('، ')} في التحصيل.`);
      saved.clear(); void import('./order-auto').then(m => m.forgetKnown());
    }
  }
}

// After a reload: the orders kept for this account come back as they were, and reading goes on from the next one.
let restored = false;
async function restore() {
  if (restored || typeof window === 'undefined') return; restored = true;
  const user = cachedUser()?.id; if (!user) return;
  const kept = await loadOrders(user); if (!kept.length) return;
  const known = new Set(state.items.map(i => i.id));
  const back: OrderItem[] = kept.filter(o => !known.has(o.id)).map(o => {
    added.set(o.id, o.at);
    return { id: o.id, file: new File([o.file], o.name, { type: o.type, lastModified: o.lastModified }), status: o.status, progress: o.status === 'waiting' ? 0 : 100,
      message: o.status === 'waiting' ? 'بانتظار القراءة' : '', data: o.data as DocumentData | undefined, client: o.client, skip: o.skip, error: o.error, only: o.only as Only | undefined, delivery: o.delivery, job: o.job };
  });
  if (!back.length) return;
  set({ items: [...back, ...state.items] });
  if (back.some(i => i.status === 'waiting')) void run();
}

export const orderReading = {
  /** Adds PDFs to the queue (and keeps them) and starts reading if it is not already. */
  start(files: File[], only?: (file: File) => Only | undefined, delivery?: string, job?: string) {
    const now = Date.now();
    const fresh = files.map((file, n) => { const id = crypto.randomUUID(); added.set(id, now + n); return { id, file, status: 'waiting' as const, progress: 0, message: 'بانتظار القراءة', skip: false, only: only?.(file), ...(delivery ? { delivery } : {}), ...(job ? { job } : {}) }; });
    set({ items: [...state.items, ...fresh] });
    keep(fresh.map(i => i.id));
    void run();
  },
  resume() { void run(); },
  /** Reads a failed order again (or all failed orders). */
  retry(id?: string) {
    set({ items: state.items.map(i => i.status === 'failed' && (!id || i.id === id) ? { ...i, status: 'waiting' as const, progress: 0, message: 'بانتظار القراءة', error: undefined } : i) });
    keep(state.items.filter(i => i.status === 'waiting').map(i => i.id));
    void run();
  },
  stop() { stopper?.abort(); },
  /**
   * A failed order read by «المساعد» from pictures of its pages (owner, 30 November 2026: «fallback reader for failed
   * pdfs»): the order, the receipt, the statement and the debtor's card. What it gives is shown for review like any
   * reading, never saved by itself.
   */
  async assist(id: string) {
    const it = state.items.find(i => i.id === id); if (!it || it.status !== 'failed') return;
    patchOrder(id, { status: 'reading', progress: 10, message: 'يقرؤه المساعد…', error: undefined });
    try {
      const { pageImages } = await import('./pdf-reader'), { assistantRequest } = await import('./local-auth');
      const { blankDocument, sureSex, normalizeDigits } = await import('./document-fields'), { ORDER_FIELDS } = await import('./order-import');
      // Four pages at most, kept under the size the server takes.
      let images = await pageImages(it.file, [1, 2, 4, -3]);
      if (images.join('').length > 2_200_000) images = await pageImages(it.file, [1, 2, 4, -3], 1000, 0.6);
      const fields: Record<string, string> = { ...Object.fromEntries(ORDER_FIELDS.map(([k, label]) => [k, label])), nationality: 'الجنسية',
        defendantGender: 'جنس المدين من بطاقته المدنية: m أو f', orderAuto: 'الرقم الآلي (9 أرقام)', orderNumber: 'رقم أمر الأداء بالشكل رقم/سنة',
        civilId: 'الرقم المدني (12 رقماً)', receiptNumber: 'رقم الإيصال (يبدأ بـ F)', amount: 'مبلغ المطالبة بالأرقام فقط', receiptFee: 'الرسوم القضائية بالأرقام فقط' };
      for (const k of Object.keys(fields)) if (/Date$/.test(k)) fields[k] += ' (YYYY-MM-DD)';
      patchOrder(id, { progress: 30 });
      const { id: ask } = await assistantRequest<{ id: string }>('read', { images, context: { fields } });
      for (let n = 0; n < 100; n++) {
        await new Promise(r => setTimeout(r, n < 10 ? 1500 : 2500));
        const r = await assistantRequest<{ status: string; answer?: { fields?: Record<string, unknown> }; error?: string }>('poll', { id: ask });
        if (r.status === 'failed') throw new Error(r.error || 'تعذر على المساعد قراءته.');
        if (r.status !== 'done') { patchOrder(id, { progress: Math.min(95, 30 + n) }); continue; }
        const got = r.answer?.fields || {}, data = blankDocument();
        for (const k of Object.keys(fields)) if (k !== 'defendantGender' && typeof got[k] === 'string') (data as Record<string, unknown>)[k] = normalizeDigits(String(got[k])).trim().slice(0, 300);
        const sex = got.defendantGender === 'm' || got.defendantGender === 'f' ? sureSex(got.defendantGender, data.defendant) : '';
        if (sex) data.defendantGender = sex;
        if (!data.company && !data.defendant && !data.amount) throw new Error('لم يجد المساعد شيئاً في هذا الملف. راجع جودة المسح.');
        patchOrder(id, { status: 'ready', progress: 100, data, message: 'قرأه المساعد' });
        return;
      }
      throw new Error('لم يُجب المساعد في الوقت.');
    } catch (e) { patchOrder(id, { status: 'failed', progress: 0, error: (e as Error).message }); }
  },
  open(v: boolean) { set({ open: v }); },
  /** Drops the orders saved (or all of them), and stops reading when nothing is left. */
  remove(ids?: string[]) {
    const items = ids ? state.items.filter(i => !ids.includes(i.id)) : [];
    // Shared orders set aside before they were read: given back for another computer.
    for (const i of state.items) if (i.job && !items.includes(i) && (i.status === 'waiting' || i.status === 'reading')) report(i.job, {}, 'reading_release');
    if (!items.length) stopper?.abort();
    void dropOrders(ids ?? undefined);
    set({ items, open: items.length ? state.open : false });
  },
  get: () => state,
  /** Told of every change (outside React). */
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};

// One subscription for the life of the page, not a new one at each drawing (2 December 2026).
const readingSubscribe = (l: () => void) => { listeners.add(l); void restore(); return () => { listeners.delete(l); }; };
const readingSubscribeSnapshot = () => state;
export function useOrderReading() {
  return useSyncExternalStore(readingSubscribe, readingSubscribeSnapshot, readingSubscribeSnapshot);
}
