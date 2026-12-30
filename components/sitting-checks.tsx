'use client';
import React, { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Check, ChevronLeft, ChevronRight, LoaderCircle, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { type CaseRecord, formatDate, todayISO } from '@/lib/domain';
import { isWeekend, shiftDays } from '@/lib/case-desk';
import { onLiveSettled, pingLive } from '@/lib/live';
import { officeRequest } from '@/lib/local-auth';
import { glide } from '@/lib/glide';
import { rollDecision } from '@/lib/roll-import';
import { shortNames } from '@/lib/roll-distribution';
import { decisionOf, DECISIONS, EXPERT_DECISIONS } from '@/lib/sessions';
import { plainName, titled } from '@/lib/staff-accounts';
import { weekday } from '@/lib/team-day';
import { useLook } from '@/lib/use-look';
import { byPerson, CHECK_AFTER, counts, KIND_LABEL, lastCheckable, matched, ofDay, pending, placeOf, ROLL_SOURCE, rowId, standing, unfinished, warningFor, whoseMistake, type CheckPerson, type CheckRow, type Kind, type Mistake } from '@/lib/sitting-checks';
import { FilterBox } from './filter-select';
import { DateField } from './shared';

/**
 * «مطابقة الجلسات» (the office's boss, 30 December 2026): three working days after a sitting, what the case says of it beside
 * the date the court gave. One press for what matches; a mistake is put right in the case and whoever entered it is told.
 */
type Data = { rows: CheckRow[]; people: CheckPerson[]; mistakes: Mistake[]; since: string | null };
type Draft = { id: string; kind: Kind; decision: string; next: string; userId: string; note: string | null };
type Fix = { decision: string; text: string; followup: string; court: string };
const BACK = 13;
const sittings = (n: number) => n === 1 ? 'جلسة واحدة' : n === 2 ? 'جلستان' : n <= 10 ? `${n} جلسات` : `${n} جلسة`;
/** What was entered, said once: the decision with its details, or the words alone. */
const said = (r: CheckRow) => r.entry ? r.entry.text || r.entry.decision || 'بلا قرار مكتوب' : '';
/** The same details under another decision: «تأجيل للإعلان — للاعلان وصرحت». */
const reworded = (r: CheckRow, decision: string) => { const e = r.entry; if (!e || decision === e.decision) return e?.text || decision;
  const more = e.decision && e.text.startsWith(e.decision) ? e.text.slice(e.decision.length).replace(/^\s*—\s*/, '') : e.decision ? '' : e.text; return [decision, more].filter(Boolean).join(' — '); };

export default function SittingChecks({ records, canEdit, onOpen, onChanged }: { records: CaseRecord[]; canEdit: boolean; onOpen: (c: CaseRecord) => void; onChanged: () => void }) {
  const desk = useLook() === 'desk', today = todayISO(), latest = lastCheckable(today);
  const [date, setDate] = useState(latest), [data, setData] = useState<Data | null>(null), [span, setSpan] = useState<[string, string]>(['', '']), [error, setError] = useState('');
  const [typed, setTyped] = useState<Map<string, string>>(new Map()), [draft, setDraft] = useState<Draft | null>(null), [busy, setBusy] = useState(''), [only, setOnly] = useState(''), [shut, setShut] = useState<Set<string>>(new Set());
  const asked = useRef(0), first = useRef(true);
  const load = useCallback(async (day: string) => {
    const turn = ++asked.current, from = shiftDays(day, -BACK), to = latest;
    // A day far back is read with the days around it, not with everything since.
    const end = to > shiftDays(from, 31) ? shiftDays(from, 31) : to;
    try { const d = await officeRequest<Data>('check_days', { from, to: end }); if (turn !== asked.current) return; setData(d); setSpan([from, end]); setError('');
      // It opens on the last day that had sittings.
      if (first.current) { first.current = false; if (!d.rows.some(r => r.day === day)) { const last = d.rows.map(r => r.day).filter(x => x < day).sort().at(-1); if (last) setDate(last); } } }
    catch (e) { if (turn === asked.current) setError(e instanceof Error ? e.message : 'تعذر تحميل الجلسات.'); }
  }, [latest]);
  const inSpan = !!data && date >= span[0] && date <= span[1];
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the sittings arrive from the office after the page opens
  useEffect(() => { if (!inSpan) void load(date); }, [inSpan, date, load]);
  useEffect(() => onLiveSettled('office', () => void load(date)), [date, load]);

  const people = useMemo(() => data?.people || [], [data]), rows = useMemo(() => inSpan ? ofDay(data!.rows, date) : [], [data, date, inSpan]);
  const byId = useMemo(() => new Map(records.map(c => [c.id, c])), [records]), nameOf = useMemo(() => new Map(people.map(p => [p.id, p.name])), [people]);
  const short = useMemo(() => shortNames(people), [people]), options = useMemo(() => people.map(p => ({ value: p.id, label: plainName(p.name) })), [people]);
  const month = useMemo(() => byPerson(data?.mistakes || [], people), [data, people]), left = useMemo(() => unfinished(data?.rows || [], data?.since || '9999', date), [data, date]);
  const n = counts(rows, typed), courtDate = (r: CheckRow) => typed.get(rowId(r)) || r.next?.date || '', at = (r: CheckRow) => standing(r, typed.get(rowId(r)));
  const rollIn = rows.some(r => r.entry?.source === ROLL_SOURCE), wrongNow = rows.filter(r => ['missing', 'differs'].includes(at(r)));
  const days = useMemo(() => [...new Set((data?.rows || []).map(r => r.day))].sort(), [data]);
  const beside = (step: 1 | -1) => { const has = (step < 0 ? days.filter(d => d < date).at(-1) : days.find(d => d > date)); if (inSpan && has) return has; let d = shiftDays(date, step); while (isWeekend(d)) d = shiftDays(d, step); return d; };
  const go = (d: string) => { if (d > latest) { toast.info(`تُراجع الجلسة بعد ${CHECK_AFTER} أيام عمل من يومها.`); return; } glide(() => { setDate(d); setOnly(''); setDraft(null); }); };

  /** One sitting settled: shown at once, then read again with what changed around it. */
  async function save(r: CheckRow, what: { state: 'ok' | 'wrong'; kind?: Kind; userId?: string; note?: string; fix?: Fix }) {
    const id = rowId(r); setBusy(id); asked.current++;
    try {
      const done = await officeRequest<{ id: string; fixed: boolean }>('check_save', { caseId: r.caseId, day: r.day, venue: r.venue, state: what.state, kind: what.kind || '', userId: what.userId || '', note: what.note || '', checkId: r.check?.id || '',
        recorded: { id: r.entry?.state === 'in' ? r.entry.id : '', decision: r.entry?.decision || '', text: r.entry?.text || '', next: r.entry?.next || '' }, court: { date: courtDate(r), said: r.next?.said || '' }, ...(what.fix ? { fix: what.fix } : {}) });
      setDraft(null); setTyped(old => { const m = new Map(old); m.delete(id); return m; });
      setData(d => d && { ...d, rows: d.rows.map(x => rowId(x) === id ? { ...x, check: { id: done.id, state: what.state, kind: what.kind || '', note: what.note || '', userId: what.userId || '', fixed: done.fixed, at: '', seen: null, by: '' } } : x) });
      if (what.state === 'wrong') toast.success([done.fixed && 'صُحّحت الجلسة في القضية', what.userId && 'أُرسل التنبيه إلى ' + titled(nameOf.get(what.userId) || '')].filter(Boolean).join('، ') || 'سُجّل الخلل');
      if (done.fixed) { pingLive('cases'); onChanged(); }
      await load(date);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر حفظ المراجعة.', { duration: 9000 }); void load(date); }
    finally { setBusy(''); }
  }
  async function undo(r: CheckRow) {
    setBusy(rowId(r)); asked.current++;
    try { const d = await officeRequest<{ fixed?: boolean }>('check_undo', { id: r.check!.id }); if (d.fixed) toast.info('سُحبت المراجعة، وبقي التصحيح في القضية.'); await load(date); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر التراجع.'); void load(date); }
    finally { setBusy(''); }
  }
  /** The mistake as it stands on the page: what would be written into the case and what would be said. */
  const start = (r: CheckRow, kind: Kind): Draft => ({ id: rowId(r), kind, decision: !r.entry && r.next?.said ? rollDecision(r.next.said, r.venue === 'experts') : '', next: courtDate(r) || r.entry?.next || '', userId: whoseMistake(r, people), note: null });
  const words = (r: CheckRow, d: Draft) => d.note ?? warningFor(d.kind, { recordedNext: r.entry?.next, next: d.next, recorded: r.entry?.decision === 'أخرى' ? r.entry.text : r.entry?.decision || r.entry?.text, decision: d.decision, place: placeOf(r) });
  const fixOf = (r: CheckRow, d: Draft): Fix | undefined => {
    if (d.kind === 'other') return undefined;
    const e = r.entry?.state === 'in' ? r.entry : null, followup = d.decision && decisionOf(r.venue === 'experts' ? 'إدارة الخبراء' : 'المحكمة', d.decision)?.next === 'none' ? '' : d.next;
    if (!e) return d.decision ? { decision: d.decision, text: [d.decision, r.next?.said].filter(Boolean).join(' — '), followup, court: r.court } : undefined;
    const decision = d.kind === 'decision' && d.decision ? d.decision : e.decision, fix = { decision, text: d.kind === 'decision' ? reworded(r, decision) : e.text, followup, court: '' };
    return fix.decision === e.decision && fix.followup === e.next ? undefined : fix;
  };
  const send = (r: CheckRow, d: Draft) => { const note = words(r, d).trim(); if (d.userId && !note) { toast.error('اكتب نص التنبيه.'); return; } void save(r, { state: 'wrong', kind: d.kind, userId: d.userId, note, fix: fixOf(r, d) }); };
  const press = (r: CheckRow, d: Draft) => fixOf(r, d) ? d.userId ? 'تصحيح وإرسال التنبيه' : 'تصحيح' : d.userId ? 'إرسال التنبيه' : 'تسجيل الخلل';

  const chip = (key: string, count: number, label: string, tone = '', title = label) => <button key={key} type="button" className={'sum-chip' + (tone && count ? ' ' + tone : '')} aria-pressed={!!key && only === key} disabled={!count && only !== key} title={title} onClick={() => glide(() => setOnly(only === key ? '' : key))}><b>{count}</b>{' '}<span>{label}</span></button>;
  const strip = <section className="calm-sum sum-boxes chk-sum" aria-label="ملخص المطابقة">
    <div className="sum-group" role="group" aria-label="المطابقة"><span className="sum-group-title">المطابقة</span><div className="sum-group-items">{chip('', n.all, 'جلسات اليوم')}{chip('pending', n.pending, 'لم تُراجع')}{chip('ok', n.ok, 'مطابق', 'good')}{chip('wrong', n.wrong, 'فيها خلل', 't-red')}</div></div>
    {month.length > 0 && <div className="sum-group" role="group" aria-label="الخلل هذا الشهر"><span className="sum-group-title">الخلل هذا الشهر</span><div className="sum-group-items">{month.map(p => chip('p:' + p.id, p.rows.length, short.get(p.id) || p.name, '', plainName(p.name)))}</div></div>}
  </section>;

  const person = only.startsWith('p:') ? month.find(p => 'p:' + p.id === only) : undefined;
  const shown = rows.filter(r => { const s = at(r); return only === 'pending' ? pending(s) : only === 'ok' ? matched(s) : only === 'wrong' ? s === 'wrong' : true; });
  const code = (caseId: string, label: string) => { const c = byId.get(caseId); return c ? <button type="button" title="فتح ملف القضية" aria-label={'فتح القضية ' + label} onClick={() => onOpen(c)}>{label || '—'}</button> : label || '—'; };

  const strips = (r: CheckRow, s: ReturnType<typeof standing>, id: string) => {
    const wait = busy === id, d = draft?.id === id ? draft : null;
    if (r.check?.state === 'wrong' && !d) { const c = r.check, who = nameOf.get(c.userId);
      return <div className="chk-note told"><Bell size={16} aria-hidden/><p>{who ? <><b>أُرسل التنبيه إلى {titled(who)}:</b> {c.note}</> : <b>سُجّل الخلل{c.fixed ? ' وصُحّح في القضية' : ''}.</b>} {who && <small>{[c.fixed && 'صُحّح في القضية', c.seen ? 'اطّلع عليه ' + formatDate(c.seen) : 'لم يُطّلع عليه بعد'].filter(Boolean).join(' · ')}</small>}</p>
        {canEdit && !c.seen && <button type="button" className="chk-word" disabled={wait} onClick={() => void undo(r)}>{wait ? <LoaderCircle className="spin" size={14}/> : <Undo2 size={14}/>} تراجع</button>}</div>; }
    if (!canEdit) return null;
    if (d) { const set = (v: Partial<Draft>) => setDraft({ ...d, ...v }), experts = r.venue === 'experts';
      return <form className="chk-note chk-edit" aria-label={'خلل جلسة القضية ' + r.code} onSubmit={e => { e.preventDefault(); send(r, d); }} onKeyDown={e => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); setDraft(null); } }}>
        <div className="chk-fields">
          <div className="seg chk-kinds" role="group" aria-label="الخلل">{((r.entry ? ['date', 'decision', 'other'] : ['missing', 'other']) as Kind[]).map(k => <button key={k} type="button" aria-pressed={d.kind === k} onClick={() => set({ ...start(r, k), userId: d.userId })}>{k === 'date' ? 'الموعد' : k === 'decision' ? 'القرار' : k === 'missing' ? 'لم يُرحَّل' : 'خلل آخر'}</button>)}</div>
          {(d.kind === 'decision' || d.kind === 'missing') && <label className="chk-f"><span>القرار الصحيح</span><FilterBox label="القرار الصحيح" value={d.decision} options={(experts ? EXPERT_DECISIONS : DECISIONS).map(x => ({ value: x.label, label: x.label }))} empty="اختر القرار" onChange={v => set({ decision: v })}/></label>}
          {d.kind !== 'other' && <div className="chk-f chk-date"><DateField label="الموعد الصحيح" value={d.next} onChange={v => set({ next: v })}/></div>}
          <label className="chk-f"><span>التنبيه إلى</span><FilterBox label="التنبيه إلى" value={d.userId} options={options} empty="بلا تنبيه" onChange={v => set({ userId: v })}/></label>
        </div>
        <div className="chk-fields">{d.userId && <input className="chk-text" aria-label="نص التنبيه" placeholder="اكتب ما الخلل" maxLength={500} value={words(r, d)} onChange={e => set({ note: e.target.value })}/>}
          <span className="chk-go"><button type="button" className="chk-word" onClick={() => setDraft(null)}>إلغاء</button><button className="btn primary" disabled={wait || (!!d.userId && !words(r, d).trim())}>{wait && <LoaderCircle className="spin" size={15}/>} {press(r, d)}</button></span></div>
      </form>; }
    if (s !== 'missing' && s !== 'differs' || (wrongNow.length > 6 ? !shut.has(id) : shut.has(id))) return null;
    // As drawn: whom it goes to, the words, one press. One that was never entered and has nothing from the court is written first.
    const say = start(r, s === 'missing' ? 'missing' : 'date'), who = nameOf.get(say.userId), ready = !!fixOf(r, say);
    return <div className="chk-note"><Bell size={16} aria-hidden/><p>{who && <b>تنبيه إلى {titled(who)}: </b>}{words(r, say)}</p>
      <button type="button" className="chk-word" disabled={wait} onClick={() => void save(r, { state: 'ok' })}>ليس خللاً</button>{ready && <button type="button" className="chk-word" disabled={wait} onClick={() => setDraft(say)}>تعديل</button>}
      <button type="button" className="btn primary" disabled={wait} onClick={() => ready ? send(r, say) : setDraft(say)}>{wait && <LoaderCircle className="spin" size={15}/>} {ready ? press(r, say) : who ? 'تصحيح وإرسال التنبيه' : 'تصحيح'}</button></div>;
  };
  const state = (r: CheckRow, s: ReturnType<typeof standing>, id: string) => {
    const wait = busy === id, c = r.check;
    if (s === 'ok' || s === 'roll') return <><span className="chk-tag ok" title={s === 'roll' ? 'كما ورد في رول المحكمة' : c?.by ? 'راجعها ' + c.by : ''}>مطابق</span>{s === 'ok' && canEdit && <button type="button" className="chk-undo" title="تراجع" aria-label={'تراجع عن مراجعة القضية ' + r.code} disabled={wait} onClick={() => void undo(r)}>{wait ? <LoaderCircle className="spin" size={14}/> : <Undo2 size={14}/>}</button>}</>;
    if (s === 'wrong') return <span className="chk-tag late">{KIND_LABEL[c!.kind || 'other']}</span>;
    if (s === 'waiting') return <small>بانتظار الاعتماد</small>;
    if (s === 'missing' || s === 'differs') return <button type="button" className="chk-tag late" disabled={!canEdit} aria-expanded={draft?.id === id || (wrongNow.length > 6 ? shut.has(id) : !shut.has(id))} onClick={() => setShut(old => { const x = new Set(old); if (!x.delete(id)) x.add(id); return x; })}>{KIND_LABEL[s === 'missing' ? 'missing' : 'date']}</button>;
    return canEdit ? <span className="chk-two"><button type="button" className="yes" disabled={wait} onClick={() => void save(r, { state: 'ok' })}>{wait ? <LoaderCircle className="spin" size={15}/> : <Check size={15}/>} مطابق</button><button type="button" aria-pressed={draft?.id === id} disabled={wait} onClick={() => setDraft(draft?.id === id ? null : start(r, courtDate(r) && courtDate(r) !== r.entry?.next ? 'date' : 'decision'))}>خلل</button></span> : <small>لم تُراجع</small>;
  };
  const line = (r: CheckRow) => { const id = rowId(r), s = at(r), who = nameOf.get(r.attend) || nameOf.get(r.clerk) || r.lawyer, bad = s === 'missing' || r.check?.kind === 'missing', off = s === 'differs' || (r.check?.kind === 'date' && !r.check.fixed), words2 = said(r), under = strips(r, s, id), ask = pending(s) && !r.next?.date && canEdit;
    return <Fragment key={id}><tr className={under ? 'has-note' : ''}>
      <td className="chk-code" data-label="الكود">{code(r.caseId, r.code)}</td><td className="chk-party" title={`${r.client} ضد ${r.opponent || '—'}`}><b>{r.client || '—'}</b> <small>ضد {r.opponent || '—'}</small></td>
      <td data-label="المكان" title={r.court}>{placeOf(r)}</td><td data-label="من حضر" title={who ? titled(who) : ''}>{who ? titled(who) : '—'}</td>
      <td className="chk-said" data-label="القرار" title={words2}>{!r.entry && bad ? <span className="late">لم يُرحَّل</span> : words2 || '—'}</td>
      <td data-label="القادمة" className={off ? 'late' : ''}>{r.entry?.next ? formatDate(r.entry.next) : '—'}</td>
      <td data-label="في المحكمة" className="chk-court" title={r.next?.said || ''}>{ask ? <DateField label={'الموعد في المحكمة للقضية ' + r.code} value={typed.get(id) || ''} onChange={v => setTyped(old => { const m = new Map(old); if (v) m.set(id, v); else m.delete(id); return m; })}/> : r.next?.date || (s === 'roll' && r.entry?.next) ? formatDate(r.next?.date || r.entry!.next) : '—'}</td>
      <td className="chk-state" data-label="المطابقة">{state(r, s, id)}</td></tr>
      {under && <tr className="chk-under"><td colSpan={8}>{under}</td></tr>}</Fragment>; };

  const later = !rows.length && inSpan ? days.filter(d => d < date).at(-1) : '';
  const table = !inSpan ? <p role="status" className="chk-empty">{error ? <>{error} <button type="button" className="text-link" onClick={() => void load(date)}>إعادة المحاولة</button></> : 'جارٍ تحميل الجلسات…'}</p>
    : person ? <table className="chk-list"><thead><tr><th>الكود</th><th>الموكل / الخصم</th><th>الجلسة</th><th>الخلل</th><th>التنبيه</th><th>الاطلاع</th></tr></thead><tbody>{person.rows.map(m => <tr key={m.id}><td className="chk-code" data-label="الكود">{code(m.caseId, m.code)}</td><td className="chk-party"><b>{m.client || '—'}</b> <small>ضد {m.opponent || '—'}</small></td>
      <td data-label="الجلسة"><button type="button" className="chk-word" onClick={() => go(m.day)}>{formatDate(m.day)}</button></td><td><span className="chk-tag late">{KIND_LABEL[m.kind]}</span></td><td className="chk-said" title={m.note}>{m.note}</td><td data-label="الاطلاع">{m.seen ? formatDate(m.seen) : 'لم يُطّلع عليه'}</td></tr>)}</tbody></table>
    : !rows.length ? <p className="chk-empty">لا جلسات في هذا اليوم.{later && <> <button type="button" className="text-link" onClick={() => go(later)}>إلى {weekday(later)} {formatDate(later)}</button></>}</p>
    : <table><thead><tr><th>الكود</th><th>الموكل / الخصم</th><th>المكان</th><th>من حضر</th><th>القرار كما رُحّل</th><th>القادمة</th><th>في المحكمة</th><th>المطابقة</th></tr></thead><tbody>{shown.map(line)}</tbody></table>;

  return <div className="list-desk chk-desk">
    <div className="page-head"><div><div className="eyebrow">MAWATHEEQ / WORKSPACE</div><h1>مطابقة الجلسات</h1><p className="subtitle">جلسات مضى عليها {CHECK_AFTER} أيام عمل
      {rows.length > 0 && !rollIn && wrongNow.some(r => !r.entry) && <> · لم يُرفع رول المحكمة لهذا اليوم بعد</>}
      {left.length > 0 && <> · لم تكتمل: {left.slice(0, 2).map((d, i) => <Fragment key={d.day}>{i > 0 && '، '}<button type="button" className="text-link" title={sittings(d.n) + ' لم تُراجع'} onClick={() => go(d.day)}>{weekday(d.day)} {formatDate(d.day).slice(0, 5)}</button></Fragment>)}</>}</p></div>
      <div className="actions"><div className="dist-day" role="group" aria-label="اليوم"><button type="button" className="icon-btn" aria-label="اليوم السابق" onClick={() => go(beside(-1))}><ChevronRight size={16}/></button><span>جلسات {weekday(date)}</span><DateField label="اختر يوماً" value={date} onChange={v => v && go(v)}/><button type="button" className="icon-btn" aria-label="اليوم التالي" disabled={date >= latest} onClick={() => go(beside(1))}><ChevronLeft size={16}/></button></div></div></div>
    {strip}
    {desk ? <div className="dk-table chk">{table}</div> : <section className="panel list-desk-panel"><div className="table-wrap chk">{table}</div></section>}
  </div>;
}
