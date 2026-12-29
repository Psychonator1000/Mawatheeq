/**
 * The office computer that answers for the files, when it goes quiet (owner, 29 December 2026: «Build offline alert»). The
 * server tells one account alone, five minutes after that computer's last word; everyone else hears `mine: false` once.
 */
import { useSyncExternalStore } from 'react';

export type OfficeWatch = { mine: boolean; name?: string; seen?: string; away?: boolean };
let state: OfficeWatch = { mine: false };
const watchers = new Set<() => void>();
export const setOfficeWatch = (next: OfficeWatch) => { if (JSON.stringify(next) === JSON.stringify(state)) return; state = next; for (const w of watchers) w(); };
const watch = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };
/** The office computer while it is away, for the one who is told; null otherwise. */
export function useOfficeAway(): OfficeWatch | null { const w = useSyncExternalStore(watch, () => state, () => state); return w.mine && w.away ? w : null; }

const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuwait', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const read = (t: number) => { const p = Object.fromEntries(parts.formatToParts(new Date(t)).map(x => [x.type, x.value])); return { day: `${p.day}/${p.month}/${p.year}`, time: `${+p.hour % 12 || 12}:${p.minute} ${+p.hour < 12 ? 'ص' : 'م'}` }; };
/** A moment in the office's own time, said shortly: «4:16 م», «أمس 4:16 م», «27/12/2026 4:16 م». */
export function officeSince(at: string, now = Date.now()): string {
  const t = read(Date.parse(at));
  return (t.day === read(now).day ? '' : t.day === read(now - 86400000).day ? 'أمس ' : t.day + ' ') + t.time;
}

/** What to say now, given the absence last told of in this browser: each one is told once, and its end once. */
export function officeNews(told: string | null, w: OfficeWatch): { say: 'away' | 'back' | null; told: string | null } {
  if (!w.mine || !w.seen) return { say: null, told };
  if (w.away) return { say: told === w.seen ? null : 'away', told: w.seen };
  return { say: told ? 'back' : null, told: null };
}
