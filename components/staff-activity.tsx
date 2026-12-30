'use client';
import { lazy, Suspense, useEffect, useState } from 'react';
import { LoaderCircle, UserRound } from 'lucide-react';
import { activityRequest } from '@/lib/local-auth';
import { addDays, todayISO } from '@/lib/domain';
import { DateField } from './shared';
import { OfficeSelect, officeTime, fieldLabels } from './office-shared';

import type { Member, WorkItem } from '@/lib/office';
const ActivityLogView = lazy(() => import('./activity-log-view'));
const TeamPerformance = lazy(() => import('./team-performance'));
const WorkTimePage = lazy(() => import('./work-time'));

type Person = { actorId: string | null; name: string; created: number; changed: number; cases: number; lastAt: string };
type Row = { id: number; caseId: string; revision: number; created: boolean; actorId: string | null; actor: string; createdAt: string; code: string | null; autoNumber: string | null; client: string | null; opponent: string | null; archived: boolean; fields: string[] };
type Result = { people: Person[]; rows: Row[]; total: number };

export type ActivityPage = 'cases' | 'team' | 'time' | 'log';
const TITLES: Record<ActivityPage, string> = { cases: 'التعديلات على القضايا', team: 'أداء الفريق', time: 'وقت العمل', log: 'سجل النشاط' };

/**
 * «نشاط الموظفين» (owner, 7 December 2026: «a page that makes me see what each employee did whether made a new case, change
 * anything inside each case and when»): per employee, the cases created and changed in the period; then every save, newest
 * first, with the case, what changed and when. A case opens from its line.
 */
export default function StaffActivity({ onOpenCase, owner = false, work = [], members = [], canPrint = false, printedBy = '', page }: { onOpenCase: (caseId: string) => void; page?: ActivityPage; owner?: boolean; work?: WorkItem[]; members?: Member[]; canPrint?: boolean; printedBy?: string }) {
  // «سجل النشاط» (sign-ins, sections, cases, files, prints) is a second tab for the owner accounts only.
  const [kept, setTab] = useState<ActivityPage>('cases'), tab = page ?? kept;
  const head = <div className="page-head"><div><h1>{page ? TITLES[page] : 'نشاط الموظفين'}</h1><p className="subtitle">{tab === 'time' ? 'كل موظفي المكتب، كم عمل كل منهم على التطبيق يوماً بيوم.' : tab === 'log' ? 'كل دخول وخروج، وما فُتح من أقسام وقضايا، وما نُزّل وطُبع وصُدّر، ومن أين. الأوقات بتوقيت المكتب.' : tab === 'team' ? 'مهام كل موظف التي حل موعدها: ما أُنجز في موعده وما تأخر وما لم يُنجز.' : 'ما أنشأه كل موظف من قضايا وما عدّله فيها، ومتى. الأوقات بتوقيت المكتب.'}</p></div>
    {!page && <div className="seg" role="tablist" aria-label="عرض النشاط">{([['cases', 'التعديلات على القضايا'], ['team', 'أداء الفريق'], ['time', 'وقت العمل'], ...(owner ? [['log', 'سجل النشاط']] as const : [])] as const).map(([k, l]) =>
      <button key={k} type="button" role="tab" aria-selected={tab === k} className={'seg-opt' + (tab === k ? ' on show' : '')} onClick={() => setTab(k)}>{l}</button>)}</div>}</div>;
  if (tab === 'team') return <div className="list-desk staff-activity">{head}<Suspense fallback={<p role="status">جارٍ التحميل…</p>}><TeamPerformance work={work} members={members} canPrint={canPrint} printedBy={printedBy}/></Suspense></div>;
  if (tab === 'time') return <div className="list-desk staff-activity">{head}<Suspense fallback={<p role="status">جارٍ التحميل…</p>}><WorkTimePage members={members} canPrint={canPrint} printedBy={printedBy}/></Suspense></div>;
  if (tab === 'log') return <div className="list-desk staff-activity">{head}<Suspense fallback={<p role="status">جارٍ التحميل…</p>}><ActivityLogView onOpenCase={onOpenCase}/></Suspense></div>;
  return <CaseChanges onOpenCase={onOpenCase} head={head} members={members}/>;
}

/** The employees to choose from: everyone in the office (active accounts first by name), and anyone else who acted. */
function staffOptions(people: Person[], members: Member[]): [string, string][] {
  const out = new Map<string, string>();
  for (const m of [...members].filter(m => m.enabled).sort((a, b) => (a.displayName || a.username).localeCompare(b.displayName || b.username, 'ar'))) out.set(m.id, m.displayName || m.username);
  for (const p of people) if (p.actorId && !out.has(p.actorId)) out.set(p.actorId, p.name);
  return [...out];
}

function CaseChanges({ onOpenCase, head, members = [] }: { onOpenCase: (caseId: string) => void; head: React.ReactNode; members?: Member[] }) {
  const today = todayISO();
  const [from, setFrom] = useState(addDays(today, -6)), [to, setTo] = useState(today), [who, setWho] = useState('');
  const [data, setData] = useState<Result | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(true);
  const [people, setPeople] = useState<Person[]>([]);
  useEffect(() => {
    let live = true;
    activityRequest<Result>('case_activity', { from, to, actorId: who })
      .then(r => { if (!live) return; setData(r); if (!who) setPeople(r.people); })
      .catch(e => { if (live) setError((e as Error).message); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [from, to, who]);
  // A new period or employee: the list reloads (set here, not in the effect, so it renders once).
  const change = (now: string, set: (v: string) => void) => (v: string) => { if (v === now) return; setBusy(true); setError(''); set(v); };
  async function more() {
    if (!data) return;
    setBusy(true);
    try { const next = await activityRequest<Result>('case_activity', { from, to, actorId: who, offset: data.rows.length }); setData({ ...data, rows: [...data.rows, ...next.rows] }); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const label = (k: string) => fieldLabels[k] || k;
  return <div className="list-desk staff-activity">
    {head}
    <section className="panel activity-tools">
      <DateField label="من" value={from} onChange={v => v && change(from, setFrom)(v)}/>
      <DateField label="إلى" value={to} onChange={v => v && change(to, setTo)(v)}/>
      {/* Every employee, not only those who did something in the period (owner, 16 December 2026: the list offered only
          «كل الموظفين» when only the automatic data update had changed cases). */}
      <OfficeSelect label="الموظف" value={who} onChange={change(who, setWho)} empty="كل الموظفين" options={staffOptions(people, members)}/>
      {busy && <span className="muted" role="status"><LoaderCircle className="spin" size={14}/> جارٍ التحميل…</span>}
    </section>
    {error && <p className="notice" role="alert">{error}</p>}
    {data && <>
      {!who && people.length > 0 && <section className="panel activity-people">
        <h2>حسب الموظف</h2>
        <div className="table-wrap"><table className="office-table"><thead><tr><th>الموظف</th><th>قضايا جديدة</th><th>تعديلات</th><th>قضايا عمل عليها</th><th>آخر نشاط</th></tr></thead>
          <tbody>{people.map(p => <tr key={p.actorId || 'none'}>
            <td>{p.actorId ? <button type="button" className="text-link" onClick={() => change(who, setWho)(p.actorId!)}><UserRound size={14} aria-hidden/> {p.name}</button> : p.name}</td>
            <td className="mono">{p.created}</td><td className="mono">{p.changed}</td><td className="mono">{p.cases}</td><td>{officeTime(p.lastAt)}</td></tr>)}</tbody></table></div>
      </section>}
      <section className="panel activity-rows">
        <h2>{who ? `ما فعله ${people.find(p => p.actorId === who)?.name || ''}` : 'كل ما حدث'} <small className="muted">{data.total} عملية</small></h2>
        {!data.rows.length ? <p className="muted">لا نشاط في هذه الفترة.</p> :
          <ol className="activity-list">{data.rows.map(r => <li key={r.id}>
            <time>{officeTime(r.createdAt)}</time>
            <span className="activity-who">{r.actor}</span>
            <span className={'activity-what' + (r.created ? ' new' : '')}>{r.created ? 'أنشأ قضية' : 'عدّل'}</span>
            <button type="button" className="text-link activity-case" onClick={() => onOpenCase(r.caseId)}>{[r.code || r.autoNumber || 'بلا كود', r.client].filter(Boolean).join(' · ')}{r.opponent ? ' ضد ' + r.opponent : ''}{r.archived ? ' (مؤرشفة)' : ''}</button>
            {!r.created && <span className="activity-fields">{r.fields.length ? r.fields.slice(0, 6).map(label).join('، ') + (r.fields.length > 6 ? ` و${r.fields.length - 6} غيرها` : '') : 'حفظ دون تغيير'}</span>}
          </li>)}</ol>}
        {data.rows.length < data.total && <button type="button" className="btn" disabled={busy} onClick={() => void more()}>عرض المزيد</button>}
      </section>
    </>}
  </div>;
}
