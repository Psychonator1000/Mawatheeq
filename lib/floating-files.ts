// The case's files opened in windows of their own over the case (owner, 24 December 2026: «they would like to open some
// files here on a floating window … allow multiple floating files so that they can navigate to fill the sittings and the
// rest without back and forth»). Kept here, outside «المستندات», so they stay while the case's other sections are used.
import { useSyncExternalStore } from 'react';
import type { FileItem, Store } from './file-room';

export type FloatingFile = { id: string; caseId: string; item: FileItem; store: Store; /** Already read, so not fetched again. */ blob?: Blob; x: number; y: number; w: number; h: number; z: number; small: boolean };
let files: FloatingFile[] = [], top = 0;
const listeners = new Set<() => void>();
const set = (next: FloatingFile[]) => { files = next; listeners.forEach(l => l()); };
const EMPTY: FloatingFile[] = [];

export const fileKey = (f: FileItem) => f.root + '/' + f.dir.join('/') + '/' + f.name;
/** Kept within the screen: the whole width where it fits, and always the title bar. */
export function placed(f: { x: number; y: number; w: number; h: number }, vw: number, vh: number) {
  const w = Math.min(Math.max(f.w, 280), vw - 16), h = Math.min(Math.max(f.h, 200), vh - 16);
  return { w, h, x: Math.min(Math.max(f.x, 8), Math.max(8, vw - w - 8)), y: Math.min(Math.max(f.y, 8), Math.max(8, vh - 52)) };
}
/** Where the next one opens: on the far side from the case's sections, which stay in reach, each a step from the one before. */
function nextPlace(n: number) {
  const vw = innerWidth, vh = innerHeight, phone = vw < 700, w = phone ? vw - 16 : Math.min(520, vw * 0.4), h = phone ? vh * 0.5 : Math.min(680, vh - 90), step = (n % 6) * 38;
  return placed({ w, h, x: 18 + step, y: (phone ? vh * 0.45 : 50) + step }, vw, vh);
}
export const floating = {
  /** Opens a file in a window of its own, or brings its window forward when it is open already. */
  open(file: Pick<FloatingFile, 'caseId' | 'item' | 'store' | 'blob'>) {
    const id = file.caseId + '|' + fileKey(file.item);
    if (files.some(f => f.id === id)) return floating.change(id, { small: false }, true);
    set([...files, { ...file, id, ...nextPlace(files.length), z: ++top, small: false }]);
  },
  change(id: string, v: Partial<Pick<FloatingFile, 'x' | 'y' | 'w' | 'h' | 'small'>>, raise = false) {
    set(files.map(f => f.id === id ? { ...f, ...v, ...(raise ? { z: ++top } : {}) } : f));
  },
  raise(id: string) { const f = files.find(x => x.id === id); if (f && f.z !== top) floating.change(id, {}, true); },
  close(id: string) { set(files.filter(f => f.id !== id)); },
  /** The case was closed, or another opened: its files go with it, so none is read against the wrong case. */
  leave(caseId: string) { if (files.some(f => f.caseId === caseId)) set(files.filter(f => f.caseId !== caseId)); },
};
export function useFloating() {
  return useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l); }; }, () => files, () => EMPTY);
}
