'use client';
import React, { useMemo } from 'react';
import type { CaseRecord, CaseCategory, Rules } from '@/lib/domain';
import { casePulse } from '@/lib/case-line';
import { fileStatusOf } from '@/lib/case-browse';

/**
 * The register's summary, as a few plain lines (owner's boss, 7 December 2026: «too many clutter and too many colors …
 * way simpler and easier on the eyes»): the sections, the files by status, the results, the sittings ahead and the appeal
 * deadlines. Each number is a button that picks its cases, as the old tiles did; the one picked is underlined.
 */
export default function CasePulse({ records, rules, booked, category, onCategory, outcome, onOutcome, onDeadlines, fileStatus = '', sessions = '', onPick }: {
  records: CaseRecord[]; rules: Rules; booked?: Map<string, string>; category: string; onCategory: (v: CaseCategory) => void;
  outcome: string; onOutcome: (v: string) => void; onDeadlines: () => void;
  /** The section and what to show of it (owner, 24 November 2026: «I couldn't know based on the number and I couldn't
   *  filter»): its pending cases or its cases with a session ahead, from the line itself. */
  fileStatus?: string; sessions?: string; onPick?: (category: CaseCategory | '', key: 'fileStatus' | 'sessions', value: string) => void;
}) {
  const p = useMemo(() => casePulse(records, rules, undefined, booked), [records, rules, booked]);
  // The files by their status, busiest first; the rest under «أخرى» would hide a status, so the five busiest are shown.
  const statuses = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of records) { const k = fileStatusOf(c); if (k) m.set(k, (m.get(k) || 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [records]);
  const picked = (key: 'fileStatus' | 'sessions', value: string) => (key === 'fileStatus' ? fileStatus : sessions) === value;
  const pick = (key: 'fileStatus' | 'sessions', value: string) => () => onPick?.(category as CaseCategory | '', key, picked(key, value) ? '' : value);
  // Each number is a small framed button: what can be pressed looks pressable, the picked one is filled.
  const item = (label: string, value: number, on: boolean, onClick?: () => void) =>
    <button key={label} type="button" className="sum-chip" aria-pressed={on} onClick={onClick} disabled={!onClick}><b>{value}</b>{' '}<span>{label}</span></button>;
  // The strip as titled boxes side by side (owner, 7 December 2026: «let me know where a section starts and where it
  // ends … are you wasting too much space?»): each box is one question, its title sits on its top edge.
  const group = (title: string, children: React.ReactNode, tone = '') =>
    <div key={title} className={'sum-group ' + tone} role="group" aria-label={title}><span className="sum-group-title">{title}</span><div className="sum-group-items">{children}</div></div>;
  return <section className="calm-sum sum-boxes" aria-label="ملخص القضايا">
    {group('القسم', ([['', 'كل القضايا', p.all], ['execution', 'التنفيذ', p.execution.total], ['insurance', 'التأمين', p.insurance.total], ['telecom', 'الاتصالات', p.telecom.total]] as [CaseCategory | '', string, number][])
      .map(([k, label, n]) => item(label, n, category === k, () => onCategory(k as CaseCategory))), 'sections')}
    {statuses.length > 0 && group('حالة الملف', statuses.map(([k, n]) => item(k, n, picked('fileStatus', k), onPick ? pick('fileStatus', k) : undefined)))}
    {group('النتائج', ([['لصالحنا', 'لصالحنا'], ['غير صالحنا', 'ضدنا'], ['غير محدد', 'غير محدد']] as const).map(([k, label]) => item(label, p.outcome[k] || 0, outcome === k, () => onOutcome(outcome === k ? '' : k))))}
    {group('الجلسات القادمة', <>{item('خلال أسبوع', p.sessions.week, picked('sessions', 'week'), onPick ? pick('sessions', 'week') : undefined)}{item('خلال شهر', p.sessions.week + p.sessions.month, picked('sessions', 'month'), onPick ? pick('sessions', 'month') : undefined)}{item('كلها', p.sessions.week + p.sessions.month + p.sessions.later, picked('sessions', 'upcoming'), onPick ? pick('sessions', 'upcoming') : undefined)}</>)}
    {group('مواعيد الطعن', <>{item('تنتهي خلال أسبوع', p.deadline.week, false, onDeadlines)}{item('خلال شهر', p.deadline.month, false, onDeadlines)}{item('انتهت', p.deadline.ended, false, onDeadlines)}</>, 'deadlines')}
  </section>;
}
