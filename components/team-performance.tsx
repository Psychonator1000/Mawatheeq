'use client';
import { useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { toast } from 'sonner';
import { todayISO, formatDate } from '@/lib/domain';
import { teamPerformance } from '@/lib/team-performance';
import { judgmentRollHtml, printHtml } from '@/lib/print';
import type { Member, WorkItem } from '@/lib/office';
import { DateField } from './shared';

const name = (members: Member[], id: string) => { const m = members.find(x => x.id === id); return m ? m.displayName || m.username : 'غير متاح'; };

/** «أداء الفريق»: how each person's tasks due in the period went, from «المهام والجلسات». */
export default function TeamPerformance({ work, members, canPrint, printedBy }: { work: WorkItem[]; members: Member[]; canPrint: boolean; printedBy: string }) {
  const today = todayISO();
  const [from, setFrom] = useState(today.slice(0, 8) + '01'), [to, setTo] = useState(today);
  const rows = useMemo(() => teamPerformance(work, from, to || from, today), [work, from, to, today]);
  const total = rows.reduce((t, r) => ({ tasks: t.tasks + r.tasks, onTime: t.onTime + r.onTime, late: t.late + r.late, overdue: t.overdue + r.overdue, notDone: t.notDone + r.notDone, ahead: t.ahead + r.ahead }), { tasks: 0, onTime: 0, late: 0, overdue: 0, notDone: 0, ahead: 0 });
  const headers = ['الموظف', 'المهام', 'في موعدها', 'بعد موعدها', 'متأخرة لم تُنجز', 'غير منجزة', 'لم يحن موعدها', 'متوسط التأخير', 'نسبة الالتزام'];
  const line = (r: typeof rows[number]) => [name(members, r.assigneeId), String(r.tasks), String(r.onTime), String(r.late), String(r.overdue), String(r.notDone), String(r.ahead), r.avgDelay === null ? '—' : r.avgDelay + ' يوم', r.rate === null ? '—' : r.rate + '%'];
  function print() {
    if (!printHtml(judgmentRollHtml('أداء الفريق', `المهام المستحقة من ${formatDate(from)} إلى ${formatDate(to || from)}`, headers, [['', rows.map(r => line(r).map(c => [c, ''] as [string, string]))]], formatDate(today), printedBy, [20, 8, 10, 10, 11, 9, 11, 10, 11])))
      toast.error('اسمح بالنوافذ المنبثقة للطباعة.');
  }
  return <>
    <section className="panel activity-tools">
      <DateField label="المهام المستحقة من" value={from} onChange={v => v && setFrom(v)}/>
      <DateField label="إلى" value={to} onChange={v => v && setTo(v)}/>
      {canPrint && <button type="button" className="btn" disabled={!rows.length} onClick={print}><Printer size={15}/> طباعة</button>}
    </section>
    <section className="panel activity-people">
      <h2>أداء الفريق <small className="muted">{total.tasks} مهمة مستحقة في الفترة</small></h2>
      {!rows.length ? <p className="muted">لا مهام مستحقة على أحد في هذه الفترة.</p> : <div className="table-wrap"><table className="office-table team-performance">
        <thead><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map(r => <tr key={r.assigneeId}>
          <td>{name(members, r.assigneeId)}</td><td className="mono">{r.tasks}</td><td className="mono">{r.onTime}</td>
          <td className={'mono' + (r.late ? ' activity-alert' : '')}>{r.late}</td><td className={'mono' + (r.overdue ? ' activity-alert' : '')}>{r.overdue}</td>
          <td className={'mono' + (r.notDone ? ' activity-alert' : '')}>{r.notDone}</td><td className="mono">{r.ahead}</td>
          <td className="mono">{r.avgDelay === null ? '—' : r.avgDelay + ' يوم'}</td>
          <td><span className={'tag ' + (r.rate === null ? '' : r.rate >= 90 ? 'green' : r.rate >= 70 ? 'amber' : 'red')}>{r.rate === null ? '—' : r.rate + '%'}</span></td>
        </tr>)}</tbody>
        <tfoot><tr><th>المجموع</th><th className="mono">{total.tasks}</th><th className="mono">{total.onTime}</th><th className="mono">{total.late}</th><th className="mono">{total.overdue}</th><th className="mono">{total.notDone}</th><th className="mono">{total.ahead}</th><th/><th/></tr></tfoot>
      </table></div>}
      <p className="muted activity-legend">المهام التي يحل موعدها في الفترة، من «المهام والجلسات». نسبة الالتزام: ما أُنجز في موعده من المهام التي حل موعدها. الجلسات والمهام الملغاة لا تُحسب.</p>
    </section>
  </>;
}
