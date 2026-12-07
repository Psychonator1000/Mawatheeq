// The execution file's movement, step by step (owner's boss, 7 December 2026: «وعمل حركة ملف التنفيذ بشكل اوضح»): each
// step the case's own dates already record, in the order the office walks them, which are done, which one comes next
// and how long the file has waited since its last step.
import { daysBetween } from './domain.ts';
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
