// Answering another branch from the office computer's own browser (owner, 15 November 2026: «shouldn't you have
// automated this … why should I put so much work into one simple thing»; «it's chrome in kuwait, zen in egypt»).
// Chrome there already holds the four folders (lib/file-room.ts browserStore), so it answers what a colleague elsewhere
// asks with nothing to install: the same questions and pieces as «برنامج الملفات» (public/helper/mawatheeq-files.mjs),
// through the server's mawatheeq_files_bridge. Seeing and downloading only; nothing is written from afar.
import { dailyToCase, inTurns, keepScan, renameDaily, ROOT_KEYS, type Entry, type RootKey, type Store } from './file-room.ts';
import { steadySleep } from './steady.ts';

export type BridgeConn = { url: string; apikey: string; key: string };
export type BridgeState = { state: 'starting' | 'on' | 'error' | 'revoked'; error: string; name: string };
type Question = { id: string; kind: 'list' | 'read' | 'rename' | 'copy' | 'keep' | 'write' | 'move' | 'batch'; root: RootKey; path: string; depth: number; to?: string | null };
/** A piece of an answer, and the largest file sent to another branch (as the program). */
export const CHUNK = 768 * 1024, MAX_REMOTE_FILE = 50 * 1024 * 1024;
/** How many entries one listing may hold, and how a compressed one is marked. */
export const LISTING_LIMIT = 200000, LISTING_GZIP = 'application/json+gzip';
/** How the office computer's browser names itself: «browser-2» also takes lists of moves, copies and renames at once. */
export const BROWSER_VERSION = 'browser-2';
/** The most moves, copies and renames one question from afar may carry (as the server allows). */
export const MAX_BATCH = 100;
/** How many answers the office computer works on at once. */
const ANSWERING = 4;

const base64 = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
/** «a/b/c» as folder names that stay inside their folder. */
function parts(path: string) {
  const p = path.split('/').filter(Boolean);
  if (p.some(x => x === '.' || x === '..' || /[\\:*?"<>|\u0000-\u001f]/.test(x))) throw new Error('مسار غير صالح.');
  return p;
}

/**
 * The answering loop: one round says it is here (each minute, with which folders it has), takes what is waiting and
 * starts answering it; then waits a second while someone is browsing, a few seconds otherwise, longer after an error.
 * Answers run beside the loop (owner, 19 November 2026: «I am connected yet it keeps on failing»): a whole cases folder
 * read from the network share took over a minute, and while the loop waited for it the computer looked away from Egypt
 * and the file asked for after it waited too. A few answers at a time; while they run it still says it is here.
 */
export function bridgeLoop(conn: BridgeConn, store: Store, has: (k: RootKey) => boolean, onState: (s: BridgeState) => void, fetchImpl: typeof fetch = (...a) => fetch(...a)) {
  const state: BridgeState = { state: 'starting', error: '', name: '' };
  let hello = 0, started = false, stopped = false;
  const running = new Set<Promise<void>>();
  const tell = () => onState({ ...state });
  async function call<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
    const r = await fetchImpl(`${conn.url}/rest/v1/rpc/mawatheeq_files_bridge`, { method: 'POST',
      headers: { apikey: conn.apikey, Authorization: 'Bearer ' + conn.apikey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_key: conn.key, p_action: action, p_data: { version: BROWSER_VERSION, ...data } }) });
    const text = await r.text(); let body: { message?: string; code?: string } | null = null;
    try { body = text ? JSON.parse(text) : null; } catch { /* Not JSON. */ }
    if (!r.ok) throw Object.assign(new Error(body?.message || 'تعذر الاتصال بالخادم (' + r.status + ').'), { code: body?.code });
    return body as T;
  }
  type Tree = Entry & { children?: Tree[] };
  async function tree(root: RootKey, dir: string[], depth: number, budget: { n: number }): Promise<Tree[]> {
    const entries: Tree[] = await store.list(root, dir);
    budget.n -= entries.length;
    // Sub-folders a few at a time (the network share answers each slowly).
    const subs = entries.filter(e => e.kind === 'dir' && depth > 0 && !e.name.startsWith('.'));
    await inTurns(subs, 6, async e => { if (budget.n <= 0) return; try { e.children = await tree(root, [...dir, e.name], depth - 1, budget); } catch { /* Unreadable: listed without. */ } });
    return entries;
  }
  // A listing is mostly repeated words: compressed, the 3 MB of the cases folder travel as a few hundred KB.
  async function packed(text: string): Promise<[Uint8Array, string]> {
    if (typeof CompressionStream === 'undefined') return [new TextEncoder().encode(text), 'application/json'];
    return [new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()), LISTING_GZIP];
  }
  const problem = (e: unknown) => { const err = e as Error; return err.name === 'NotFoundError' ? 'الملف أو المجلد غير موجود.' : err.name === 'NotAllowedError' ? 'يحتاج المتصفح على جهاز المكتب إذن الوصول إلى المجلدات.' : err.message; };
  async function send(id: string, bytes: Uint8Array, mime: string) {
    const chunks = Math.max(1, Math.ceil(bytes.length / CHUNK));
    for (let n = 0; n < chunks; n++) await call('chunk', { id, n, data: base64(bytes.subarray(n * CHUNK, (n + 1) * CHUNK)) });
    await call('done', { id, size: bytes.length, chunks, mime });
  }
  /** A move, copy, kept name or rename asked from afar, as from this computer: what it gave, or why not. */
  async function perform(q: Pick<Question, 'kind' | 'root' | 'path' | 'to'>): Promise<object> {
    if (!has(q.root)) throw new Error('هذا المجلد غير متاح على جهاز المكتب الآن.');
    // A file renamed from afar (owner, 16 November 2026: «can't make me do it in egypt's side?»): in the day's scans or a
    // case's folder only, within its own folder; the answer is the name it was given.
    if (q.kind === 'rename') {
      const p = parts(q.path), to = String(q.to || '').trim();
      // The payment orders too (owner, 23 November 2026), each within its company's folder.
      if ((q.root !== 'daily' && q.root !== 'cases' && q.root !== 'orders') || !p.length || !store.rename) throw new Error('إعادة التسمية عن بُعد غير متاحة هنا.');
      if (!to || to.startsWith('.') || /[\\/:*?"<>|\u0000-\u001f]/.test(to)) throw new Error('اسم غير صالح.');
      const name = q.root === 'daily' ? await renameDaily(store, p.slice(0, -1), p[p.length - 1], to) : await store.rename(q.root, p.slice(0, -1), p[p.length - 1], to);
      return { name };
    }
    // A named scan of the day put in its case's folder too, under the same name (the folder made when it is not there).
    if (q.kind === 'copy') {
      const p = parts(q.path), code = String(q.to || '').trim();
      if (q.root !== 'daily' || !p.length) throw new Error('النسخ عن بُعد من المسح اليومي إلى ملفات القضايا فقط.');
      if (!code || code.startsWith('.') || /[\\/:*?"<>|\u0000-\u001f]/.test(code)) throw new Error('كود غير صالح.');
      const r = await dailyToCase(store, { name: p[p.length - 1], size: 0, modified: 0, root: 'daily', dir: p.slice(0, -1) }, code);
      return r;
    }
    // A scan of the day kept under Mawatheeq's name in that day's «مواثيق» folder; the scan itself stays as it is.
    if (q.kind === 'keep') {
      const p = parts(q.path), name = String(q.to || '').trim();
      if (q.root !== 'daily' || p.length < 2) throw new Error('الحفظ باسم مواثيق في المسح اليومي فقط.');
      if (!name || name.startsWith('.') || /[\\/:*?"<>|\u0000-\u001f]/.test(name)) throw new Error('اسم غير صالح.');
      const r = await keepScan(store, { name: p[p.length - 1], size: 0, modified: 0, root: 'daily', dir: p.slice(0, -1) }, name);
      return r;
    }
    // A scan of the inbox moved into its day of the daily scans, as from this computer.
    if (q.kind === 'move') {
      const p = parts(q.path), day = String(q.to || '').trim();
      if (q.root !== 'inbox' || !p.length || !store.move) throw new Error('النقل عن بُعد من الوارد إلى المسح اليومي فقط.');
      if (!/^\d{1,2}-\d{1,2}-\d{4}$/.test(day)) throw new Error('يوم غير صالح.');
      const r = await store.move({ name: p[p.length - 1], size: 0, modified: 0, root: 'inbox', dir: p.slice(0, -1) }, day);
      return r;
    }
    throw new Error('طلب غير معروف.');
  }
  async function answer(q: Question) {
    try {
      if (!has(q.root)) throw new Error('هذا المجلد غير متاح على جهاز المكتب الآن.');
      // The whole folder in one answer (a smaller limit left about 70 case folders to be asked for one by one each time).
      if (q.kind === 'list') return await send(q.id, ...await packed(JSON.stringify(await tree(q.root, parts(q.path), Math.min(4, Number(q.depth) || 0), { n: LISTING_LIMIT }))));
      if (q.kind === 'rename' || q.kind === 'copy' || q.kind === 'keep' || q.kind === 'move') return await send(q.id, new TextEncoder().encode(JSON.stringify(await perform(q))), 'application/json');
      // Many of those at once (owner, 14 December 2026): the list comes with the question, given once; each is done in
      // turn and answered on its own line, so one that cannot be done leaves the others done.
      if (q.kind === 'batch') {
        const { data } = await call<{ data: string | null }>('upload', { id: q.id });
        const ops = data ? JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(data), c => c.charCodeAt(0)))) as unknown : null;
        if (!Array.isArray(ops) || !ops.length || ops.length > MAX_BATCH) throw new Error('القائمة غير صالحة.');
        const out: object[] = [];
        for (const op of ops as Partial<Question>[]) {
          try {
            if (!op || typeof op !== 'object' || !['rename', 'copy', 'keep', 'move'].includes(String(op.kind))) throw new Error('طلب غير معروف.');
            out.push({ ok: true, ...await perform({ kind: op.kind!, root: op.root as RootKey, path: String(op.path || ''), to: op.to }) });
          } catch (e) { out.push({ ok: false, error: problem(e) }); }
        }
        return await send(q.id, new TextEncoder().encode(JSON.stringify(out)), 'application/json');
      }
      // A Word paper from afar into a folder of the payment orders; the paper comes with the question, given once.
      if (q.kind === 'write') {
        const p = parts(q.path);
        if (q.root !== 'orders' || p.length < 2 || !store.write || !/\.docx$/i.test(p[p.length - 1])) throw new Error('حفظ الأوراق عن بُعد في مجلدات أوامر الأداء فقط.');
        const { data } = await call<{ data: string | null }>('upload', { id: q.id });
        if (!data) throw new Error('لم يصل الملف.');
        const r = await store.write('orders', p.slice(0, -1), p[p.length - 1], new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]), q.to === 'replace');
        return await send(q.id, new TextEncoder().encode(JSON.stringify(r)), 'application/json');
      }
      const blob = await store.read(q.root, parts(q.path));
      if (blob.size > MAX_REMOTE_FILE) throw new Error('الملف أكبر من 50 ميغابايت؛ افتحه من جهاز المكتب.');
      await send(q.id, new Uint8Array(await blob.arrayBuffer()), blob.type || 'application/octet-stream');
    } catch (e) {
      await call('fail', { id: q.id, error: problem(e) }).catch(() => {});
    }
  }
  async function tick(): Promise<number> {
    try {
      if (Date.now() - hello > (running.size ? 15000 : 60000)) {
        const roots: Record<string, { label: string; ok: boolean }> = {};
        for (const k of ROOT_KEYS) roots[k] = { label: store.label(k), ok: has(k) };
        state.name = (await call<{ name?: string }>('hello', { roots }))?.name || ''; hello = Date.now();
      }
      if (running.size >= ANSWERING) return 1000;
      const r = await call<{ requests?: Question[]; busy?: boolean }>('next');
      if (state.state !== 'on' || state.error) { state.state = 'on'; state.error = ''; tell(); }
      for (const q of r?.requests || []) { const p: Promise<void> = answer(q).catch(() => {}).finally(() => { running.delete(p); }); running.add(p); }
      return r?.busy || running.size ? 1000 : 4000;
    } catch (e) {
      const err = e as Error & { code?: string };
      const next: BridgeState['state'] = err.code === '28000' ? 'revoked' : 'error';
      if (state.state !== next || state.error !== err.message) { state.state = next; state.error = err.message; tell(); }
      return err.code === '28000' ? 60000 : 10000;
    }
  }
  // Its waits keep their time when this page is in a hidden tab (lib/steady.ts): other branches are answered as fast.
  const loop = async () => { while (!stopped) { const wait = await tick(); if (stopped) break; await steadySleep(wait); } };
  return {
    tick,
    /** Until every answer started so far is sent. */
    async settled() { while (running.size) await Promise.all([...running]); },
    start() { if (!started && !stopped) { started = true; tell(); void loop(); } },
    stop() { stopped = true; },
  };
}
