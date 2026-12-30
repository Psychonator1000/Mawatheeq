// «جلساتي اليوم» on a phone (lib/court-day.ts): the cards, their order by courthouse, floor and office, and what a result needs.
import assert from 'node:assert/strict';
import { courtCard, courtGroups, courtLine, courtTitle, decisionButtons, lateWords, nextDays, offDay, resultNeeds, shortDay } from '../lib/court-day.ts';
import { missionsFor } from '../lib/daily-report.ts';
import { EXPERTS, hearingsByCase, sittingVenue } from '../lib/case-desk.ts';

const today = '2026-12-30', next = '2027-01-13';
const base = { autoNumber: '', client: 'شركة تجريبية', clientGroup: '', opponent: 'خصم', role: '', type: 'حكم أول درجة', ruling: '', outcome: 'غير محدد', appealRecorded: '', appealConfirmation: '', date: '', notes: '', court: '', lawyer: 'محام أول', procedures: [] };
const kase = (code, o = {}) => ({ ...base, id: 'c' + code, code, ...o });
const sitting = (date, followup, o = {}) => ({ id: 'p' + date, date, kind: 'جلسة', venue: 'المحكمة', court: 'محكمة حولي - تجاري مدني كلي / 3', decision: 'تأجيل للإعلان', text: 'تأجيل للإعلان', followup, ...o });
const hearing = (n, code, location, o = {}) => ({ id: 'w' + n, revision: 1, caseId: 'c' + code, title: 'جلسة', kind: 'hearing', dueDate: today, dueTime: '', assigneeId: 'u1', priority: 'normal', status: 'open', location, notes: 'الغرض: للاطلاع', completionNote: '', ...o });
const records = [
  kase('1'), kase('2'), kase('3'), kase('4', { procedures: [sitting('2026-12-01', today)] }), kase('5'), kase('6'),
  kase('7', { procedures: [sitting('2026-12-01', today), sitting(today, next, { decision: 'تأجيل إداري', text: 'تأجيل إداري', nextTime: '' })] }),
  kase('8', { procedures: [sitting('2026-12-01', today, { decision: 'إحالة إلى إدارة الخبراء', text: 'إحالة إلى إدارة الخبراء' })] }),
];
const work = [
  hearing(1, '1', 'الأحمدى · ت جزئى / 7 · قاعة 8 · الدور 2'), hearing(2, '2', 'الأحمدى · ت م جزئى / 12 · قاعة 12 · الدور 1'), hearing(3, '3', 'إدارة الخبراء · خبراء الرقعى · قاعة 510 · الدور 3', { title: 'جلسة خبراء', dueTime: '13:30' }),
  hearing(5, '5', 'إدارة علاقات العمل · قاعة 3 · الدور 1'), hearing(6, '6', ''),
];
const members = [{ id: 'u1', username: 'one', displayName: 'محام أول', enabled: true }];
const missions = missionsFor({ records, work, members, date: today, today, person: members[0], viewerId: 'u1' }), booked = hearingsByCase(work);
const cards = missions.filter(m => m.kind === 'hearing').map(m => courtCard(m, m.c && booked.get(m.c.id))), card = code => cards.find(x => x.code === code);
assert.equal(cards.length, 8);

// Each card says where: the floor and the office; the circuit when neither is written.
assert.deepEqual([card('1').place, card('1').purpose, card('1').client, card('1').opponent], ['الدور 2 · مكتب 8', 'للاطلاع', 'شركة تجريبية', 'خصم']);
assert.deepEqual([card('3').place, card('3').time, card('3').venue], ['الدور 3 · مكتب 510', '1:30 م', EXPERTS]);
assert.match(card('4').place, /\/ 3$/, 'The circuit alone'); assert.ok(card('4').purpose, 'What it needs, read from the last decision');
assert.equal(card('7').result, 'تأجيل إداري · القادمة 13/1', 'Recorded, with the next day'); assert.equal(card('1').result, '');
// The last sitting sent the case to the experts: the one that follows is before them, not before the court.
assert.equal(card('8').venue, EXPERTS); assert.equal(sittingVenue(records[7].procedures[0], true), 'المحكمة', 'The sitting that sent it was the court\'s own');

// By courthouse in the order of the roll: the floors go up; an office that is no court is headed by its name; the unknown go last, and no courthouse comes twice.
const groups = courtGroups(cards), names = groups.map(g => g.courthouse);
assert.deepEqual(groups.find(g => g.courthouse === 'الأحمدي').cards.map(x => x.code), ['2', '1']);
assert.ok(names.includes('إدارة علاقات العمل') && names.includes('خبراء الرقعي'), names.join('، ')); assert.deepEqual(names.slice(-2), [EXPERTS, 'خبراء الرقعي'], 'The experts after the courts'); assert.equal(new Set(names).size, names.length);
assert.deepEqual(groups.find(g => g.courthouse === 'المكان غير مسجل').cards.map(x => x.code), ['6']);
assert.equal(groups.reduce((n, g) => n + g.cards.length, 0), cards.length, 'No sitting left out');

// A sitting of a case that is not theirs to open still names its parties.
const closed = missionsFor({ records: [], work: [{ ...work[0], caseRef: '1 · شركة تجريبية ضد خصم' }], members, date: today, today, person: members[0], viewerId: 'u1' }).filter(m => m.kind === 'hearing');
assert.equal(closed.length, 1); assert.deepEqual(((x) => [x.m.c, x.code, x.client, x.opponent, x.place])(courtCard(closed[0])), [undefined, '1', 'شركة تجريبية', 'خصم', 'الدور 2 · مكتب 8']);

// The words above the list.
assert.deepEqual([courtTitle(today, today), courtTitle('2026-12-31', today), courtTitle('2026-12-29', today), courtTitle(next, today)], ['جلساتي اليوم', 'جلساتي غداً', 'جلساتي أمس', 'جلساتي يوم 13/1']);
assert.equal(courtLine(today, cards, today), 'الأربعاء 30/12 · 8 جلسات، بقي 7'); assert.equal(courtLine(today, [card('7')], today), 'الأربعاء 30/12 · جلسة، سُجّلت نتائجها'); assert.equal(courtLine('2026-12-31', [card('1')], today), 'الخميس 31/12 · جلسة');
assert.deepEqual([lateWords(1), lateWords(2), lateWords(5), lateWords(12)], ['جلسة سابقة بلا نتيجة', 'جلستان سابقتان بلا نتيجة', '5 جلسات سابقة بلا نتيجة', '12 جلسة سابقة بلا نتيجة']);
assert.equal(shortDay(next), '13/1');

// The result: five decisions on buttons, every other one still there; the experts have their own.
const { first, more } = decisionButtons('المحكمة'); assert.equal(first.length, 5); assert.ok(more.some(d => d.label === 'شطب الدعوى') && ![...first, ...more].some(d => d.label === 'أخرى'));
assert.ok(decisionButtons(EXPERTS).first.some(d => d.label === 'حجزت للتقرير'));
assert.deepEqual(nextDays(today).map(d => d.date), [next, '2027-01-20', '2027-01-27'], 'The same weekday');
const needs = (decision, o = {}) => resultNeeds({ venue: 'المحكمة', decision, details: '', next: '', ...o }, today);
assert.equal(needs(''), 'اختر قرار الجلسة'); assert.equal(needs('تأجيل إداري'), 'اختر موعد الجلسة القادمة'); assert.equal(needs('حجز للحكم'), 'اختر موعد النطق بالحكم'); assert.equal(needs('أخرى', { next }), 'اكتب القرار');
assert.equal(needs('تأجيل إداري', { next }), ''); assert.equal(needs('شطب الدعوى'), ''); assert.equal(needs('صدور الحكم'), ''); assert.match(needs('تأجيل إداري', { next: today }), /بعد 30\/12\/2026/);
assert.match(offDay('2027-01-15'), /الجمعة عطلة/); assert.equal(offDay(next), '');
console.log('Passed the phone\'s court day: places, order, words, and what a result needs.');
