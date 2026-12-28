'use client';
import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, CalendarDays, Printer, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { type CaseRecord, type Procedure, ADMIN_STATUSES, caseCode, formatDate, todayISO } from '@/lib/domain';
import { type ClientEntity, clientName, enrichCase } from '@/lib/clients';
import { isSession } from '@/lib/sessions';
import { EXPERTS, rollSittings, shiftDays } from '@/lib/case-desk';
import { attendsCourt, type Member, type WorkItem } from '@/lib/office';
import { judgmentRollHtml, printHtml } from '@/lib/print';
import { sessionRow, sessionsRollHtml, sittingSeat } from '@/lib/sessions-roll';
import { bySeat } from '@/lib/court-place';
import { matchesCivilId, normalizeSearch } from '@/lib/case-browse';
import { clampPage } from '@/lib/pagination';
import { Choice, Empty, api } from './shared';
import PageNavigation from './page-navigation';
import { PortalButton } from './moj-portal';
import CopyChip from './copy-chip';

/**
 * «سجل الجلسات» and «سجل الأعمال الإدارية» laid out as «سجل الأحكام» (owner, 12 December 2026: «same layout, buttons
 * everything»): the same number strip in titled boxes, the same search and filters, the same table with sortable heads
 * and a box to tick each row, and the same page numbers. A row is one sitting or one administrative work.
 */
type Props = {
  records: CaseRecord[]; clients: ClientEntity[]; work: WorkItem[]; members: Member[];
  canEdit: boolean; canExport: boolean; printedBy: string;
  onOpen: (c: CaseRecord) => void; onSaved: (c: CaseRecord) => void;
  /** The full sittings roll window, with its columns, rules and preview. */
  onRoll?: () => void;
};
const PAGE = 20;
const ref = (c: CaseRecord) => caseCode(c) || c.autoNumber || 'بلا كود';
type Sort<K extends string> = { key: K; dir: 1 | -1 };

function printTable(title: string, sub: string, headers: string[], rows: string[][], by: string, widths: number[]) {
  if (!printHtml(judgmentRollHtml(title, sub, headers, [['', rows.map(r => r.map(c => [c || '—', ''] as [string, string]))]], formatDate(todayISO()), by, widths)))
    toast.error('اسمح بالنوافذ المنبثقة للطباعة.');
}
async function saveCase(c: CaseRecord, clients: ClientEntity[]) {
  const d = await api('/api/cases', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ case: c }) });
  return enrichCase(d.case, clients);
}

/** The register's strip: titled boxes of numbers, each a button that picks its rows. */
function Strip({ label, groups }: { label: string; groups: [string, [string, number, boolean, () => void][]][] }) {
  return <section className="calm-sum sum-boxes" aria-label={label}>
    {groups.filter(([, items]) => items.length).map(([title, items]) => <div key={title} className="sum-group" role="group" aria-label={title}>
      <span className="sum-group-title">{title}</span>
      <div className="sum-group-items">{items.map(([name, n, on, pick]) => <button key={name} type="button" className="sum-chip" aria-pressed={on} onClick={pick}><b>{n}</b>{' '}<span>{name}</span></button>)}</div>
    </div>)}
  </section>;
}
/** The register's first two cells: the automatic number with the code under it, and the client over the opponent. */
function CaseCells({ c, open }: { c: CaseRecord; open: (e: React.MouseEvent) => void }) {
  return <>
    <TableCell className="case-id" data-label="القضية">
      <button className="number-link" aria-label={'فتح القضية ' + ref(c)} title="فتح ملف القضية" onClick={open}>{c.autoNumber || 'استكمال الرقم'}</button>
      <small className="mono">{caseCode(c) || 'بلا كود'}</small>
      {c.autoNumber && <span className="portal-pair"><PortalButton autoNumber={c.autoNumber}/><CopyChip label="الرقم الآلي" value={c.autoNumber} iconOnly/></span>}
    </TableCell>
    <TableCell className="party">
      <strong>{clientName(c)}{c.clientContactName && <small className="case-contact-name">{c.clientContactName}</small>}</strong>
      <small>{c.opponent}{c.role ? ' · صفة الموكل: ' + c.role : ''}</small>
    </TableCell>
  </>;
}
function useTable<K extends string>(first: Sort<K>) {
  const [sort, setSort] = useState<Sort<K>>(first), [page, setPage] = useState(1), [picked, setPicked] = useState<Set<string>>(new Set());
  const head = (label: string, key?: K) => {
    if (!key) return <TableHead>{label}</TableHead>;
    const on = sort.key === key, Icon = !on ? ArrowUpDown : sort.dir === 1 ? ArrowUp : ArrowDown;
    return <TableHead aria-sort={on ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className={'sort-head' + (on ? ' on' : '')} onClick={() => { setSort(on ? { key, dir: sort.dir === 1 ? -1 : 1 } : { key, dir: 1 }); setPage(1); }}>{label}<Icon aria-hidden size={13}/></button>
    </TableHead>;
  };
  const pick = (ids: string[], on: boolean) => setPicked(old => { const next = new Set(old); for (const id of ids) { if (on) next.add(id); else next.delete(id); } return next; });
  return { sort, page, setPage, picked, setPicked, head, pick };
}
const rowOpen = (c: CaseRecord, onOpen: (c: CaseRecord) => void) => (e: React.MouseEvent) => {
  if ((e.target as HTMLElement).closest('button,a,input,select,textarea,label') && !(e.target as HTMLElement).closest('.number-link')) return;
  if (window.getSelection()?.toString()) return;
  onOpen(c);
};
const compare = (a: string, b: string) => a.localeCompare(b, 'ar');

type SitKey = 'date' | 'number' | 'client' | 'court' | 'lawyer';
export function SittingsRegister(p: Props) {
  const today = todayISO();
  const all = useMemo(() => rollSittings(p.records, p.work, today, '9999-12-31').map(s => {
    const w = p.work.find(x => x.caseId === s.c.id && x.kind === 'hearing' && x.dueDate === s.date && x.status !== 'cancelled');
    const m = w?.assigneeId ? p.members.find(x => x.id === w.assigneeId) : undefined;
    const place = s.place ? [s.place.courthouse, s.place.floor && 'الدور ' + s.place.floor, s.place.room && 'مكتب ' + s.place.room].filter(Boolean).join(' · ') : '';
    return { ...s, id: s.c.id + '|' + s.date + '|' + s.venue, staff: attendsCourt(m) ? m!.displayName || m!.username : '', place, lastText: s.last ? String(s.last.decision || s.last.text || '') : '' };
  }), [p.records, p.work, p.members, today]);
  const [search, setSearch] = useState(''), [court, setCourt] = useState(''), [lawyer, setLawyer] = useState(''), [need, setNeed] = useState('');
  const [span, setSpan] = useState(''), [venue, setVenue] = useState(''), [attend, setAttend] = useState('');
  const t = useTable<SitKey>({ key: 'date', dir: 1 });
  const week = shiftDays(today, 7), month = shiftDays(today, 30);
  const inSpan = (d: string, s: string) => !s || (s === 'today' ? d === today : s === 'week' ? d <= week : d <= month);
  const base = all.filter(s => {
    if (court && s.court !== court) return false;
    if (lawyer && String(s.c.lawyer || '') !== lawyer) return false;
    if (need && s.required !== need) return false;
    const q = normalizeSearch(search);
    return !q || normalizeSearch([s.c.autoNumber, caseCode(s.c), clientName(s.c), s.c.opponent, s.court, s.required, s.lastText].join(' ')).includes(q) || matchesCivilId(s.c, q);
  });
  const rows = base.filter(s => inSpan(s.date, span) && (!venue || (venue === 'experts') === (s.venue === EXPERTS)) && (!attend || (attend === 'yes') === !!s.staff));
  const key = (s: typeof rows[number]) => t.sort.key === 'date' ? s.date + ' ' + s.time : t.sort.key === 'number' ? String(s.c.autoNumber || '') : t.sort.key === 'client' ? clientName(s.c) || '' : t.sort.key === 'court' ? s.court : String(s.c.lawyer || '');
  const sorted = [...rows].sort((a, b) => compare(key(a), key(b)) * t.sort.dir || a.date.localeCompare(b.date));
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE)), current = clampPage(t.page, pages), shown = sorted.slice((current - 1) * PAGE, current * PAGE);
  const needs = [...new Map(base.map(s => [s.required, 0])).keys()].filter(Boolean);
  const topNeeds = needs.map(n => [n, base.filter(s => s.required === n).length] as const).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const toggle = (now: string, set: (v: string) => void, v: string) => () => { set(now === v ? '' : v); t.setPage(1); };
  // The ticked sittings print as the roll does: each day a table, by court, floor and office.
  const printPicked = () => {
    if (!p.canExport) return;
    const list = sorted.filter(s => t.picked.has(s.id)).map(s => ({ s, seat: sittingSeat(s) })).sort((a, b) => a.s.date.localeCompare(b.s.date) || bySeat(a.seat, b.seat));
    const days = [...new Set(list.map(x => x.s.date))];
    if (!printHtml(sessionsRollHtml('رول الجلسات', 'جلسات محددة', days.map(d => [formatDate(d), list.filter(x => x.s.date === d).map(x => sessionRow(x.s))]), formatDate(today)))) toast.error('اسمح بالنوافذ المنبثقة للطباعة.');
  };
  const allPicked = shown.length > 0 && shown.every(s => t.picked.has(s.id));
  return <>
    <Strip label="ملخص الجلسات" groups={[
      ['الفترة', [['اليوم', base.filter(s => s.date === today).length, span === 'today', toggle(span, setSpan, 'today')], ['خلال أسبوع', base.filter(s => s.date <= week).length, span === 'week', toggle(span, setSpan, 'week')], ['خلال شهر', base.filter(s => s.date <= month).length, span === 'month', toggle(span, setSpan, 'month')], ['كلها', base.length, !span, () => { setSpan(''); t.setPage(1); }]]],
      ['الجهة', [['المحكمة', base.filter(s => s.venue !== EXPERTS).length, venue === 'court', toggle(venue, setVenue, 'court')], ['الخبراء', base.filter(s => s.venue === EXPERTS).length, venue === 'experts', toggle(venue, setVenue, 'experts')]]],
      ['المطلوب للجلسة', topNeeds.map(([n, c]) => [n, c, need === n, toggle(need, setNeed, n)] as [string, number, boolean, () => void])],
      ['الحضور', [['مكلف بالحضور', base.filter(s => s.staff).length, attend === 'yes', toggle(attend, setAttend, 'yes')], ['دون مكلف', base.filter(s => !s.staff).length, attend === 'no', toggle(attend, setAttend, 'no')]]],
    ]}/>
    <section className="panel list-desk-panel body-boxes">
      <i className="body-title" data-title="البحث والتصفية" aria-hidden/>
      <div className="toolbar">
        <div className="searchbox"><Search/><input placeholder="ابحث بالكود، الرقم الآلي، الموكل، المحكمة…" value={search} onChange={e => { setSearch(e.target.value); t.setPage(1); }} aria-label="بحث في الجلسات"/></div>
        <Choice className="filter" label="كل المحاكم" empty="كل المحاكم" value={court} onChange={v => { setCourt(v); t.setPage(1); }} options={[...new Set(all.map(s => s.court))].filter(Boolean).sort(compare)}/>
        <Choice className="filter" label="كل المحامين" empty="كل المحامين" value={lawyer} onChange={v => { setLawyer(v); t.setPage(1); }} options={[...new Set(all.map(s => String(s.c.lawyer || '')))].filter(Boolean).sort(compare)}/>
        <Choice className="filter" label="كل المطلوب" empty="كل المطلوب" value={need} onChange={v => { setNeed(v); t.setPage(1); }} options={needs.sort(compare)}/>
        {p.onRoll && <button type="button" className="icon-btn" title="رول الجلسات للطباعة" aria-label="رول الجلسات للطباعة" onClick={p.onRoll}><Printer/></button>}
      </div>
      <i className="body-title" data-title="الجلسات" aria-hidden/>
      {!shown.length ? <Empty title="لا جلسات قادمة" text="غيّر البحث أو التصفية."/> : <div className="table-wrap">
        {t.picked.size > 0 && <div className="pick-bar" role="status"><b>تم تحديد {t.picked.size} جلسة</b>{p.canExport && <button className="btn primary" onClick={printPicked}><Printer/> طباعة المحدد</button>}<button className="btn" onClick={() => t.setPicked(new Set())}>إلغاء التحديد</button></div>}
        <Table className="case-table case-table-rows register-rows">
          <TableHeader><TableRow>
            <TableHead className="pick-cell"><input type="checkbox" aria-label="تحديد كل جلسات هذه الصفحة" checked={allPicked} onChange={e => t.pick(shown.map(s => s.id), e.target.checked)}/></TableHead>
            {t.head('القضية', 'number')}{t.head('الموكل / الخصم', 'client')}{t.head('موعد الجلسة', 'date')}{t.head('المحكمة / الدائرة', 'court')}{t.head('الجلسة السابقة')}{t.head('المطلوب للجلسة')}{t.head('المحامي', 'lawyer')}{t.head('الحضور')}
          </TableRow></TableHeader>
          <TableBody>{shown.map(s => <TableRow key={s.id} className={'case-row' + (t.picked.has(s.id) ? ' picked' : '')} onClick={rowOpen(s.c, p.onOpen)}>
            <TableCell className="pick-cell"><input type="checkbox" aria-label={'تحديد جلسة ' + ref(s.c)} checked={t.picked.has(s.id)} onChange={e => t.pick([s.id], e.target.checked)}/></TableCell>
            <CaseCells c={s.c} open={e => { e.stopPropagation(); p.onOpen(s.c); }}/>
            <TableCell className="case-when" data-label="موعد الجلسة"><span className="mono">{formatDate(s.date)}</span>{s.date === today ? <span className="hearing-chip today"><CalendarDays aria-hidden size={12}/>اليوم</span> : s.time && <small className="case-type">{s.time}</small>}</TableCell>
            <TableCell data-label="المحكمة / الدائرة"><strong className="register-strong">{s.court || '—'}</strong>{(s.place || s.venue === EXPERTS) && <small className="register-small">{s.venue === EXPERTS ? EXPERTS : s.place}</small>}</TableCell>
            <TableCell className="case-story" data-label="الجلسة السابقة">{s.last ? <span className="line-story" title={s.lastText}>{formatDate(String(s.last.date || ''))}: {s.lastText || '—'}</span> : <span className="muted">—</span>}</TableCell>
            <TableCell className="case-story" data-label="المطلوب للجلسة"><span className="line-story" title={s.required}>{s.required || '—'}</span></TableCell>
            <TableCell className="case-lawyer" data-label="المحامي">{String(s.c.lawyer || '') || <span className="muted">—</span>}</TableCell>
            <TableCell className="case-status" data-label="الحضور">{s.staff ? <span className="tag green">{s.staff}</span> : <span className="tag amber">دون مكلف</span>}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </div>}
      <i className="body-title" data-title="الصفحات" aria-hidden/>
      <PageNavigation page={current} pages={pages} total={sorted.length} onChange={t.setPage}/>
    </section>
  </>;
}

type WorkKey = 'date' | 'number' | 'client' | 'who' | 'followup';
const TONES: Record<string, string> = { 'منجز': 'green', 'مؤجل': 'amber', 'غير منجز': 'red' };
export function AdminRegister(p: Props) {
  const today = todayISO();
  const all = useMemo(() => p.records.flatMap(c => (c.procedures || []).filter(x => !isSession(x)).map(w => ({ c, w, id: c.id + '|' + w.id }))), [p.records]);
  const [search, setSearch] = useState(''), [who, setWho] = useState(''), [status, setStatus] = useState(''), [span, setSpan] = useState(''), [follow, setFollow] = useState('');
  const [busy, setBusy] = useState('');
  const t = useTable<WorkKey>({ key: 'date', dir: -1 });
  const statusOf = (w: Procedure) => String(w.status || '');
  const weekAgo = shiftDays(today, -7), monthStart = today.slice(0, 8) + '01';
  const base = all.filter(({ c, w }) => {
    if (who && String(w.lawyer || '').trim() !== who) return false;
    const q = normalizeSearch(search);
    return !q || normalizeSearch([c.autoNumber, caseCode(c), clientName(c), c.opponent, w.text, w.lawyer].join(' ')).includes(q) || matchesCivilId(c, q);
  });
  const inSpan = (d: string) => !span || (span === 'today' ? d === today : span === 'week' ? d >= weekAgo && d <= today : d >= monthStart && d <= today);
  const late = (w: Procedure) => !!w.followup && w.followup < today && statusOf(w) !== 'منجز';
  const inFollow = (w: Procedure) => !follow || (follow === 'today' ? w.followup === today : follow === 'late' ? late(w) : !!w.followup && w.followup > today);
  const rows = base.filter(({ w }) => (!status || (status === '-' ? !statusOf(w) : statusOf(w) === status)) && inSpan(String(w.date || '')) && inFollow(w));
  const key = ({ c, w }: typeof rows[number]) => t.sort.key === 'date' ? String(w.date || '') : t.sort.key === 'number' ? String(c.autoNumber || '') : t.sort.key === 'client' ? clientName(c) || '' : t.sort.key === 'who' ? String(w.lawyer || '') : String(w.followup || '');
  const sorted = [...rows].sort((a, b) => compare(key(a), key(b)) * t.sort.dir);
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE)), current = clampPage(t.page, pages), shown = sorted.slice((current - 1) * PAGE, current * PAGE);
  const toggle = (now: string, set: (v: string) => void, v: string) => () => { set(now === v ? '' : v); t.setPage(1); };
  async function setWork(c: CaseRecord, w: Procedure, next: string) {
    setBusy(w.id);
    try { p.onSaved(await saveCase({ ...c, procedures: c.procedures.map(x => x.id === w.id ? { ...x, status: next } : x) }, p.clients)); toast.success(`«${next}»: ${ref(c)}`); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(''); }
  }
  const headers = ['التاريخ', 'القضية', 'الأطراف', 'العمل', 'المسؤول', 'موعد المتابعة', 'الحالة'];
  const line = ({ c, w }: typeof rows[number]) => [formatDate(String(w.date || '')), ref(c), `${clientName(c) || '—'} ضد ${c.opponent || '—'}`, String(w.text || ''), String(w.lawyer || ''), w.followup ? formatDate(w.followup) : '', statusOf(w) || 'بلا حالة'];
  const doPrint = (list: typeof rows, sub: string) => p.canExport && printTable('رول الأعمال الإدارية', sub, headers, list.map(line), p.printedBy, [10, 10, 20, 26, 12, 10, 10]);
  const allPicked = shown.length > 0 && shown.every(r => t.picked.has(r.id));
  const count = (s: string) => base.filter(({ w }) => s === '-' ? !statusOf(w) : statusOf(w) === s).length;
  return <>
    <Strip label="ملخص الأعمال الإدارية" groups={[
      ['الحالة', [...[...ADMIN_STATUSES].reverse().map(s => [s, count(s), status === s, toggle(status, setStatus, s)] as [string, number, boolean, () => void]), ['بلا حالة', count('-'), status === '-', toggle(status, setStatus, '-')]]],
      ['تاريخ العمل', [['اليوم', base.filter(({ w }) => w.date === today).length, span === 'today', toggle(span, setSpan, 'today')], ['آخر أسبوع', base.filter(({ w }) => String(w.date || '') >= weekAgo && String(w.date || '') <= today).length, span === 'week', toggle(span, setSpan, 'week')], ['هذا الشهر', base.filter(({ w }) => String(w.date || '') >= monthStart && String(w.date || '') <= today).length, span === 'month', toggle(span, setSpan, 'month')], ['كلها', base.length, !span, () => { setSpan(''); t.setPage(1); }]]],
      ['المتابعة', [['متابعات اليوم', base.filter(({ w }) => w.followup === today).length, follow === 'today', toggle(follow, setFollow, 'today')], ['متأخرة', base.filter(({ w }) => late(w)).length, follow === 'late', toggle(follow, setFollow, 'late')], ['قادمة', base.filter(({ w }) => !!w.followup && w.followup > today).length, follow === 'ahead', toggle(follow, setFollow, 'ahead')]]],
    ]}/>
    <section className="panel list-desk-panel body-boxes">
      <i className="body-title" data-title="البحث والتصفية" aria-hidden/>
      <div className="toolbar">
        <div className="searchbox"><Search/><input placeholder="ابحث بالكود، الرقم الآلي، الموكل، العمل…" value={search} onChange={e => { setSearch(e.target.value); t.setPage(1); }} aria-label="بحث في الأعمال الإدارية"/></div>
        <Choice className="filter" label="كل المسؤولين" empty="كل المسؤولين" value={who} onChange={v => { setWho(v); t.setPage(1); }} options={[...new Set(all.map(({ w }) => String(w.lawyer || '').trim()))].filter(Boolean).sort(compare)}/>
        <Choice className="filter" label="كل الحالات" empty="كل الحالات" value={status === '-' ? '' : status} onChange={v => { setStatus(v); t.setPage(1); }} options={[...ADMIN_STATUSES]}/>
        {p.canExport && <button type="button" className="icon-btn" title="طباعة الأعمال المعروضة" aria-label="طباعة الأعمال المعروضة" disabled={!sorted.length} onClick={() => doPrint(sorted, `${sorted.length} عمل`)}><Printer/></button>}
      </div>
      <i className="body-title" data-title="الأعمال الإدارية" aria-hidden/>
      {!shown.length ? <Empty title="لا أعمال إدارية" text="غيّر البحث أو التصفية."/> : <div className="table-wrap">
        {t.picked.size > 0 && <div className="pick-bar" role="status"><b>تم تحديد {t.picked.size} عمل</b>{p.canExport && <button className="btn primary" onClick={() => doPrint(sorted.filter(r => t.picked.has(r.id)), `${t.picked.size} عمل محدد`)}><Printer/> طباعة المحدد</button>}<button className="btn" onClick={() => t.setPicked(new Set())}>إلغاء التحديد</button></div>}
        <Table className="case-table case-table-rows register-rows">
          <TableHeader><TableRow>
            <TableHead className="pick-cell"><input type="checkbox" aria-label="تحديد كل أعمال هذه الصفحة" checked={allPicked} onChange={e => t.pick(shown.map(r => r.id), e.target.checked)}/></TableHead>
            {t.head('القضية', 'number')}{t.head('الموكل / الخصم', 'client')}{t.head('تاريخ العمل', 'date')}{t.head('العمل')}{t.head('المسؤول', 'who')}{t.head('موعد المتابعة', 'followup')}{t.head('الحالة')}
          </TableRow></TableHeader>
          <TableBody>{shown.map(({ c, w, id }) => <TableRow key={id} className={'case-row' + (t.picked.has(id) ? ' picked' : '')} onClick={rowOpen(c, p.onOpen)}>
            <TableCell className="pick-cell"><input type="checkbox" aria-label={'تحديد عمل ' + ref(c)} checked={t.picked.has(id)} onChange={e => t.pick([id], e.target.checked)}/></TableCell>
            <CaseCells c={c} open={e => { e.stopPropagation(); p.onOpen(c); }}/>
            <TableCell className="case-when" data-label="تاريخ العمل"><span className="mono">{formatDate(String(w.date || ''))}</span></TableCell>
            <TableCell className="case-story" data-label="العمل"><span className="line-story" title={String(w.text || '')}>{String(w.text || '') || '—'}</span></TableCell>
            <TableCell className="case-lawyer" data-label="المسؤول">{String(w.lawyer || '') || <span className="muted">—</span>}</TableCell>
            <TableCell className="case-when" data-label="موعد المتابعة">{w.followup ? <span className={'mono' + (late(w) ? ' register-late' : '')}>{formatDate(w.followup)}</span> : <span className="muted">—</span>}</TableCell>
            <TableCell className="case-status admin-roll-status" data-label="الحالة">{p.canEdit
              ? <Choice label={'حالة العمل ' + ref(c)} empty="بلا حالة" value={statusOf(w)} onChange={v => { if (busy !== w.id && v && v !== statusOf(w)) void setWork(c, w, v); }} options={[...ADMIN_STATUSES]}/>
              : <span className={'tag ' + (TONES[statusOf(w)] || '')}>{statusOf(w) || 'بلا حالة'}</span>}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </div>}
      <i className="body-title" data-title="الصفحات" aria-hidden/>
      <PageNavigation page={current} pages={pages} total={sorted.length} onChange={t.setPage}/>
    </section>
  </>;
}
