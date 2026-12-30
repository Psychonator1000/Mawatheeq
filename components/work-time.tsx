'use client';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { addDays, formatDate, todayISO } from '@/lib/domain';
import { activityRequest, dailyRequest } from '@/lib/local-auth';
import { userIdle } from '@/lib/live';
import { attendsCourt, type Member } from '@/lib/office';
import { jobRoleLabel, rolesOf } from '@/lib/permissions';
import { listHtml, printHtml } from '@/lib/print';
import { parents, type TeamChart, type TeamInfo } from '@/lib/team';
import { weekday } from '@/lib/team-day';
import { clockOf, hourLabel, hoursMinutes, hoursShown, nowOf, peopleTime, sittingsWord, weekDays, weekStart, type DayCell, type PersonTime, type WorkTime } from '@/lib/work-time';
import { OfficeSelect } from './office-shared';

const short = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
/** A full day's work, for the shade of a day: the more time, the deeper. */
const FULL = 8 * 3600;
const EVERY = 60_000;

/**
 * «وقت العمل» (owner, 30 December 2026: «a section somewhere that shows how much time a person worked», «for everyone, not
 * just lawyers», «admins too»): a week of the whole office, how long each person used the app each day, with their
 * sittings beside it, since a morning in court is not a morning off. A person opens to the hours of each day.
 */
export default function WorkTimePage({ members, canPrint, printedBy }: { members: Member[]; canPrint: boolean; printedBy: string }) {
  const today = todayISO(), current = weekStart(today);
  const [week, setWeek] = useState(current), [data, setData] = useState<{ week: string; read: WorkTime } | null>(null), [error, setError] = useState(''), [again, setAgain] = useState(0);
  const [chart, setChart] = useState<TeamChart | null>(null), [area, setArea] = useState(''), [open, setOpen] = useState('');
  useEffect(() => { let on = true; dailyRequest<TeamInfo>('team').then(t => { if (on) setChart(t); }, () => undefined); return () => { on = false; }; }, []);
  // The week shown, and this week read again once a minute while someone is looking at it.
  useEffect(() => {
    let on = true;
    const read = (quiet: boolean) => activityRequest<WorkTime>('work_time', { from: week, to: addDays(week, 6) })
      .then(r => { if (on) { setData({ week, read: r }); setError(''); } }, e => { if (on && !quiet) setError((e as Error).message); });
    void read(false);
    const timer = week === current ? setInterval(() => { if (!document.hidden && !userIdle()) void read(true); }, EVERY) : undefined;
    return () => { on = false; clearInterval(timer); };
  }, [week, current, again]);
  // The hours of the open person close with Escape, as everything opened does.
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[role=dialog][data-state=open]')) setOpen(''); };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [open]);

  const read = data?.week === week ? data.read : null;
  const byId = useMemo(() => new Map(members.map(m => [m.id, m])), [members]);
  const nameOf = (id: string) => { const m = byId.get(id)!; return m.displayName || m.username; };
  // Each person's section: the nearest one above them on «الهيكل».
  const areaOf = useMemo(() => {
    const up = chart ? parents(chart) : new Map<string, string>();
    return new Map(members.map(m => { let k: string | undefined = 'u:' + m.id, n = 0; while (k && !k.startsWith('a:') && n++ < 80) k = up.get(k); return [m.id, k?.slice(2) || '']; }));
  }, [chart, members]);
  const areas = chart?.areas || [], areaName = (id: string) => areas.find(a => a.id === areaOf.get(id))?.name || '';
  const jobOf = (id: string) => { const m = byId.get(id)!; return jobRoleLabel(rolesOf(m.permissions || {})[0]) || areaName(id) || (m.role === 'owner' ? 'المالك' : ''); };

  const days = weekDays(week, read, today);
  const place = new Map(areas.map((a, i) => [a.id, i]));
  const ids = (read?.staff || []).filter(id => byId.has(id) && (!area || areaOf.get(id) === area))
    .sort((a, b) => (place.get(areaOf.get(a)!) ?? 999) - (place.get(areaOf.get(b)!) ?? 999) || nameOf(a).localeCompare(nameOf(b), 'ar'));
  const people = read ? peopleTime(ids, days, read, today, id => attendsCourt(byId.get(id))) : [];
  const there = (p: PersonTime) => p.seconds > 0 || p.sittings > 0 || (week === current && nowOf(p.id, read!).state === 'on');
  const rows = people.filter(there), without = people.filter(p => !there(p));
  const used = new Set((read?.staff || []).map(id => areaOf.get(id)));
  const counted = (day: string) => !!read?.since && day >= read.since;
  const thisWeek = week === current;
  // A week from before the time was counted says so, and never that nobody worked in it.
  const before = !!read && !days.some(counted);

  function print() {
    const cell = (c: DayCell) => [c.seconds ? hoursMinutes(c.seconds) : '—', c.sittings.length ? sittingsWord(c.sittings.length) : ''].filter(Boolean).join(' · ');
    if (!printHtml(listHtml('وقت العمل', `الأسبوع من ${formatDate(days[0])} إلى ${formatDate(days[days.length - 1])}${area ? ' · ' + (areas.find(a => a.id === area)?.name || '') : ''} · الوقت على التطبيق بالساعات والدقائق`,
      ['الموظف', 'الوظيفة', ...days.map(d => `${weekday(d)} ${short(d)}`), 'المجموع', 'الجلسات'],
      [...rows, ...without].map(p => [nameOf(p.id), jobOf(p.id) || '—', ...p.cells.map(cell), p.seconds ? hoursMinutes(p.seconds) : '—', p.sittings ? String(p.sittings) : '—']), formatDate(today), printedBy)))
      toast.error('اسمح بالنوافذ المنبثقة للطباعة.');
  }

  const dayCell = (c: DayCell) => <td key={c.day} data-label={weekday(c.day)}>
    {c.seconds || c.sittings.length
      ? <span className={'wt-day' + (c.seconds ? '' : ' away')} style={c.seconds ? { '--wt': `${Math.round(6 + Math.min(c.seconds, FULL) / FULL * 30)}%` } as React.CSSProperties : undefined}>
        {c.seconds ? <b>{hoursMinutes(c.seconds)}</b> : counted(c.day) && <b>—</b>}{c.sittings.length > 0 && <small>{sittingsWord(c.sittings.length)}</small>}</span>
      : <span className="wt-day none">{c.day > today || counted(c.day) ? '—' : ''}</span>}</td>;

  return <>
    <section className="panel activity-tools wt-tools">
      <div className="dist-day wt-week" role="group" aria-label="الأسبوع">
        <button type="button" className="icon-btn" aria-label="الأسبوع السابق" onClick={() => setWeek(addDays(week, -7))}><ChevronRight size={16}/></button>
        <span>{thisWeek ? 'هذا الأسبوع · ' : ''}<bdi>{short(week)}</bdi> – <bdi>{short(addDays(week, 4))}</bdi></span>
        <button type="button" className="icon-btn" aria-label="الأسبوع التالي" disabled={thisWeek} onClick={() => setWeek(addDays(week, 7))}><ChevronLeft size={16}/></button></div>
      {areas.length > 0 && <OfficeSelect label="القسم" value={area} onChange={setArea} empty="كل المكتب" options={areas.filter(a => used.has(a.id)).map(a => [a.id, a.name])}/>}
      {canPrint && <button type="button" className="btn" disabled={!rows.length} onClick={print}><Printer size={15}/> طباعة</button>}
    </section>
    <section className="panel activity-people wt" aria-busy={!read && !error}>
      {error ? <p className="wt-note" role="alert">{error} <button type="button" className="text-link" onClick={() => { setError(''); setAgain(n => n + 1); }}>إعادة المحاولة</button></p>
        : !read ? <p className="wt-note" role="status">جارٍ تحميل وقت العمل…</p>
        : <>
          {rows.length > 0 && <table className="wt-table" style={{ '--wt-days': days.length } as React.CSSProperties}>
            <thead><tr><th scope="col" className="wt-who">الموظف</th>{days.map(d => <th key={d} scope="col">{weekday(d)}<small>{d === today ? 'اليوم' : short(d)}</small></th>)}
              <th scope="col">المجموع</th>{thisWeek && <th scope="col" className="wt-now">الآن</th>}</tr></thead>
            <tbody>{rows.map(p => { const on = open === p.id, now = nowOf(p.id, read);
              return <Fragment key={p.id}><tr className={on ? 'on' : undefined}>
                <th scope="row" className="wt-who"><button type="button" className="row-open" aria-expanded={on} title="ساعات كل يوم" onClick={() => setOpen(on ? '' : p.id)}><b>{nameOf(p.id)}</b> <small>{jobOf(p.id)}</small><ChevronDown size={14} aria-hidden/></button></th>
                {p.cells.map(dayCell)}
                <td className="wt-sum" data-label="المجموع">{p.seconds ? hoursMinutes(p.seconds) : '—'}</td>
                {thisWeek && <td className="wt-now"><span className={'wt-state ' + now.state}><i aria-hidden/>{now.words}</span></td>}</tr>
                {on && <tr className="wt-open"><td colSpan={days.length + (thisWeek ? 3 : 2)}><Hours person={p} today={today}/></td></tr>}</Fragment>; })}</tbody></table>}
          {without.length > 0 && !before && <p className="wt-without"><b>{thisWeek ? 'لا وقت مسجل هذا الأسبوع' : 'لا وقت مسجل في هذا الأسبوع'} ({without.length})</b> {without.map((p, i) => <Fragment key={p.id}>{i > 0 && '، '}<span>{nameOf(p.id)}{jobOf(p.id) && <small> · {jobOf(p.id)}</small>}</span></Fragment>)}</p>}
          {!people.length ? <p className="wt-note">لا أحد في هذا القسم.</p> : before && <p className="wt-without">{read.since ? 'لم يكن الوقت يُحسب في هذا الأسبوع.' : 'لم يُسجل أي وقت بعد.'}</p>}
          <p className="wt-note">يُحسب الوقت والتطبيق مفتوح أمام الموظف وقيد الاستخدام، ويتوقف بعد 10 دقائق دون استخدام. العمل خارج التطبيق لا يُحسب.
            {read.since && days[0] < read.since ? ` بدأ حساب الوقت يوم ${formatDate(read.since)}.` : ''}</p>
        </>}
    </section>
  </>;
}

/** A person's hours: a line a day, with the time on the app and the times of the sittings on it. */
function Hours({ person, today }: { person: PersonTime; today: string }) {
  const cells = person.cells.filter(c => c.day <= today && (c.seconds || c.sittings.length));
  if (!cells.length) return <div className="wt-hours"><div><p className="wt-note">لا وقت ولا جلسات في هذه الأيام.</p></div></div>;
  const { from, to, marks } = hoursShown(cells), at = (m: number) => (Math.min(to, Math.max(from, m)) - from) / (to - from) * 100 + '%', wide = (a: number, b: number) => (b - a) / (to - from) * 100 + '%';
  return <div className="wt-hours"><div>
    <div className="wt-line marks" aria-hidden><b/><div>{marks.map(m => <em key={m} style={{ insetInlineStart: at(m) }}>{hourLabel(m)}</em>)}</div><span/></div>
    {cells.map(c => { const spans = c.spells.map(([a, b]) => `${clockOf(a)} – ${clockOf(b)}`), timed = c.sittings.filter((s): s is number => s !== null), loose = c.sittings.length - timed.length;
      return <div className="wt-line" key={c.day}><b>{weekday(c.day)} {short(c.day)}</b>
        <div className="wt-track" role="img" aria-label={[spans.length ? 'على التطبيق: ' + spans.join('، ') : 'لا وقت على التطبيق', timed.length ? 'الجلسات: ' + timed.map(clockOf).join('، ') : ''].filter(Boolean).join(' · ')}>
          {c.spells.map(([a, b], i) => <i key={i} title={spans[i]} style={{ insetInlineStart: at(a), width: wide(a, b) }}/>)}
          {timed.map((s, i) => <u key={i} title={'جلسة ' + clockOf(s)} style={{ insetInlineStart: at(s) }}/>)}</div>
        <span>{c.spells.length ? `${clockOf(c.spells[0][0])} – ${clockOf(Math.max(...c.spells.map(s => s[1])))}` : 'لا وقت على التطبيق'}{loose > 0 && <small> · {sittingsWord(loose)} بلا ساعة</small>}</span></div>; })}
    <p className="wt-key"><span><i/>على التطبيق</span><span><u/>موعد جلسة</span></p></div></div>;
}
