// Reading the day's scans for their names in the background (owner, 16 November 2026: «noticed I gotta stay on that
// specific tab in order for it to run»): the first page of each scan is read here, outside any one tab, so moving to
// another tab or page of the app does not stop it; what each scan is and its case's code are kept on this computer as
// they are found, and come back after a reload. Nothing is renamed here: the person accepts each name.
import { useSyncExternalStore } from 'react';
import { loadKept, readFile, saveKept, type FileItem, type Store } from './file-room';
import { caseCode } from './domain';
import { isSessionNote, officeDate, scanCase, scanDate, scanKind, scanPaperDate, scanTitle, sessionNearScan, stampKind } from './scan-names';

/** What a scan is, its case's code, and for a session note the session's date (yyyy-mm-dd) when written on it. */
export type Hint = { title: string; code: string; session?: string };
type CaseLike = Parameters<typeof scanCase>[1][number];
type State = { hints: Map<string, Hint>; reading: { done: number; total: number } | null };

/** Kept by day folder, name and size: a scan renamed or replaced is a new one. */
export const hintKey = (f: FileItem) => `${f.dir.join('/')}/${f.name}|${f.size}`;
// «-4»: the office's names, learnt from its named scans (owner, 23 November 2026); older suggestions are worked out again.
const KEPT = 'scan-hints-5', LIMIT = 3000;

let state: State = { hints: new Map(), reading: null };
let stopper: AbortController | null = null, loaded: Promise<void> | null = null, saving = Promise.resolve();
const listeners = new Set<() => void>(), found = new Set<(f: FileItem, h: Hint) => void>();
const set = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach(l => l()); };

const kept = async () => (await loadKept<Record<string, Hint & { at: number }>>(KEPT).catch(() => null)) || {};
// Read again each time the day's scans are shown (another tab of this browser may have read some); never twice at once.
function load() {
  return loaded ??= (async () => {
    try {
      const all = await kept(), hints = new Map(state.hints); let added = false;
      for (const [k, h] of Object.entries(all)) if (!hints.has(k)) { hints.set(k, { title: h.title, code: h.code, ...(h.session ? { session: h.session } : {}) }); added = true; }
      if (added) set({ hints });
    } finally { loaded = null; }
  })();
}
function keep(k: string, h: Hint) {
  saving = saving.then(async () => {
    const all = await kept(); all[k] = { ...h, at: Date.now() };
    // The latest few thousand only.
    const keys = Object.keys(all);
    if (keys.length > LIMIT) for (const old of keys.sort((a, b) => all[a].at - all[b].at).slice(0, keys.length - LIMIT)) delete all[old];
    await saveKept(KEPT, all);
  }).catch(() => {});
}

export const scanReading = {
  /** Reads the scans not read yet (one at a time, with one reader for all of them); a second call while reading is ignored. */
  async start(store: Store, files: FileItem[], cases: CaseLike[]) {
    if (state.reading) return;
    await load();
    const todo = files.filter(f => /\.pdf$/i.test(f.name) && !state.hints.has(hintKey(f)));
    if (!todo.length) return;
    const ctrl = new AbortController(); stopper = ctrl; set({ reading: { done: 0, total: todo.length } });
    const { extractPDF, createOcrEngine } = await import('./pdf-reader'), { capacity } = await import('./order-reading');
    // Several scans at once, an engine each (owner, 23 November 2026: «auto renaming shall be faster»): two at once read
    // the day's batch in half the time with the very same names. How many follows the computer's cores and memory (light
    // mode is about its graphics, not reading).
    const lanes = Math.min(capacity().lanes, 3);
    let next = 0, done = 0;
    const lane = async () => {
     const engine = createOcrEngine();
     try {
      for (let i = next++; i < todo.length && !ctrl.signal.aborted; i = next++) {
        const f = todo[i];
        try {
          const file = await readFile(store, f);
          const pages = await extractPDF(file, () => {}, ctrl.signal, 1, engine, { pages: [1] }), total = (pages as { total?: number }).total || 1;
          const text = pages.map(p => p.text).join('\n'), c = scanCase(text, cases);
          // A judgment is named by what it decided and by the stamps of its copy: on its last page (owner, 23 November 2026,
          // learnt from the office's named scans); that page is read for judgments only.
          // Its copies are told by the court's blue stamps (lib/stamp-ink.ts), there or, when the last page is a blank or a
          // certificate, on the page before it.
          let last = '', stamps = '';
          if (scanKind(text) === 'حكم') {
            const end = total > 1 ? await extractPDF(file, () => {}, ctrl.signal, 1, engine, { pages: [-1], stamps: 'also' }) : await extractPDF(file, () => {}, ctrl.signal, 1, engine, { pages: [1], stamps: 'only' });
            if (total > 1) last = end.map(p => p.text).join('\n');
            stamps = end.map(p => p.stamps || '').join('\n');
            if (!stampKind(stamps) && total > 2) stamps += '\n' + (await extractPDF(file, () => {}, ctrl.signal, 1, engine, { pages: [-2], stamps: 'only' })).map(p => p.stamps || '').join('\n');
          }
          const what = scanTitle(text, { pages: total, last, stamps }), note = isSessionNote(what);
          const d = note ? scanDate(text, true).split(' ') : [], session = d.length === 3 ? sessionNearScan(`${d[2]}-${d[1].padStart(2, '0')}-${d[0].padStart(2, '0')}`, f.modified) : '';
          // As the office names it: the session's date on the papers of a session, else the day it was scanned (the day
          // folder, «23-11-2026»).
          const day = /^\d{1,2}-\d{1,2}-\d{4}$/.test(f.dir.at(-1) || '') ? officeDate(f.dir.at(-1)!) : '';
          const date = note && session ? officeDate(session) : scanPaperDate(what, text, day);
          const h: Hint = { title: what && date ? `${what} ${date}` : what, code: c ? caseCode(c) : '', ...(session ? { session } : {}) };
          set({ hints: new Map(state.hints).set(hintKey(f), h) }); keep(hintKey(f), h);
          found.forEach(l => l(f, h));
        } catch { if (ctrl.signal.aborted) break; }
        if (!ctrl.signal.aborted) set({ reading: { done: ++done, total: todo.length } });
      }
     } finally { await engine.close().catch(() => {}); }
    };
    try { await Promise.all(Array.from({ length: Math.max(1, Math.min(lanes, todo.length)) }, lane)); }
    finally { stopper = null; set({ reading: null }); }
  },
  stop() { stopper?.abort(); },
  /** Told of each scan as its name is found. */
  onFound(l: (f: FileItem, h: Hint) => void) { found.add(l); return () => { found.delete(l); }; },
};

// One subscription for the life of the page, not a new one at each drawing (2 December 2026).
const scanSubscribe = (l: () => void) => { listeners.add(l); void load(); return () => { listeners.delete(l); }; };
const scanSubscribeSnapshot = () => state;
export function useScanReading() {
  return useSyncExternalStore(scanSubscribe, scanSubscribeSnapshot, scanSubscribeSnapshot);
}
