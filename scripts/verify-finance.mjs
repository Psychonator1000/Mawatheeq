import assert from 'node:assert/strict';
import { buildSchedule, addMonths, monthsLeft, indemnity, leaveBalance, annualUsed, fold, matchesAll, fileName, similar, levels, branch, periodOf, percent, fils, plain, kd, dueState, daysText, defaultEnd } from '../lib/finance.ts';

// Schedules: a yearly contract paid monthly makes twelve payments; what does not divide goes on the last.
const monthly = buildSchedule('2026-01-31', null, 'monthly', '1000');
assert.equal(monthly.length, 12);
assert.equal(monthly[1].dueDate, '2026-02-28', 'The end of a short month');
assert.equal(monthly.reduce((n, x) => n + fils(x.amount), 0), 1000000, 'The parts add up to the whole');
assert.equal(monthly[11].amount, '83.337');
assert.deepEqual(buildSchedule('2026-03-01', '2026-12-31', 'quarterly', '400').map(x => x.dueDate), ['2026-03-01', '2026-06-01', '2026-09-01', '2026-12-01']);
assert.deepEqual(buildSchedule('2026-03-01', null, 'once', '75.5'), [{ dueDate: '2026-03-01', amount: '75.500' }]);
assert.deepEqual(buildSchedule('2026-03-01', '2028-02-28', 'annual', '300').map(x => x.amount), ['150.000', '150.000']);
assert.equal(defaultEnd('2026-01-01'), '2026-12-31');
assert.equal(addMonths('2024-01-31', 1), '2024-02-29');
assert.deepEqual(monthsLeft('2026-01-15', '2026-04-27'), { months: 3, days: 12 });
assert.equal(dueState({ status: 'pending', dueDate: '2026-11-30' }, '2026-12-01'), 'late');
assert.equal(dueState({ status: 'sent', dueDate: '2026-12-20' }, '2026-12-01'), 'soon');
assert.equal(dueState({ status: 'paid', dueDate: '2026-01-01' }, '2026-12-01'), 'paid');
assert.equal(daysText(-5), 'متأخر 5 أيام'); assert.equal(daysText(12), 'بعد 12 يوماً'); assert.equal(daysText(0), 'اليوم');
assert.equal(kd(1234567), '1,234.567'); assert.equal(plain(-1500), '-1.500'); assert.equal(percent(1, 3), 33); assert.equal(percent(5, 0), 0);

// Kuwait Labour Law 6/2010: 15 days a year for five years, a month a year after, capped at 18 months; resignation tiers.
const salary = 520; // 20 KD a day
assert.equal(indemnity(salary, 4).due, 4 * 15 * 20);
assert.equal(indemnity(salary, 7).due, 5 * 15 * 20 + 2 * 520);
assert.equal(indemnity(salary, 40).due, 520 * 18, 'Never more than a year and a half');
assert.equal(indemnity(salary, 2, 'resign').due, 0);
assert.equal(indemnity(salary, 4, 'resign').due, 4 * 15 * 20 / 2);
assert.equal(Math.round(indemnity(salary, 6, 'resign').due), Math.round((5 * 15 * 20 + 520) * 2 / 3));
assert.equal(indemnity(salary, 12, 'resign').share, 1);
// Leave: 30 days a year accrue; approved annual leave uses them; sick leave does not.
const member = { startDate: '2025-01-01', leaves: [{ type: 'سنوية', from: '2025-07-01', to: '2025-07-10' }, { type: 'مرضية', from: '2025-08-01', to: '2025-08-03' }] };
const b = leaveBalance(member, { leaveDaysYear: '30', openingBalance: '2' }, '2025-12-31');
assert.equal(b.accrued, 30); assert.equal(b.used, 10); assert.equal(b.balance, 22);
assert.equal(annualUsed(member.leaves, '2025-07-05', '2025-12-31'), 6, 'Clipped to the period');

// Search: any order, any part, Arabic letters folded.
assert.equal(fold('الإقامـــة'), 'الاقامه');
assert.ok(matchesAll('اقامه احمد', 'تجديد إقامة', 'أحمد علي'));
assert.ok(!matchesAll('اقامه سعد', 'تجديد إقامة', 'أحمد علي'));
assert.equal(fileName(['سند صرف', 'شركة/الهدى', '', '2026-12-01'], 'pdf'), 'سند صرف - شركة الهدى - 2026-12-01.pdf');
// Repeats: same party, amount, within ten days; or the same reference.
const rows = [{ id: '1', p: 'شركة أ', a: '100', d: '2026-12-01', r: '' }, { id: '2', p: 'شركة أ', a: '100.000', d: '2026-12-08', r: '' }, { id: '3', p: 'شركة أ', a: '100', d: '2026-12-30', r: '' }, { id: '4', p: 'ب', a: '5', d: '2026-01-01', r: 'R-1' }];
const key = x => ({ party: x.p, amount: x.a, date: x.d, ref: x.r });
assert.deepEqual(similar(rows, rows[0], key).map(x => x.id), ['2']);
assert.deepEqual(similar(rows, { id: 'n', p: 'ج', a: '9', d: '2026-05-05', r: 'r-1' }, key).map(x => x.id), ['4']);
// Trees.
const nodes = [{ id: 'a', parentId: '' }, { id: 'b', parentId: 'a' }, { id: 'c', parentId: 'b' }, { id: 'd', parentId: '' }];
assert.deepEqual([...levels(nodes)].sort(), [['a', 1], ['b', 2], ['c', 3], ['d', 1]]);
assert.deepEqual([...branch(nodes, 'b')].sort(), ['b', 'c']);
// Periods: weeks start on Sunday.
assert.equal(periodOf('2026-12-03', 'week').from, '2026-11-29');
assert.equal(periodOf('2026-02-10', 'month').to, '2026-02-28');
console.log('finance ok');
