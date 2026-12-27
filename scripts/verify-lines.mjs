// The informative lines (owner, 12 November 2026: «statistics everywhere»): what a case, client and task line says,
// with Arabic number forms right, and what the summary tiles count.
import assert from 'node:assert/strict';
import { daysAr, caseLine, casePulse } from '../lib/case-line.ts';
import { clientLine, clientStats } from '../lib/client-line.ts';
import { workLine, workPulse } from '../lib/work-line.ts';
import { DEFAULT_RULES, caseState } from '../lib/domain.ts';
import { sessionsMatch, bookedHearings, nextSessionDate } from '../lib/case-browse.ts';

assert.deepEqual([1, 2, 3, 10, 11, 42, 103].map(n => daysAr(n)), ['يوم واحد', 'يومان', '3 أيام', '10 أيام', '11 يوماً', '42 يوماً', '103 أيام']);
assert.equal(daysAr(2, true), 'يومين');

const today = '2026-11-12', base = { id: 'c', code: 'K', autoNumber: '1', client: 'م', clientGroup: '', opponent: 'خ', role: '', ruling: '', appealRecorded: '', appealConfirmation: 'لا يوجد', notes: '', executionNote: '', copyDate: '', notificationDate: '', announcementDate: '', originalDate: '', executionStage: '', executionLegacy: '', noActionConfirmation: '', caseNumber: '', court: '', subject: '', lawyer: '', source: '', review: '', legacyNotes: '', insurance: false, procedures: [] };
const mk = v => ({ ...base, ...v });
const line = c => caseLine(c, caseState(c, DEFAULT_RULES, today), DEFAULT_RULES, { today });
// First-instance judgment 27 days ago: 3 days of 30 left, red, first step done.
let l = line(mk({ type: 'حكم أول درجة', date: '2026-10-16', outcome: 'لصالحنا' }));
assert.equal(l.meter.label, 'باقي 3 أيام'); assert.equal(l.meter.tone, 'red'); assert.equal(l.edge, 'red'); assert.equal(l.step, 0); assert.ok(l.stepDone);
assert.equal(Math.round(l.meter.pct), 90);
// Ended two days ago; with a sitting ahead and a procedure the story tells both.
l = line(mk({ type: 'حكم أول درجة', date: '2026-10-11', outcome: 'لصالحنا', procedures: [{ id: 'p', date: '2026-11-10', decision: 'تأجيل للاطلاع' }] }));
assert.equal(l.meter.label, 'انتهى منذ يومين'); assert.equal(l.meter.tone, 'grey');
assert.equal(caseLine(mk({ type: 'حكم أول درجة', date: '2026-10-11', outcome: 'لصالحنا', procedures: [{ id: 'p', date: '2026-11-10', decision: 'تأجيل للاطلاع' }] }), caseState(mk({ type: 'حكم أول درجة', date: '2026-10-11', outcome: 'لصالحنا' }), DEFAULT_RULES, today), DEFAULT_RULES, { hearing: '2026-11-20', today }).story, 'الجلسة القادمة 20/11 · 10/11: تأجيل للاطلاع');
// Cassation is final; an appealed judgment says so; no date says what is missing.
assert.equal(line(mk({ type: 'حكم تمييز', date: '2026-10-01', outcome: 'لصالحنا' })).meter.label, 'نهائي');
assert.equal(line(mk({ type: 'حكم تمييز', date: '2026-10-01', outcome: 'لصالحنا' })).step, 2);
assert.equal(line(mk({ type: 'حكم أول درجة', date: '2026-11-01', outcome: 'غير صالحنا', appealConfirmation: 'تم' })).meter.label, 'طُعن فيه');
l = line(mk({ type: 'حكم أول درجة', date: '', outcome: 'غير محدد' }));
assert.equal(l.meter.label, 'بلا تاريخ حكم'); assert.equal(l.edge, 'amber'); assert.match(l.story, /ينقصه تاريخ الحكم/);
// Execution running: last step, green.
l = line(mk({ type: 'حكم أول درجة', date: '2026-06-01', outcome: 'لصالحنا', executionNote: 'تم فتح ملف التنفيذ', executionStage: 'حجز راتب' }));
assert.equal(l.step, 3); assert.equal(l.edge, 'green'); assert.match(l.story, /التنفيذ: حجز راتب/);

const cases = [mk({ id: 'a', type: 'حكم أول درجة', date: '2026-10-16', outcome: 'لصالحنا', clientEntityId: 'x' }), mk({ id: 'b', type: 'حكم استئناف', date: '2026-11-02', outcome: 'غير صالحنا', clientEntityId: 'x' }), mk({ id: 'c2', type: 'حكم تمييز', date: '2026-01-02', outcome: 'لصالحنا', insurance: true })];
const p = casePulse(cases, DEFAULT_RULES, today);
{ const c = { id: 'j', type: 'حكم أول درجة', date: '', outcome: 'غير محدد', procedures: [{ id: 'j1', kind: 'حكم / إجراء', date: '2026-11-01', text: 'حكم ابتدائي: رفض' }] }, day = '2026-11-28', s = caseState(c, DEFAULT_RULES, day), l = caseLine(c, s, DEFAULT_RULES, { today: day });
  assert.deepEqual([l.meter.label, l.meter.tone, l.edge], ['باقي 3 أيام', 'red', 'red'], 'A judgment only in the log'); assert.match(l.story, /حكم 01\/11 لم يُثبت في القضية/); assert.match(l.meter.title, /لم يُثبت فيها/);
  const n = casePulse([c], DEFAULT_RULES, day).deadline; assert.deepEqual([n.week, n.logged], [1, 1]); }
assert.deepEqual(p.levels, [1, 1, 1]); assert.equal(p.outcome['لصالحنا'], 2); assert.equal(p.deadline.week, 1); assert.equal(p.insurance.total, 1);

// What the tiles count (owner, 24 November 2026: «I couldn't know based on the number and I couldn't filter»): each
// section's pending cases («متداول» as recorded) and those with a session ahead; the next sessions by week and month.
{const s = (date, followup) => ({ id: 's' + date, kind: 'جلسة', date, followup });
 const tel = [mk({ id: 't1', telecom: true, legacyStatus: 'متداول', procedures: [s('2026-11-01', '2026-11-15')] }),
  mk({ id: 't2', clientSector: 'telecom', legacyStatus: 'متداول', procedures: [s('2026-11-01', '2026-11-30')] }),
  mk({ id: 't3', telecom: true, legacyStatus: 'منتهي', procedures: [s('2026-10-01', '2026-11-05')] }),
  mk({ id: 'o', legacyStatus: 'متداول', procedures: [s('2026-11-01', '2027-02-01')] })];
 const q = casePulse(tel, DEFAULT_RULES, today);
 assert.deepEqual([q.telecom.total, q.telecom.pending, q.telecom.upcoming], [3, 2, 2], 'A telecom client counts too');
 assert.deepEqual(q.sessions, { week: 1, month: 1, later: 1 }, 'The adjournment of the latest sitting, from today');
 assert.deepEqual(['upcoming', 'week', 'month', 'none'].map(k => tel.filter(c => sessionsMatch(c, k, today)).map(c => c.id).join()), ['t1,t2,o', 't1', 't1,t2', 't3']);
 // The court roll's hearings in the office calendar count too, whichever comes first (owner, 24 November 2026).
 const booked = bookedHearings([{ kind: 'hearing', caseId: 't3', dueDate: '2026-11-20', status: 'open' }, { kind: 'hearing', caseId: 't3', dueDate: '2026-12-01', status: 'open' },
  { kind: 'hearing', caseId: 'o', dueDate: '2026-11-14', status: 'cancelled' }, { kind: 'task', caseId: 'o', dueDate: '2026-11-14' }, { kind: 'hearing', caseId: 't1', dueDate: '2026-11-01' }], today);
 assert.deepEqual([...booked], [['t3', '2026-11-20']], 'The earliest ahead; past, cancelled and other work left out');
 assert.equal(nextSessionDate(tel[2], today, booked), '2026-11-20', 'A finished-looking case with a roll hearing ahead');
 assert.equal(nextSessionDate(tel[0], today, new Map([['t1', '2026-11-13']])), '2026-11-13', 'Whichever comes first');
 const r = casePulse(tel, DEFAULT_RULES, today, booked);
 assert.deepEqual([r.telecom.upcoming, r.sessions.week + r.sessions.month + r.sessions.later], [3, 4]);
 assert.deepEqual(tel.filter(c => sessionsMatch(c, 'month', today, booked)).map(c => c.id), ['t1', 't2', 't3']);}

const st = clientStats(cases, DEFAULT_RULES, today);
assert.deepEqual({ ...st.get('x') }, { cases: 2, favour: 1, against: 1, open: 0, executing: 0, ready: 0, week: 1, last: '2026-11-02', month: 1 });
const cl = clientLine({ id: 'x', name: 'م', kind: 'organization', sector: 'other', contacts: [{ id: 'p' }], aliases: [], notes: '', needsReview: false, revision: 0 }, st.get('x'), today);
assert.equal(cl.story, 'ميعاد طعن ينتهي خلال أسبوع · آخر حكم 02/11'); assert.equal(cl.edge, 'red');

const w = v => ({ id: 'w', revision: 0, caseId: '', title: 't', kind: 'task', dueDate: today, dueTime: '', assigneeId: 'u', priority: 'normal', status: 'open', location: '', notes: '', completionNote: '', ...v });
assert.equal(workLine(w({ dueDate: '2026-11-10' }), today).story, 'متأخرة يومين · لم تبدأ'); assert.equal(workLine(w({ dueDate: '2026-11-11' }), today).story, 'متأخرة يوماً واحداً · لم تبدأ');
assert.equal(workLine(w({ dueDate: '2026-11-13', location: 'قصر العدل' }), today).story, 'غداً · لم تبدأ · قصر العدل');
assert.equal(workLine(w({ dueDate: '2026-11-17' }), today).story, 'بعد 5 أيام · لم تبدأ');
assert.equal(workLine(w({ dueTime: '09:30' }), today).edge, 'amber');
assert.equal(workLine(w({ status: 'done', completedAt: '2026-11-08T10:00:00Z', completionNote: 'سُلّم' }), today).story, 'أُنجزت 08/11 «سُلّم»');
const wp = workPulse([w({ dueDate: '2026-11-10' }), w({ dueDate: today, kind: 'hearing' }), w({ dueDate: '2026-12-30', priority: 'urgent' }), w({ status: 'done' })], today);
assert.equal(wp.late, 1); assert.equal(wp.days[0].value, 1); assert.equal(wp.days[0].label, 'اليوم'); assert.equal(wp.days[1].label, 'جمعة'); assert.equal(wp.later, 1); assert.equal(wp.total, 3); assert.equal(wp.urgent, 1); assert.equal(wp.hearings, 1);
console.log('Informative lines: case, client and task stories and summary counts are right.');

// Collection files and paper files.
const { collectionLine } = await import('../lib/collection-line.ts');
const { archiveLine, requestLine, neededWhen, movementEdge } = await import('../lib/archive-line.ts');
const pos = { claim: 1000000, fee: 0, total: 1000000, paid: 250000, external: 0, expenses: 0, remaining: 750000, net: 250000 };
let cl2 = collectionLine(pos, [{ category: 'calls', action: 'اتصال بالخصم', reviewDate: '2026-11-09', status: 'notDone', text: '', phone: '', contactParty: '', method: '' }], [{ type: 'payment', date: '2026-11-03', amount: '250', method: '', reference: '', notes: '' }], today, { assigned: true });
assert.equal(cl2.story, 'إفادة مستحقة منذ 3 أيام: اتصال بالخصم · آخر دفعة 250.000 د.ك في 03/11'); assert.equal(cl2.edge, 'red'); assert.equal(cl2.pct, 25);
cl2 = collectionLine({ ...pos, paid: 1000000, remaining: 0 }, [], [], today, { assigned: false });
assert.equal(cl2.story, 'لا دفعات بعد · غير موزّع'); assert.ok(cl2.paidAll);
const cust = v => ({ state: 'in', locationId: '', holder: '', holderId: '', dueDate: '', since: '', purpose: '', lastAudit: '', last: null, ...v });
assert.equal(archiveLine(cust({ since: '2026-10-01', lastAudit: '2026-11-01' }), today).story, 'منذ 01/10 · آخر جرد 01/11');
let al = archiveLine(cust({ state: 'staff', holder: 'أحمد', since: '2026-11-01', purpose: 'حضور جلسة', dueDate: '2026-11-10' }), today);
assert.equal(al.story, 'مع أحمد منذ 01/11 · حضور جلسة · متأخر يومين'); assert.equal(al.edge, 'red');
al = archiveLine(cust({ state: 'court', holder: 'إدارة التنفيذ', dueDate: '2026-11-20' }), today);
assert.equal(al.story, 'مع إدارة التنفيذ · يعود 20/11'); assert.equal(al.edge, 'amber');
const rq = v => ({ status: 'pending', neededBy: '', purpose: '', decisionNote: '', ...v });
let rl = requestLine(rq({ neededBy: '2026-11-10' }), { state: 'in', holder: '', stateLabel: 'في الأرشيف' }, today);
assert.equal(rl.story, 'تأخر تجهيزه يومين · الملف في الأرشيف'); assert.equal(rl.edge, 'red');
rl = requestLine(rq({ status: 'ready', neededBy: '2026-11-17' }), { state: 'staff', holder: 'سارة', stateLabel: 'مع موظف' }, today);
assert.equal(rl.story, 'مطلوب بعد 5 أيام · الملف الآن مع موظف: سارة'); assert.equal(rl.edge, 'green');
rl = requestLine(rq({ status: 'declined', decisionNote: 'الملف لدى الخبير' }), { state: 'in', holder: '', stateLabel: '' }, today);
assert.equal(rl.story, 'السبب: الملف لدى الخبير'); assert.equal(rl.edge, 'grey');
assert.equal(requestLine(rq({ status: 'done' }), { state: 'in', holder: '', stateLabel: '' }, today, true).edge, 'red');
assert.deepEqual(['2026-11-11', '2026-11-12', '2026-11-19', '2026-11-20', ''].map(d => neededWhen(d, today)), ['late', 'today', 'week', 'later', 'none']);
assert.deepEqual([['return', 'posted'], ['checkout', 'posted'], ['move', 'posted'], ['audit', 'void']].map(([t, s]) => movementEdge(t, s)), ['green', 'amber', 'grey', 'red']);
console.log('Collection and archive lines are right too.');

// The register's lawyer and file-status filters.
const { matchesCaseFilters, EMPTY_CASE_FILTERS } = await import('../lib/case-browse.ts');
const f = v => ({ ...EMPTY_CASE_FILTERS, ...v });
const withLawyer = mk({ lawyer: 'آية زينهم', legacyStatus: 'متداول' }), without = mk({ lawyer: ' ', legacyStatus: 'منتهي' }), blank = mk({ lawyer: '' });
assert.deepEqual([withLawyer, without, blank].map(c => matchesCaseFilters(c, f({ lawyerSet: 'none' }))), [false, true, true]);
assert.deepEqual([withLawyer, without, blank].map(c => matchesCaseFilters(c, f({ lawyerSet: 'set' }))), [true, false, false]);
assert.deepEqual([withLawyer, without, blank].map(c => matchesCaseFilters(c, f({ fileStatus: 'منتهي' }))), [false, true, false]);
assert.deepEqual([withLawyer, without, blank].map(c => matchesCaseFilters(c, f({ fileStatus: '-' }))), [false, false, true]);
console.log('Lawyer and file-status filters pick the right cases.');

// The cases desk pages' lines.
const { stayLine, consultationLine, whenOf, ageOf } = await import('../lib/desk-line.ts');
let sl = stayLine({ reason: 'شطب الدعوى', since: '2026-10-01', manual: false }, '2026-11-30', today);
assert.equal(sl.story, 'شُطبت منذ 42 يوماً · تُجدّد قبل 30/11/2026 · باقي 18 يوماً'); assert.equal(sl.edge, 'amber');
sl = stayLine({ reason: 'شطب الدعوى', since: '2026-09-01', manual: false }, '2026-10-31', today);
assert.equal(sl.story, 'شُطبت منذ 72 يوماً · فات موعد التجديد منذ 12 يوماً'); assert.equal(sl.edge, 'red');
sl = stayLine({ reason: 'موقوفة', since: '2026-11-10', manual: true }, '', today);
assert.equal(sl.story, 'أُوقفت يدوياً · موقوفة منذ يومين · لا موعد تجديد'); assert.equal(sl.edge, 'grey');
let kl = consultationLine({ status: 'new', receivedDate: '2026-11-05', dueDate: '2026-11-10' }, 'أحمد', today);
assert.equal(kl.story, 'وردت منذ 7 أيام · تأخر الرد يومين'); assert.equal(kl.edge, 'red');
kl = consultationLine({ status: 'study', receivedDate: '2026-11-12', dueDate: '2026-11-15' }, '', today);
assert.equal(kl.story, 'وردت منذ اليوم · الرد خلال 3 أيام · بلا محامٍ مسؤول'); assert.equal(kl.edge, 'amber');
assert.equal(consultationLine({ status: 'answered', receivedDate: '', dueDate: '2026-11-01' }, 'أحمد', today).edge, 'green');
assert.deepEqual(['2026-11-11', '2026-11-12', '2026-11-19', '2026-11-20', ''].map(d => whenOf(d, today)), ['late', 'today', 'week', 'later', 'none']);
assert.deepEqual(['2026-11-01', '2026-09-01', '2026-01-01', ''].map(d => ageOf(d, today)), ['month', 'quarter', 'older', 'none']);
console.log('Cases desk lines are right too.');
