// A case's papers from both of the office's case folders in one list (owner, 23 December 2026: «no matter what code I
// open in the app, I need it to show the cumulative files of both in one window»): Al Jasim's («ملفات القضايا», a folder per
// Al Jasim code) and Wafi's («أكواد متداول الوافي» inside the scanner's share: a folder per Wafi code, and thousands of
// papers lying loose beside the folders with the code in their names). Read only: nothing is moved or renamed for it.
import { WAFI_LETTER, code2Parts } from './domain.ts';
import { WAFI_DIR, caseFolderMatches, filesIn, type Entry, type FileItem, type Folder, type Store } from './file-room.ts';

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

type Top = { at: number; list: Promise<Entry[]> };
const tops = new Map<Home, Top>();
/** What lies in one of the two folders (its folders and loose papers), read once a visit. */
function top(store: Store, home: Home, fresh: boolean) {
  const have = tops.get(home);
  if (!fresh && have && Date.now() - have.at < 10 * 60_000) return have.list;
  const list = home === 'jasim' ? store.list('cases', []) : store.list('inbox', WAFI_DIR), t = { at: Date.now(), list };
  tops.set(home, t);
  list.catch(() => { if (tops.get(home) === t) tops.delete(home); });
  return list;
}
export type CasePart = { folders: string[]; files: FileItem[] };
/** The case's papers in one of the two folders: its folders there, and the loose papers carrying its code. */
export async function casePart(store: Store, home: Home, k: CaseKeys, fresh = false): Promise<CasePart> {
  const root = home === 'jasim' ? 'cases' as const : 'inbox' as const, base = home === 'jasim' ? [] : WAFI_DIR;
  const entries = await top(store, home, fresh), names = entries.filter(e => e.kind === 'dir' && !e.name.startsWith('.')).map(e => e.name);
  // Al Jasim's folder as before (its code first, then a folder carrying its code or numbers), and any folder of either
  // place that carries the case's code.
  const own = home === 'jasim' ? caseFolderMatches(names, k).slice(0, 4) : [];
  const folders = [...own, ...names.filter(n => !own.includes(n) && carries(codesIn(n, home, true), k))];
  const files = loose(entries).filter(e => carries(codesIn(e.name, home), k)).map((e): FileItem => ({ name: e.name, size: e.size, modified: e.modified, root, dir: base }));
  for (const f of folders) files.push(...await filesIn(store, root, [...base, f]).catch(() => [] as FileItem[]));
  return { folders, files };
}
const PAPER = /\.(pdf|jpe?g|png|tiff?|docx?|xlsx?)$/i;
const loose = (entries: Entry[]) => entries.filter(e => e.kind === 'file' && PAPER.test(e.name) && !/^(\.|~\$)/.test(e.name));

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
  for (const e of loose(entries)) put(codesIn(e.name, 'wafi'), [{ name: e.name, size: e.size, modified: e.modified, root: 'inbox', dir: WAFI_DIR }]);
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
