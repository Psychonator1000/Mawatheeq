// «الملفات» (owner, 12 November 2026): the office's file room. The files stay on the office's network share; the app
// reads them, and copies each scan into its place, from one of two ways in:
//   • «برنامج الملفات» (public/helper/mawatheeq-files.mjs), a small program on the office computer: any browser
//     (Zen, Firefox, Chrome…), owner: «make me use zen as well»;
//   • the browser's own folder access (Chrome or Edge only), given the four folders once.
//   الوارد (where the scanner puts its files) → المسح اليومي/«15-11-2026» → ملفات القضايا/<الكود>/«الاسم الكود.pdf»
//   and أوامر الأداء/<الشركة>/… for the payment orders of each company.
// Nothing is ever deleted, moved or overwritten (owner: «don't delete originals, for now you can rearrange and auto
// place»): filing copies a scan, and a small hidden note in the inbox remembers where each scan was placed.
// Nothing is sent to the server, except what a colleague in another branch opens through an office computer that was
// allowed to answer (remoteStore below): that passes through the server for a moment and is cleared.

import { cachedAccess } from './boot-cache.ts';
import { mayDownload } from './view-map.ts';
import { splitOfficeName } from './scan-names.ts';
import { WAFI_LETTER } from './domain.ts';
import { steadySleep } from './steady.ts';
export type RootKey = 'inbox' | 'daily' | 'cases' | 'orders';
export const ROOTS: Record<RootKey, { label: string; hint: string }> = {
  inbox: { label: 'الوارد من الماسح', hint: 'المجلد الذي يحفظ فيه الماسح الضوئي الملفات على الشبكة.' },
  daily: { label: 'المسح اليومي', hint: 'تُرتب فيه نسخة من ملفات كل يوم في مجلد باسم اليوم، مثل 15-11-2026.' },
  cases: { label: 'ملفات القضايا', hint: 'مجلد لكل قضية باسم كودها، وفيه ملفاتها بأسماء تنتهي بالكود.' },
  orders: { label: 'أوامر الأداء', hint: 'مجلد لكل شركة، وفيه ملفات أوامر الأداء الواردة منها.' },
};
export const ROOT_KEYS = Object.keys(ROOTS) as RootKey[];
/** Wafi's case folders, inside the scanner's share beside Al Jasim's (owner, 23 December 2026); read by lib/case-folders.ts. */
export const WAFI_DIR = ['اسكان بالاكواد متدوال', 'أكواد متداول الوافي'];
export type Entry = { name: string; kind: 'file' | 'dir'; size: number; modified: number };
/** A document in one of the folders: where it is (its folder's path inside the root) and what it is. */
export type FileItem = { name: string; size: number; modified: number; root: RootKey; dir: string[] };

/** The folders, whichever way the app reaches them. Copies only: nothing is deleted or overwritten. */
export interface Store {
  kind: 'browser' | 'helper' | 'remote';
  /** The folder as the person knows it (its name, or its full path through the helper). */
  label(root: RootKey): string;
  list(root: RootKey, dir: string[]): Promise<Entry[]>;
  read(root: RootKey, path: string[]): Promise<Blob>;
  /** From afar: only what lies in a folder itself, not inside its folders (a big folder in seconds, not minutes). The
   *  last answer kept on this computer comes at once, and `newer` gives the one asked for behind it, null when the same. */
  names?(root: RootKey, dir: string[], fresh?: boolean): Promise<{ entries: Entry[]; newer: Promise<Entry[] | null> }>;
  /** From afar: one folder asked for now, whatever listing is kept. */
  now?(root: RootKey, dir: string[]): Promise<Entry[]>;
  /** Copies a file into a folder (made if needed): the same name and size already there is not copied again; another file of that name gets «(2)». */
  copy(item: FileItem, root: RootKey, dir: string[], name: string): Promise<{ name: string; copied: boolean }>;
  /** Writes the app's hidden note (JSON) at the top of a root folder. */
  note(root: RootKey, name: string, text: string): Promise<void>;
  /** Gives a file another name in its folder (never over another file); not from another branch. */
  rename?(root: RootKey, dir: string[], from: string, to: string): Promise<string>;
  /** Whether a day's scan can be kept under Mawatheeq's name in that day's «مواثيق» folder (`keepScan`); from afar, an
   *  office computer whose files program is 1.5 or later, or its browser. */
  keeps: boolean;
  /** Whether the app's Word papers can be saved into the folders (`write`); from afar or through the files program, 1.5 or later. */
  writes: boolean;
  /** Writes a paper made by the app into a folder (made if needed): one of that name is replaced, or left as it is. */
  write?(root: RootKey, dir: string[], name: string, blob: Blob, replace: boolean): Promise<{ name: string; written: boolean }>;
  /** Whether a scan of «الوارد» can be moved into its day (`move`): this computer's browser, or the files program 1.6 or later. */
  moves: boolean;
  /** Moves a scan of «الوارد» into the day folder of «المسح اليومي» named (made if needed); one already there with the same
   *  name and size is kept and the inbox's taken out. */
  move?(item: FileItem, day: string): Promise<{ name: string; moved: boolean }>;
  /** From afar, many moves, copies, kept names and renames done by the office computer in one question (`runBatch`). */
  batch?(ops: BatchOp[]): Promise<BatchResult[]>;
}
/** One of many file actions done at once: a scan of the inbox into its day, a named scan of the day into its case's
 *  folder, a scan of the day kept under Mawatheeq's name, or a file renamed in its folder. */
export type BatchOp =
  | { kind: 'move'; item: FileItem; day: string }
  | { kind: 'copy'; item: FileItem; folder: string }
  | { kind: 'keep'; item: FileItem; name: string }
  | { kind: 'rename'; root: RootKey; dir: string[]; from: string; to: string };
export type BatchResult = { ok: boolean; name?: string; copied?: boolean; moved?: boolean; error?: string };
/** Files program 1.7 or later, or an office browser from 14 December 2026 («browser-2»): many file actions in one question. */
export const batchesFromAfar = (version: string | null | undefined) => {
  if (/^browser/.test(String(version || ''))) return version !== 'browser';
  const [a, b] = String(version || '').split('.').map(Number);
  return a > 1 || (a === 1 && b >= 7);
};
/** The most file actions one question from afar carries (as the server and the office computer allow). */
export const BATCH_SIZE = 100;
/**
 * Many file actions, whichever way the folders are reached (owner, 14 December 2026: a big pile sorted from afar without a
 * round trip per file): from afar to an office computer that takes lists, a hundred at a time; otherwise one by one, as
 * before. Every action answers on its own line; one that cannot be done leaves the others done.
 */
export async function runBatch(store: Store, ops: BatchOp[], onStep?: (done: number, total: number) => void): Promise<BatchResult[]> {
  const out: BatchResult[] = [];
  if (store.batch) {
    for (let i = 0; i < ops.length; i += BATCH_SIZE) {
      const part = ops.slice(i, i + BATCH_SIZE);
      try { out.push(...await store.batch(part)); }
      catch (e) { out.push(...part.map(() => ({ ok: false, error: (e as Error).message }))); }
      onStep?.(out.length, ops.length);
    }
    return out;
  }
  for (const op of ops) {
    try {
      if (op.kind === 'move') { if (!store.move) throw new Error('النقل غير متاح هنا.'); out.push({ ok: true, ...await store.move(op.item, op.day) }); }
      else if (op.kind === 'copy') out.push({ ok: true, ...(store.kind === 'remote' ? await store.copy(op.item, 'cases', [safeName(op.folder)], op.item.name) : await dailyToCase(store, op.item, op.folder)) });
      else if (op.kind === 'keep') out.push({ ok: true, ...await keepScan(store, op.item, op.name) });
      else { if (!store.rename) throw new Error('إعادة التسمية غير متاحة هنا.'); out.push({ ok: true, name: op.root === 'daily' ? await renameDaily(store, op.dir, op.from, op.to) : await store.rename(op.root, op.dir, op.from, op.to) }); }
    } catch (e) { out.push({ ok: false, error: (e as Error).message }); }
    onStep?.(out.length, ops.length);
  }
  return out;
}
/** Files program 1.6 or later (or the browser itself): scans moved out of the inbox (owner, 25 November 2026). */
export const movesFromAfar = (version: string | null | undefined) => {
  if (/^browser/.test(String(version || ''))) return true;
  const [a, b] = String(version || '').split('.').map(Number);
  return a > 1 || (a === 1 && b >= 6);
};
/** A file's bytes as base64, in pieces (a whole paper at once is too long for the browser's own conversion). */
export async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer()); let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// ---- the browser's own folder access (Chrome or Edge) ------------------------------------------------------------
export type Roots = Partial<Record<RootKey, FileSystemDirectoryHandle>>;
type Perm = 'granted' | 'prompt' | 'denied';
type WithPerm = FileSystemDirectoryHandle & { queryPermission?: (d: { mode: string }) => Promise<Perm>; requestPermission?: (d: { mode: string }) => Promise<Perm> };
type Given = { __mawatheeqFileRoots?: Roots; __mawatheeqFilesHelper?: string };
const given = () => (typeof window === 'undefined' ? {} : window) as unknown as Given;

/** Whether this browser can be given folders itself (Chrome or Edge on a computer). */
export const canPick = () => typeof window !== 'undefined' && ('showDirectoryPicker' in window || !!given().__mawatheeqFileRoots);

const DB = 'mawatheeq-file-room', STORE = 'roots';
function db(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise(resolve => {
    try { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => resolve(r.result); r.onerror = () => resolve(null); }
    catch { resolve(null); }
  });
}
export async function loadRoots(): Promise<Roots> {
  // Tests (and screenshots) hand the app their own folders.
  const g = given().__mawatheeqFileRoots;
  if (g) return g;
  const d = await db(); if (!d) return {};
  return new Promise(resolve => { const r = d.transaction(STORE).objectStore(STORE).get('roots'); r.onsuccess = () => resolve((r.result as Roots) || {}); r.onerror = () => resolve({}); });
}
export async function saveRoots(roots: Roots) {
  const g = given().__mawatheeqFileRoots;
  if (g) { Object.assign(g, roots); return; }
  const d = await db(); if (!d) return;
  await new Promise<void>(resolve => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(roots, 'roots'); t.oncomplete = () => resolve(); t.onerror = () => resolve(); });
}
/** Something else this browser keeps with its folders (this computer's key for answering other branches). */
export async function loadKept<T>(name: string): Promise<T | null> {
  const d = await db(); if (!d) return null;
  return new Promise(resolve => { const r = d.transaction(STORE).objectStore(STORE).get(name); r.onsuccess = () => resolve((r.result as T) ?? null); r.onerror = () => resolve(null); });
}
export async function saveKept(name: string, value: unknown) {
  const d = await db(); if (!d) return;
  await new Promise<void>(resolve => { const t = d.transaction(STORE, 'readwrite'); if (value == null) t.objectStore(STORE).delete(name); else t.objectStore(STORE).put(value, name); t.oncomplete = () => resolve(); t.onerror = () => resolve(); });
}
/** Asks for one of the folders (the browser's own folder window). */
export async function pickRoot(key: RootKey, current?: FileSystemDirectoryHandle) {
  const pick = (window as unknown as { showDirectoryPicker: (o: object) => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
  return pick({ id: 'mawatheeq-' + key, mode: 'readwrite', ...(current ? { startIn: current } : {}) });
}
/** Whether the app may use a folder now; `ask` asks the person (needs a click). */
export async function allowed(h: FileSystemDirectoryHandle, ask = false): Promise<boolean> {
  const x = h as WithPerm;
  if (!x.queryPermission) return true;
  if (await x.queryPermission({ mode: 'readwrite' }) === 'granted') return true;
  return ask && !!x.requestPermission && await x.requestPermission({ mode: 'readwrite' }) === 'granted';
}
async function* values(dir: FileSystemDirectoryHandle) {
  for await (const e of (dir as unknown as { values: () => AsyncIterable<FileSystemHandle> }).values()) yield e;
}
async function exists(dir: FileSystemDirectoryHandle, name: string) { try { return await (await dir.getFileHandle(name)).getFile(); } catch { return null; } }
/** `fn` over the items, at most `n` at once, the answers in the items' order. */
export async function inTurns<T, R>(items: T[], n: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { for (let i = next++; i < items.length; i = next++) out[i] = await fn(items[i]); }));
  return out;
}
export function browserStore(roots: Roots): Store {
  const at = async (root: RootKey, dir: string[], create = false) => {
    let d = roots[root]; if (!d) throw new Error('لم يُحدد مجلد «' + ROOTS[root].label + '».');
    for (const p of dir) d = await d.getDirectoryHandle(p, { create });
    return d;
  };
  return {
    kind: 'browser', keeps: true, writes: true, moves: true,
    async move(item, day) {
      if (item.root !== 'inbox') throw new Error('النقل من الوارد إلى المسح اليومي فقط.');
      if (!/\.pdf$/i.test(item.name)) throw new Error('تُنقل ملفات PDF فقط.');
      const r = await this.copy(item, 'daily', [day], item.name);
      // In its day (copied, or the same file there already): only then taken out of the inbox.
      await (await at('inbox', item.dir)).removeEntry(item.name);
      return { name: r.name, moved: true };
    },
    async write(root, dir, name, blob, replace) {
      const d = await at(root, dir, true);
      if (!replace && await exists(d, name)) return { name, written: false };
      const w = await (await d.getFileHandle(name, { create: true })).createWritable();
      await w.write(blob); await w.close();
      return { name, written: true };
    },
    label: root => roots[root]?.name || '',
    async list(root, dir) {
      const handles: FileSystemHandle[] = [];
      for await (const e of values(await at(root, dir))) handles.push(e);
      // Each file's size and date is a question to the network share: eight at a time, not one after another (more at once and Chrome refuses: «too many calls are being made on file resources») (a folder
      // of a thousand scans took seconds, and a whole tab minutes).
      const found = await inTurns(handles, 8, async e => {
        if (e.kind === 'directory') return { name: e.name, kind: 'dir', size: 0, modified: 0 } as Entry;
        const f = await (e as FileSystemFileHandle).getFile().catch(() => null);
        return f ? { name: e.name, kind: 'file', size: f.size, modified: f.lastModified } as Entry : null;
      });
      return found.filter((e): e is Entry => !!e);
    },
    async read(root, path) {
      const f = await (await (await at(root, path.slice(0, -1))).getFileHandle(path[path.length - 1])).getFile();
      // A copy in memory: a viewer given the file itself keeps reading it from the share, and the browser refuses
      // those reads (with an error in the page) once anything changes on the share.
      return new Blob([await f.arrayBuffer()], { type: f.type || typeOf(f.name) });
    },
    async copy(item, root, dir, name) {
      const src = await (await (await at(item.root, item.dir)).getFileHandle(item.name)).getFile();
      const to = await at(root, dir, true), e = ext(name), base = name.slice(0, -e.length);
      for (let i = 1; i < 1000; i++) {
        const n = i === 1 ? name : `${base} (${i})${e}`, there = await exists(to, n);
        if (there) { if (there.size === src.size) return { name: n, copied: false }; continue; }
        const target = await to.getFileHandle(n, { create: true }), w = await target.createWritable();
        await w.write(src); await w.close();
        if ((await target.getFile()).size !== src.size) throw new Error('لم تكتمل نسخة الملف.');
        return { name: n, copied: true };
      }
      throw new Error('يوجد ملفات كثيرة بالاسم نفسه في هذا المجلد.');
    },
    async note(root, name, text) {
      const w = await (await (await at(root, [])).getFileHandle(name, { create: true })).createWritable();
      await w.write(new Blob([text], { type: 'application/json' })); await w.close();
    },
    async rename(root, dir, from, to) {
      const d = await at(root, dir);
      if (from === to) return to;
      if (from.toLowerCase() !== to.toLowerCase() && await exists(d, to)) throw new Error('يوجد ملف بهذا الاسم في المجلد.');
      const h = await d.getFileHandle(from) as FileSystemFileHandle & { move?: (name: string) => Promise<void> };
      // Chrome refuses to rename in place on a network share («The request is not allowed by the user agent or the
      // platform», owner, 16 November 2026); then, as in a browser that cannot rename at all, a full copy under the new
      // name first, the old name taken away only once the copy is whole.
      if (h.move) try { await h.move(to); return to; } catch (e) { if (from.toLowerCase() === to.toLowerCase()) throw e; }
      const src = new Blob([await (await h.getFile()).arrayBuffer()], { type: 'application/octet-stream' });
      const t = await d.getFileHandle(to, { create: true }), w = await t.createWritable();
      await w.write(src); await w.close();
      if ((await t.getFile()).size !== src.size) { await d.removeEntry(to).catch(() => {}); throw new Error('لم تكتمل إعادة التسمية.'); }
      // The old name cannot go (the file open elsewhere): the new copy is taken back, so there are never two.
      try { await d.removeEntry(from); } catch (e) { await d.removeEntry(to).catch(() => {}); throw new Error('تعذر حذف الاسم القديم (قد يكون الملف مفتوحاً في برنامج آخر): ' + (e as Error).message); }
      return to;
    },
  };
}

// ---- «برنامج الملفات» on the office computer (any browser) -------------------------------------------------------
export type HelperStatus = { app: 'mawatheeq-files'; version: string; roots: Record<RootKey, { path: string; ok: boolean }>;
  /** Answering other branches (version 1.1 and later). */
  bridge?: { on: boolean; id: string; state: 'off' | 'starting' | 'on' | 'error' | 'revoked'; error: string; name: string } };
export const helperBase = () => given().__mawatheeqFilesHelper || 'http://127.0.0.1:47821';
/** Downloads of the helper, served with the app. */
/** The whole files program from one download (owner, 16 December 2026: «turn it into an app with a ui so I can download it
 *  from my webapp»): it fetches Node.js and the program, starts it with Windows and opens its own window. */
export const HELPER_SETUP = 'helper/mawatheeq-files-setup.cmd';
/** The version that download installs (kept equal to the program's own `VERSION` by verify-remote-files). */
export const HELPER_VERSION = '1.9.1';
/** What the download button says from another branch: where it is to be installed, and whether that computer's is older. */
export function helperAdvice(bridge: Pick<Bridge, 'name' | 'version'>) {
  const v = String(bridge.version || ''), where = `ثبّته على «${bridge.name}» نفسه، لا على هذا الجهاز.`;
  return !/^\d/.test(v) ? where : v === HELPER_VERSION ? `${where} الإصدار الذي عليه هو الأحدث (${v}).` : `${where} الإصدار الذي عليه ${v}، والأحدث ${HELPER_VERSION}.`;
}
export const HELPER_FILES = ['helper/mawatheeq-files.mjs', 'helper/start-mawatheeq-files.bat'];
/**
 * «برنامج الملفات» for good on the office PC that stays on (owner, 23 November 2026: «a permanent free solution …
 * relying on the app to be opened through chrome on another pc is a no no»): started with Windows, hidden, before anyone
 * signs in, and again whenever it stops; the other branches then reach the folders with no browser open there.
 */
export const HELPER_INSTALL_FILES = ['helper/mawatheeq-files.mjs', 'helper/setup-mawatheeq-files.mjs', 'helper/mawatheeq-files-window.html', 'helper/install-mawatheeq-files.bat', 'helper/configure-mawatheeq-files.bat', 'helper/uninstall-mawatheeq-files.bat'];
async function helperFetch(path: string, init?: RequestInit) {
  const r = await fetch(helperBase() + path, { ...init, headers: init?.body ? { 'Content-Type': 'application/json' } : undefined });
  if (!r.ok) { let m = ''; try { m = (await r.json()).error; } catch { /* No message. */ } throw new Error(m || 'تعذر الاتصال ببرنامج الملفات.'); }
  return r;
}
/** The helper's state when it runs on this computer; null otherwise (answers quickly either way). */
export async function helperStatus(): Promise<HelperStatus | null> {
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 1500);
    const r = await fetch(helperBase() + '/status', { signal: ctl.signal }).finally(() => clearTimeout(t));
    const s = await r.json();
    return s?.app === 'mawatheeq-files' ? s as HelperStatus : null;
  } catch { return null; }
}
/** Sets the helper's folders (full paths on that computer, e.g. Z:\الوارد or \\SERVER\Share\الوارد). */
export async function setHelperRoots(paths: Partial<Record<RootKey, string>>): Promise<HelperStatus> {
  return (await helperFetch('/roots', { method: 'PUT', body: JSON.stringify(paths) })).json();
}
/** Lets this computer's helper answer other branches with its own key (or stops it, with no key). */
export async function setHelperBridge(bridge: { url: string; apikey: string; key: string; id: string } | null): Promise<HelperStatus> {
  return (await helperFetch('/bridge', { method: 'PUT', body: JSON.stringify(bridge || { key: '' }) })).json();
}
export function helperStore(status: HelperStatus): Store {
  const q = (root: RootKey, path: string[]) => `root=${root}&path=${encodeURIComponent(path.join('/'))}`;
  return {
    kind: 'helper', keeps: true, writes: keepsFromAfar(status.version), moves: movesFromAfar(status.version),
    move: async (item, day) => (await helperFetch('/move', { method: 'POST', body: JSON.stringify({ path: [...item.dir, item.name].join('/'), to: day }) })).json(),
    write: async (root, dir, name, blob, replace) => (await helperFetch('/write', { method: 'POST', body: JSON.stringify({ root, path: dir.join('/'), name, replace, data: await toBase64(blob) }) })).json(),
    label: root => status.roots[root]?.path || '',
    list: async (root, dir) => (await helperFetch('/list?' + q(root, dir))).json(),
    read: async (root, path) => (await helperFetch('/read?' + q(root, path))).blob(),
    copy: async (item, root, dir, name) => (await helperFetch('/copy', { method: 'POST', body: JSON.stringify({ from: { root: item.root, path: [...item.dir, item.name].join('/') }, to: { root, path: dir.join('/') }, name }) })).json(),
    note: async (root, name, text) => { await helperFetch('/note', { method: 'POST', body: JSON.stringify({ root, name, text }) }); },
    rename: async (root, dir, from, to) => (await (await helperFetch('/rename', { method: 'POST', body: JSON.stringify({ root, path: dir.join('/'), from, to }) })).json()).name,
  };
}

// ---- an office computer in another branch, through the server --------------------------------------------------------
/** An office computer whose «برنامج الملفات» answers other branches (owner, 15 November 2026). */
export type Bridge = { id: string; name: string; online: boolean; lastSeen: string | null; version: string | null; roots: Partial<Record<RootKey, { label: string; ok: boolean }>> };
export type FilesCall = <T>(action: string, data?: Record<string, unknown>) => Promise<T>;
// Asking the office computer goes on at its pace when this page is in a hidden tab (lib/steady.ts).
const pause = (ms: number) => steadySleep(ms);
/** Told (on window) when another office computer answers in place of the one this page uses. */
export const REMOTE_SWITCH = 'mawatheeq:remote-switch';
/** Told (on window) when a newer listing of a folder arrived from the office computer than the one shown. */
export const REMOTE_FRESH = 'mawatheeq:remote-fresh';
/** When each office computer's folder was last asked for afresh behind a kept listing (this page). */
const lastAsked = new Map<string, number>();
/** The last listing of each of an office computer's folders, kept on this computer. */
export const remoteKept = (bridgeId: string, root: RootKey) => `remote:${bridgeId}:${root}`;
/** The folders whose whole listing is kept: each of the four, and Wafi's case folders. Null for any other. */
const keptAt = (bridgeId: string, root: RootKey, dir: string[]) => !dir.length ? remoteKept(bridgeId, root)
  : root === 'inbox' && dir.join('/') === WAFI_DIR.join('/') ? remoteKept(bridgeId, root) + ':wafi' : null;
type Tree = Entry & { children?: Tree[] };
async function listingText(blob: Blob, mime: string) {
  if (mime !== 'application/json+gzip') return blob.text();
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text();
}
function offlineError(b: Pick<Bridge, 'name' | 'lastSeen'>) {
  const t = b.lastSeen ? new Date(b.lastSeen) : null;
  return new Error(`جهاز المكتب «${b.name}» غير متصل الآن${t ? ` (آخر اتصال ${t.toISOString().slice(0, 10) === new Date().toISOString().slice(0, 10) ? 'اليوم' : t.toISOString().slice(0, 10)} ${t.toTimeString().slice(0, 5)})` : ''}. تأكد أنه يعمل ومواثيق مفتوح عليه، ثم أعد المحاولة.`);
}
/**
 * The folders of an office computer elsewhere: each question goes to the server, the office computer answers it there,
 * and the answer comes back in pieces and is then cleared; seeing and downloading only, nothing is written from afar.
 * A folder comes with its sub-folders' listings, so a whole tab is one question. Each folder's last listing is kept on this computer and shown at once, while a
 * newer one is asked for (owner, 16 November 2026: «let's work on enhancing the current experience»: the cases folder
 * took minutes each time); offline, only what was kept is shown, and a question to a computer that went away fails
 * within seconds, not after minutes.
 */
export function remoteStore(bridge: Bridge, call: FilesCall, wait = pause, opts: { offline?: boolean } = {}): Store {
  const listed = new Map<string, Entry[]>(), key = (root: RootKey, dir: string[]) => root + '\u0000' + dir.join('/');
  async function ask(kind: 'list' | 'read' | 'rename' | 'copy' | 'keep' | 'write' | 'move' | 'batch', root: RootKey, path: string[], depth = 0, to?: string, data?: string): Promise<{ blob: Blob; mime: string }> {
    // Shown as away: looked again before refusing, since it may have come back since the page opened.
    if (opts.offline) {
      const now = (await (async () => call<{ bridges: Bridge[] }>('bridges'))().catch(() => null))?.bridges.find(x => x.id === bridge.id);
      if (!now?.online) throw offlineError(now || bridge);
    }
    // The database is everyone's: files read from afar go a few at a time for the whole office, and one asked to wait
    // («MW429») is asked again a little later, by itself (owner, 25 November 2026: «it was stuck to everyone»).
    const start = Date.now(); let checked = start, id = '';
    for (let tries = 0; !id; tries++) {
      try { ({ id } = await call<{ id: string }>('ask', { bridgeId: bridge.id, kind, root, path: path.join('/'), depth, ...(to ? { to } : {}), ...(data ? { data } : {}) })); }
      catch (e) {
        if ((e as { code?: string }).code !== 'MW429' || Date.now() - start > 30 * 60000) throw e;
        await wait(Math.min(20000, 3000 + tries * 2000));
      }
    }
    // A big folder can take the office computer minutes over the network share: waited for while it is being answered.
    for (let gap = 300; ; gap = Math.min(1500, gap + 200)) {
      const r = await call<{ status: string; chunks: number | null; mime: string | null; error: string | null }>('poll', { id });
      if (r.status === 'failed') throw new Error(r.error || 'تعذر الوصول إلى جهاز المكتب.');
      if (r.status === 'done') {
        const parts: BlobPart[] = [];
        for (let n = 0; n < (r.chunks || 0); n++) {
          const { data } = await call<{ data: string | null }>('chunk', { id, n });
          if (data == null) throw new Error('لم يكتمل الملف. أعد المحاولة.');
          parts.push(Uint8Array.from(atob(data), c => c.charCodeAt(0)));
        }
        void call('finish', { id }).catch(() => {});
        return { blob: new Blob(parts, { type: r.mime || '' }), mime: r.mime || '' };
      }
      // Nobody took the question yet: is the office computer still there?
      if (r.status === 'waiting' && Date.now() - checked > 15000) {
        checked = Date.now();
        const all = (await call<{ bridges: Bridge[] }>('bridges').catch(() => null))?.bridges || [], now = all.find(x => x.id === bridge.id);
        if (now && !now.online) {
          // Another office computer answers now (the same one set up again on the new address): the page moves to it.
          if (all.some(x => x.online && x.id !== bridge.id)) {
            if (typeof window !== 'undefined') window.dispatchEvent(new Event(REMOTE_SWITCH));
            throw new Error('جهاز المكتب متصل من عنوان آخر؛ تنتقل الصفحة إليه الآن. أعد المحاولة بعد لحظة.');
          }
          throw offlineError(now);
        }
      }
      if (Date.now() - start > 16 * 60000) throw new Error('لم يُجب جهاز المكتب. تأكد أنه يعمل ومواثيق مفتوح عليه.');
      await wait(gap);
    }
  }
  const keep = (root: RootKey, dir: string[], entries: Tree[]) => {
    listed.set(key(root, dir), entries.map(({ children: _c, ...e }) => e));
    for (const e of entries) if (e.children) keep(root, [...dir, e.name], e.children);
  };
  async function fresh(root: RootKey, dir: string[]) {
    // The daily folder's days (and the first year/month/day folders) come with the first question.
    const { blob, mime } = await ask('list', root, dir, dir.length ? 1 : root === 'daily' ? 3 : 1);
    const text = await listingText(blob, mime), tree = JSON.parse(text) as Tree[];
    keep(root, dir, tree);
    const at = keptAt(bridge.id, root, dir);
    if (at) {
      const before = await loadKept<{ at: number; text: string }>(at);
      await saveKept(at, { at: Date.now(), text });
      return before?.text !== text;
    }
    return false;
  }
  // The listing shown, and the copy kept here, following what the office computer did.
  async function renamed(root: RootKey, dir: string[], from: string, name: string) {
    const k = key(root, dir), have = listed.get(k);
    if (have) listed.set(k, have.map(e => e.name === from ? { ...e, name } : e));
    const kept = await loadKept<{ at: number; text: string }>(remoteKept(bridge.id, root)).catch(() => null);
    if (kept) {
      const tree = JSON.parse(kept.text) as Tree[];
      let level: Tree[] | undefined = tree;
      for (const part of dir) level = level?.find(e => e.name === part)?.children;
      const hit = level?.find(e => e.name === from);
      if (hit) { hit.name = name; await saveKept(remoteKept(bridge.id, root), { at: kept.at, text: JSON.stringify(tree) }); }
    }
  }
  function added(root: RootKey, dir: string[], item: FileItem, name: string) {
    const k = key(root, dir), have = listed.get(k) || [];
    if (!have.some(e => e.name === name)) listed.set(k, [...have, { name, kind: 'file', size: item.size, modified: item.modified }]);
    // A case's folder made for it shows in the list of folders too.
    const top = root === 'cases' && dir.length === 1 ? listed.get(key('cases', [])) : undefined;
    if (top && !top.some(e => e.name === dir[0])) listed.set(key('cases', []), [...top, { name: dir[0], kind: 'dir', size: 0, modified: Date.now() }]);
  }
  function gone(item: FileItem) { const k = key(item.root, item.dir), have = listed.get(k); if (have) listed.set(k, have.filter(e => e.name !== item.name)); }
  return {
    kind: 'remote',
    label: root => bridge.roots[root]?.label || '',
    list: async (root, dir) => {
      const have = listed.get(key(root, dir)); if (have) return have;
      const at = keptAt(bridge.id, root, dir);
      if (at) {
        const kept = await loadKept<{ at: number; text: string }>(at).catch(() => null);
        if (kept) {
          keep(root, dir, JSON.parse(kept.text) as Tree[]);
          // A newer listing asked for behind it each time the page opens (owner, 24 November 2026: «it literally does
          // nothing other than refresh the ui but not the contents … people are smart enough to press f5»), not again
          // within a few seconds (the page taking in the newer one opens the folders again); the page told if it differs.
          const asked = at;
          if (!opts.offline && Date.now() - (lastAsked.get(asked) || 0) > 15000 && (lastAsked.set(asked, Date.now()), true)) void fresh(root, dir).then(changed => { if (changed && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(REMOTE_FRESH, { detail: root })); }).catch(() => {});
          return listed.get(key(root, dir)) || [];
        }
      }
      await fresh(root, dir);
      return listed.get(key(root, dir)) || [];
    },
    names: async (root, dir, fresh = false) => {
      const at = `${remoteKept(bridge.id, root)}:names:${dir.join('/')}`, deep = keptAt(bridge.id, root, dir);
      const again = async () => {
        const { blob, mime } = await ask('list', root, dir, 0), text = await listingText(blob, mime);
        await saveKept(at, { at: Date.now(), text }).catch(() => {});
        return text;
      };
      const have = fresh ? null : await loadKept<{ text: string }>(at).catch(() => null) || (deep ? await loadKept<{ text: string }>(deep).catch(() => null) : null);
      if (!have) return { entries: JSON.parse(await again()) as Entry[], newer: Promise.resolve(null) };
      return { entries: (JSON.parse(have.text) as Tree[]).map(({ children: _c, ...e }) => e), newer: opts.offline ? Promise.resolve(null) : again().then(t => t === have.text ? null : JSON.parse(t) as Entry[]).catch(() => null) };
    },
    now: async (root, dir) => {
      const { blob, mime } = await ask('list', root, dir, 0), entries = JSON.parse(await listingText(blob, mime)) as Entry[];
      listed.set(key(root, dir), entries);
      return entries;
    },
    read: async (root, path) => (await ask('read', root, path)).blob,
    // Renamed by the office computer itself (the day's scans and the case folders only); the listing shown and the copy
    // kept here follow.
    rename: async (root, dir, from, to) => {
      const { name } = JSON.parse(await (await ask('rename', root, [...dir, from], 0, to)).blob.text()) as { name: string };
      await renamed(root, dir, from, name);
      return name;
    },
    keeps: keepsFromAfar(bridge.version), writes: keepsFromAfar(bridge.version), moves: movesFromAfar(bridge.version),
    // A scan of the inbox moved into its day, by the office computer.
    move: async (item, day) => {
      if (item.root !== 'inbox') throw new Error('النقل من الوارد إلى المسح اليومي فقط.');
      if (!movesFromAfar(bridge.version)) throw new Error('حدّث برنامج الملفات على جهاز المكتب (الإصدار 1.6 أو أحدث) لنقل الملفات من هنا.');
      const r = JSON.parse(await (await ask('move', 'inbox', [...item.dir, item.name], 0, day)).blob.text()) as { name: string; moved: boolean };
      const k = key('inbox', item.dir), have = listed.get(k);
      if (have) listed.set(k, have.filter(e => e.name !== item.name));
      return r;
    },
    // Many at once, done by the office computer in one question (owner, 14 December 2026).
    ...(batchesFromAfar(bridge.version) ? { batch: async (ops: BatchOp[]) => {
      if (!ops.length) return [];
      if (ops.length > BATCH_SIZE) throw new Error('القائمة كبيرة جداً.');
      const wire = ops.map(op => op.kind === 'move' ? { kind: 'move', root: 'inbox', path: [...op.item.dir, op.item.name].join('/'), to: op.day }
        : op.kind === 'copy' ? { kind: 'copy', root: 'daily', path: [...op.item.dir, op.item.name].join('/'), to: safeName(op.folder) }
        : op.kind === 'keep' ? { kind: 'keep', root: 'daily', path: [...op.item.dir, op.item.name].join('/'), to: op.name }
        : { kind: 'rename', root: op.root, path: [...op.dir, op.from].join('/'), to: op.to });
      const data = await toBase64(new Blob([JSON.stringify(wire)]));
      const got = JSON.parse(await (await ask('batch', 'daily', [], 0, undefined, data)).blob.text()) as BatchResult[];
      if (!Array.isArray(got) || got.length !== ops.length) throw new Error('لم يكتمل رد جهاز المكتب.');
      for (const [i, r] of got.entries()) {
        const op = ops[i];
        if (!r.ok || !r.name) continue;
        if (op.kind === 'move') gone(op.item);
        else if (op.kind === 'copy') added('cases', [safeName(op.folder)], op.item, r.name);
        else if (op.kind === 'keep') added('daily', [...op.item.dir, KEPT_DIR], op.item, r.name);
        else await renamed(op.root, op.dir, op.from, r.name);
      }
      return got;
    } } : {}),
    // A paper into a folder of the payment orders, written by the office computer.
    write: async (root, dir, name, blob, replace) => {
      if (root !== 'orders' || !dir.length) throw new Error('حفظ الأوراق عن بُعد في مجلدات أوامر الأداء فقط.');
      if (!keepsFromAfar(bridge.version)) throw new Error('حدّث برنامج الملفات على جهاز المكتب (الإصدار 1.5 أو أحدث) لحفظ الأوراق من هنا.');
      const r = JSON.parse(await (await ask('write', 'orders', [...dir, name], 0, replace ? 'replace' : 'skip', await toBase64(blob))).blob.text()) as { name: string; written: boolean };
      const k = key('orders', dir), have = listed.get(k);
      if (have && !have.some(e => e.name === r.name)) listed.set(k, [...have, { name: r.name, kind: 'file', size: blob.size, modified: Date.now() }]);
      return r;
    },
    // From afar, only a named scan of the day into its case's folder (under the same name), or a scan of the day kept
    // under Mawatheeq's name in that day's «مواثيق» folder, done by the office computer.
    copy: async (item, root, dir, name) => {
      if (item.root === 'daily' && root === 'daily' && dir.length === item.dir.length + 1 && dir.at(-1) === KEPT_DIR && item.dir.every((p, i) => p === dir[i])) {
        if (!keepsFromAfar(bridge.version)) throw new Error('حدّث برنامج الملفات على جهاز المكتب (الإصدار 1.5 أو أحدث) لحفظ الأسماء من هنا.');
        const r = JSON.parse(await (await ask('keep', 'daily', [...item.dir, item.name], 0, name)).blob.text()) as { name: string; copied: boolean };
        const k = key('daily', dir), have = listed.get(k) || [];
        if (!have.some(e => e.name === r.name)) listed.set(k, [...have, { name: r.name, kind: 'file', size: item.size, modified: item.modified }]);
        return r;
      }
      if (item.root !== 'daily' || root !== 'cases' || dir.length !== 1 || name !== item.name) throw new Error('الترتيب والنسخ من جهاز المكتب نفسه فقط.');
      const r = JSON.parse(await (await ask('copy', 'daily', [...item.dir, item.name], 0, dir[0])).blob.text()) as { name: string; copied: boolean };
      // The listing shown follows: the file in its folder, and the folder itself when it is new.
      const k = key('cases', dir), have = listed.get(k) || [], top = listed.get(key('cases', []));
      if (!have.some(e => e.name === r.name)) listed.set(k, [...have, { name: r.name, kind: 'file', size: item.size, modified: item.modified }]);
      if (top && !top.some(e => e.name === dir[0])) listed.set(key('cases', []), [...top, { name: dir[0], kind: 'dir', size: 0, modified: Date.now() }]);
      return r;
    },
    note: async () => { throw new Error('الترتيب والنسخ من جهاز المكتب نفسه فقط.'); },
  };
}

/**
 * The office's folders from this computer, whichever way reaches them now without asking anything: the files program,
 * this browser's own folders (already allowed), or an office computer answering other branches. Null when none does.
 */
export async function reachFiles(call: FilesCall, need: RootKey): Promise<Store | null> {
  const status = await helperStatus();
  if (status?.roots[need]?.ok) return helperStore(status);
  if (canPick()) {
    const roots = await loadRoots().catch(() => ({} as Roots));
    if (roots[need] && await allowed(roots[need]!).catch(() => false)) return browserStore(roots);
  }
  const r = await call<{ bridges: Bridge[] }>('bridges').catch(() => null), on = r?.bridges.find(b => b.online && b.roots[need]?.ok);
  return on ? remoteStore(on, call) : null;
}

// ---- reading -----------------------------------------------------------------------------------------------------
const DOC = /\.(pdf|jpe?g|png|tiff?|docx?|xlsx?)$/i;
const ext = (name: string) => (name.match(/\.[a-z0-9]{2,5}$/i)?.[0] || '.pdf').toLowerCase();
const typeOf = (name: string) => ({ '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' } as Record<string, string>)[ext(name)] || '';
/** The documents directly in a folder (not its sub-folders), newest first. */
export async function filesIn(store: Store, root: RootKey, dir: string[] = []): Promise<FileItem[]> {
  return papersOf(await store.list(root, dir), root, dir);
}
/** The documents among a folder's entries, newest first. */
export const papersOf = (entries: Entry[], root: RootKey, dir: string[]): FileItem[] => entries.filter(e => e.kind === 'file' && DOC.test(e.name) && !e.name.startsWith('.') && !e.name.startsWith('~$'))
  .map(e => ({ name: e.name, size: e.size, modified: e.modified, root, dir })).sort((a, b) => b.modified - a.modified);
export async function foldersIn(store: Store, root: RootKey, dir: string[] = []) {
  return (await store.list(root, dir)).filter(e => e.kind === 'dir' && !e.name.startsWith('.')).map(e => e.name);
}
export type Folder = { name: string; count: number; latest: number; files?: FileItem[] };
/** Each sub-folder of a root with how many documents it holds and when the newest came; `keep` keeps the files read. */
export async function folderSummaries(store: Store, root: RootKey, onProgress?: (done: number, total: number, folder?: Folder) => void, keep = false): Promise<Folder[]> {
  const subs = await foldersIn(store, root), out: Folder[] = [];
  let done = 0;
  // A few at a time: a network share answers slowly, one folder after another took long with thousands of cases.
  const queue = [...subs];
  const worker = async () => { for (let d = queue.shift(); d; d = queue.shift()) {
    const files = await filesIn(store, root, [d]).catch(() => [] as FileItem[]);
    const folder: Folder = { name: d, count: files.length, latest: files[0]?.modified || 0, ...(keep ? { files } : {}) };
    out.push(folder); onProgress?.(++done, subs.length, folder);
  } };
  await Promise.all(Array.from({ length: 4 }, worker));
  return out;
}
/** The daily scanning folder: how many documents each day holds. A day is the office's own folder «15-11-2026»; the
 * year/month/day folders the app made at first (2026/11/15) are read too. */
export async function dailyCounts(store: Store): Promise<Map<string, { count: number; dir: string[] }>> {
  const out = new Map<string, { count: number; dir: string[] }>(), tops = await foldersIn(store, 'daily');
  const count = async (dir: string[]) => (await store.list('daily', dir)).filter(e => e.kind === 'file' && DOC.test(e.name)).length;
  const key = (y: string, m: string, d: string) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  for (const top of tops) {
    const day = top.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (day) out.set(key(day[3], day[2], day[1]), { count: await count([top]), dir: [top] });
  }
  // The first year/month/day folders, for a day that has no folder of the office's own.
  for (const y of tops) { if (!/^\d{4}$/.test(y)) continue;
    for (const m of await foldersIn(store, 'daily', [y])) { if (!/^\d{1,2}$/.test(m)) continue;
      for (const d of await foldersIn(store, 'daily', [y, m])) if (/^\d{1,2}$/.test(d) && !out.has(key(y, m, d))) out.set(key(y, m, d), { count: await count([y, m, d]), dir: [y, m, d] });
    }
  }
  return out;
}

// ---- filing (copies) ---------------------------------------------------------------------------------------------
/** A name Windows accepts for a file or folder: no path characters, no trailing dots or spaces. */
export const safeName = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 150);
/** The file name in a case folder: the document's name, then the case code (owner: «namings which end with the code»). */
export const caseFileName = (title: string, code: string, original: string) => `${safeName(title)} ${safeName(code)}${ext(original)}`;
/** The day folder of a date, named as the office names its own: «15-11-2026», day-month-year, no leading zeros
 * (owner, 15 November 2026: the daily scan folder already holds «1-11-2026» … «14-11-2026»). */
// The day in Kuwait, where the scans are made: a scan at half past midnight there is still the evening before in Egypt.
const kuwaitDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuwait', year: 'numeric', month: 'numeric', day: 'numeric' });
export function dayParts(t: number) { const [y, m, d] = kuwaitDate.format(new Date(t)).split('-').map(Number); return [`${d}-${m}-${y}`]; }
export const fileToDaily = (store: Store, item: FileItem) => store.copy(item, 'daily', dayParts(item.modified), item.name);
/** A file put in its case's folder, named with the code chosen (Al Jasim or Wafi); the folder is the case's own (`folder`). */
export const fileToCase = (store: Store, item: FileItem, code: string, title: string, folder = code) => store.copy(item, 'cases', [safeName(folder)], caseFileName(title, code, item.name));
/**
 * A scan of the day renamed (owner, 16 November 2026), the inbox's note following it, so the day's copy is still known as
 * that scan's and can be filed into its case afterwards.
 */
export async function renameDaily(store: Store, dir: string[], from: string, to: string) {
  const got = await store.rename!('daily', dir, from, to);
  if (got !== from) {
    const placed = await loadPlaced(store), was = [...dir, from].join('/'), now = [...dir, got].join('/');
    let changed = false;
    for (const v of Object.values(placed)) for (const p of v.to) if (p.where === 'daily' && p.path === was) { p.path = now; changed = true; }
    if (changed) await store.note('inbox', PLACED_NOTE, JSON.stringify(placed)).catch(() => {});
  }
  return got;
}
/**
 * A named scan of the day put in its case's folder too, under the same name (owner, 16 November 2026: «does pressing
 * save put a copy in the case file?»); the folder is made when it is not there yet. The inbox's note then tells that the
 * scan it came from is in that case. Never copied twice.
 */
/**
 * Mawatheeq's names beside the office's own (owner, 24 November 2026: «we use our codes but people still use their own …
 * the app makes a subfolder with our code and still pushes the codes to the case files»): while the office still names
 * its scans by hand in Windows with the codes of its current system, the app never renames a scan of the day. It keeps a
 * copy under Mawatheeq's name in that day's «مواثيق» folder (and in the case's folder), so the person naming them in
 * Windows finds the day's scans exactly as he left them.
 */
export const KEPT_DIR = 'مواثيق';
export const keepScan = (store: Store, item: FileItem, name: string) => store.copy(item, 'daily', [...item.dir, KEPT_DIR], name);
/** The copy kept of a scan: the same size (and, when two scans of the day are the same size, the same time). */
export function keptCopy(item: FileItem, kept: FileItem[], day: FileItem[]): FileItem | undefined {
  const same = kept.filter(k => k.size === item.size);
  if (!same.length) return undefined;
  if (day.filter(f => f.size === item.size).length === 1) return same[0];
  return same.find(k => Math.abs(k.modified - item.modified) < 3000);
}
/** A files program from 1.5 (or the office computer's browser) keeps scans from afar. */
export const keepsFromAfar = (version: string | null | undefined) => {
  if (/^browser/.test(String(version || ''))) return true;
  const [a, b] = String(version || '').split('.').map(Number);
  return a > 1 || (a === 1 && b >= 5);
};
export async function dailyToCase(store: Store, item: FileItem, code: string) {
  const dir = [safeName(code)], r = await store.copy(item, 'cases', dir, item.name);
  const placed = await loadPlaced(store), path = [...item.dir, item.name].join('/');
  // A copy kept under Mawatheeq's name («مواثيق» of its day) stands for the day's scan of the same size beside it.
  const day = item.dir.at(-1) === KEPT_DIR ? item.dir.slice(0, -1).join('/') + '/' : '';
  const size = day ? (await store.list('daily', item.dir).catch(() => [])).find(e => e.name === item.name)?.size ?? item.size : 0;
  const from = Object.entries(placed).find(([, v]) => v.to.some(p => p.where === 'daily' && (day ? v.size === size && p.path.startsWith(day) && !p.path.slice(day.length).includes('/') : p.path === path)));
  if (from) await notePlaced(store, [{ item: { name: from[0], size: from[1].size, modified: 0, root: 'inbox', dir: [] }, where: 'cases', dir, name: r.name }]).catch(() => {});
  return r;
}
export const fileToOrders = (store: Store, item: FileItem, company: string) => store.copy(item, 'orders', [safeName(company)], item.name);
export const readFile = (store: Store, item: FileItem) => store.read(item.root, [...item.dir, item.name]);
/**
 * Payment-order PDFs by their automatic number (owner, 15 November 2026: «quick access to files for easier rescan»): a
 * PDF whose name holds the nine-digit number, in the orders folder or its folders two levels down; the newest if twice.
 */
export async function findOrderPdfs(store: Store, autos: string[]): Promise<Map<string, FileItem>> {
  const want = new Set(autos), out = new Map<string, FileItem>();
  const look = async (dir: string[], depth: number) => {
    for (const f of await filesIn(store, 'orders', dir)) {
      if (!/\.pdf$/i.test(f.name)) continue;
      for (const a of f.name.match(/(?<!\d)\d{9}(?!\d)/g) || []) if (want.has(a) && (out.get(a)?.modified ?? -1) < f.modified) out.set(a, f);
    }
    if (depth > 0 && out.size < want.size) for (const d of await foldersIn(store, 'orders', dir)) await look([...dir, d], depth - 1);
  };
  await look([], 2);
  return out;
}
/** A document being shown in the page's own viewer (components/departments/file-room.tsx FileViewer). */
export const VIEW_FILE = 'mawatheeq-view-file';
export type Viewing = { name: string; blob?: Blob };
/**
 * Opens a document in the page's own viewer (owner, 16 November 2026: «Failed to load PDF document» in a new tab): the
 * viewer opens at the click and shows the document when it has arrived. What a browser cannot show (Word, Excel) is
 * downloaded instead, to open in its program.
 */
export async function openFile(store: Store, item: FileItem) {
  if (!/\.(pdf|png|jpe?g|gif|webp)$/i.test(item.name)) return saveFile(store, item);
  const tell = (v: Viewing | null) => window.dispatchEvent(new CustomEvent<Viewing | null>(VIEW_FILE, { detail: v }));
  tell({ name: item.name });
  try { const b = await readWhole(store, item); tell({ name: item.name, blob: new Blob([b], { type: typeOf(item.name) || b.type }) }); }
  catch (e) { tell(null); throw e; }
}
/**
 * A document read whole: as large as the folder says, and a PDF that starts as one. While a tab is still reading
 * thousands of folders, the share can hand over a file cut short (owner, 16 November 2026: «Failed to load PDF document»
 * on the cases side): it is read again, up to three times, and a clear reason is given if it never arrives whole.
 */
export async function readWhole(store: Store, item: FileItem): Promise<Blob> {
  let why = '';
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise(r => setTimeout(r, 600 * i));
    const b = await readFile(store, item);
    const head = /\.pdf$/i.test(item.name) ? new TextDecoder().decode(await b.slice(0, 1024).arrayBuffer()) : '%PDF';
    if (item.size && b.size !== item.size) { why = `وصل ${b.size} بايت من ${item.size}`; continue; }
    if (!head.includes('%PDF')) { why = 'محتواه ليس ملف PDF'; continue; }
    return b;
  }
  throw new Error(`لم يُقرأ الملف كاملاً (${why}). أعد المحاولة بعد انتهاء قراءة المجلدات، أو نزّله.`);
}
/** Whether this account may save the office's files to its device (lib/view-map.ts, DOWNLOADS). */
export const canDownload = () => mayDownload(cachedAccess());
export function requireDownload() { if (!canDownload()) throw new Error('تنزيل ملفات المكتب غير متاح لحسابك.'); }
/** Saves a document to this computer's downloads. */
export async function saveFile(store: Store, item: FileItem) {
  requireDownload();
  const url = URL.createObjectURL(await readFile(store, item)), a = document.createElement('a');
  a.href = url; a.download = item.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
/**
 * A file's name with the case code moved to its end (owner, 15 November 2026: «can you make it so that I can rename
 * files»): «نوته جلسه 18 12 2024 كود 1650.pdf» → «نوته جلسه 18 12 2024 1650.pdf». The kind of file is kept.
 */
export function suggestName(name: string, code: string) {
  const e = name.match(/\.[a-z0-9]{2,5}$/i)?.[0] || '', stem = name.slice(0, name.length - e.length);
  const esc = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rest = stem.replace(new RegExp(`(?:كود\\s*)?(?<!\\d)${esc}(?!\\d)`, 'g'), ' ').replace(/\s*\.\s*/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[-_ ]+|[-_ ]+$/g, '');
  return safeName(rest ? `${rest} ${code}` : code) + e;
}
/** A name typed for a file: what Windows accepts, and the file's own kind (.pdf) kept whatever was typed. */
export function typedName(original: string, typed: string) {
  const e = original.match(/\.[a-z0-9]{2,5}$/i)?.[0] || '';
  const base = safeName(typed.trim().replace(new RegExp(e.replace('.', '\\.') + '$', 'i'), ''));
  return base ? base + e : '';
}
/**
 * Whether a file name ends with a case code (what the cases folder expects). A short tag after the code is the office's
 * own habit and still counts (owner, 15 November 2026: «كود 1654 م»): up to three letters, never a digit, so «16540»
 * is not the code 1654.
 */
export function endsWithCode(name: string, code: string, also: string[] = []): boolean {
  // The same case's other code (its Wafi code «و658» in its Al Jasim folder) counts as its code too.
  if (also.some(a => a && a !== code && endsWithCode(name, a))) return true;
  // The office's own way («ت حكم أول درجة كود 845» for the insurance case ت-845): its code read from the name.
  const office = splitOfficeName(name);
  if (office && code && office.code === code.trim()) return true;
  const stem = name.replace(/(\s*\(\d+\))?\.[a-z0-9]{2,5}$/i, '').trim(), at = stem.lastIndexOf(code);
  // Not the end of a longer number, nor of a Wafi code («و658» is never Al Jasim 658).
  if (!code || at < 0 || /\d/.test(stem[at - 1] || '') || (/^\d/.test(code) && stem[at - 1] === WAFI_LETTER)) return false;
  const rest = stem.slice(at + code.length).replace(/[\s._-]+/g, '');
  // «658 و» is a Wafi number written the wrong way round, not Al Jasim 658 with a tag.
  return rest === '' || (rest.length <= 3 && !/\d/.test(rest) && rest !== WAFI_LETTER);
}

// ---- where each scan went ------------------------------------------------------------------------------------------
// The originals stay in the inbox, so a hidden note there remembers each scan's copies (by name and size):
// {"scan-0001.pdf": {"size": 1234, "to": [{"where": "daily", "path": "2026/11/12/scan-0001.pdf", "at": 1731400000000}]}}
export const PLACED_NOTE = '.mawatheeq-placed.json';
export type Placement = { where: Exclude<RootKey, 'inbox'>; path: string; at: number };
export type Placed = Record<string, { size: number; to: Placement[] }>;
export async function loadPlaced(store: Store): Promise<Placed> {
  try { const p = JSON.parse(await (await store.read('inbox', [PLACED_NOTE])).text()); return p && typeof p === 'object' && !Array.isArray(p) ? p : {}; }
  catch { return {}; }
}
/** The places a scan was copied to (only while it is the same scan: same name and size). */
export const placesOf = (placed: Placed, f: FileItem) => placed[f.name]?.size === f.size ? placed[f.name].to : [];
/** Adds copies to the note (read fresh first, so two computers filing at once both stay in it). */
export async function notePlaced(store: Store, adds: { item: FileItem; where: Placement['where']; dir: string[]; name: string }[]): Promise<Placed> {
  const placed = await loadPlaced(store), at = Date.now();
  for (const a of adds) {
    const cur = placed[a.item.name]?.size === a.item.size ? placed[a.item.name] : { size: a.item.size, to: [] };
    const path = [...a.dir, a.name].join('/');
    if (!cur.to.some(p => p.where === a.where && p.path === path)) cur.to.push({ where: a.where, path, at });
    placed[a.item.name] = cur;
  }
  await store.note('inbox', PLACED_NOTE, JSON.stringify(placed));
  return placed;
}
/** Copies every scan not yet in «المسح اليومي» into its day (owner: «auto place»); returns how many were copied. */
export async function autoDaily(store: Store, files: FileItem[], placed: Placed): Promise<{ copied: number; placed: Placed }> {
  // Placed in its day's folder as named now: a copy only in the year/month/day folders made at first gets one there too.
  const todo = files.filter(f => !placesOf(placed, f).some(p => p.where === 'daily' && p.path.startsWith(dayParts(f.modified)[0] + '/')));
  if (!todo.length) return { copied: 0, placed };
  const adds: Parameters<typeof notePlaced>[1] = []; let copied = 0;
  for (const f of todo) {
    const r = await fileToDaily(store, f);
    if (r.copied) copied++;
    adds.push({ item: f, where: 'daily', dir: dayParts(f.modified), name: r.name });
  }
  return { copied, placed: await notePlaced(store, adds) };
}

/**
 * The folders of «ملفات القضايا» that belong to a case (owner, 7 December 2026: «connect each case to its correct file in
 * the pc share»): the folder named by its code first, then any folder whose name carries the code, the automatic number
 * or the case number as a whole word («2344 عبدالرحمن», «ملف 2344»), never a longer number that only contains it.
 */
export function caseFolderMatches(folders: string[], c: { code?: string; autoNumber?: string; caseNumber?: string }) {
  const word = (s: string) => s.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).trim();
  const code = word(String(c.code || '')), auto = word(String(c.autoNumber || '')), num = word(String(c.caseNumber || ''));
  const has = (name: string, key: string) => !!key && new RegExp(`(^|[^0-9/])${key.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}($|[^0-9/])`).test(word(name));
  const rank = (name: string) => word(name) === code && code ? 0 : has(name, code) ? 1 : has(name, auto) ? 2 : has(name, num) ? 3 : 9;
  return folders.map(name => ({ name, rank: rank(name) })).filter(x => x.rank < 9).sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'ar')).map(x => x.name);
}
