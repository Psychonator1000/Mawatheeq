'use client';
import { useMemo } from 'react';
import { Scale, Gavel, ShieldCheck, RadioTower, Hourglass, ChartPie, CalendarClock } from 'lucide-react';
import type { CaseRecord, CaseCategory, Rules } from '@/lib/domain';
import { casePulse } from '@/lib/case-line';
import { PulseStrip, PulseTile } from './pulse';

/**
 * The register's summary tiles: the cases by level, the results (each picks out its cases), the appeal deadlines, and
 * the execution, insurance and telecom sections, each split by what matters in it. The section tiles pick their section
 * as the old category buttons did.
 */
export default function CasePulse({ records, rules, booked, category, onCategory, outcome, onOutcome, onDeadlines, fileStatus = '', sessions = '', onPick }: {
  records: CaseRecord[]; rules: Rules; booked?: Map<string, string>; category: string; onCategory: (v: CaseCategory) => void;
  outcome: string; onOutcome: (v: string) => void; onDeadlines: () => void;
  /** The section and what to show of it (owner, 24 November 2026: «I couldn't know based on the number and I couldn't
   *  filter»): its pending cases or its cases with a session ahead, from the tile itself. */
  fileStatus?: string; sessions?: string; onPick?: (category: CaseCategory | '', key: 'fileStatus' | 'sessions', value: string) => void;
}) {
  const p = useMemo(() => casePulse(records, rules, undefined, booked), [records, rules, booked]);
  const pick = (v: string) => () => onOutcome(outcome === v ? '' : v);
  const picked = (c: CaseCategory | '', key: 'fileStatus' | 'sessions', value: string) => category === c && (key === 'fileStatus' ? fileStatus : sessions) === value;
  const choose = (c: CaseCategory | '', key: 'fileStatus' | 'sessions', value: string) => onPick ? { on: picked(c, key, value), onClick: () => onPick(c, key, picked(c, key, value) ? '' : value) } : {};
  const section = (k: 'insurance' | 'telecom') => [
    { label: 'متداول', value: p[k].pending, tone: 'blue' as const, ...choose(k, 'fileStatus', 'متداول') },
    { label: 'جلسات قادمة', value: p[k].upcoming, tone: 'amber' as const, ...choose(k, 'sessions', 'upcoming') }];
  return <PulseStrip label="ملخص القضايا">
    <PulseTile icon={<Scale size={16} aria-hidden/>} title="كل القضايا" value={p.all} on={category === ''} onClick={() => onCategory('')}
      parts={[{ label: 'أول درجة', value: p.levels[0], tone: 'brand' }, { label: 'استئناف', value: p.levels[1], tone: 'blue' }, { label: 'تمييز', value: p.levels[2], tone: 'amber' }]}/>
    <PulseTile icon={<ChartPie size={16} aria-hidden/>} title="النتائج"
      parts={[{ label: 'لصالحنا', value: p.outcome['لصالحنا'] || 0, tone: 'green', onClick: pick('لصالحنا'), on: outcome === 'لصالحنا' },
        { label: 'ضدنا', value: p.outcome['غير صالحنا'] || 0, tone: 'red', onClick: pick('غير صالحنا'), on: outcome === 'غير صالحنا' },
        { label: 'غير محدد', value: p.outcome['غير محدد'] || 0, tone: 'grey', onClick: pick('غير محدد'), on: outcome === 'غير محدد' }]}/>
    <PulseTile icon={<Hourglass size={16} aria-hidden/>} title="مواعيد الطعن" onClick={onDeadlines}
      parts={[{ label: 'خلال أسبوع', value: p.deadline.week, tone: 'red' }, { label: 'خلال شهر', value: p.deadline.month, tone: 'amber' }, { label: 'انتهت', value: p.deadline.ended, tone: 'grey' }, { label: 'بلا ميعاد', value: p.deadline.none, tone: 'green' }]}/>
    <PulseTile icon={<Gavel size={16} aria-hidden/>} title="التنفيذ" value={p.execution.total} sub="قضية" on={category === 'execution'} onClick={() => onCategory('execution')}
      parts={[{ label: 'تنفيذ قائم', value: p.execution.running, tone: 'green' }, { label: 'جاهز', value: p.execution.ready, tone: 'amber' }, { label: 'بياناته ناقصة', value: p.execution.missing, tone: 'red' }, { label: 'أخرى', value: p.execution.other, tone: 'grey' }]}/>
    <PulseTile icon={<CalendarClock size={16} aria-hidden/>} title="الجلسات القادمة" value={p.sessions.week + p.sessions.month + p.sessions.later} sub="قضية"
      parts={[{ label: 'خلال أسبوع', value: p.sessions.week, tone: 'red', ...choose(category as CaseCategory | '', 'sessions', 'week') },
        { label: 'خلال شهر', value: p.sessions.week + p.sessions.month, tone: 'amber', ...choose(category as CaseCategory | '', 'sessions', 'month') },
        { label: 'كلها', value: p.sessions.week + p.sessions.month + p.sessions.later, tone: 'brand', ...choose(category as CaseCategory | '', 'sessions', 'upcoming') }]}/>
    <PulseTile icon={<ShieldCheck size={16} aria-hidden/>} title="التأمين" value={p.insurance.total} sub="قضية" on={category === 'insurance'} onClick={() => onCategory('insurance')}
      parts={section('insurance')}/>
    <PulseTile icon={<RadioTower size={16} aria-hidden/>} title="اتصالات" value={p.telecom.total} sub="قضية" on={category === 'telecom'} onClick={() => onCategory('telecom')}
      parts={section('telecom')}/>
  </PulseStrip>;
}
