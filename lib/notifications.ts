import type { CaseRecord, caseState } from './domain';
import { isOn, onlyFollows, type WorkItem } from './office.ts';
import { reportsWaiting, type HeldSitting } from './report-waiting.ts';
import type { Mistake } from './sitting-checks.ts';
import { officeSince, type OfficeWatch } from './office-watch.ts';
// Over: done, not done or cancelled (as «workClosed» in office.ts; kept here so this file loads on its own in tests).
const workClosed = (status: string) => status === 'done' || status === 'not_done' || status === 'cancelled';
const daysUntil = (from: string, to: string) => Math.round((Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10)) - Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10))) / 86400000);

export type NoticeTone = 'danger' | 'warning' | 'info';
export type Notice = { id: string; tone: NoticeTone; title: string; detail: string; view: string; caseId?: string; workId?: string; mentionId?: number; /** A mistake found in a sitting this person entered: opened is read. */ checkId?: string };
type MentionFeed = { items: { id: number; targetType: 'case' | 'work'; targetId: string; author: string; authorName?: string; body: string }[]; lastRead: number };
type CaseState = Pick<ReturnType<typeof caseState>, 'alert' | 'remaining'> & { logged?: string };

const caseLabel = (c: CaseRecord) => c.code || c.autoNumber || c.clientEntityName || c.client || 'قضية';
const toneRank: Record<NoticeTone, number> = { danger: 0, warning: 1, info: 2 };

/** In-app alerts built from records the signed-in user can already see. */
export function buildNotices({ cases, stateOf, work, userId, today, showDeadlines, showWork, mentions, reports, office }: {
  cases: CaseRecord[]; stateOf: (c: CaseRecord) => CaseState; work: WorkItem[]; userId: string; today: string; showDeadlines: boolean; showWork: boolean; mentions?: MentionFeed | null;
  /** The daily reports waiting for this person to confirm, and his own that came back to be changed. */ reports?: { waiting: number; returned: string[]; sittings?: number; held?: HeldSitting[]; checks?: Mistake[] };
  /** The office computer behind the files while it is away (told to one account alone). */ office?: OfficeWatch | null;
}): Notice[] {
  const notices: Notice[] = [];
  for (const day of reports?.returned || []) notices.push({ id: 'report-back-' + day, tone: 'danger', view: 'daily', title: 'أُعيد إليك تقرير ' + day.split('-').reverse().join('/') + ' للتعديل', detail: 'عدّله ثم أرسله من جديد' });
  for (const h of reports?.held || []) if (h.state === 'returned') notices.push({ id: 'sitting-back-' + h.id, tone: 'danger', view: 'daily', title: 'أُعيدت إليك جلسة ' + (h.code || h.client) + ' للتعديل', detail: h.note });
  for (const m of reports?.checks || []) notices.push({ id: 'sitting-check-' + m.id, tone: 'danger', view: 'cases', caseId: m.caseId, checkId: m.id, title: 'تنبيه: خلل في جلسة ' + (m.code || m.client) + ' يوم ' + m.day.split('-').reverse().join('/'), detail: m.note });
  if (reports?.waiting || reports?.sittings) notices.push({ id: 'report-waiting', tone: 'warning', view: 'daily', title: reportsWaiting(reports.waiting, reports.sittings), detail: 'لا تصل الجلسات إلى القضايا قبل اعتمادك' });
  for (const m of mentions?.items || []) {
    if (m.id <= mentions!.lastRead) continue;
    const text = m.body.replace(/\s+/g, ' ').trim();
    notices.push({ id: 'mention-' + m.id, tone: 'warning', mentionId: m.id, view: m.targetType === 'case' ? 'cases' : 'work', caseId: m.targetType === 'case' ? m.targetId : undefined, workId: m.targetType === 'work' ? m.targetId : undefined,
      title: 'أشار إليك ' + (m.authorName || m.author), detail: text.length > 90 ? text.slice(0, 90) + '…' : text });
  }
  const active = cases.filter(c => !c.archived);
  // A sitting whose result is in its case already is over, whether or not its line in the calendar was closed.
  const inLog = (w: WorkItem) => w.kind === 'hearing' && w.dueDate <= today && !!w.caseId && !!cases.find(c => c.id === w.caseId)?.procedures?.some(p => p.date === w.dueDate && (p.kind === 'جلسة' || p.kind === 'جلسة خبراء'));
  if (showWork) {
    for (const w of work) {
      const what = w.kind !== 'hearing' ? 'مهمة' : onlyFollows(w, userId) ? 'متابعة قرار جلسة' : 'جلسة';
      if (!isOn(w, userId) || workClosed(w.status) || w.posted || inLog(w) || !/^\d{4}-\d{2}-\d{2}$/.test(w.dueDate)) continue;
      // Ahead of the day: a reminder the chosen number of days before (one day when the task does not say).
      if (w.dueDate > today) {
        const left = daysUntil(today, w.dueDate), ahead = w.remindDays ?? 1;
        if (ahead > 0 && left <= ahead) notices.push({ id: 'remind-' + w.id, tone: 'info', view: 'work', workId: w.id, caseId: w.caseId || undefined,
          title: what + (left === 1 ? ' غداً: ' : ' بعد ' + left + ' أيام: ') + w.title, detail: 'موعدها ' + w.dueDate + (w.dueTime ? ' · ' + w.dueTime : '') + (w.location ? ' · ' + w.location : '') });
        continue;
      }
      const overdue = w.dueDate < today;
      notices.push({
        id: 'work-' + w.id, tone: overdue || w.priority === 'urgent' ? 'danger' : 'warning', view: 'work', workId: w.id, caseId: w.caseId || undefined,
        title: what + (overdue ? ' متأخرة: ' : ' اليوم: ') + w.title,
        detail: (overdue ? 'كان موعدها ' + w.dueDate : 'موعدها اليوم') + (w.dueTime ? ' · ' + w.dueTime : '') + (w.location ? ' · ' + w.location : ''),
      });
    }
  }
  if (showDeadlines) {
    let expired = 0;
    for (const c of active) {
      const s = stateOf(c);
      if (s.alert === 'انتهت المهلة') expired++;
      else if (s.alert === 'خلال خمسة أيام' && s.remaining !== null)
        notices.push({ id: 'deadline-' + c.id, tone: s.remaining <= 1 ? 'danger' : 'warning', view: 'deadlines', caseId: c.id, title: 'مهلة الطعن تقترب: ' + caseLabel(c), detail: (s.remaining === 0 ? 'آخر يوم اليوم' : 'متبقي ' + s.remaining + ' يوم') + (s.logged ? ' · حكم في السجل لم يُثبت في القضية' : '') });
      for (const p of c.procedures || [])
        if (p.followup === today) notices.push({ id: 'followup-' + c.id + '-' + p.id, tone: 'info', view: 'deadlines', caseId: c.id, title: 'متابعة اليوم: ' + caseLabel(c), detail: p.text || 'إجراء مسجل' });
    }
    if (expired) notices.push({ id: 'deadline-expired', tone: 'info', view: 'deadlines', title: expired + ' قضية انتهت مهلة الطعن فيها', detail: 'راجعها في المواعيد والمتابعة' });
  }
  notices.sort((a, b) => toneRank[a.tone] - toneRank[b.tone] || a.id.localeCompare(b.id));
  if (office?.away && office.seen) notices.unshift({ id: 'office-away', tone: 'danger', view: 'files', title: '«' + office.name + '» غير متصل منذ ' + officeSince(office.seen), detail: 'لا تفتح المستندات من خارج المكتب حتى يعود. تأكد أنه يعمل، وافتح «مواثيق - الملفات» من سطح مكتبه' });
  return notices;
}

/** The signed-in user's open work, grouped for the overview. */
export function myWork(work: WorkItem[], userId: string, today: string, horizon: string) {
  const mine = work.filter(w => isOn(w, userId) && !workClosed(w.status) && !w.posted && /^\d{4}-\d{2}-\d{2}$/.test(w.dueDate))
    .sort((a, b) => (a.dueDate + a.dueTime).localeCompare(b.dueDate + b.dueTime) || a.id.localeCompare(b.id));
  return { overdue: mine.filter(w => w.dueDate < today), today: mine.filter(w => w.dueDate === today), upcoming: mine.filter(w => w.dueDate > today && w.dueDate <= horizon) };
}
