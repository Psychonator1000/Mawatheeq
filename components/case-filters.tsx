'use client';
import { normalizeSearch } from '@/lib/case-browse';
import { useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { ClientEntity } from '@/lib/clients';
import type { CaseRecord } from '@/lib/domain';
import { caseMonth, CASE_FILE_STATUSES, fileStatusOf, MONTH_NAMES, type CaseFilters } from '@/lib/case-browse';
import {SelectList} from './filter-select';
import {arCompare,arNumericCompare,DEFAULT_RULES,type Rules} from '@/lib/domain';
import ExtraFilterFields from './case-extra-filters';
import {NO_EXTRA_FILTERS,describeExtraFilters} from '@/lib/case-browse';

const unique = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => arNumericCompare(a, b));
// The lists behind the filter fields, worked out once per list of cases: the bar is rebuilt on every page switch,
// and sorting thousands of codes and names each time held the switch up.
const optionCache = new WeakMap<CaseRecord[], { years: string[]; codes: string[]; opponents: string[] }>();
export function baseOptions(records: CaseRecord[]) {
  let o = optionCache.get(records);
  if (!o) { o = { years: unique(records.map(c => caseMonth(c.date).slice(0, 4))).reverse(), codes: unique(records.map(c => c.code)), opponents: unique(records.map(c => c.opponent)) }; optionCache.set(records, o); }
  return o;
}
export default function CaseFilterFields({ records, inView, extraBase, rules = DEFAULT_RULES, clients, filters, onChange, onClear, hasFilters, total, alwaysOpen = false, hide = [], extraHide = ['judgmentType', 'result', 'lawyerName'], locked = {}, triggerIn }: {
  records: CaseRecord[]; clients: ClientEntity[]; filters: CaseFilters; onChange: (key: keyof CaseFilters, value: string) => void;
  onClear: () => void; hasFilters: boolean; total: number;
  /** The cases the other choices leave (the section picked on a tile included), which the lawyer and status counts
   *  count (owner, 24 November 2026: «I choose etisalat but the count didn't change»); all of them when not given. */
  inView?: CaseRecord[];
  /** The cases the choices other than the finer filters leave, which those count; `inView` when not given. */
  extraBase?: CaseRecord[]; rules?: Rules;
  /** Employee setup's fixed filter (owner, 30 November 2026): the fields always shown, some left out (the deadlines and
   *  the next session, which change by the day), and the finer filters' own list of what to leave out. */
  alwaysOpen?: boolean; hide?: (keyof CaseFilters)[]; extraHide?: (keyof CaseFilters)[];
  /** An account's fixed filter: its fields are not shown at all; a line says what it sees. */
  locked?: Partial<CaseFilters>;
  /** Where the «تصفية متقدمة» button goes: beside the register's other lists (owner, 8 December 2026: «put the
   *  advanced search beside the other filters»). In its own line under them when not given. */
  triggerIn?: HTMLElement | null;
}) {
  const off = (k: keyof CaseFilters) => hide.includes(k) || !!locked[k];
  const opponentList = useId(), codeList = useId();
  // The detailed fields fold away until asked for, and stay open while one of them is set.
  const [opened, setOpen] = useState(false), open = opened || alwaysOpen, set = [filters.year, filters.month, filters.code, filters.clientEntityId, filters.opponent, filters.lawyerSet, filters.fileStatus, filters.sessions, ...Object.keys(NO_EXTRA_FILTERS).map(k => filters[k as keyof CaseFilters])].filter(Boolean).length;
  const options = useMemo(() => { const base = baseOptions(records);
    return filters.year && !base.years.includes(filters.year) ? { ...base, years: unique([...base.years, filters.year]).reverse() } : base; }, [records, filters.year]);
  // Typing suggestions: only the entries matching what is typed (at most 30). Listing every code and opponent put
  // some 14,000 hidden elements on the page, which the browser restyled on every click.
  const hints = (values: string[], typed: string) => { const t = normalizeSearch(typed); if (!t) return []; const out: string[] = [];
    for (const v of values) { if (normalizeSearch(v).includes(t)) { out.push(v); if (out.length >= 30) break; } } return out; };
  // The lawyer and file-status choices with how many cases each holds, busiest status first (owner, 12 November 2026:
  // «a section here for missing lawyer, and another for all these statuses»).
  const counts = useMemo(() => { const st = new Map<string, number>(), list = inView || records; let none = 0;
    for (const c of list) { if (!String(c.lawyer ?? '').trim()) none++; const k = fileStatusOf(c) || '-'; st.set(k, (st.get(k) || 0) + 1); }
    // A status chosen stays listed, with its count here, even when none of these cases has it.
    if (filters.fileStatus && !st.has(filters.fileStatus)) st.set(filters.fileStatus, 0);
    // Every status the office chooses from is offered, even before a case carries it.
    for (const k of CASE_FILE_STATUSES) if (!st.has(k)) st.set(k, 0);
    return { none, set: list.length - none, statuses: [...st.entries()].sort((a, b) => b[1] - a[1]) }; }, [records, inView, filters.fileStatus]);
  const codeHints = useMemo(() => hints(options.codes, filters.code), [options.codes, filters.code]);
  const opponentHints = useMemo(() => hints(options.opponents, filters.opponent), [options.opponents, filters.opponent]);
  // The client choices, sorted and with same-named files told apart, once per change of the client list.
  const clientOptions = useMemo(() => { const named = new Map<string, number>(); for (const c of clients) named.set(c.name, (named.get(c.name) || 0) + 1);
    return [...clients].sort((a, b) => arCompare(a.name, b.name)).map(c => ({ id: c.id, label: c.name + ((named.get(c.name) || 0) > 1 ? ' · ' + c.id.slice(0, 8) : '') })); }, [clients]);
  // Owner, 8 December 2026 («the filter eats up the entire screen»): the fields open in a side panel over the page,
  // and what is chosen shows as a line of small removable chips, so the list keeps its height.
  const MONTH = (m: string) => MONTH_NAMES[Number(m) - 1] || m;
  const chips: [keyof CaseFilters, string][] = [];
  const core: [keyof CaseFilters, string, (v: string) => string][] = [['year', 'سنة الحكم', v => v], ['month', 'شهر الحكم', MONTH], ['code', 'الكود', v => v],
    ['clientEntityId', 'الموكل', v => clientOptions.find(c => c.id === v)?.label || v], ['opponent', 'الخصم', v => v],
    ['lawyerSet', 'المحامي', v => v === 'none' ? 'بلا محامٍ' : 'مسجل لها محامٍ'], ['fileStatus', 'حالة الملف', v => v === '-' ? 'بلا حالة' : v],
    ['sessions', 'الجلسات', v => ({ week: 'خلال أسبوع', month: 'خلال شهر', upcoming: 'لها جلسة قادمة', none: 'بلا جلسة قادمة' } as Record<string, string>)[v] || v],
    ['adminStatus', 'أعمال إدارية', v => v], ['adminFrom', 'أعمال إدارية من', v => v.split('-').reverse().join('/')], ['adminTo', 'أعمال إدارية إلى', v => v.split('-').reverse().join('/')]];
  for (const [k, l, f] of core) if (filters[k] && !locked[k]) chips.push([k, `${l}: ${f(String(filters[k]))}`]);
  for (const k of Object.keys(NO_EXTRA_FILTERS) as (keyof CaseFilters)[]) if (filters[k] && !locked[k] && !core.some(c => c[0] === k)) chips.push([k, describeExtraFilters({ [k]: filters[k] }) || String(filters[k])]);
  const drawer = open && !alwaysOpen, anyLocked = Object.keys(locked).some(k => locked[k as keyof CaseFilters]);
  const trigger = <button type="button" className={'btn more-filters' + (set ? ' on' : '')} aria-expanded={open} onClick={() => setOpen(o => !o)}>تصفية متقدمة{set ? ` (${set})` : ''}</button>;
  return <div className="case-filters">
    {drawer && <div className="filter-drawer-backdrop" onClick={() => setOpen(false)}/>}
    {open && <div className={drawer ? 'filter-drawer' : undefined} role={drawer ? 'dialog' : undefined} aria-label={drawer ? 'تصفية متقدمة' : undefined}
      onKeyDown={drawer ? e => { if (e.key === 'Escape') setOpen(false); } : undefined}>
    {drawer && <div className="filter-drawer-head"><strong>تصفية متقدمة</strong><span className="muted" aria-live="polite">{total} سجل مطابق</span>
      <button type="button" className="icon-btn" aria-label="إغلاق" onClick={() => setOpen(false)}><X size={16}/></button></div>}
    <div className="case-filter-grid">
      {!off('year') && <label className="field"><span>سنة الحكم</span><SelectList aria-label="سنة الحكم" value={filters.year} onChange={e => onChange('year', e.target.value)}>
        <option value="">كل السنوات</option>{options.years.map(year => <option key={year} value={year}>{year}</option>)}
      </SelectList></label>}
      {!off('month') && <label className="field"><span>شهر الحكم</span><SelectList aria-label="شهر الحكم" value={filters.month} onChange={e => onChange('month', e.target.value)}>
        <option value="">كل الأشهر</option>{MONTH_NAMES.map((month, index) => <option key={month} value={String(index + 1).padStart(2, '0')}>{month}</option>)}
      </SelectList></label>}
      {!off('code') && <label className="field"><span>الكود</span><input value={filters.code} list={codeList} placeholder="الكود أو جزء منه" onChange={e => onChange('code', e.target.value)}/></label>}
      {!off('clientEntityId') && <label className="field"><span>الموكل / الجهة</span><SelectList aria-label="الموكل / الجهة" value={filters.clientEntityId} onChange={e => onChange('clientEntityId',e.target.value)}><option value="">كل الموكلين</option>{clientOptions.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</SelectList></label>}
      {!off('opponent') && <label className="field"><span>الخصم</span><input value={filters.opponent} list={opponentList} placeholder="اسم الخصم أو جزء منه" onChange={e => onChange('opponent', e.target.value)}/></label>}
      {!off('lawyerSet') && <label className="field"><span>المحامي</span><SelectList aria-label="المحامي المسجل" value={filters.lawyerSet || ''} onChange={e => onChange('lawyerSet', e.target.value)}>
        <option value="">الكل</option><option value="none">بلا محامٍ ({counts.none})</option><option value="set">مسجل لها محامٍ ({counts.set})</option></SelectList></label>}
      {!off('fileStatus') && <label className="field"><span>حالة الملف</span><SelectList aria-label="حالة الملف" value={filters.fileStatus || ''} onChange={e => onChange('fileStatus', e.target.value)}>
        <option value="">كل الحالات</option>{counts.statuses.map(([k, n]) => <option key={k} value={k}>{k === '-' ? 'بلا حالة' : k} ({n})</option>)}</SelectList></label>}
      {/* The next session (owner, 24 November 2026: «how many galasat are yet to come»). */}
      {!off('sessions') && <label className="field"><span>الجلسات</span><SelectList aria-label="الجلسات" value={filters.sessions || ''} onChange={e => onChange('sessions', e.target.value)}>
        <option value="">الكل</option><option value="week">جلسة خلال أسبوع</option><option value="month">جلسة خلال شهر</option><option value="upcoming">لها جلسة قادمة</option><option value="none">بلا جلسة قادمة</option></SelectList></label>}
      {/* The judgment's type and result and the lawyer have their own lists above the register; not twice. */}
      <ExtraFilterFields records={extraBase || inView || records} filters={filters} rules={rules} onChange={onChange} hide={[...extraHide, ...hide, ...(Object.keys(locked) as (keyof CaseFilters)[]).filter(k => locked[k])]}/>
    </div>
    {drawer && <div className="filter-drawer-foot">{hasFilters && <button type="button" className="text-link" onClick={onClear}>مسح الكل</button>}
      <button type="button" className="btn primary" onClick={() => setOpen(false)}>عرض {total} سجل</button></div>}
    </div>}
    <datalist id={codeList}>{codeHints.map(value => <option key={value} value={value}/>)}</datalist>
    <datalist id={opponentList}>{opponentHints.map(value => <option key={value} value={value}/>)}</datalist>
    {triggerIn && createPortal(trigger, triggerIn)}
    {(!triggerIn || hasFilters || anyLocked || filters.numberStatus === 'missing') && <div className="case-filter-summary"><div className="actions">
      {!triggerIn && trigger}
      {filters.numberStatus === 'missing' && <button type="button" className="tag amber" onClick={() => onChange('numberStatus', '')}
        aria-label="إلغاء تصفية الأرقام الآلية الناقصة">أرقام آلية تحتاج استكمال <X size={14}/></button>}
      {chips.map(([k, label]) => <button key={k} type="button" className="tag filter-chip" onClick={() => onChange(k, '')} aria-label={`إلغاء ${label}`}>{label} <X size={12}/></button>)}
      <span aria-live="polite">{hasFilters ? `${total} سجل مطابق للتصفية` : 'يمكن الجمع بين عوامل التصفية'}</span>
      {anyLocked && <span className="tag" title="حددها مسؤول المكتب لحسابك، ولا تتغير">تصفية ثابتة لحسابك{describeExtraFilters(locked) ? ': ' + describeExtraFilters(locked) : ''}</span>}</div>
      {hasFilters && <button type="button" className="text-link" onClick={onClear}>مسح عوامل التصفية</button>}
    </div>}
  </div>;
}
