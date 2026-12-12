// «أداء الفريق» (owner, 12 December 2026): per person, the tasks due in the period and how they went. Synthetic data only.
import assert from 'node:assert/strict';
import { teamPerformance } from '../lib/team-performance.ts';
const t = (assigneeId, dueDate, status, completedAt = null, kind = 'task') => ({ kind, assigneeId, dueDate, status, completedAt });
const today = '2026-12-12';
const rows = teamPerformance([
  t('sara', '2026-12-02', 'done', '2026-12-02T20:30:00Z'),     // 23:30 in Kuwait, still the 2nd: on time
  t('sara', '2026-12-03', 'done', '2026-12-03T21:30:00Z'),     // 00:30 on the 4th in Kuwait: one day late
  t('sara', '2026-12-04', 'done', '2026-12-07T08:00:00Z'),     // three days late
  t('sara', '2026-12-05', 'not_done'),
  t('sara', '2026-12-08', 'in_progress'),                      // late, still open
  t('sara', '2026-12-20', 'open'),                             // ahead (and outside the period's end below? no: inside)
  t('sara', '2026-12-09', 'cancelled'),                        // not counted
  t('sara', '2026-12-09', 'open', null, 'hearing'),            // sittings are not counted
  t('omar', '2026-12-10', 'done', '2026-12-09T06:00:00Z'),
  t('omar', '2026-11-30', 'done', '2026-11-30T06:00:00Z'),     // before the period
  t('', '2026-12-10', 'open'),                                 // nobody's
], '2026-12-01', '2026-12-31', today);
assert.deepEqual(rows.map(r => r.assigneeId), ['sara', 'omar'], 'Busiest first');
const sara = rows[0];
assert.deepEqual([sara.tasks, sara.onTime, sara.late, sara.notDone, sara.overdue, sara.ahead], [6, 1, 2, 1, 1, 1], JSON.stringify(sara));
assert.equal(sara.avgDelay, 2, 'One day and three days late: two on average');
assert.equal(sara.rate, 20, 'One of five already due was on time');
assert.deepEqual([rows[1].tasks, rows[1].onTime, rows[1].rate, rows[1].avgDelay], [1, 1, 100, null]);
assert.equal(teamPerformance([t('x', '2026-12-20', 'open')], '2026-12-01', '2026-12-31', today)[0].rate, null, 'Nothing due yet: no share');
console.log('Passed team performance: on time, late (by the office\'s day), not done, overdue, ahead, average delay and the share kept on time.');
