// The execution file's movement, step by step (owner's boss, 7 December 2026: «وعمل حركة ملف التنفيذ بشكل اوضح»): each
// step the case's own dates already record, in the order the office walks them, which are done, which one comes next
// and how long the file has waited since its last step.
import { daysBetween, todayISO } from './domain.ts';
import type { CaseRecord } from './domain.ts';

export type ExecutionStep = { key: string; label: string; date: string; state: 'done' | 'next' | 'waiting' };
const STEPS: [string, string][] = [
  ['date', 'صدور الحكم'],
  ['originalDate', 'صورة الأصل'],
  ['copyDate', 'استلام الصيغة التنفيذية'],
  ['announcementDate', 'بداية الإعلان'],
  ['notificationDate', 'إعلان الصيغة'],
  ['executionOpenDate', 'فتح ملف التنفيذ'],
  ['executionProcedureDate', 'إجراءات التنفيذ'],
];
const isDate = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ''));

/** The steps with their dates; the first step without a date after the last one done is «next». */
export function executionSteps(c: Pick<CaseRecord, 'date'> & Record<string, unknown>): ExecutionStep[] {
  const dates = STEPS.map(([key]) => isDate(c[key]) ? String(c[key]) : '');
  const last = dates.reduce((at, d, i) => d ? i : at, -1);
  const nextAt = dates.findIndex((d, i) => !d && i > last);
  return STEPS.map(([key, label], i) => ({ key, label, date: dates[i], state: dates[i] ? 'done' : i === nextAt ? 'next' : 'waiting' }));
}

/** One line for the side column: the last step done and how long ago, or that nothing is recorded yet. */
export function executionSummary(c: Pick<CaseRecord, 'date'> & Record<string, unknown>, today: string): string {
  const steps = executionSteps(c), done = steps.filter(s => s.state === 'done' && s.key !== 'date');
  if (!done.length) return '';
  const last = done.reduce((a, b) => b.date >= a.date ? b : a), days = daysBetween(last.date, today) ?? 0;
  return last.label + (days > 0 ? ` · منذ ${days} يوم` : '');
}

/**
 * «نقل إلى التنفيذ» (the office's boss, 30 December 2026: «زر إضافي مثل زر التمييز، زر للتنفيذ»): the case goes on the
 * execution list from a date, with a line in its log. Its degree, its judgment and its appeal stay as they are. The line
 * remembers whether the move put the case on the list, so going back on it leaves a file of the old register where it was.
 */
export type ExecutionMove = { movedOn: string; note: string };
export function moveToExecution(c: CaseRecord, d: ExecutionMove, id: string = crypto.randomUUID()): CaseRecord {
  const date = isDate(d.movedOn) ? d.movedOn : todayISO();
  return { ...c, executionFile: true, executionMovedDate: date, procedures: [...(c.procedures || []), { id, date, kind: 'تنفيذ', text: ['نقل القضية إلى التنفيذ', d.note.trim()].filter(Boolean).join(' · '), ...(c.executionFile ? {} : { listed: true }) }] };
}
/** Since when the case is in execution: the day it was moved, or the day its file was opened there; empty when neither is. */
export const inExecutionSince = (c: Record<string, unknown>) => [c.executionMovedDate, c.executionOpenDate].map(v => isDate(v) ? String(v) : '').find(Boolean) || '';
export function undoExecution(c: CaseRecord, id: string = crypto.randomUUID()): CaseRecord {
  const log = [...(Array.isArray(c.stages) ? c.stages as { procedures?: CaseRecord['procedures'] }[] : []).flatMap(s => s.procedures || []), ...(c.procedures || [])];
  const move = log.filter(p => p.kind === 'تنفيذ' && p.text.startsWith('نقل القضية إلى التنفيذ')).at(-1);
  return { ...c, executionMovedDate: '', executionFile: (move as { listed?: boolean } | undefined)?.listed ? false : c.executionFile, procedures: [...(c.procedures || []), { id, date: todayISO(), kind: 'تنفيذ', text: 'التراجع عن نقل القضية إلى التنفيذ' }] };
}
