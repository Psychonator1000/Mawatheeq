'use client';
import { useEffect, useState } from 'react';
import { LoaderCircle, UserRound } from 'lucide-react';
import { activityRequest } from '@/lib/local-auth';
import { formatDate, todayISO } from '@/lib/domain';
import { DateField } from './shared';
import { OfficeSelect, officeTime } from './office-shared';

type Person = { userId: string | null; name: string; logins: number; failed: number; outside: number; cases: number; downloads: number; outs: number; lastAt: string; heavy?: Heavy[] };
type Heavy = { day: string; cases: number; downloads: number; outs: number };
type Limits = { cases: number; downloads: number; outs: number };
type Detail = { section?: string; title?: string; caseId?: string; case?: string | null; area?: string; name?: string; username?: string; locked?: boolean };
type Row = { id: number; at: string; kind: string; userId: string | null; name: string; by: string | null; detail: Detail; ip: string | null; office: string | null };
type Online = { userId: string; name: string; lastSeen: string; away: boolean };
type Result = { people: Person[]; rows: Row[]; online: Online[]; total: number; limits?: Limits };

const KINDS: [string, string][] = [['sign', 'الدخول والخروج'], ['browse', 'الأقسام والقضايا'], ['files', 'الملفات'], ['out', 'الطباعة والتصدير']];
const AREAS: Record<string, string> = { case: 'مستندات القضية', documents: 'المستندات', chat: 'المحادثة', ticket: 'الطلبات', finance: 'المحاسبة', work: 'المهام' };
const quoted = (s?: string) => s ? `«${s}»` : '';

/** One line of the log in words: what the person did. */
function what(r: Row): string {
  const d = r.detail, area = d.area ? AREAS[d.area] || d.area : '';
  switch (r.kind) {
    case 'login': return 'دخل إلى التطبيق';
    case 'switch': return `فُتح حسابه بالتبديل${r.by ? ' من ' + r.by : ''}`;
    case 'logout': return 'خرج من التطبيق';
    case 'login_failed': return d.username ? `محاولة دخول باسم غير موجود ${quoted(d.username)}` : d.locked ? 'محاولة دخول فاشلة، وأُقفل الحساب عشر دقائق' : 'محاولة دخول بكلمة مرور خاطئة';
    case 'section': return `فتح ${d.section || 'قسماً'}`;
    case 'case': return 'فتح قضية';
    case 'print': return `طبع ${quoted(d.title) || 'صفحة'}`;
    case 'export': return `صدّر ${quoted(d.title) || 'ملفاً'}`;
    case 'download': return `نزّل ${quoted(d.name) || 'ملفاً'}${area ? ' من ' + area : ''}`;
    case 'upload': return `رفع ${quoted(d.name) || 'ملفاً'}${area ? ' إلى ' + area : ''}`;
    case 'delete': return `حذف ${quoted(d.name) || 'ملفاً'}${area ? ' من ' + area : ''}`;
  }
  return r.kind;
}
/** A day past the limits in words: only what went past them. */
function heavyDay(h: Heavy, l: Limits): string {
  const parts = [h.cases >= l.cases && `${h.cases} قضية`, h.downloads >= l.downloads && `${h.downloads} ملفاً`, h.outs >= l.outs && `${h.outs} طباعة وتصدير`].filter(Boolean);
  return `${formatDate(h.day)}: ${parts.join('، ')}`;
}
const warn = (k: string) => k === 'login_failed' || k === 'delete';

/**
 * «سجل النشاط» (owner, 11 December 2026: «a clear log of each online, navigation, entry or any report … only me»): who is
 * in the app now, each person's sign-ins (from outside the offices too), failed tries, cases opened, files taken and
 * pages printed or exported in the period, and every line newest first with where it came from. The owner accounts only.
 */
export default function ActivityLogView({ onOpenCase }: { onOpenCase: (caseId: string) => void }) {
  const today = todayISO();
  const [from, setFrom] = useState(today), [to, setTo] = useState(today), [who, setWho] = useState(''), [kind, setKind] = useState('');
  const [data, setData] = useState<Result | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(true);
  const [people, setPeople] = useState<Person[]>([]);
  useEffect(() => {
    let live = true;
    activityRequest<Result>('log_read', { from, to, actorId: who, kind })
      .then(r => { if (!live) return; setData(r); if (!who) setPeople(r.people); })
      .catch(e => { if (live) setError((e as Error).message); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [from, to, who, kind]);
  const change = (now: string, set: (v: string) => void) => (v: string) => { if (v === now) return; setBusy(true); setError(''); set(v); };
  async function more() {
    if (!data) return;
    setBusy(true);
    try { const next = await activityRequest<Result>('log_read', { from, to, actorId: who, kind, offset: data.rows.length }); setData({ ...data, rows: [...data.rows, ...next.rows] }); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const limits = data?.limits;
  const where = (r: Row) => r.office || (r.ip ? 'خارج المكاتب · ' + r.ip : '');
  return <>
    <section className="panel activity-tools">
      <DateField label="من" value={from} onChange={v => v && change(from, setFrom)(v)}/>
      <DateField label="إلى" value={to} onChange={v => v && change(to, setTo)(v)}/>
      <OfficeSelect label="الشخص" value={who} onChange={change(who, setWho)} empty="الجميع" options={people.filter(p => p.userId).map(p => [p.userId!, p.name])}/>
      <OfficeSelect label="النوع" value={kind} onChange={change(kind, setKind)} empty="كل شيء" options={KINDS}/>
      {data && <div className="activity-online"><span className="muted">في التطبيق الآن ({data.online.length})</span>
        {data.online.length ? <ul>{data.online.map(o => <li key={o.userId} className={o.away ? 'away' : ''}>{o.name}{o.away && <small> · خارج المكتب</small>}</li>)}</ul> : <span className="muted">لا أحد</span>}</div>}
      {busy && <span className="muted" role="status"><LoaderCircle className="spin" size={14}/> جارٍ التحميل…</span>}
    </section>
    {error && <p className="notice" role="alert">{error}</p>}
    {data && <>
      {!who && people.length > 0 && <section className="panel activity-people">
        <h2>حسب الشخص</h2>
        <div className="table-wrap"><table className="office-table"><thead><tr><th>الشخص</th><th>دخول</th><th>محاولات فاشلة</th><th>دخول من خارج المكاتب</th><th>قضايا فتحها</th><th>ملفات نزّلها</th><th>طباعة وتصدير</th><th>أيام فوق المعتاد</th><th>آخر نشاط</th></tr></thead>
          <tbody>{people.map(p => { const heavy = p.heavy || [], over = (k: keyof Limits) => limits && heavy.some(h => h[k] >= limits[k]) ? ' activity-alert' : ''; return <tr key={p.userId || 'unknown'}>
            <td>{p.userId ? <button type="button" className="text-link" onClick={() => change(who, setWho)(p.userId!)}><UserRound size={14} aria-hidden/> {p.name}</button> : p.name}</td>
            <td className="mono">{p.logins}</td><td className={'mono' + (p.failed ? ' activity-alert' : '')}>{p.failed}</td>
            <td className={'mono' + (p.outside ? ' activity-alert' : '')}>{p.outside}</td><td className={'mono' + over('cases')}>{p.cases}</td>
            <td className={'mono' + over('downloads')}>{p.downloads}</td><td className={'mono' + over('outs')}>{p.outs}</td>
            <td className="activity-heavy">{limits && heavy.length ? <span className="activity-alert">{heavy.slice(0, 3).map(h => heavyDay(h, limits)).join(' · ')}{heavy.length > 3 && ` · و${heavy.length - 3} أيام أخرى`}</span> : <span className="muted">—</span>}</td>
            <td>{officeTime(p.lastAt)}</td></tr>; })}</tbody></table></div>
        {limits && <p className="muted activity-legend">بالأحمر: يوم فتح فيه الشخص {limits.cases} قضية أو أكثر، أو نزّل {limits.downloads} ملفاً أو أكثر، أو طبع وصدّر {limits.outs} مرة أو أكثر.</p>}
      </section>}
      <section className="panel activity-rows">
        <h2>{who ? `سجل ${people.find(p => p.userId === who)?.name || ''}` : 'كل ما حدث'} <small className="muted">{data.total} سطر</small></h2>
        {!data.rows.length ? <p className="muted">لا شيء في هذه الفترة.</p> :
          <ol className="activity-list activity-log">{data.rows.map(r => <li key={r.id}>
            <time>{officeTime(r.at)}</time>
            <span className="activity-who">{r.name || 'غير معروف'}</span>
            <span className={'activity-what' + (warn(r.kind) ? ' alert' : '')}>{what(r)}</span>
            {r.kind === 'case' && r.detail.caseId ? <button type="button" className="text-link activity-case" onClick={() => onOpenCase(r.detail.caseId!)}>{r.detail.case || r.detail.caseId}</button> : <span/>}
            <span className="activity-fields">{where(r)}</span>
          </li>)}</ol>}
        {data.rows.length < data.total && <button type="button" className="btn" disabled={busy} onClick={() => void more()}>عرض المزيد</button>}
      </section>
    </>}
  </>;
}
