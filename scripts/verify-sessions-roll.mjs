// «رول الجلسات»: one short line a sitting, by court, floor and office, one beige that deepens down the day, and every
// detail the roll has always carried (owner, 28 December 2026).
import assert from 'node:assert/strict';
import { bySeat, joinSeats, seatOf } from '../lib/court-place.ts';
import { rollSittings, venueMatches } from '../lib/case-desk.ts';
import { hearingRollHtml, sessionRow, sessionsRollHtml, shades, sittingSeat } from '../lib/sessions-roll.ts';
import { sortRoll } from '../lib/roll-filter.ts';

const seat = (courthouse, kind, number, floor = '', office = '') => ({ courthouse, kind, number, floor, office });
// One court however it was written.
for (const [text, want] of [
 ['الأحمدى · ت جزئى / 7 · الدور 1 · غرفة 8', seat('الأحمدي', 'تجاري جزئي', '7', '1', '8')],
 ['محكمة الأحمدي - تجاري مدني جزئي / 7 · قاعة 8 · الدور 1', seat('الأحمدي', 'تجاري مدني جزئي', '7', '1', '8')],
 ['الرقعى · ت كلى / 26 · مكتب ٥١ · الدور ١٢', seat('الرقعي', 'تجاري كلي', '26', '12', '51')],
 ['قصر العدل · ت جزئى / 12 · قاعة 76 · الدور 11', seat('قصر العدل', 'تجاري جزئي', '12', '11', '76')],
 ['ت كلى / 3', seat('', 'تجاري كلي', '3')], ['محكمة حولي', seat('حولي', '', '')], ['', seat('', '', '')],
 // A word that is not certain stays as it was written; its courthouse is still told apart.
 ['الجهراء جنح س /1', seat('الجهراء', 'جنح س', '1')], ['قصر العدل · مستعحل / 9', seat('قصر العدل', 'مستعحل', '9')],
]) assert.deepEqual(seatOf(text), want, text);
// The place of this very sitting first; a floor is never taken from another circuit.
assert.deepEqual(joinSeats(seatOf('ت كلى / 3'), seatOf('محكمة الرقعي - تجاري كلي / 9 · قاعة 4 · الدور 2')), seat('الرقعي', 'تجاري كلي', '3'));
assert.deepEqual(joinSeats(seatOf('الرقعى · ت كلى / 9'), seatOf('محكمة الرقعي - تجاري كلي / 9 · قاعة 4 · الدور 2')), seat('الرقعي', 'تجاري كلي', '9', '2', '4'));

const sit = (id, date, decision, followup, more = {}) => ({ id, date, kind: 'جلسة', venue: 'المحكمة', court: '', decision, text: decision, followup, ...more });
const kase = (code, court, procedures, more = {}) => ({ id: 'c' + code, code: String(code), autoNumber: '26' + code, caseNumber: '2026/' + code, client: 'شركة ' + code, clientEntityName: 'شركة ' + code, clientGroup: '', opponent: '<خصم> ' + code, role: 'مدعي', type: 'حكم أول درجة', outcome: 'غير محدد', ruling: '', date: '', notes: '', court, lawyer: 'سالم', subject: 'موضوع ' + code, archived: false, procedures, ...more });
const day = '2027-01-05', S = (court, d = 'تأجيل للمستندات') => [sit('s', '2026-12-01', d, day, { court })];
const cases = [
 kase(1, 'قصر العدل', S('ت كلى / 2 · قاعة 9 · الدور 2')), kase(2, 'محكمة الأحمدي - تجاري جزئي / 4 · قاعة 12 · الدور 1', S('')), kase(3, 'الأحمدى', S('الأحمدى · ت جزئى / 9 · قاعة 8 · الدور 1', 'حجز للحكم')),
 kase(4, 'الأحمدى', S('الأحمدى · ت جزئى / 1 · قاعة 3 · الدور 10')), kase(5, 'الأحمدى', S('الأحمدى · ت جزئى / 2 · قاعة 3 · الدور 2')), kase(6, 'محكمة الأحمدي - تجاري جزئي / 5', S('')),
 kase(7, 'حولي · ت جزئى / 3', [sit('s', '2026-12-01', 'مناقشة', day, { venue: 'الخبراء', court: '' })]),
 // Held and written the same day: what came before it is the sitting before, not itself.
 kase(8, 'الرقعى', [sit('a', '2026-11-16', 'تأجيل للاعلان', day), sit('b', day, 'للاطلاع', '')])];
const work = [{ caseId: 'c8', kind: 'hearing', dueDate: day, dueTime: '09:30', status: 'open', location: 'الرقعى · ت كلى / 26 · الدور 12 · غرفة 51', notes: '', title: 'جلسة' }];
const rows = rollSittings(cases, work, day, day).map(s => ({ ...s, seat: sittingSeat(s), staff: s.c.code === '3' ? 'منى' : '' }));
const sorted = sortRoll(rows, 'place');
assert.deepEqual(sorted.map(s => s.c.code), ['3', '2', '5', '4', '6', '8', '1', '7'], 'Courts by name, floors up, offices up, what is not written after them, the experts last');
assert.equal(sorted.find(s => s.c.code === '8').last.date, '2026-11-16', 'A sitting is not its own previous one');
assert.deepEqual(rows.filter(s => venueMatches(s.venue, 'experts')).map(s => s.c.code), ['7'], 'The old name of the experts\' office is the same place');
assert.ok(bySeat(seatOf('الأحمدى · ت جزئى / 7 · الدور الأرضي'), seatOf('محكمة الأحمدي - تجاري جزئي / 2 · الدور 1')) < 0, 'The ground floor is under the first');

const html = sessionsRollHtml('رول الجلسات', 'من إلى', [['05/01/2027', sorted.map(sessionRow)]], '28/12/2026'), text = html.slice(html.indexOf('<tbody><tr style')).replace(/<[^>]+>/g, '|').replace(/\u00a0/g, ' ');
assert.ok(!html.includes('<خصم>') && html.includes('&lt;خصم&gt;'), 'Escaped'); assert.ok(html.includes('size:A4 landscape'));
assert.deepEqual([...html.matchAll(/<th>([^<]+)<\/th>/g)].map(m => m[1]), ['م', 'الكود', 'الموكل / الخصم', 'المحكمة / الدائرة', 'الدور', 'المكتب', 'الرقم الآلي / القضية', 'الدرجة', 'الجلسة السابقة', 'المطلوب', 'المستشار / الحاضر', 'قرار الجلسة', 'القادمة']);
// What the office reads on the paper is all there; what it marked to take out is not (30 December 2026).
for (const x of ['شركة 3', 'خصم&gt; 3', '(مدعي)', 'موضوع 3', 'الأحمدي', 'تجاري جزئي / 9', '263', '2026/3', 'أول درجة · تجاري', '01/12/2026', 'حجز للحكم', 'أ/ سالم', 'يحضر: منى', 'منطوق الحكم', 'الساعة 09:30', 'إدارة الخبراء']) assert.ok(text.includes(x), 'On the roll: ' + x);
assert.equal((text.match(/منطوق الحكم/g) || []).length, 1, 'Only where a judgment is given');
for (const x of ['حضور النطق بالحكم', 'تقديم المستندات المطلوبة', 'حضور أول جلسة', 'بيانات ناقصة', 'بانتظار']) assert.ok(!text.includes(x), 'Taken out of the roll: ' + x);
{const w = { ...work[0], caseId: 'c1', location: '', notes: 'من رول الجلسات · الغرض: لورود التقرير' }, on = { caseId: 'c6', kind: 'hearing', dueDate: '2027-01-09', dueTime: '', status: 'open', location: 'الأحمدى · استئناف جزئى / 3 · الدور 1 · قاعة 3', notes: 'الغرض: اول جلسه استئناف منا', title: '' };
 const print = (from, staff) => sessionsRollHtml('رول الجلسات', '', [['', rollSittings(cases, [w, on], from, from).map(s => sessionRow({ ...s, staff }))]], '').split('<tbody><tr').pop().replace(/<[^>]+>/g, '|').replace(/\u00a0/g, ' ');
 assert.ok(print(day, ' سالم').includes('|لورود التقرير|'), 'The court\'s own words stay, on a sitting of the log too'); assert.ok(!print(day, ' سالم').includes('يحضر'), 'The lawyer is not named twice');
 const appeal = print('2027-01-09', 'منى'); assert.ok(appeal.includes('|استئناف|') && !appeal.includes('أول درجة') && appeal.includes('اول جلسه استئناف منا') && appeal.includes('يحضر: منى'), 'Before an appeal circuit it says so');}
assert.ok(!/غرفة|قاعة/.test(text), 'It is called an office');
// One beige, deeper line by line; a long day goes down and up again, and two lines together never look alike.
assert.deepEqual(shades(3), [0, .5, 1]); assert.deepEqual([shades(0), shades(1)], [[], [0]]);
for (const n of [2, 14, 20, 40, 75, 200]) { const t = shades(n); assert.ok(t.every(x => x >= 0 && x <= 1) && t.every((x, i) => !i || (Math.abs(x - t[i - 1]) > .005 && (n < 12 || Math.abs(x - t[i - 1]) < .16))), n + ' lines'); }
assert.equal(new Set([...html.matchAll(/--row:(#\w+)/g)].map(m => m[1])).size, 8, 'A shade for each number');
const daily = hearingRollHtml(day, sorted.map(sessionRow).reverse(), '28/12/2026');
assert.ok(daily.includes('رول الجلسات 05/01/2027') && daily.indexOf('شركة 3<') < daily.indexOf('شركة 2<'), 'The day\'s roll of the calendar is in the same order');
// The office's head and the day stand in the tables' heads, which print on every page; the key to the columns is gone (owner,
// 28 December 2026: «every page must have head», «remove the second screenshot»).
{const {rollCardsHtml}=await import('../lib/print.ts');const one=sessionsRollHtml('رول الجلسات','يوم',[['28/12/2026',[]]],'28/12/2026'),cards=rollCardsHtml('رول الأحكام','يوم',[],'28/12/2026');
 for(const html of [one,cards]){const head=html.slice(html.indexOf('<table class="print-frame headed"><thead>'),html.indexOf('</thead>'));assert.ok(head.includes('<img class="seal"')&&head.includes('<h1>رول'),'The head repeats, its mark a picture');assert.equal(html.split('<h1>').length,2,'One head');assert.ok(!html.includes('التسلسل'))}}
console.log('Passed the compact sessions roll.');
