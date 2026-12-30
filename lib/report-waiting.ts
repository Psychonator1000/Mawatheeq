// What of the daily reports waits for the signed-in person (owner, 26 December 2026: a lead confirms her team's reports
// before they reach the sittings): how many he is to confirm, and the days of his own that came back to be changed.
// Heard once a minute with the app's own «still here» (pages/shared-app.tsx) and from the reports page itself.
import { useSyncExternalStore } from 'react';
import { titled } from './staff-accounts.ts';
import type { Mistake } from './sitting-checks.ts';

/** A sitting entered straight into a case by someone whose reports are confirmed: it is in no case until it is confirmed. */
export type HeldSitting = { id: string; caseId: string; userId: string; name: string; /** Who confirms it, or who returned it. */ to: string; state: 'waiting' | 'returned'; note: string;
  /** «جلسة», «جلسة خبراء», «قيد الدعوى», or «موعد»: a date put on the office's calendar only. */ kind: string; date: string; court: string; text: string; next: string; time: string; code: string; client: string; opponent: string };
/** `sittings`: those waiting for this person to confirm; `held`: his own that wait or came back. */
export type ReportDesk = { waiting: number; sittings: number; returned: string[]; held: HeldSitting[]; /** Mistakes found in sittings this person entered, until read. */ checks: Mistake[] };
const NONE: ReportDesk = { waiting: 0, sittings: 0, returned: [], held: [], checks: [] };
let now = NONE;
const heard = new Set<() => void>();
export function setReportDesk(v: Partial<ReportDesk> | null | undefined) {
  const next = v ? { waiting: Number(v.waiting ?? now.waiting) || 0, sittings: Number(v.sittings ?? now.sittings) || 0,
    returned: Array.isArray(v.returned) ? v.returned : now.returned, held: Array.isArray(v.held) ? v.held : now.held, checks: Array.isArray(v.checks) ? v.checks : now.checks } : NONE;
  if (JSON.stringify(next) === JSON.stringify(now)) return;
  now = next; for (const f of heard) f();
}
export const useReportDesk = () => useSyncExternalStore(f => { heard.add(f); return () => { heard.delete(f); }; }, () => now, () => NONE);

const several = (n: number, one: string, two: string, few: string, many: string) => n === 1 ? one : n === 2 ? two : n <= 10 ? n + ' ' + few : n + ' ' + many;
/** «جلستان وعمل إداري»: what of a report goes to the cases, in words. */
export const goingToCases = (hearings: number, admin: number) => [hearings && several(hearings, 'جلسة واحدة', 'جلستان', 'جلسات', 'جلسة'), admin && several(admin, 'عمل إداري', 'عملان إداريان', 'أعمال إدارية', 'عملاً إدارياً')].filter(Boolean).join(' و');
/** «تقريران وجلسة واحدة بانتظار اعتمادك». */
export const reportsWaiting = (reports: number, sittings = 0) => [reports && several(reports, 'تقرير واحد', 'تقريران', 'تقارير', 'تقريراً'), sittings && several(sittings, 'جلسة واحدة', 'جلستان', 'جلسات', 'جلسة')].filter(Boolean).join(' و') + ' بانتظار اعتمادك';
/** How many things on the reports page wait for this person: the number on its button. */
export const deskCount = (d: ReportDesk) => d.waiting + d.sittings + d.returned.length + d.held.filter(h => h.state === 'returned').length;
/** Those just held by a save, shown at once: one entered again takes the place of the one before it. */
export const addHeld = (rows: HeldSitting[]) => { if (rows.length) setReportDesk({ held: [...now.held.filter(h => !rows.some(r => r.id === h.id || (r.caseId === h.caseId && r.date === h.date && r.kind === h.kind))), ...rows] }); };
export const dropHeld = (id: string) => setReportDesk({ held: now.held.filter(h => h.id !== id) });
/** Said in place of «سُجلت الجلسة» when it waits, so nobody takes it for recorded. */
export const heldWords = (h: Pick<HeldSitting, 'to' | 'kind'>) => `أُرسل${h.kind === 'موعد' ? ' الموعد' : h.kind === 'قيد الدعوى' ? ' موعد الجلسة الأولى' : 'ت الجلسة'} للاعتماد${h.to ? ' إلى ' + titled(h.to) : ''}. ${h.kind === 'موعد' || h.kind === 'قيد الدعوى' ? 'لا يظهر' : 'لا تظهر'} في القضية والرول قبل ذلك.`;
/** One's returned report sent again: gone from the count at once, not a minute later. */
export const dropReturned = (day: string) => { if (now.returned.includes(day)) setReportDesk({ returned: now.returned.filter(d => d !== day) }); };
