'use client';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, LoaderCircle, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { type CaseRecord, caseCode, formatDate, todayISO } from '@/lib/domain';
import { clientName } from '@/lib/clients';
import { rollSittings, shiftDays } from '@/lib/case-desk';
import type { WorkItem } from '@/lib/office';
import { officeRequest } from '@/lib/local-auth';
import { onLiveSettled } from '@/lib/live';
import { glide } from '@/lib/glide';
import { printHtml } from '@/lib/print';
import { plainName } from '@/lib/staff-accounts';
import { weekday } from '@/lib/team-day';
import { personRollsHtml, sessionRow } from '@/lib/sessions-roll';
import { byPerson, distribution, groupsOf, isFar, missing, offered, shared, shortNames, SLOTS, slotsOf, tally, toSave, twoPlaces, wanted, whereOf, type DistRow, type Names, type RollHearing, type RollPerson, type Slot } from '@/lib/roll-distribution';
import { FilterBox, type FilterOption } from './filter-select';
import { DateField } from './shared';
import { useLook } from '@/lib/use-look';

/**
 * «توزيع الرول» (the office's boss, 30 December 2026): the sittings of a day, each with the lawyer who attends it, the
 * adviser who attends it and the administrator who follows its decision. Names are suggested; one press approves them all.
 * A lead has the columns of the people under them and those people alone (the owner, 31 December 2026: «a boss lawyer …
 * can choose only lawyers and can't see the rest»); a sitting whose file is not theirs shows what a roll says of it.
 */
type Data = { people: RollPerson[]; hearings: RollHearing[]; /** The columns given here; all of them when it is not said. */ slots?: Slot[]; mayEdit?: boolean; /** What a roll says of the cases this account does not open. */ cases?: CaseRecord[] };
const MANY: Record<Slot, string> = { lawyer: 'المحامون', counsel: 'المستشارون', clerk: 'الإداريون' }, ONE: Record<Slot, string> = { lawyer: 'محامٍ', counsel: 'مستشار', clerk: 'إداري' };
const sittings = (n: number) => n === 1 ? 'جلسة واحدة' : n === 2 ? 'جلستان' : n <= 10 ? `${n} جلسات` : `${n} جلسة`;
const BACK = 21, AHEAD = 31;
const columnsOf = (d: Data | null) => SLOTS.filter(([s]) => !d?.slots || d.slots.includes(s));

export default function RollDistribute({ records: own, work, canEdit: editsCases, canExport, onOpen, onChanged }: { records: CaseRecord[]; work: WorkItem[]; canEdit: boolean; canExport: boolean; onOpen: (c: CaseRecord) => void; onChanged: () => void }) {
  const desk = useLook() === 'desk', today = todayISO();
  // The roll is handed out ahead: the page opens on the next day that has sittings.
  const [date, setDate] = useState(() => rollSittings(own, work, shiftDays(today, 1), '9999-12-31')[0]?.date || shiftDays(today, 1));
  const [data, setData] = useState<Data | null>(null), [span, setSpan] = useState<[string, string]>(['', '']), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [edits, setEdits] = useState<Record<string, Partial<Names>>>({}), [only, setOnly] = useState('');
  const asked = useRef(0), chosen = useRef(false);
  const load = useCallback(async (day: string) => {
    const turn = ++asked.current, from = shiftDays(day, -BACK), to = shiftDays(day, AHEAD);
    try { const d = await officeRequest<Data>('roll_days', { from, to }); if (turn !== asked.current) return; setData(d); setSpan([from, to]); setError('');
      // The first day with sittings, once those of other files are known too.
      if (!chosen.current) { chosen.current = true; const files = d.cases || [], first = files.length ? rollSittings(files, d.hearings, shiftDays(todayISO(), 1), '9999-12-31')[0]?.date : ''; if (first) setDate(now => now === day && (first < day || !d.hearings.some(h => h.dueDate === day)) ? first : now); } }
    catch (e) { if (turn === asked.current) setError(e instanceof Error ? e.message : 'تعذر تحميل التوزيع.'); }
  }, []);
  const inSpan = !!data && date >= span[0] && date <= span[1];
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the names arrive from the office after the page opens
  useEffect(() => { if (!inSpan) void load(date); }, [inSpan, date, load]);
  // A colleague's change to a sitting or to its names is read again.
  useEffect(() => onLiveSettled('office', () => void load(date)), [date, load]);

  const people = useMemo(() => data?.people || [], [data]), mine = useMemo(() => new Set(own.map(c => c.id)), [own]);
  const records = useMemo(() => data?.cases?.length ? [...own, ...data.cases.filter(c => !mine.has(c.id))] : own, [own, mine, data]);
  const part = !!data?.slots, COLS = columnsOf(data), cols = COLS.map(([s]) => s), canEdit = data?.mayEdit ?? editsCases;
  const rows = useMemo(() => inSpan ? distribution(records, data!.hearings, date, data!.people) : [], [records, data, date, inSpan]);
  const names = useMemo(() => new Map(rows.map(r => [r.id, { ...r.names, ...edits[date + '|' + r.id] }])), [rows, edits, date]);
  const short = useMemo(() => shortNames(people), [people]);
  const lists = useMemo(() => Object.fromEntries(SLOTS.map(([slot]) => [slot, offered(people, slot, part).map((p): FilterOption => ({ value: p.id, label: plainName(p.name) }))])) as Record<Slot, FilterOption[]>, [people, part]);
  const known = useMemo(() => new Set(people.map(p => p.id)), [people]);
  const two = useMemo(() => twoPlaces(rows, names), [rows, names]), changed = useMemo(() => toSave(rows, names, columnsOf(data).map(([s]) => s)), [rows, names, data]);
  // A lead is told of the sittings that wait for somebody of theirs.
  const without = rows.filter(r => cols.includes(r.lead) && missing(names.get(r.id)!)), atCourt = without.filter(r => r.lead === 'lawyer').length, away = without.length - atCourt;

  const [slotOnly, idOnly] = only.split(':') as [Slot | 'missing' | 'two' | '', string?];
  const shown = !only ? rows : rows.filter(r => slotOnly === 'missing' ? missing(names.get(r.id)!) && r.lead === idOnly : slotOnly === 'two' ? SLOTS.some(([s]) => s !== 'clerk' && two.people.has(names.get(r.id)![s])) : names.get(r.id)![slotOnly as Slot] === idOnly);
  const put = (list: DistRow[], slot: Slot, id: string) => setEdits(old => { const next = { ...old }; for (const r of list) { if (isFar(names.get(r.id)![slot])) continue; const k = date + '|' + r.id; next[k] = { ...next[k], [slot]: id }; } return next; });
  const go = (d: string) => glide(() => { chosen.current = true; setDate(d); setOnly(''); });

  async function approve() {
    setBusy(true);
    try {
      const { saved } = await officeRequest<{ saved: number }>('roll_save', { date, rows: changed });
      setEdits(old => Object.fromEntries(Object.entries(old).filter(([k]) => !k.startsWith(date + '|'))));
      toast.success(`اعتُمد توزيع ${weekday(date)} ${formatDate(date)} (${sittings(saved)}).${without.length ? ` بقي بلا اسم: ${sittings(without.length)}.` : ''}`);
      await load(date); onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر اعتماد التوزيع.'); void load(date); }
    finally { setBusy(false); }
  }
  function print() {
    const list = byPerson(rows, names, people).map(({ person, rows: mine }) => ({ name: person.name, job: SLOTS.filter(([s]) => mine.some(r => names.get(r.id)![s] === person.id)).map(([s]) => ONE[s]).join(' و'),
      rows: mine.map(r => { const n = names.get(r.id)!, who = r.lead === 'counsel' ? n.counsel || n.lawyer : n.lawyer || n.counsel; return sessionRow({ ...r.s, staff: plainName(people.find(p => p.id === who)?.name || '') }); }) }));
    if (!list.length) { toast.error('لا أسماء على جلسات هذا اليوم بعد.'); return; }
    if (!printHtml(personRollsHtml(date, list, formatDate(today)))) { toast.error('اسمح بالنوافذ المنبثقة للطباعة.'); return; }
    if (changed.length) toast.info('طُبعت الأسماء الظاهرة، ولم يُعتمد التوزيع بعد.');
  }

  const chip = (key: string, n: number, label: string, tone = '', title = label) => <button key={key} type="button" className={'sum-chip' + (tone && n ? ' ' + tone : '')} aria-pressed={only === key} disabled={!n && only !== key} title={title} onClick={() => setOnly(only === key ? '' : key)}><b>{n}</b>{' '}<span>{label}</span></button>;
  const strip = <section className="calm-sum sum-boxes dist-sum" aria-label="توزيع اليوم">
    {COLS.map(([slot]) => { const n = tally(rows, names, slot), who = people.filter(p => slotsOf(p).includes(slot) || n.has(p.id));
      return who.length > 0 && <div key={slot} className="sum-group" role="group" aria-label={MANY[slot]}><span className="sum-group-title">{MANY[slot]}</span><div className="sum-group-items">{who.map(p => chip(slot + ':' + p.id, n.get(p.id) || 0, short.get(p.id)!, '', plainName(p.name)))}</div></div>; })}
    <div className="sum-group" role="group" aria-label="تنبيه"><span className="sum-group-title">تنبيه</span><div className="sum-group-items">{cols.includes('lawyer') && chip('missing:lawyer', atCourt, 'بلا محامٍ', 't-red')}{away > 0 && chip('missing:counsel', away, 'بلا مستشار', 't-red')}{chip('two:', two.people.size, 'في مكانين', 't-amber warm', 'مكلف بالحضور في مكانين في اليوم نفسه')}</div></div>
  </section>;

  const pickOf = (r: DistRow, [slot, label]: [Slot, string]) => { const n = names.get(r.id)!, id = n[slot], need = slot === r.lead && missing(n), opt = !id && !wanted(r, slot), twice = two.at.has(r.id + '|' + slot);
    if (isFar(id)) return <td key={slot} className="dist-who" data-label={label}><span className="dist-far" title="عليها اسم من خارج فريقك">من فريق آخر</span></td>;
    return <td key={slot} className="dist-who" data-label={label}><FilterBox label={label + ' للقضية ' + (caseCode(r.s.c) || r.s.c.autoNumber || '')} value={id} disabled={!canEdit} className={need ? 'need' : opt ? 'opt' : twice ? 'twice' : ''}
      options={id && !known.has(id) ? [{ value: id, label: 'حساب غير فعال' }, ...lists[slot]] : lists[slot]} empty={need || slot === 'clerk' ? 'اختر اسماً' : '—'} onChange={v => put([r], slot, v)}/></td>; };
  const allOf = (list: DistRow[], [slot, label]: [Slot, string], group: string) => { const id = shared(list, names, slot), used = list.some(r => wanted(r, slot)) || !!id || id === null;
    return <td key={slot} className="dist-who" data-label={label}><FilterBox label={`${label} لكل جلسات ${group}`} value={id || ''} disabled={!canEdit} className={'all' + (used ? '' : ' opt')} options={lists[slot]} empty={id === null ? 'أكثر من اسم' : used ? 'اختر اسماً' : '—'} onChange={v => put(list, slot, v)}/></td>; };
  const row = (r: DistRow) => { const { seat, s } = r, where = whereOf(r);
    return <tr key={r.id}><td className="dist-n" data-label="الدور">{seat.floor || '—'}</td><td className="dist-n" data-label="المكتب">{seat.office || '—'}</td>
      <td className="dist-code" data-label="الكود">{mine.has(s.c.id) ? <button type="button" title="فتح ملف القضية" aria-label={'فتح القضية ' + (caseCode(s.c) || s.c.autoNumber || '')} onClick={() => onOpen(s.c)}>{caseCode(s.c) || '—'}</button> : <b>{caseCode(s.c) || '—'}</b>}</td>
      <td className="dist-party" title={`${clientName(s.c) || ''} ضد ${s.c.opponent || '—'}`}><b>{clientName(s.c) || '—'}</b> <small>ضد {s.c.opponent || '—'}</small></td>
      <td className="dist-where" data-label="الدائرة" title={where}>{where || '—'}{s.time && <> · <b>{s.time}</b></>}</td><td className="dist-next" data-label="الجلسة القادمة" title={s.said || ''}>{s.said || '—'}</td>{COLS.map(x => pickOf(r, x))}</tr>; };
  const next = !rows.length && inSpan ? rollSittings(records, data!.hearings, shiftDays(date, 1), '9999-12-31')[0]?.date : '';
  const table = !inSpan ? <p role="status" className="dist-empty">{error ? <>{error} <button type="button" className="text-link" onClick={() => void load(date)}>إعادة المحاولة</button></> : 'جارٍ تحميل التوزيع…'}</p>
    : !rows.length ? <p className="dist-empty">لا جلسات في هذا اليوم.{next && <> <button type="button" className="text-link" onClick={() => go(next)}>إلى {weekday(next)} {formatDate(next)}</button></>}</p>
    : <table><thead><tr><th className="dist-n">الدور</th><th className="dist-n">المكتب</th><th>الكود</th><th>الموكل / الخصم</th><th>الدائرة</th><th>الجلسة القادمة</th>{COLS.map(([s, l]) => <th key={s} className="dist-who">{l}</th>)}</tr></thead>
      {groupsOf(shown).map(([group, list]) => <tbody key={group}><tr className="dist-group"><td colSpan={5}><b>{group}</b> <small>{sittings(list.length)}</small></td><td className="dist-all"><small>الكل</small></td>{COLS.map(x => allOf(list, x, group))}</tr>{list.map(row)}</tbody>)}</table>;

  return <div className={'list-desk dist-desk' + (part ? ' part' : '')}>
    <div className="page-head"><div><div className="eyebrow">MAWATHEEQ / WORKSPACE</div><h1>توزيع الرول</h1><p className="subtitle">{part ? 'جلسات اليوم على فريقك' : 'من يحضر كل جلسة ومن يتابع قرارها'}</p></div>
      <div className="actions"><div className="dist-day" role="group" aria-label="اليوم"><button type="button" className="icon-btn" aria-label="اليوم السابق" onClick={() => go(shiftDays(date, -1))}><ChevronRight size={16}/></button><span>{weekday(date)}</span><DateField label="اختر يوماً" value={date} onChange={v => v && go(v)}/><button type="button" className="icon-btn" aria-label="اليوم التالي" onClick={() => go(shiftDays(date, 1))}><ChevronLeft size={16}/></button></div>
        {canExport && <button type="button" className="btn dist-print" disabled={!rows.length} onClick={print}><Printer/> طباعة رول كل شخص</button>}
        {canEdit && <button type="button" className="btn primary" disabled={busy || !changed.length} title={changed.length ? `${sittings(changed.length)} لم تُعتمد أسماؤها` : without.length ? `بلا اسم: ${sittings(without.length)}` : ''} onClick={() => void approve()}>{busy ? <LoaderCircle className="spin"/> : <Check/>} {rows.length && !changed.length && !without.length ? 'التوزيع معتمد' : 'اعتماد التوزيع'}</button>}</div></div>
    {strip}
    {desk ? <div className="dk-table dist">{table}</div> : <section className="panel list-desk-panel"><div className="table-wrap dist">{table}</div></section>}
  </div>;
}
