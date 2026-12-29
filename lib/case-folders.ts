// A case's papers from both of the office's case folders in one list (owner, 23 December 2026: «no matter what code I
// open in the app, I need it to show the cumulative files of both in one window»): Al Jasim's («ملفات القضايا», a folder per
// Al Jasim code) and Wafi's («أكواد متداول الوافي» inside the scanner's share: a folder per Wafi code, and thousands of
// papers lying loose beside the folders with the code in their names). Read only: nothing is moved or renamed for it.
import { WAFI_LETTER, code2Parts } from './domain.ts';
import { WAFI_DIR, caseFolderMatches, filesIn, papersOf, remoteStore, type Bridge, type Entry, type FileItem, type FilesCall, type Folder, type Store } from './file-room.ts';

export type Home = 'jasim' | 'wafi';
export const PLACE: Record<Home, string> = { jasim: 'الجاسم', wafi: 'وافي' };
/** Which of the two folders a paper came from. */
export const placeOf = (f: Pick<FileItem, 'root'>): Home => f.root === 'inbox' ? 'wafi' : 'jasim';
/** A case's Wafi number without its letter («1080»), as the Wafi folder names it; empty when «ترقيم 2» is not a Wafi code. */
export function wafiNumber(c: { code2?: unknown; code2Letter?: unknown }) {
  const { letter, num } = code2Parts({ ...c, code2: plain(String(c.code2 ?? '')) }), n = plain(num);
  return /^\d{1,5}$/.test(n) && (!letter || letter === WAFI_LETTER) ? n : '';
}
const plain = (s: string) => s.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).trim();

export type Codes = { jasim: string[]; wafi: string[] };
/**
 * The case codes written in a name, and whose they are. «وافي» and «جاسم» beside a number say so, in either order
 * («1287 وافي 4892 جاسم», «وافى 1080 - 4691 جاسم», «2427 وافي جاسم 5584»), and «4834 الوافي 1335» is Al Jasim 4834, Wafi 1335;
 * «و658» is always Wafi. A number with neither belongs to the folder it lies in (`home`): the two systems repeat each
 * other's numbers, so it is never tried as the other's. Only the first such number is a code. Dates and automated
 * numbers are not codes.
 */
export function codesIn(name: string, home: Home, folder = false): Codes {
  const out: Codes = { jasim: [], wafi: [] }, other: Record<Home, Home> = { jasim: 'wafi', wafi: 'jasim' };
  const stem = plain(folder ? name : name.replace(/\.[a-z0-9]{2,5}$/i, '')).replace(/\s*\(\d{1,2}\)$/, '')
    .replace(/(?<!\d)\d{1,4}([-/])\d{1,2}\1\d{1,4}(?!\d)/g, ' ؛ ');
  const at = stem.lastIndexOf('كود'), marked = at >= 0 || folder, text = at >= 0 ? stem.slice(at + 3) : stem;
  type Tok = { n?: string; home?: Home; of?: Home };
  const runs: Tok[][] = [[]];
  for (const m of text.matchAll(/و(\d{1,5})(?!\d)|(\d+)|((?:ال)?واف[يى])(?![\u0621-\u064a])|((?:ال)?جاسم)(?![\u0621-\u064a])|[^\s\d()[\]\-–_:،,.]+/g)) {
    if (m[1]) runs.at(-1)!.push({ n: m[1], of: 'wafi' });
    else if (m[2] && m[2].length <= 5) runs.at(-1)!.push({ n: m[2] });
    else if (m[3] || m[4]) runs.at(-1)!.push({ home: m[3] ? 'wafi' : 'jasim' });
    else runs.push([]);
  }
  const add = (h: Home, n: string) => { const v = String(Number(n)); if (!out[h].includes(v)) out[h].push(v); };
  let bare = '';
  for (const r of runs) for (let i = 0; i < r.length;) {
    const [a, b, c, d] = r.slice(i, i + 4);
    if (a.of) { add(a.of, a.n!); i++; }
    else if (a.n && b?.home && c?.n && !c.of && !d?.home) { add(other[b.home], a.n); add(b.home, c.n); i += 3; }
    else if (a.n && b?.home) { add(b.home, a.n); i += 2; }
    else if (a.home && b?.n && !b.of) { add(a.home, b.n); i += 2; }
    // Without «كود», a loose paper's number is a code only at the very end of its name.
    else { if (a.n && !bare && (marked || text.trimEnd().endsWith(a.n) && r === runs.at(-1) && i === r.length - 1)) bare = a.n; i++; }
  }
  if (bare && !out[home].length) add(home, bare);
  return out;
}

/** A case as its folders know it. */
export type CaseKeys = { code?: string; wafi?: string; autoNumber?: string; caseNumber?: string };
/** Whether the codes read from a name are the case's: its own code of either system. */
export function carries(codes: Codes, k: CaseKeys) {
  const code = plain(String(k.code || '')), wafi = plain(String(k.wafi || ''));
  return !!wafi && codes.wafi.includes(wafi) || !!code && codes.jasim.includes(code);
}

type Top = { at: number; list: Promise<{ entries: Entry[]; newer: Promise<Entry[] | null> }> };
const tops = new Map<Home, Top>();
/** What lies in one of the two folders (its folders and loose papers), read once a visit. */
function top(store: Store, home: Home, fresh: boolean) {
  const have = tops.get(home);
  if (!fresh && have && Date.now() - have.at < 10 * 60_000) return have.list;
  const root = home === 'jasim' ? 'cases' : 'inbox', dir = home === 'jasim' ? [] : WAFI_DIR;
  const list: Top['list'] = store.names ? store.names(root, dir, fresh) : store.list(root, dir).then(entries => ({ entries, newer: Promise.resolve(null) }));
  const t: Top = { at: Date.now(), list };
  tops.set(home, t);
  list.then(l => l.newer).then(entries => { if (entries && tops.get(home) === t) t.list = Promise.resolve({ entries, newer: Promise.resolve(null) }); })
    .catch(() => { if (tops.get(home) === t) tops.delete(home); });
  return list;
}
export type CasePart = { folders: string[]; files: FileItem[] };
/**
 * The case's papers in one of the two folders: its folders there, and the loose papers carrying its code.
 * From afar only what is needed is asked for (owner, 23 December 2026: «it takes that long?»; listing the whole Wafi
 * folder took 42 seconds, one case's folder a third of a second): the folder named by the case's code at once, told by
 * `onPart` while the names around it are still on their way; `onPart` again if those names have changed since last kept.
 */
export async function casePart(store: Store, home: Home, k: CaseKeys, fresh = false, onPart?: (p: CasePart) => void): Promise<CasePart> {
  const root = home === 'jasim' ? 'cases' as const : 'inbox' as const, base = home === 'jasim' ? [] : WAFI_DIR;
  const read = new Map<string, Promise<FileItem[]>>();
  const inFolder = (f: string) => {
    let p = read.get(f);
    if (!p) read.set(f, p = store.now ? store.now(root, [...base, f]).then(e => papersOf(e, root, [...base, f])) : filesIn(store, root, [...base, f]));
    return p;
  };
  const guess = plain(String((home === 'jasim' ? k.code : k.wafi) || ''));
  const gather = async (entries: Entry[]): Promise<CasePart> => {
    const names = entries.filter(e => e.kind === 'dir' && !e.name.startsWith('.')).map(e => e.name);
    // Al Jasim's folder as before (its code first, then a folder carrying its code or numbers), and any folder of either
    // place that carries the case's code.
    const own = home === 'jasim' ? caseFolderMatches(names, k).slice(0, 4) : [];
    const folders = [...own, ...names.filter(n => !own.includes(n) && carries(codesIn(n, home, true), k))];
    // The names are read once a visit: a folder made since for the case's first paper is asked for by its code.
    if (!folders.length && guess && (await inFolder(guess).catch(() => [] as FileItem[])).length) folders.push(guess);
    const loose = papersOf(entries, root, base).filter(e => carries(codesIn(e.name, home), k));
    return { folders, files: [...loose, ...(await Promise.all(folders.map(f => inFolder(f).catch(() => [] as FileItem[])))).flat()] };
  };
  let whole = false;
  if (onPart && store.now && guess) void inFolder(guess).then(files => { if (!whole) onPart({ folders: [guess], files }); }).catch(() => { /* No folder of exactly that name. */ });
  const { entries, newer } = await top(store, home, fresh), part = await gather(entries);
  whole = true;
  if (onPart) void newer.then(async later => { if (later) onPart(await gather(later)); }).catch(() => {});
  return part;
}

/**
 * The keys a name is found by on the server (`case_paper_names`): «j:» Al Jasim, «t:» an insurance number («ت-120», never the
 * ordinary case's 120), «w:» Wafi, «n:» an automated number in a folder's name.
 */
export function nameKeys(name: string, home: Home, folder: boolean) {
  const t = plain(name).match(/^ت\s*-?\s*(\d{1,9})(?!\d)/);
  if (folder && home === 'jasim' && t) return ['t:' + Number(t[1])];
  const c = codesIn(name, home, folder);
  return [...c.jasim.map(n => 'j:' + n), ...c.wafi.map(n => 'w:' + n), ...(folder ? (plain(name).match(/\d+/g) || []).filter(n => n.length >= 6 && n.length <= 12).map(n => 'n:' + n) : [])];
}
type NameRow = { k: string[]; n: string; d?: 1; s?: number; m?: number };
/** What lies in one of the two places, by code: its folders, and Wafi's loose papers. A folder named by its code alone needs no line. */
export function nameRows(entries: Entry[], home: Home): NameRow[] {
  const dirs = entries.filter(e => e.kind === 'dir' && !e.name.startsWith('.') && !/^\d+$/.test(e.name)).map(e => ({ k: nameKeys(e.name, home, true), n: e.name, d: 1 as const }));
  const loose = home === 'wafi' ? papersOf(entries, 'inbox', WAFI_DIR).map(f => ({ k: nameKeys(f.name, home, false), n: f.name, s: f.size, m: Math.round(f.modified) })) : [];
  return [...dirs, ...loose].filter(r => r.k.length);
}
/**
 * The names told to the server when they changed, by someone who has «الملفات», so a colleague who may open a case but not
 * the folders finds its papers (owner, 23 December 2026). Quietly: the page never waits for it or fails with it.
 */
export async function shareNames(store: Store, call: FilesCall) {
  const { names } = await call<{ names?: Partial<Record<Home, { hash: string; recent: boolean }>> }>('bridges');
  if (!names) return;
  for (const home of ['jasim', 'wafi'] as const) {
    if (names[home]?.recent) continue;
    const { entries, newer } = await top(store, home, false), rows = nameRows(await newer || entries, home).sort((a, b) => a.n < b.n ? -1 : 1);
    // An empty reading says nothing: the share was away, or the place is not there.
    if (!rows.length && home === 'wafi') continue;
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(rows))))].map(b => b.toString(16).padStart(2, '0')).join('');
    if (hash !== names[home]?.hash) await call('names', { place: home, hash, rows });
  }
}

/**
 * A case's papers for someone who may open the case but has not «الملفات»: the server names the case's own folders and loose
 * papers, and lets nothing else be asked for. To read only. A null store: no office computer answers now.
 */
export async function casePapers(call: FilesCall, caseId: string, wait?: (ms: number) => Promise<void>): Promise<{ store: Store | null; seen: string | null; on: boolean; part: (home: Home) => Promise<CasePart> }> {
  const c = await call<{ bridge: Bridge | null; seen?: string | null; on?: boolean; folders: { place: Home; name: string; sure: boolean }[]; loose: { name: string; size: number; modified: number }[] }>('case_folder', { caseId });
  const whole = c.bridge && remoteStore(c.bridge, (action, data) => call(action, { ...data, caseId }), wait);
  const store: Store | null = whole ? { ...whole, keeps: false, writes: false, moves: false, write: undefined, rename: undefined, move: undefined, batch: undefined } : null;
  return { store, seen: c.seen || null, on: !!c.on, part: async home => {
    if (!store?.now) throw new Error('away');
    const root = home === 'jasim' ? 'cases' as const : 'inbox' as const, base = home === 'jasim' ? [] : WAFI_DIR, folders: string[] = [], files: FileItem[] = [];
    if (home === 'wafi') files.push(...papersOf(c.loose.map(f => ({ ...f, kind: 'file' as const })), root, base));
    for (const f of c.folders.filter(x => x.place === home)) {
      try { files.push(...papersOf(await store.now(root, [...base, f.name]), root, [...base, f.name])); folders.push(f.name); }
      // A folder that was never made for the case (or was renamed since) is no failure.
      catch (e) { if (!/غير موجود/.test((e as Error).message)) throw e; }
    }
    return { folders, files };
  } };
}

/** A folder of the Wafi place, or loose papers of one code there. */
export type WafiGroup = { codes: Codes; files: FileItem[] };
/** The whole Wafi folder by code, for the list of case folders. Empty when this computer does not reach it. */
export async function wafiGroups(store: Store): Promise<WafiGroup[]> {
  const entries = await store.list('inbox', WAFI_DIR), out: WafiGroup[] = [], byCode = new Map<string, WafiGroup>();
  const put = (codes: Codes, files: FileItem[]) => {
    const key = codes.wafi[0] ? 'w' + codes.wafi[0] : codes.jasim[0] ? 'j' + codes.jasim[0] : '';
    if (!key) return;
    const g = byCode.get(key);
    if (g) { g.files.push(...files); for (const h of ['jasim', 'wafi'] as const) for (const c of codes[h]) if (!g.codes[h].includes(c)) g.codes[h].push(c); }
    else { const n = { codes, files: [...files] }; byCode.set(key, n); out.push(n); }
  };
  for (const f of papersOf(entries, 'inbox', WAFI_DIR)) put(codesIn(f.name, 'wafi'), [f]);
  const queue = entries.filter(e => e.kind === 'dir' && !e.name.startsWith('.')).map(e => e.name);
  await Promise.all(Array.from({ length: 4 }, async () => { for (let d = queue.shift(); d; d = queue.shift()) put(codesIn(d, 'wafi', true), await filesIn(store, 'inbox', [...WAFI_DIR, d]).catch(() => [])); }));
  return out;
}

/** One line of the case folders: a case's papers from both places, or a folder that has no case. */
export type CaseLine<C> = { f: Folder; c?: C };
/**
 * Al Jasim's folders with Wafi's papers joined to the same case: whichever of the two codes a folder goes by, its case's
 * line holds the papers of both. A Wafi code no case has stays a line of its own, «و1080», never put with Al Jasim 1080.
 */
export function joinLines<C>(folders: Folder[], groups: WafiGroup[], cases: { c: C; folder: string; wafi: string }[], norm: (s: string) => string = s => s): CaseLine<C>[] {
  const byFolder = new Map(cases.filter(x => x.folder).map(x => [norm(x.folder), x])), byWafi = new Map(cases.filter(x => x.wafi).map(x => [x.wafi, x]));
  const lines = new Map<string, CaseLine<C>>(folders.map(f => [norm(f.name), { f, c: byFolder.get(norm(f.name))?.c }]));
  for (const g of groups) {
    const x = g.codes.wafi.map(w => byWafi.get(w)).find(Boolean) || g.codes.jasim.map(j => byFolder.get(norm(j))).find(Boolean);
    const name = x?.folder || (g.codes.wafi[0] ? WAFI_LETTER + g.codes.wafi[0] : g.codes.jasim[0]), k = norm(name), have = lines.get(k);
    const files = [...(have?.f.files || []), ...g.files].sort((a, b) => b.modified - a.modified);
    lines.set(k, { f: { name: have?.f.name || name, count: files.length, latest: files[0]?.modified || 0, files }, c: have?.c || x?.c });
  }
  return [...lines.values()].sort((a, b) => b.f.latest - a.f.latest);
}
