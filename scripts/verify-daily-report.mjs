// «مهام اليوم والتقرير»: whose missions are whose, late and done states, the report filling itself, the team view.
import assert from 'node:assert/strict';
import { performance, periods, lineText, agendaBetween, carriesHeld, datesAhead, passesDates, cleanReport, emptyReport, missionsFor, namesPerson, passesFilter, readReport, reportCount, reportText, reportsHtml, teamDay, teamStatus, toBeWritten, withDone } from '../lib/daily-report.ts';
import { goingToCases, heldWords, reportsWaiting } from '../lib/report-waiting.ts';
import { plainName, titled } from '../lib/staff-accounts.ts';
import { matchLawyer } from '../lib/lawyer-match.ts';
const today = '2026-11-09';
const base = { code: '', autoNumber: '', client: 'شركة', clientGroup: '', opponent: 'خصم', role: '', type: 'حكم أول درجة', ruling: '', outcome: 'غير محدد', appealRecorded: '', appealConfirmation: '', date: '', notes: '', court: 'الكلية', lawyer: '', procedures: [] };
const sitting = (date, followup, extra = {}) => ({ id: 'p' + date, date, kind: 'جلسة', venue: 'المحكمة', court: 'الكلية', decision: 'تأجيل', text: 'تأجيل', followup, ...extra });
const c1 = { ...base, id: 'c1', code: '101', lawyer: 'أحمد علي', procedures: [sitting('2026-10-01', today)] };
const c2 = { ...base, id: 'c2', code: '102', lawyer: 'سارة', procedures: [sitting('2026-10-01', today)] };
const c3 = { ...base, id: 'c3', code: '103', lawyer: 'احمد علي', procedures: [sitting('2026-10-01', '2026-11-05')] }; // overdue, not posted
const c4 = { ...base, id: 'c4', code: '104', lawyer: 'سارة', procedures: [sitting('2026-10-01', today), sitting(today, '2026-12-01', { decision: 'حجز للحكم', text: 'حجز للحكم' })] }; // posted today
const c5 = { ...base, id: 'c5', code: '105', lawyer: 'أحمد علي', procedures: [{ id: 'f', date: '2026-11-01', kind: 'إجراء', text: 'مراجعة الخبير', followup: today }] };
const records = [c1, c2, c3, c4, c5];
const members = [{ id: 'u1', username: 'ahmad', displayName: 'أحمد علي', enabled: true }, { id: 'u2', username: 'sara', displayName: 'سارة', enabled: true }];
const work = [
  { id: 'w1', revision: 1, caseId: 'c2', title: 'حضور', kind: 'hearing', dueDate: today, dueTime: '09:00', assigneeId: 'u1', priority: 'normal', status: 'open', location: '', notes: '', completionNote: '' },
  { id: 'w2', revision: 1, caseId: '', title: 'إيداع مذكرة', kind: 'task', dueDate: today, dueTime: '', assigneeId: 'u2', priority: 'normal', status: 'open', location: 'الكلية', notes: '', completionNote: '' },
  { id: 'w3', revision: 1, caseId: '', title: 'مراجعة الإدارة', kind: 'task', dueDate: '2026-11-07', dueTime: '', assigneeId: 'u2', priority: 'normal', status: 'in_progress', location: '', notes: '', completionNote: '' },
  { id: 'w4', revision: 1, caseId: '', title: 'تصوير ملف', kind: 'task', dueDate: today, dueTime: '', assigneeId: 'u2', priority: 'normal', status: 'done', location: '', notes: '', completionNote: 'صُوّر' },
];
const of = (person, date = today, extra = {}) => missionsFor({ records, work, members, date, today, person, viewerId: typeof person === 'object' ? person.id : '', ...extra });
const keys = list => list.map(m => m.key).sort();

assert.ok(namesPerson('احمد علي', members[0]) && !namesPerson('سارة', members[0]), 'The lawyer named on a case, spelling variants included');
const ahmad = of(members[0]);
// c1 by name, c2 because Ahmad is assigned to attend it (though Sara is its lawyer), c3 late, c5 a follow-up.
assert.deepEqual(keys(ahmad.filter(m => m.kind === 'hearing')), ['h:c1:' + today, 'h:c2:' + today, 'h:c3:2026-11-05'].sort(), 'Ahmad: his sittings, the one he attends, the late one');
assert.equal(ahmad.find(m => m.key === 'h:c3:2026-11-05').state, 'late', 'A sitting not posted is late');
assert.equal(ahmad[0].state, 'late', 'Late missions come first');
assert.ok(ahmad.some(m => m.kind === 'followup' && m.c.id === 'c5'), 'A follow-up date set on a procedure');
assert.ok(!ahmad.some(m => m.kind === 'task'), 'Nobody else\'s tasks');
const sara = of(members[1]);
assert.ok(!sara.some(m => m.key === 'h:c2:' + today), 'A sitting someone else attends leaves the lawyer\'s list');
assert.equal(sara.find(m => m.key === 'h:c4:' + today).state, 'done', 'A sitting posted today is done');
assert.match(sara.find(m => m.key === 'h:c4:' + today).result, /حجز للحكم/);
assert.deepEqual(sara.filter(m => m.kind === 'task').map(m => [m.key, m.state]).sort(), [['w:w2', 'open'], ['w:w3', 'late'], ['w:w4', 'done']], 'Tasks of the day, late and closed');
// Another day: no late items carried in, only that day.
assert.ok(!of(members[1], '2026-11-10').some(m => m.state === 'late'), 'Late items come in on today only');
// The whole team, and an account seeing only its own cases.
assert.equal(new Set(of('all').map(m => m.key)).size, of('all').length, 'Each mission once');
assert.ok(of('all').length >= ahmad.length + sara.length - 1);
const other = { id: 'u3', username: 'trainee', displayName: 'متدرب' };
assert.equal(of(other).filter(m => m.kind === 'hearing').length, 0, 'Not named, not assigned: nothing');
assert.ok(of(other, today, { ownCasesOnly: true, members: [...members, other] }).length === 0, 'Own-cases accounts take only sittings no colleague is named on');
const mine = missionsFor({ records: [{ ...c1, lawyer: 'محامٍ آخر' }], work: [], members, date: today, today, person: other, ownCasesOnly: true, viewerId: 'u3' });
assert.equal(mine.length, 1, 'An unnamed sitting of a case given to this account is theirs');
// Filters.
assert.deepEqual(['all', 'hearing', 'task', 'dates', 'late'].map(f => sara.filter(m => passesFilter(m, f)).length), [sara.length, sara.filter(m => m.kind === 'hearing').length, 3, 0, 1]);

// The report fills itself with what was done, once, and keeps what was written by hand.
let r = withDone({ ...emptyReport(), other: [{ text: 'مراجعة', result: '' }] }, sara);
assert.equal(r.hearings.length, 1, 'The sitting posted today');
assert.equal(r.tasks.length, 1, 'The task closed today');
assert.equal(r.other[0].text, 'مراجعة');
assert.equal(withDone(r, sara), r, 'Nothing added twice');
r = { ...r, hearings: [] , tasks: r.tasks };
assert.equal(withDone({ ...r, hearings: [{ key: 'h:c4:' + today, text: 'edited', result: 'x' }] }, sara).hearings.length, 1, 'A line already there (by key) is not added again');
// A report its lead confirms, open while he does: its own line for that sitting has no mark yet and stands for it (owner,
// 26 December 2026); anywhere else a line still unwritten does not hide a sitting that was posted.
const ownLine = { ...emptyReport(), hearings: [{ text: '104', caseId: 'c4', result: 'حجز للحكم' }] };
assert.equal(withDone(ownLine, sara, true).hearings.length, 1); assert.equal(withDone(ownLine, sara).hearings.length, 2);
// What of a report goes to the cases: lines naming a case and not in it yet, never a sitting posted from the list.
assert.deepEqual([[{ caseId: 'a' }, 'hearings'], [{ caseId: 'a' }, 'admin'], [{ caseId: 'a', logged: 'x' }, 'hearings'], [{ caseId: 'a', key: 'h:a' }, 'hearings'], [{}, 'hearings'], [{ caseId: 'a' }, 'tasks']].map(([l, part]) => toBeWritten(l, part)), [true, true, false, false, false, false]);
assert.deepEqual([[1, 0], [2, 1], [3, 2], [11, 0], [0, 4], [0, 0]].map(([h, a]) => goingToCases(h, a)), ['جلسة واحدة', 'جلستان وعمل إداري', '3 جلسات وعملان إداريان', '11 جلسة', '4 أعمال إدارية', '']);
assert.deepEqual([[1], [2], [5], [12], [2, 1], [0, 3], [1, 11]].map(([r, s]) => reportsWaiting(r, s)), ['تقرير واحد بانتظار اعتمادك', 'تقريران بانتظار اعتمادك', '5 تقارير بانتظار اعتمادك', '12 تقريراً بانتظار اعتمادك', 'تقريران وجلسة واحدة بانتظار اعتمادك', '3 جلسات بانتظار اعتمادك', 'تقرير واحد و11 جلسة بانتظار اعتمادك']);
// A sitting entered straight into the case that day waits with the report that names it, by its case or by the day's list.
assert.deepEqual([[{ caseId: 'a' }, ['a']], [{ key: 'h:a:2026-10-09' }, ['a']], [{ key: 'h:ab:2026-10-09' }, ['a']], [{ text: 'x' }, ['a']], [{ caseId: 'a' }, undefined]].map(([l, c]) => carriesHeld(l, c)), [true, true, false, false, false]);
{ const row = (x = {}) => ({ id: 'h1', caseId: 'a', userId: 'u', name: 'كاتب', to: 'سارة أحمد', state: 'waiting', note: '', kind: 'جلسة', date: '2026-10-09', court: '', text: '', next: '', time: '', code: '7', client: '', opponent: '', ...x });
  assert.equal(heldWords(row()), 'أُرسلت الجلسة للاعتماد إلى أ/ سارة أحمد. لا تظهر في القضية والرول قبل ذلك.'); assert.match(heldWords(row({ kind: 'موعد' })), /^أُرسل الموعد .*لا يظهر/); assert.match(heldWords(row({ kind: 'قيد الدعوى', to: '' })), /^أُرسل موعد الجلسة الأولى للاعتماد\. لا يظهر/); }
// Stored payloads are read safely and empty lines are dropped on saving.
assert.deepEqual(readReport(null), emptyReport());
assert.deepEqual(readReport({ admin: [{ text: 1, result: null }, 'x'], notes: 5 }).admin, [{ text: '1', result: '' }]);
const clean = cleanReport({ ...emptyReport(), admin: [{ text: ' ', result: '' }, { text: 'قيد صحيفة', result: 'تم' }], notes: '  ملاحظة ' });
assert.deepEqual(clean.admin, [{ text: 'قيد صحيفة', result: 'تم' }]);
assert.equal(reportCount(clean), 2);
assert.match(reportText(clean, 'سارة', '09/11/2026'), /ثالثاً: الأعمال الإدارية داخل المحاكم\n1\. قيد صحيفة — تم/);
assert.match(reportText(clean, 'سارة', '09/11/2026'), /ملخص اليوم: 0 جلسات · 1 أعمال إدارية/);
// A posted sitting fills the four fields of its line; an older report without them still reads.
const hearingLine = withDone(emptyReport(), sara).hearings[0];
assert.deepEqual([hearingLine.text, hearingLine.court, hearingLine.result, hearingLine.next], ['104', 'الكلية', 'حجز للحكم', 'الجلسة القادمة 01/12/2026']);
assert.deepEqual(readReport({ hearings: [{ text: '2310 · الكلية', result: 'تأجيل' }] }).hearings, [{ text: '2310 · الكلية', result: 'تأجيل' }]);
assert.deepEqual(readReport({ external: [{ text: 'الداخلية', subject: 'شهادة', result: 'تم', court: '' }] }).external, [{ text: 'الداخلية', subject: 'شهادة', result: 'تم' }]);
assert.equal(lineText({ text: 'الداخلية', subject: 'شهادة', result: 'تم' }, 'external'), 'الداخلية — شهادة — تم');
const html = reportsHtml([{ name: '<سارة>', date: '09/11/2026', payload: clean, sent: '' }], 'owner', '09/11/2026');
assert.ok(html.includes('&lt;سارة&gt;') && !html.includes('<سارة>'), 'Printed names are escaped');

// Team view: who sent, who has a draft, who wrote nothing; someone who wrote without being expected still shows.
const expected = [{ userId: 'u1', username: 'ahmad', displayName: 'أحمد علي' }, { userId: 'u2', username: 'sara', displayName: 'سارة' }, { userId: 'u4', username: 'x', displayName: 'خالد' }];
const reports = [{ userId: 'u1', username: 'ahmad', displayName: 'أحمد علي', date: today, payload: {}, submittedAt: today + 'T10:00:00Z', updatedAt: '', revision: 2 },
  { userId: 'u2', username: 'sara', displayName: 'سارة', date: today, payload: {}, submittedAt: null, updatedAt: '', revision: 1 },
  { userId: 'u5', username: 'y', displayName: 'يوسف', date: today, payload: {}, submittedAt: null, updatedAt: '', revision: 1 }];
assert.deepEqual(teamStatus(expected, reports, today).map(t => [t.userId, t.status]), [['u4', 'none'], ['u2', 'draft'], ['u5', 'draft'], ['u1', 'sent']]);
// «الفريق اليوم»: each person's sittings and tasks of the day (done of all) and what is late, beside their report.
const board = Object.fromEntries(teamDay({ expected, reports, date: today, today, records, work, members }).map(r => [r.userId, r]));
const line = r => [r.status, r.hearings, r.hearingsDone, r.tasks, r.tasksDone, r.late];
assert.deepEqual(line(board.u2), ['draft', 1, 1, 2, 1, 1], 'Sara: c4 posted; two tasks, one done; the task of the 7th late');
assert.deepEqual(line(board.u1), ['sent', 2, 0, 0, 0, 1], 'Ahmad: c1 and c2 (assigned) to post; c3 late');
assert.deepEqual(line(board.u4), ['none', 0, 0, 0, 0, 0], 'Someone without an account in the members list: the report only');
// «المواعيد»: follow-ups ahead for the person; «التقويم»: each day's sittings and tasks.
const ahead = datesAhead({ records, work, members, today, person: members[0], viewerId: 'u1' });
assert.ok(ahead.some(m => m.kind === 'followup' && m.c.id === 'c5'), 'A follow-up set for today is listed');
assert.ok(ahead.every(m => m.date >= '2026-11-02'), 'Nothing older than a week');
assert.equal(ahead.filter(m => passesDates(m, 'followup', today)).length, ahead.filter(m => m.kind === 'followup').length);
const cal = agendaBetween({ records, work, members, today, person: members[1], viewerId: 'u2' }, '2026-11-01', '2026-11-30');
assert.equal(cal.get(today).hearings, 1, 'Sara: one sitting posted today (c4); c2 is attended by Ahmad');
assert.equal(cal.get(today).tasks, 2, 'Her two tasks of today');
assert.equal(cal.get('2026-11-07').tasks, 1, 'The late task on its own day');
assert.equal(agendaBetween({ records, work, members, today, person: 'all' }, '2026-11-01', '2026-11-30').get(today).hearings, 3, 'The office: c1, c2 due and c4 posted');
// «الأداء»: reports sent against working days, the same day or later, what they hold, sittings posted, overdue now.
const rep = (userId, username, date, submittedAt, payload) => ({ userId, username, displayName: username, date, payload, submittedAt, updatedAt: '', revision: 1 });
const recs = [{ ...c4, procedures: c4.procedures.map(p => ({ ...p, recordedBy: 'sara' })) }, c3];
const stats = performance({ people: expected.slice(0, 2), today, from: '2026-11-01', to: today, records: recs, work, members,
  reports: [rep('u2', 'sara', today, today + 'T09:00:00Z', { admin: [{ text: 'قيد', result: '' }], external: [{ text: 'الداخلية', result: '' }], hearings: [{ text: '104', result: 'حجز' }] }),
    rep('u2', 'sara', '2026-11-08', '2026-11-09T05:00:00Z', {}), rep('u1', 'ahmad', today, null, { tasks: [{ text: 'x', result: 'y' }] })] });
const s2 = stats.find(x => x.userId === 'u2'), s1 = stats.find(x => x.userId === 'u1');
assert.equal(s2.workDays, 7, 'Working days from 1 to 9 November 2026 (Friday and Saturday off)');
assert.deepEqual([s2.sent, s2.sameDay, s2.drafts, s2.hearings, s2.admin, s2.external], [2, 1, 0, 1, 1, 1], 'Sent, the same day, and what the reports hold');
assert.equal(s2.posted, 1, 'The sittings she posted in the cases in the period (the October one is outside it)');
assert.equal(s2.lateNow, 1, 'Her task overdue now');
assert.deepEqual([s1.sent, s1.drafts, s1.tasks], [0, 1, 1], 'A draft is not counted as sent');
assert.ok(s1.lateNow >= 1, 'His sitting not posted is overdue');
assert.equal(stats[0].userId, 'u2', 'Most reports sent first');
assert.deepEqual(periods('2026-11-09').map(p => p.slice(2)), [['2026-11-08', '2026-11-09'], ['2026-11-01', '2026-11-09'], ['2026-10-01', '2026-10-31'], ['2026-10-11', '2026-11-09']]);
// Names are plain and «أ/» is added when shown, however the title was written (owner, 11 November 2026).
for (const n of ['ا/ احمد ابواليزيد', 'أ/ احمد ابواليزيد', 'ا. احمد ابواليزيد', 'الأستاذ احمد ابواليزيد', 'احمد ابواليزيد']) { assert.equal(plainName(n), 'احمد ابواليزيد', n); assert.equal(titled(n), 'أ/ احمد ابواليزيد', n); }
assert.equal(titled('المحامى يوسف الشطى'), 'أ/ يوسف الشطى'); assert.equal(plainName('المحاسب'), 'المحاسب'); assert.equal(titled(''), '');
assert.equal(matchLawyer('احمد ابواليزيد', ['ا/ احمد ابواليزيد', 'ا/ اسلام محمد']), 'ا/ احمد ابواليزيد', 'A plain account name still finds the cases written with the title');
// Lines kept where they belong (owner, 18 November 2026): «تم …» typed as the work moves to the result; repeats and
// missing results are found before sending.
{const m = await import('../lib/daily-report.ts');
 assert.deepEqual(m.splitDone('tasks', { text: 'تم دفع رسوم تظلم', result: '' }), { text: 'دفع رسوم تظلم', result: 'تم' });
 assert.deepEqual(m.splitDone('admin', { text: 'تمت مراجعة الإدارة', result: '' }), { text: 'مراجعة الإدارة', result: 'تمت' });
 assert.equal(m.splitDone('tasks', { text: 'تم دفع رسوم تظلم', result: 'سُدّدت' }), null, 'A result already written is kept');
 assert.equal(m.splitDone('tasks', { text: 'تمديد المهلة', result: '' }), null, 'A word that only starts the same is left');
 assert.equal(m.splitDone('hearings', { text: 'تم الحضور', result: '' }), null, 'Not in a hearing\'s case box');
 assert.deepEqual([...m.duplicateLines([{ text: 'تم دفع رسوم تظلم', result: '' }, { text: 'تم دفع  رسوم تظلم', result: '' }, { text: '', result: '' }, { text: '', result: '' }])], [1]);
 const gaps = m.reportGaps({ ...emptyReport(), tasks: [{ text: 'تسجيل دعوى', result: '' }, { text: 'دفع', result: 'تم' }, { text: 'دفع', result: 'تم' }] });
 assert.deepEqual(gaps.empty.map(g => g.text), ['تسجيل دعوى']); assert.deepEqual(gaps.repeated.map(g => g.index), [2]);}
// The team's day as one table (owner, 26 December 2026: «Build E with G»): a line a person, each sitting once, where it stands.
{const { teamLines, passesLine, lineCaseId } = await import('../lib/team-day.ts');
 const day = '2026-12-27', people = [['a', 'أحمد'], ['b', 'بدر'], ['c', 'جاسم'], ['d', 'دانة']].map(([userId, displayName]) => ({ userId, username: userId, displayName }));
 const hearing = (code, whoId, state = 'open', date = day, time = '') => ({ key: 'h:' + code + ':' + date, kind: 'hearing', date, time, title: code, sub: 'موكل ضد خصم', place: 'تجاري / 3', state, result: '', c: { id: code }, who: whoId || '', whoId });
 const job = (title, whoId, state = 'open') => ({ key: 'w:' + title, kind: 'task', date: day, time: '', title, sub: '', place: '', state, result: '', who: whoId || '', whoId });
 const told = (userId, confirm, hearings, more = {}) => ({ userId, username: userId, displayName: '', date: day, payload: { ...emptyReport(), hearings, ...more }, submittedAt: day + 'T10:00:00Z', updatedAt: '', revision: 1, confirm });
 const missions = [hearing('20', 'a'), hearing('3', 'a'), hearing('100', 'a', 'open', day, '09:00'), hearing('7', 'b', 'late', '2026-12-24'), hearing('8', 'b', 'done'), hearing('30', 'c'), hearing('31', 'c'), hearing('40', ''), hearing('50', 'z'), job('إعلان', 'b', 'late'), job('قيد', 'c')];
 const waiting = [{ userId: 'c', username: 'c', displayName: 'جاسم', date: day }], held = [{ id: 's1', userId: 'd', name: 'دانة', caseId: '60', code: '60', client: 'موكل', opponent: 'خصم', kind: 'جلسة', date: day, court: '', text: 'حجز للحكم', next: '' }];
 const report = told('c', 'waiting', [{ text: '30', result: 'تأجيل', caseId: '30' }, { text: '31', result: 'تأجيل', caseId: '31' }, { text: '99', result: 'تأجيل', caseId: '99' }], { admin: [{ text: 'قيد', result: 'تم' }] });
 const all = { expected: people, reports: [report], missions, held, waiting, date: day }, lines = teamLines(all), of = n => lines.find(l => l.name.includes(n)), at = l => l.tiles.map(t => t.code + ':' + t.state);
 assert.deepEqual(lines.map(l => l.id), ['c', 'd', 'a', 'b', 'z', ''], 'What waits for the reader first, those without a report after the team, what nobody has last');
 assert.deepEqual(at(of('أحمد')), ['100:open', '3:open', '20:open'], 'A sitting with an hour first, then by its number');
 assert.deepEqual([at(of('بدر')), of('بدر').late.map(t => t.code), of('بدر').lateCount], [['8:done'], ['7'], 2], 'Late ones apart, counted with the late tasks');
 assert.deepEqual(at(of('جاسم')), ['30:waiting', '31:waiting', '99:waiting'], 'A sitting his report names waits, one attended for a colleague too');
 assert.equal(of('جاسم').said, 'إداري 1'); assert.ok(of('جاسم').mine && of('دانة').mine && !of('بدر').mine);
 assert.deepEqual(at(of('دانة')), ['60:waiting'], 'One entered straight into its case waits on its own'); assert.ok(of('دانة').tiles[0].held);
 const codes = lines.flatMap(l => [...l.tiles, ...l.late].map(t => t.code)); assert.equal(new Set(codes).size, codes.length, 'Each sitting is told once');
 // Confirmed a moment ago: in its case, though the cases here are not read again yet.
 const after = teamLines({ ...all, reports: [{ ...report, confirm: 'confirmed' }], waiting: [], held: [], entered: new Set(['30|' + day]) }).find(l => l.id === 'c');
 assert.deepEqual(at(after).slice(0, 2), ['31:open', '30:done']); assert.equal(after.mine, false);
 // The page's filter changes what a line shows, never who is on the table.
 const jobs = teamLines({ ...all, only: 'task' }); assert.equal(jobs.length, lines.length); assert.ok(jobs.every(l => !l.tiles.length && !l.late.length)); assert.equal(jobs.find(l => l.id === 'c').work.length, 1);
 const late = teamLines({ ...all, only: 'late' }).find(l => l.id === 'b'); assert.deepEqual([late.tiles.length, late.late.length, late.work.length], [0, 1, 1]);
 assert.deepEqual(['all', 'none', 'sent', 'draft', 'late'].map(f => lines.filter(l => passesLine(l, f)).length), [6, 3, 1, 0, 1]);
 assert.equal(lineCaseId({ text: '', result: '', key: 'h:abc:2026-12-27' }), 'abc'); assert.equal(lineCaseId({ text: 'x', result: '' }), '');}
console.log('Passed daily report: missions by person (named lawyer, assigned attendee, own cases), late and done states, filters, the report filling itself once, safe reading, text and print, team status, names shown with «أ/».');

// A sitting that stands in the office calendar alone, brought from the court's roll, is a sitting of the day like any
// other (30 December 2026: those who could open the case never saw it), once, and until the case or the calendar has its result.
{const { calendarOnly, hearingCourt, placeText, postingErrors } = await import('../lib/case-desk.ts');
 const roll = (id, caseId, dueDate, more = {}) => ({ id, revision: 1, caseId, title: 'جلسة', kind: 'hearing', dueDate, dueTime: '', assigneeId: 'u1', priority: 'normal', status: 'open', location: 'الأحمدى · ت جزئى / 7 · قاعة 8 · الدور 1', notes: 'الغرض: للاطلاع', completionNote: '', ...more });
 const kase = (id, procedures, more = {}) => ({ ...base, id, code: id, lawyer: 'سارة', procedures, ...more });
 const cases = [kase('bare', []), kase('ended', [sitting('2026-10-01', '')]), kase('later', [sitting('2026-10-01', '2026-11-20')]), kase('known', [sitting('2026-10-01', today)]), kase('told', [sitting('2026-10-01', '2026-10-20'), sitting(today, '2026-12-01')]),
  kase('closed', [], { stages: [{ id: 's', level: 'ابتدائي', procedures: [sitting(today, '')] }] }), kase('judged', [], { date: today }), kase('free', []), kase('old', []), kase('done', []), kase('off', []), kase('put', [], { archived: true }), kase('study', [], { workflow: 'study' }), kase('both', [sitting('2026-10-01', today)])];
 const jobs = [...cases.filter(c => !['free', 'old', 'done', 'off'].includes(c.id)).map(c => roll('r-' + c.id, c.id, today)), roll('r-free', 'free', today, { assigneeId: '' }), roll('r-old', 'old', '2026-11-04'), roll('r-done', 'done', today, { status: 'done', completionNote: 'تأجيل' }), roll('r-off', 'off', today, { status: 'cancelled' }),
  roll('r-both', 'both', today, { title: 'جلسة خبراء', location: 'إدارة الخبراء · خبراء الرقعى · غرفة 510' })];
 const at = (person, date = today) => missionsFor({ records: cases, work: jobs, members, date, today, person, viewerId: person.id || '' }).filter(m => m.kind === 'hearing');
 const list = at(members[0]);
 assert.deepEqual(list.map(m => [m.c.id, m.state]).sort(), [['bare', 'open'], ['both', 'open'], ['both', 'open'], ['closed', 'x'], ['done', 'done'], ['ended', 'open'], ['judged', 'x'], ['known', 'open'], ['later', 'open'], ['old', 'late'], ['told', 'done']].filter(x => x[1] !== 'x').sort(), 'Every sitting of the day once; one its case has a result for is not asked for again');
 assert.equal(new Set(at('all').map(m => m.key)).size, at('all').length, 'Each has a key of its own');
 const one = list.find(m => m.c.id === 'bare'); assert.deepEqual([one.place, one.booked, one.key], ['الأحمدى · ت جزئى / 7 · مكتب 8 · الدور 1', true, 'h:bare:' + today], 'Its place is the calendar\'s, the room called an office');
 assert.equal(hearingCourt(jobs[0]), 'ت جزئى / 7'); assert.equal(hearingCourt(jobs.at(-1)), 'خبراء الرقعى · غرفة 510'); assert.equal(placeText('غرفة الخبير · القاعة 3'), 'مكتب الخبير · مكتب 3');
 assert.deepEqual(at(members[1]).map(m => m.c.id), ['free'], 'Given to nobody: it is the case\'s own lawyer\'s, and a colleague\'s stays with the colleague');
 assert.equal(at(members[0], '2026-11-10').length, 0);
 assert.deepEqual(calendarOnly(cases[13], [jobs.at(-1), roll('r2', 'both', today)]).map(w => w.id), ['r-both'], 'The court\'s is the one the log expects; the experts\' stands by itself');
 const month = agendaBetween({ records: cases, work: jobs, members, today, person: members[0], viewerId: 'u1' }, '2026-11-01', '2026-11-30'); assert.equal(month.get(today).hearings, list.filter(m => m.date === today).length); assert.equal(month.get('2026-11-04').hearings, 1);
 assert.deepEqual(postingErrors(cases[8], today, [roll('r-old', 'old', '2026-11-04')]).map(e => [e.kind, e.date, e.booked.id]), [['notPosted', '2026-11-04', 'r-old']], 'Past with no result: among «أخطاء الترحيل»');
 assert.deepEqual([postingErrors(cases[0], today, [jobs[0]]), postingErrors(cases[9], '2026-12-01', [roll('x', 'done', today, { status: 'done' })]), postingErrors(cases[8], today)], [[], [], []]);
 const team = teamDay({ expected: [{ userId: 'u1', username: 'ahmad', displayName: 'أحمد علي' }], reports: [], date: today, today, records: cases, work: jobs, members })[0]; assert.deepEqual([team.hearings, team.late], [list.filter(m => m.date === today).length, 1]);
}
