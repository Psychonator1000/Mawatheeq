// The database's case_state() must agree with caseState() in lib/domain.ts on every field, for every kind of case:
// thousands of generated cases mixing every value the rules look at, odd and broken ones included, on several days and
// with the default and changed rules.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { addDays, caseState, DEFAULT_RULES, loggedJudgment, marksForJudgment, marksSetAside } from '../lib/domain.ts';

const db = new PGlite();
await db.exec('create schema mawatheeq_private; create role anon; create role authenticated;');
await db.exec(fs.readFileSync('supabase/migrations/20261119000000_case_state.sql', 'utf8'));
await db.exec('create table public.mawatheeq_cases(id text, payload jsonb); create table mawatheeq_private.case_list(id text, state jsonb, state_day date, state_rules jsonb);');
await db.exec(fs.readFileSync('supabase/migrations/20270302000000_old_appeal_note.sql', 'utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20270303000000_logged_judgment.sql', 'utf8'));
// An old note about the first appeal says nothing about the appeal court's own judgment: its deadline shows.
const old = { id: 'x', type: 'حكم استئناف', date: '2026-11-17', outcome: 'غير صالحنا', legacyNotes: 'تم الاستئناف من الخصم' };
assert.equal(caseState(old, DEFAULT_RULES, '2026-12-27').appeal, 'غير مؤكد');
assert.equal(caseState({ ...old, type: 'حكم أول درجة' }, DEFAULT_RULES, '2026-12-27').appeal, 'تم', 'On the first judgment itself it does');
{ const s = caseState({ ...old, stages: [{ level: 'ابتدائي' }] }, DEFAULT_RULES, '2026-12-27'); assert.deepEqual([s.appeal, s.status, s.remaining, s.alert], ['غير مؤكد', 'بانتظار تأكيد الطعن', 20, 'ضمن المهلة']); }
assert.equal(caseState({ ...old, stages: [{ level: 'ابتدائي' }], appealRecorded: 'تم الطعن' }, DEFAULT_RULES, '2026-12-27').appeal, 'تم', 'One recorded on the judgment itself still counts');
// «تم الاستئناف» on an appeal court's own judgment is the first judgment's appeal, also in a case never moved in the app.
for (const w of ['تم الاستئناف', 'تم الاستنئاف']) assert.deepEqual([caseState({ ...old, legacyNotes: '', appealRecorded: w }, DEFAULT_RULES, '2026-12-27').remaining, caseState({ ...old, legacyNotes: '', appealRecorded: w }, DEFAULT_RULES, '2026-12-27').alert], [20, 'ضمن المهلة'], w);
assert.equal(caseState({ ...old, type: 'حكم أول درجة', legacyNotes: '', appealRecorded: 'تم الاستئناف' }, DEFAULT_RULES, '2026-12-27').appeal, 'تم');
// A judgment that stands only in the log: its time is counted, whatever was marked on the judgment before it.
{ const day = '2026-12-27', J = (date, text, more) => ({ id: 'p' + date, date, kind: 'حكم / إجراء', text, ...more }), base = { id: 'x', type: 'حكم أول درجة', date: '', outcome: 'غير محدد' };
  const state = c => { const s = caseState(c, DEFAULT_RULES, day); return [s.logged, s.due, s.remaining, s.alert, s.status, s.appeal]; };
  assert.deepEqual(state({ ...base, procedures: [J('2026-11-29', 'حكم ابتدائي: رفض الدعوى')] }), ['2026-11-29', '2026-12-29', 2, 'خلال خمسة أيام', 'بيانات ناقصة', 'غير مؤكد']);
  assert.deepEqual(state({ ...base, date: '2026-05-01', outcome: 'غير صالحنا', appealRecorded: 'تم الاستئناف', procedures: [J('2026-11-16', 'حكم استئناف: رفض وتأييد')] }), ['2026-11-16', '2027-01-15', 19, 'ضمن المهلة', 'بيانات ناقصة', 'غير مؤكد'], 'Marked appealed: the first judgment, not the appeal court’s');
  assert.deepEqual(state({ ...base, date: '2026-05-01', executionNote: 'غير متداول', procedures: [J('2026-12-01', 'حكم استئناف: رفض')] }).slice(0, 4), ['2026-12-01', '2027-01-30', 34, 'ضمن المهلة'], 'Closed before the newer judgment');
  assert.equal(state({ ...base, procedures: [J('2026-12-20', 'صدور الحكم — للحكم', { kind: 'جلسة', decision: 'صدور الحكم' })] })[1], '2027-01-19', 'A sitting that ended with the judgment');
  assert.deepEqual(state({ ...base, appealConfirmation: 'تم', procedures: [J('2026-12-20', 'حكم ابتدائي: رفض')] }).slice(3), ['تم اتخاذ الإجراء', 'متداول', 'تم'], 'Marked with no judgment entered: said of the one in the log');
  const none = (c, why) => assert.equal(loggedJudgment({ ...base, ...c }, day), null, why);
  none({ procedures: [J('2026-12-20', 'حكم ابتدائي: تصوير الحكم'), J('2026-12-20', 'استلام الصيغة التنفيذية')] }, 'Work on a judgment is not a judgment');
  none({ date: '2026-12-01', procedures: [J('2026-12-01', 'حكم ابتدائي: رفض')] }, 'Entered on the case');
  none({ date: '2026-12-01', procedures: [J('2026-12-08', 'حكم ابتدائي: رفض')] }, 'The same judgment, a week apart');
  none({ type: 'حكم استئناف', date: '2026-08-10', procedures: [J('2026-12-08', 'حكم ابتدائي: رفض')] }, 'Of a lower degree than the case has reached');
  none({ procedures: [J('2026-12-28', 'حكم ابتدائي: رفض'), J('2025-12-08', 'حكم ابتدائي: رفض'), J('2026-12-08', 'تأجيل', { kind: 'جلسة' }), J('', 'حكم ابتدائي: رفض')] }, 'Ahead, long past, or no judgment');
  assert.equal(loggedJudgment({ ...base, procedures: [J('2026-11-02', 'حكم ابتدائي: رفض'), J('2026-12-08', 'حكم استئناف: رفض'), J('2026-10-08', 'حكم ابتدائي: رفض')] }, day).type, 'حكم استئناف', 'The newest'); }
// Another judgment entered over the old one does not take its marks; the saved one put back has them again.
{ const saved = { id: 'x', type: 'حكم أول درجة', date: '2026-05-01', appealRecorded: 'تم الطعن', appealConfirmation: 'تم', noActionConfirmation: 'نعم' };
  const marks = c => [c.appealRecorded, c.appealConfirmation, c.noActionConfirmation], change = patch => marksForJudgment(saved, { ...saved, ...patch });
  assert.deepEqual(marks(change({ date: '2026-12-01' })), ['', '', '']); assert.deepEqual(marks(change({ type: 'حكم استئناف' })), ['', '', '']);
  assert.deepEqual(marks(change({ date: '2026-05-10' })), marks(saved), 'A corrected date'); assert.deepEqual(marks(change({ date: '' })), marks(saved));
  assert.deepEqual(marks(change({ date: '2026-12-01', appealRecorded: 'لا يوجد' })), ['لا يوجد', '', ''], 'Entered since');
  assert.deepEqual(marks(marksForJudgment(saved, { ...change({ date: '2026-12-01' }), date: '2026-05-01' })), marks(saved), 'Put back');
  assert.ok(marksSetAside(saved, change({ date: '2026-12-01' })) && !marksSetAside(saved, saved));
  assert.deepEqual(marks(marksForJudgment({ ...saved, date: '' }, { ...saved, date: '2026-12-01' })), marks(saved), 'The first date entered keeps what was marked'); }

let seed = 20261109;
const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = a => a[Math.floor(rand() * a.length)];
const DATES = ['', '2026-11-09', '2026-11-04', '2026-10-10', '2026-10-09', '2026-09-10', '2026-08-01', '2025-12-31', '2024-02-29', '2025-02-29', '2026-02-30', '2026-13-01', '2026-1-5', '09/11/2026', 'غير معروف', '2026-11-14', '2026-11-15', '2026-12-31', '2027-01-01', '1999-01-01', '2026-10-08', '2026-10-12'];
// Besides made-up values, the words the office's own cases use (the labels only, no case details).
const TYPES = ['يحتاج مراجعة', 'حكم أول درجة', 'حكم ابتدائي', 'حكم استئناف', 'حكم تمييز', 'إشكال', '', 'أمر أداء', 'حكم', undefined];
const OUTCOMES = ['لصالحنا -', 'لصالحنا', 'لصالحنا جزئياً', 'غير صالحنا', 'غير صالح', 'غير صالحنا (رفض)', 'غير محدد', '', 'صالحنا', 'لصالح الخصم', undefined];
const ROLES = ['متهمين', 'متهم وشاكي', 'متهم / معارض', 'متهمه ثانيه', 'متهم5ومدعى مدني', 'مدعيه', 'مستانف ض', 'شاكى', 'مدعي', 'متهم', 'متهمة', 'مُتّهم', 'جاني', 'جانية', ' متهم ', 'متّهمه', 'مدعى عليه', '', 'المتهم', 'جانـي', '\u00a0متهم', 'متهم\t', 'مـتـهـم', '\u2003متهم\u3000', '\ufeffجانية', 'متهم\n', undefined];
const RECORDED = ['تم ', 'مؤجل', 'تم الطعن', 'لم ينجز', 'إعادة الى اول درجة', 'تم الاستنئاف', 'غير منجز', '', 'تم', 'تم الاستئناف', 'تم التمييز', 'لا يوجد', 'منتهي', 'غير مؤكد', 'تمت', undefined];
const CONFIRM = ['', '', '', 'تم', 'لا يوجد', 'غير مؤكد', 'شيء آخر'];
const NOTES = ['مراجعة المستشار', 'لم يتم عمل اجراءات التنفيذ', 'لم يتم فتح ملف التنفيذ', '', 'غير متداول', 'تم عمل اجراءات التنفيذ', 'تم فتح ملف التنفيذ', 'متداول', undefined];
const LEGACY = ['', 'تم الاستئناف بتاريخ', 'لا شيء', undefined];
const EXEC_LEGACY = ['', 'يوجد استئناف', 'لا يوجد استئناف', undefined];
const NOACTION = ['', 'نعم', 'لا', undefined];
const DAYS = ['2026-11-09', '2026-10-09', '2026-12-31', '2024-02-29'];
const KINDS = ['حكم / إجراء', 'حكم / إجراء', 'حكم / إجراء وارد في PDF', 'جلسة', 'قيد الدعوى', '', undefined];
const TEXTS = ['حكم ابتدائي: رفض الدعوى', 'حكم ابتدائى: الزام', ' حكم استئناف: رفض وتأييد', 'حكم استئناف:', 'حكم تمييز: رفض الطعن', 'حكم معارضة: قبول', 'حكم ابتدائي: تصوير الحكم', 'حكم استئناف :\nاستلام الصيغه', 'تصوير الحكم', 'حكم بالطلبات', 'للحكم', '', undefined];
const cases = [];
for (let i = 0; i < 30000; i++) {
  const c = { id: 'c' + i, date: pick(DATES), type: pick(TYPES), outcome: pick(OUTCOMES), role: pick(ROLES), appealRecorded: pick(RECORDED), appealConfirmation: pick(CONFIRM),
    executionNote: pick(NOTES), legacyNotes: pick(LEGACY), executionLegacy: pick(EXEC_LEGACY), noActionConfirmation: pick(NOACTION) };
  const st = rand(); if (st < 0.15) c.stages = [{ level: 'appeal' }]; else if (st < 0.2) c.stages = [];
  if (rand() < 0.5) c.procedures = Array.from({ length: 1 + Math.floor(rand() * 4) }, (_, n) => ({ id: 'p' + n, date: rand() < 0.6 ? addDays(pick(DAYS), -Math.floor(rand() * 170)) : pick(DATES), kind: pick(KINDS), text: pick(TEXTS), ...(rand() < 0.3 ? { decision: pick(['صدور الحكم', 'تأجيل للإعلان', '']) } : {}) }));
  else if (rand() < 0.05) c.procedures = null;
  for (const k of Object.keys(c)) if (c[k] === undefined) delete c[k];
  cases.push(c);
}
const RULES = [DEFAULT_RULES, { first: 7, appeal: 0, objection: 3, execution: 10, warning: 2 }];
let checked = 0;
for (const rules of RULES) for (const today of DAYS) {
  const { rows } = await db.query('select mawatheeq_private.case_state(x,$2::jsonb,$3::date) s from jsonb_array_elements($1::jsonb) with ordinality t(x,i) order by i', [JSON.stringify(cases), JSON.stringify(rules), today]);
  cases.forEach((c, i) => {
    const want = { ...caseState(c, rules, today) }, got = rows[i].s;
    try { assert.deepEqual(got, want); } catch (e) { console.error('Case', JSON.stringify(c), 'rules', JSON.stringify(rules), 'today', today); throw e; }
    checked++;
  });
}
assert.ok(cases.filter(c => caseState(c, DEFAULT_RULES, DAYS[0]).logged).length > 1000, 'Many with a judgment only in the log');
await db.close();
console.log(`Passed case state: the database agrees with the page on all ${checked} case-days (${cases.length} cases × ${DAYS.length} days × ${RULES.length} rule sets).`);
