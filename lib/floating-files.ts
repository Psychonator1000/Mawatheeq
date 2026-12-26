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
/**
 * Large text zooms the page (components/motion.css): a window's place is in the page's own pixels, the pointer's and the
 * screen's are not, so both are read through this.
 */
export function screenInPage() {
  const b = document.body as HTMLElement & { currentCSSZoom?: number }, z = b.currentCSSZoom || parseFloat(getComputedStyle(b).zoom) || 1;
  return { z, vw: innerWidth / z, vh: innerHeight / z };
}
/** What the page keeps clear of a new window: down to where its sections are named, and the bar at its foot, as measured on the screen. */
export type Clear = { top: number; foot: number };
/**
 * Where the next one opens: on the far side from the case's sections, which stay in reach, each a step from the one
 * before. In the page where the case's sections and its buttons stand along the top, under them.
 */
function nextPlace(n: number, clear?: Clear) {
  const { z, vw, vh } = screenInPage(), step = (n % 6) * 38;
  if (innerWidth < 700) {
    // On a phone, over the foot of the page; in the page with a bar at its foot, above it, each a title bar lower.
    const h = clear ? Math.max(200, vh * 0.5 - step) : vh * 0.5, y = clear ? vh - clear.foot / z - h - 6 : Math.min(vh * 0.45, vh - h - 6) + step;
    return placed({ w: vw - 16, h, x: 18 + step, y }, vw, vh);
  }
  const top = clear ? clear.top / z + 12 : 50;
  return placed({ w: Math.min(520, vw * 0.4), h: Math.min(680, vh - top - (clear ? 60 : 40)), x: 18 + step, y: top + step }, vw, vh);
}
export const floating = {
  /** Opens a file in a window of its own, or brings its window forward when it is open already. */
  open(file: Pick<FloatingFile, 'caseId' | 'item' | 'store' | 'blob'>, clear?: Clear) {
    const id = file.caseId + '|' + fileKey(file.item);
    if (files.some(f => f.id === id)) return floating.change(id, { small: false }, true);
    set([...files, { ...file, id, ...nextPlace(files.length, clear), z: ++top, small: false }]);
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
