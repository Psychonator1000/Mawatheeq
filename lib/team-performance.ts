// «أداء الفريق» (owner, 12 December 2026, after the office's management asked for a work-management program's features):
// per person, the tasks due in a period and how they went: done on time, done late, late and still open, not done, still
// ahead, the average days late, and the share kept on time. Pure functions: loaded by the browser and the Node tests.

type Task = { kind: string; assigneeId: string; dueDate: string; status: string; completedAt?: string | null };
export type PersonPerformance = {
  assigneeId: string; tasks: number; onTime: number; late: number; overdue: number; notDone: number; ahead: number;
  /** Average days late of the tasks done late (null when none was). */
  avgDelay: number | null;
  /** Of the tasks already due or done, the share done on time, in percent (null when none is due yet). */
  rate: number | null;
};

const kuwaitDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuwait' }).format(new Date(iso));
const dayNumber = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000;
const closed = (s: string) => s === 'done' || s === 'not_done' || s === 'cancelled';

export function teamPerformance(work: Task[], from: string, to: string, today: string): PersonPerformance[] {
  const by = new Map<string, PersonPerformance & { delays: number[] }>();
  for (const w of work) {
    if (w.kind !== 'task' || !w.assigneeId || w.status === 'cancelled' || !/^\d{4}-\d{2}-\d{2}$/.test(w.dueDate) || w.dueDate < from || w.dueDate > to) continue;
    const p = by.get(w.assigneeId) || { assigneeId: w.assigneeId, tasks: 0, onTime: 0, late: 0, overdue: 0, notDone: 0, ahead: 0, avgDelay: null, rate: null, delays: [] };
    p.tasks++;
    if (w.status === 'done') {
      const day = w.completedAt ? kuwaitDay(w.completedAt) : w.dueDate;
      if (day <= w.dueDate) p.onTime++; else { p.late++; p.delays.push(dayNumber(day) - dayNumber(w.dueDate)); }
    } else if (w.status === 'not_done') p.notDone++;
    else if (!closed(w.status) && w.dueDate < today) p.overdue++;
    else p.ahead++;
    by.set(w.assigneeId, p);
  }
  return [...by.values()].map(({ delays, ...p }) => {
    const due = p.onTime + p.late + p.notDone + p.overdue;
    return { ...p, avgDelay: delays.length ? Math.round(delays.reduce((a, b) => a + b, 0) / delays.length * 10) / 10 : null, rate: due ? Math.round(p.onTime / due * 100) : null };
  }).sort((a, b) => b.tasks - a.tasks || a.assigneeId.localeCompare(b.assigneeId));
}
