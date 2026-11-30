'use client';
import { useMemo } from 'react';
import type { CaseRecord, Rules } from '@/lib/domain';
import { EXTRA_FIELDS, extraFilterCounts, type CaseFilters } from '@/lib/case-browse';
import { SelectList } from './filter-select';
import { DateField } from './shared';

/**
 * The finer filters of the cases register and of «كشوف القضايا» (owner, 25 November 2026: «add extreme filters here
 * including cases with and without "طعن"»): appeal, judgment type and result, appeal deadline, court, lawyer, the
 * client's role, execution, case number, the judgment's dates and words of its subject. Each choice counts its cases
 * among those the other choices leave (`records`: the cases before these finer filters).
 */
export default function ExtraFilterFields({ records, filters, rules, onChange, hide = [] }: {
  records: CaseRecord[]; filters: Partial<CaseFilters>; rules: Rules; onChange: (key: keyof CaseFilters, value: string) => void; hide?: (keyof CaseFilters)[];
}) {
  const counts = useMemo(() => extraFilterCounts(records, filters, rules), [records, filters, rules]);
  return <>
    {EXTRA_FIELDS.filter(f => !hide.includes(f.key)).map(f => <label className="field" key={f.key}><span>{f.label}</span>
      <SelectList aria-label={f.label} value={String(filters[f.key] || '')} onChange={e => onChange(f.key, e.target.value)}>
        <option value="">الكل</option>
        {counts[f.key].map(([v, n]) => <option key={v} value={v}>{v === '-' ? f.none : f.names?.[v] || v} ({n})</option>)}
      </SelectList></label>)}
    {!hide.includes('from') && <DateField label="تاريخ الحكم من" value={filters.from || ''} onChange={v => onChange('from', v)}/>}
    {!hide.includes('to') && <DateField label="تاريخ الحكم إلى" value={filters.to || ''} onChange={v => onChange('to', v)}/>}
    {!hide.includes('subject') && <label className="field"><span>الموضوع أو المنطوق</span><input value={filters.subject || ''} placeholder="كلمة من الموضوع أو المنطوق" onChange={e => onChange('subject', e.target.value)}/></label>}
  </>;
}
