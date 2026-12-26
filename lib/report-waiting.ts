// What of the daily reports waits for the signed-in person (owner, 26 December 2026: a lead confirms her team's reports
// before they reach the sittings): how many he is to confirm, and the days of his own that came back to be changed.
// Heard once a minute with the app's own «still here» (pages/shared-app.tsx) and from the reports page itself.
import { useSyncExternalStore } from 'react';

export type ReportDesk = { waiting: number; returned: string[] };
const NONE: ReportDesk = { waiting: 0, returned: [] };
let now = NONE;
const heard = new Set<() => void>();
export function setReportDesk(v: Partial<ReportDesk> | null | undefined) {
  const next = v ? { waiting: Number(v.waiting ?? now.waiting) || 0, returned: Array.isArray(v.returned) ? v.returned : now.returned } : NONE;
  if (next.waiting === now.waiting && next.returned.join() === now.returned.join()) return;
  now = next; for (const f of heard) f();
}
export const useReportDesk = () => useSyncExternalStore(f => { heard.add(f); return () => { heard.delete(f); }; }, () => now, () => NONE);

const several = (n: number, one: string, two: string, few: string, many: string) => n === 1 ? one : n === 2 ? two : n <= 10 ? n + ' ' + few : n + ' ' + many;
/** «جلستان وعمل إداري»: what of a report goes to the cases, in words. */
export const goingToCases = (hearings: number, admin: number) => [hearings && several(hearings, 'جلسة واحدة', 'جلستان', 'جلسات', 'جلسة'), admin && several(admin, 'عمل إداري', 'عملان إداريان', 'أعمال إدارية', 'عملاً إدارياً')].filter(Boolean).join(' و');
export const reportsWaiting = (n: number) => several(n, 'تقرير واحد', 'تقريران', 'تقارير', 'تقريراً') + ' بانتظار اعتمادك';
/** One's returned report sent again: gone from the count at once, not a minute later. */
export const dropReturned = (day: string) => { if (now.returned.includes(day)) setReportDesk({ returned: now.returned.filter(d => d !== day) }); };
