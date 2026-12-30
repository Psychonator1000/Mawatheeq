import assert from 'node:assert/strict';
import { emptyCase } from '../lib/domain.ts';
import { EMPTY_CASE_FILTERS, matchesCaseFilters, monthlyCaseCounts, caseMonthHash, monthFromHash, monthLabel, caseFiltersHash, caseLinkFilters, caseMonthFilters, needsAutoNumber, sortCases, DEFAULT_CASE_SORT, nextCaseCode, caseDuplicates, codeFirst } from '../lib/case-browse.ts';
import { suggestions, weekdayOf, CLIENT_ROLES } from '../lib/choices.ts';
import { fils, kwd, kwdPlain, position, dueStatements, FILE_STATUSES, mapCollectionSheet, ALL_FILE_STATUSES, civilIdValid, debtorKey, roundRobin } from '../lib/collections.ts';
import { custodyOf, isOverdue, nextNumber, code39, code39Ready, code39Svg, daysBetween, MOVEMENTS } from '../lib/archive.ts';
import { clampPage, pageNumbers, parsePage } from '../lib/pagination.ts';
import { suggestUsername, generatePassword, PASSWORD_SETS } from '../lib/staff-accounts.ts';
import { workflowOf, isFiled, lastSitting, nextSitting, dueForPosting, postingErrors, sittingsBetween, judgmentsBetween, stayOf, renewalDeadline, withoutContract, isWeekend, requiredAction, rollSittings, placeParts, venueMatches, hearingVenue, EXPERTS } from '../lib/case-desk.ts';

const fixture = (id, fields) => ({ ...emptyCase(), id, ...fields });
const records = [
  fixture('current', { code: '1050', autoNumber: '009900', date: '2026-09-05', client: 'أحمد', clientGroup: 'شركة الأمان', opponent: 'مُحَمَّد' }),
  fixture('previous-year', { code: '1050', date: '2025-09-05', client: 'أحمد', opponent: 'محمد' }),
  fixture('different-opponent', { code: '1051', date: '2026-09-18', client: 'شركة الأمان', opponent: 'خالد' }),
  fixture('december', { code: '2000', date: '2026-12-01', client: 'Example Company', opponent: 'شخص تجريبي' }),
  fixture('no-date', { code: '0001', autoNumber: '1050' }),
  fixture('archived', { date: '2026-09-05', archived: true }),
];
const find = filters => records.filter(c => !c.archived && matchesCaseFilters(c, { ...EMPTY_CASE_FILTERS, ...filters })).map(c => c.id);
assert.deepEqual(find({ year: '2026', month: '09' }), ['current', 'different-opponent']);
assert.deepEqual(find({ year: '2025', month: '09' }), ['previous-year']);
assert.deepEqual(find({ year: '2026', month: '09', code: '١٠٥٠', client: 'الامان', opponent: 'محمد' }), ['current']);
assert.deepEqual(find({ code: '۱۰۵۰' }), ['current', 'previous-year']);
assert.deepEqual(find({ code: '105' }), ['current', 'previous-year', 'different-opponent']);
assert.deepEqual(find({ search: '٠٠٩٩٠٠' }), ['current']);
{ // A civil ID finds the case of its client or opponent, whole or from six figures on; a short code never matches inside one.
  const withId = [fixture('opp-id', { code: '1', opponentCivilId: '123456789012' }), fixture('client-id', { code: '2', clientCivilId: '223344556677' }), fixture('no-id', { code: '3' })];
  const byId = search => withId.filter(c => matchesCaseFilters(c, { ...EMPTY_CASE_FILTERS, search })).map(c => c.id);
  assert.deepEqual(byId('123456789012'), ['opp-id']);
  assert.deepEqual(byId('١٢٣٤٥٦٧٨٩٠١٢'), ['opp-id']);
  assert.deepEqual(byId('1234 5678-9012'), ['opp-id']);
  assert.deepEqual(byId('789012'), ['opp-id']);
  assert.deepEqual(byId('223344556677'), ['client-id']);
  assert.deepEqual(byId('5678'), []);
  assert.deepEqual(byId('999999999999'), []);
}
assert.deepEqual(find({ code: '009900' }), []); // The dedicated code filter must not search the automatic number.
assert.deepEqual(find({ client: 'EXAMPLE' }), ['december']);
assert.deepEqual(find({ client: 'محمد' }), []); // Opponents must not match the client field.
assert.deepEqual(find({ opponent: 'أحمد' }), []);
assert.deepEqual(find({ year: '2026', month: '01' }), []);
assert.equal(find({}).length, 5);
assert.deepEqual(find({ year: '2026' }), ['current', 'different-opponent', 'december']);
assert.deepEqual(find({ year: '2025' }), ['previous-year']);
assert.deepEqual(find({ month: '09' }), ['current', 'previous-year', 'different-opponent']);
assert.deepEqual(find({ month: '12' }), ['december']);
assert.deepEqual(find({ year: '2025', month: '12' }), []);
assert.deepEqual(find({ year: '2026', month: '09', numberStatus: 'missing' }), ['different-opponent']);
assert.deepEqual(caseMonthFilters('2026-09'), { year: '2026', month: '09' });
for (const filters of [{ year: '2026' }, { month: '09' }, { year: '2026', month: '09' }, { year: '2026', month: '09', numberStatus: 'missing' }]) {
  assert.deepEqual(find(caseLinkFilters(caseFiltersHash(filters))), find(filters), 'Date filters must survive refresh, separately or together');
}
assert.equal(caseFiltersHash({ year: '2026' }), '#cases?year=2026');
assert.equal(caseFiltersHash({ month: '09' }), '#cases?month=09');
assert.equal(caseFiltersHash({ year: '2026', month: '09' }), '#cases?year=2026&month=09');
assert.deepEqual(caseLinkFilters('#cases?month=2026-09'), { year: '2026', month: '09', numberStatus: '', category: '', clientEntityId: '' });
assert.deepEqual(find(caseLinkFilters('#cases?month=2026-09')), ['current', 'different-opponent']);
assert.deepEqual(find(caseLinkFilters('#cases?month=2026-09&autoNumber=missing')), ['different-opponent']);
assert.deepEqual(caseLinkFilters('#cases?year=invalid&month=13'), { year: '', month: '', numberStatus: '', category: '', clientEntityId: '' });
assert.deepEqual(caseLinkFilters('#overview?year=2026&month=09'), { year: '', month: '', numberStatus: '', category: '', clientEntityId: '' });


for (const year of ['2025', '2026']) {
  const months = monthlyCaseCounts(records, year);
  assert.equal(months.length, 12);
  for (const month of months) {
    const linkedMonth = monthFromHash(caseMonthHash(month.key));
    assert.equal(linkedMonth, month.key);
    assert.equal(find(caseMonthFilters(linkedMonth)).length, month.active, 'Every month\'s active count must match its linked case list');
    assert.ok(month.count >= month.active, 'A month counts at least the cases whose latest judgment it holds');
  }
}
assert.equal(monthLabel('2026-09'), 'سبتمبر 2026');
assert.equal(monthFromHash('#cases?month=2026-13'), '');
assert.equal(monthFromHash('#overview?month=2026-09'), '');
assert.equal(monthFromHash('#cases'), '');
assert.equal(caseMonthHash('invalid'), '#cases');

// A statistics drill-down must agree with the card count, survive refresh,
// combine with month filters, and disappear when filters are cleared.
const missingLink = caseFiltersHash({ numberStatus: 'missing' });
assert.equal(missingLink, '#cases?autoNumber=missing');
assert.deepEqual(find(caseLinkFilters(missingLink)), ['previous-year', 'different-opponent', 'december']);
assert.equal(find(caseLinkFilters(missingLink)).length, records.filter(c => !c.archived && needsAutoNumber(c)).length);
const combinedLink = caseFiltersHash({ year: '2026', month: '09', numberStatus: 'missing' });
assert.deepEqual(find(caseLinkFilters(combinedLink)), ['different-opponent']);
assert.equal(caseFiltersHash(EMPTY_CASE_FILTERS), '#cases');
assert.equal(find(caseLinkFilters('#cases')).length, 5);
assert.equal(caseLinkFilters('#insurance?autoNumber=missing').numberStatus, '');
assert.equal(caseLinkFilters('#cases?autoNumber=anything').numberStatus, '');
assert.equal(needsAutoNumber(fixture('whitespace', { autoNumber: '  ' })), true);
assert.equal(needsAutoNumber(fixture('leading-zero', { autoNumber: '000123' })), false);
assert.equal(needsAutoNumber(fixture('zero', { autoNumber: '0' })), false);

assert.deepEqual(pageNumbers(1, 1), [1]);
assert.deepEqual(pageNumbers(1, 40), [1, 2, 3, 4, 5, 'gap', 40]);
assert.deepEqual(pageNumbers(20, 40), [1, 'gap', 18, 19, 20, 21, 22, 'gap', 40]);
assert.deepEqual(pageNumbers(40, 40), [1, 'gap', 36, 37, 38, 39, 40]);
assert.equal(parsePage(' ٢٧ ', 40), 27);
assert.equal(parsePage('۳۹', 40), 39);
for (const invalid of ['', '0', '41', '-2', '2.5', '1e1', 'abc', '٤١']) assert.equal(parsePage(invalid, 40), null);
assert.equal(clampPage(40, 2), 2); // A filter or a refresh shrinks the list.
assert.equal(clampPage(1, 0), 1); // Empty results keep a valid first page.
const many = Array.from({ length: 800 }, (_, n) => n + 1);
assert.deepEqual(many.slice((parsePage('٢٧', 40) - 1) * 20, parsePage('٢٧', 40) * 20), Array.from({ length: 20 }, (_, n) => 521 + n));
console.log('Passed: independent year/month filters, legacy date links, combined Arabic filters, chart-to-list counts, missing-number links, numbered pages and Arabic jumps.');

// A representative does not determine entity identity; matching IDs do.
// Cases are replaced, never edited in place (the app relies on this to remember each case's search text).
records[0]={...records[0],clientEntityId:'entity-a',clientEntityName:'شركة جديدة',clientContactName:'موظف اختبار'}; records[1]={...records[1],clientEntityId:'entity-b'};
assert.deepEqual(find({clientEntityId:'entity-a'}),['current']);
assert.deepEqual(find({clientEntityId:'entity-b'}),['previous-year']);
assert.deepEqual(find({client:'جديدة'}),['current']);
assert.deepEqual(find({search:'موظف اختبار'}),['current']);
assert.equal(caseLinkFilters('#execution').category,'execution');
assert.equal(caseLinkFilters('#insurance').category,'insurance');
assert.equal(caseLinkFilters('#cases?category=invalid').category,'');
const entityLink=caseLinkFilters(caseFiltersHash({category:'telecom',clientEntityId:'entity-a',month:'09'}));
assert.equal(entityLink.category,'telecom'); assert.equal(entityLink.clientEntityId,'entity-a'); assert.equal(entityLink.month,'09');

// Column sorting: empty values last in both directions, numbers numerically, ties newest first.
{const mk=(id,extra)=>({...emptyCase(),id,...extra});
 const rows=[mk('a',{autoNumber:'900',code:'12',client:'بنك',lawyer:'سالم',date:'2026-01-01'}),mk('b',{autoNumber:'1000',code:'9',client:'أمانة',lawyer:'',date:'2026-03-01'}),mk('c',{autoNumber:'',client:'',lawyer:'أحمد',date:'2026-02-01'})];
 const ids=(sort,rem)=>sortCases(rows,sort,rem).map(c=>c.id).join('');
 assert.equal(ids(DEFAULT_CASE_SORT),'bca','Default: newest judgment first');
 assert.equal(ids({key:'number',dir:1}),'abc','Auto numbers sort numerically; empty last');
 assert.equal(ids({key:'number',dir:-1}),'bac','Empty stays last when descending');
 assert.equal(ids({key:'code',dir:1}),'bac','Codes sort numerically; a case without a code goes last');
 assert.equal(ids({key:'lawyer',dir:1}),'cab');
 const rem={a:-40,b:3,c:null};assert.equal(ids({key:'remaining',dir:1},c=>rem[c.id]),'abc','Unknown remaining days go last');
 assert.equal(rows.map(c=>c.id).join(''),'abc','The input list is not reordered');}

// Typing suggestions and fixed choices.
assert.deepEqual(suggestions([{v:' بنك  الكويت '},{v:'شركة'},{v:'بنك الكويت'},{v:''}],r=>r.v,['شركة']),['شركة','بنك الكويت'],'Base list first, then used values by frequency, spaces squashed, no blanks or duplicates');
assert.equal(weekdayOf('2026-10-13'),'الثلاثاء','Weekday from a date-only value without timezone shifts');assert.equal(weekdayOf(''),'');
assert.ok(CLIENT_ROLES.includes('مدعي')&&CLIENT_ROLES.includes('مدعى عليه'));
console.log('Passed choices: suggestions and weekdays.');

// Collections money in exact fils and the file's financial position.
assert.equal(fils('153.75'),153750);assert.equal(fils('0.001'),1);assert.equal(fils('1.2345'),0,'More than three decimals is rejected');assert.equal(kwd(153750),'153.750');assert.equal(kwd(-5),'-0.005');assert.equal(kwd(68483044),'68,483.044');assert.equal(kwd(-1234567890),'-1,234,567.890');assert.equal(kwdPlain(68483044),'68483.044');
{const pos=position({amount:'150',orderFee:'3.75'},[{type:'payment',amount:'50.5',status:'posted'},{type:'external',amount:'10',status:'posted'},{type:'expense',amount:'2.25',status:'posted'},{type:'payment',amount:'99',status:'void'}]);
 assert.deepEqual(pos,{claim:150000,fee:3750,total:153750,paid:60500,external:10000,expenses:2250,remaining:93250,net:58250},'Cancelled payments do not count');}
assert.deepEqual(dueStatements([{payload:{status:'notDone',reviewDate:'2026-10-13'}},{payload:{status:'done',reviewDate:'2026-10-01'}},{payload:{status:'postponed',reviewDate:'2026-10-20'}},{payload:{status:'postponed',reviewDate:'2026-10-01'},archived:true}],'2026-10-13').length,1);
assert.ok(FILE_STATUSES.includes('تحصيل ودي'));

// Archive custody: the latest posted movement decides; cancelled ones are skipped; locations carry forward.
{
  const file = { id: 'f1', payload: { locationId: 'L1', intakeDate: '2026-10-01', number: 'ARC-00007' } };
  const mv = (id, at, p) => ({ id, subjectId: 'f1', createdAt: at, revision: 1, payload: { holder: '', holderId: '', purpose: '', dueDate: '', locationId: '', notes: '', status: 'posted', voidReason: '', ...p } });
  assert.deepEqual([custodyOf(file, []).state, custodyOf(file, []).locationId], ['in', 'L1']);
  const log = [mv('a', '2026-10-02T08:00:00Z', { type: 'checkout', date: '2026-10-02', holder: 'محامٍ', dueDate: '2026-10-04', fromState: 'in', toState: 'staff' }),
    mv('b', '2026-10-03T08:00:00Z', { type: 'return', date: '2026-10-03', locationId: 'L2', fromState: 'staff', toState: 'in' }),
    mv('c', '2026-10-05T08:00:00Z', { type: 'court', date: '2026-10-05', holder: 'إدارة الخبراء', dueDate: '2026-10-06', fromState: 'in', toState: 'court', status: 'void' }),
    mv('d', '2026-10-06T08:00:00Z', { type: 'audit', date: '2026-10-06', locationId: 'L2', fromState: 'in', toState: 'in' })];
  const c = custodyOf(file, [...log].reverse());
  // Same second, one time without a fraction: ordering must follow the time, not text collation.
  const sameSecond = [mv('x2', '2026-10-13T06:29:11.5+00:00', { type: 'return', date: '2026-10-13', fromState: 'staff', toState: 'in' }), mv('x1', '2026-10-13T06:29:11+00:00', { type: 'checkout', date: '2026-10-13', holder: 'محامٍ', fromState: 'in', toState: 'staff' })];
  assert.equal(custodyOf(file, sameSecond).state, 'in', 'A return in the same second as its hand-out is the latest');
  assert.equal(c.state, 'in'); assert.equal(c.locationId, 'L2'); assert.equal(c.lastAudit, '2026-10-06'); assert.equal(c.holder, ''); assert.equal(c.last.id, 'd', 'Order follows the server record time, not the list order');
  const out = custodyOf(file, log.slice(0, 1));
  assert.equal(out.state, 'staff'); assert.equal(out.holder, 'محامٍ'); assert.equal(isOverdue(out, '2026-10-05'), true); assert.equal(isOverdue(out, '2026-10-04'), false);
  assert.equal(daysBetween('2026-10-04', '2026-10-05'), 1); assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2, 'No timezone drift'); assert.equal(daysBetween('', '2026-10-05'), 0);
  assert.deepEqual(MOVEMENTS.return.from, ['staff', 'court', 'client']); assert.deepEqual(MOVEMENTS.checkout.from, ['in']);
  assert.equal(nextNumber([file, { payload: { number: 'arc-00012' } }, { payload: { number: 'X-99' } }]), 'ARC-00013'); assert.equal(nextNumber([]), 'ARC-00001');
  // Code 39 «A» is 100001001: wide bar, then narrow elements, framed by «*» start/stop and narrow gaps.
  assert.deepEqual(code39('A').slice(10, 19), [3, 1, 1, 1, 1, 3, 1, 1, 3]); assert.equal(code39('ARC-1').length, 7 * 10 - 1);
  assert.equal(code39Ready('ARC-00001'), true); assert.equal(code39Ready('ملف'), false); assert.equal(code39Ready('A*B'), false);
  assert.throws(() => code39('ب')); assert.match(code39Svg('ARC-1'), /^<svg[^>]+viewBox="0 0 [\d.]+ 34"/);
}

{
  // Excel mapping, on synthetic rows: customer number, statuses kept, empty markers dropped, court number only when numeric.
  const header = ['إسم الموكل', 'رقم الملف', 'إسم الخصم', 'حالة الملف', 'سبب المديونية', 'قيمة المطالبة', 'رقم العقد', 'الرقم الآلى - ملف', 'ترقيم 1', 'ترقيم 4', 'تاريخ الورود', 'رقم الهوية - الخصم', 'عنوان المنزل - الخصم', 'ملاحظات 1', 'ملاحظات 2', 'الجنسية - الخصم', 'الوظيفة - الخصم', 'المنطقة', 'القطعة', 'إجمالى المدفوعات', 'إجمالى المصروفات'];
  const files = mapCollectionSheet(header, [
    ['شركة تجريبية', 1001, 'SYNTHETIC PERSON', 'سوفت', '50000001', 177.8, 'C-1', 'هولد', 'بدون', '0', '2026-10-03', '200000000001', 'منطقة تجريبية', 'فارغ', 'null', 'TESTLAND', 'خارج البلاد', '', '', 68.9, 0],
    ['شركة تجريبية', 1002, 'SECOND PERSON', 'حالة أخرى', '50000002', '1,004.61', 'C-2', '261234560', 'SA', '60000000', '', '', '', 'م', '', '', '', 'الأولى', '3', 0, 12],
    ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
  ], v => String(v));
  assert.equal(files.length, 2, 'Rows without a file number are skipped');
  const [a, b] = files;
  assert.equal(a.payload.code, '1001'); assert.equal(a.payload.customerId, '50000001', 'سبب المديونية is the customer number at the client');
  assert.equal(a.payload.fileStatus, 'تحصيل ودي', 'سوفت is read as تحصيل ودي'); assert.ok(ALL_FILE_STATUSES.includes('تحت الرفع') && !ALL_FILE_STATUSES.includes('سوفت') && !ALL_FILE_STATUSES.includes('سكت'));
  assert.equal(a.payload.amount, '177.8'); assert.equal(a.paid, '68.9'); assert.equal(a.expenses, '');
  assert.equal(a.payload.tag1, '', 'بدون is empty'); assert.equal(a.payload.tag4, ''); assert.equal(a.payload.notes, '', 'فارغ and null are empty');
  assert.equal(a.payload.fileAutoNumber, 'هولد'); assert.equal(a.autoNumber, '', 'Only a numeric court number links a case');
  assert.equal(b.autoNumber, '261234560'); assert.equal(b.payload.amount, '1004.61'); assert.equal(b.payload.fileStatus, '');
  assert.match(b.payload.notes, /الحالة في الملف: حالة أخرى/, 'Unknown statuses are kept in the notes'); assert.equal(b.payload.address2, 'المنطقة الأولى، قطعة 3');
  assert.throws(() => mapCollectionSheet(['x'], [], String), /رقم الملف/);
}
{
  // Civil ID check digit and birth date (synthetic numbers), debtor grouping and round-robin distribution.
  for (const id of ['290010100126', '305022800348', '285123100775']) assert.ok(civilIdValid(id), id);
  for (const id of ['290010100127', '29001010012', '190010100126', '290013100126', '2900101001a6', '']) assert.equal(civilIdValid(id), false, id);
  assert.equal(debtorKey({ civilId: '2900 1010 0126', defendant: 'A' }), 'id:290010100126');
  assert.equal(debtorKey({ civilId: '', defendant: '  Synthetic   Person ' }), 'name:synthetic person');
  assert.equal(debtorKey({}), '');
  assert.deepEqual(roundRobin(['a', 'b', 'c', 'd', 'e'], ['x', ' y ', '']), [['a', 'x'], ['b', 'y'], ['c', 'x'], ['d', 'y'], ['e', 'x']]);
  assert.deepEqual(roundRobin(['a'], []), []);
}
{
  // Login suggestions: usual spellings for common names, compound names joined, vowels for و/ي, unique among taken names.
  assert.equal(suggestUsername('المحامي يوسف الشطي', []), 'yousef.alshaty');
  assert.equal(suggestUsername('ا/ عبد الله خالد', []), 'abdullah.khaled');
  assert.equal(suggestUsername('ا/ أبو زيد شعبان', []), 'abuzaid.shaban');
  assert.equal(suggestUsername('ا/ اسلام محمد', ['islam.mohammad']), 'islam.mohammad2');
  assert.equal(suggestUsername('ريم الكندري', []), 'reem.alkandari');
  assert.match(suggestUsername('ا/ نادر فوزي', []), /^[a-z0-9.]{3,28}$/);
}
{
  // Cases desk on synthetic records: posting, posting errors, sittings, judgments, stays, contracts, workflows.
  const sit = (id, date, decision, followup = '', extra = {}) => ({ id, date, kind: 'جلسة', venue: 'المحكمة', court: 'الكلية', decision, text: decision, followup, ...extra });
  const kase = (id, procedures, extra = {}) => ({ ...emptyCase(), id, code: id, procedures, ...extra });
  const a = kase('A', [sit('a1', '2026-09-01', 'تأجيل للإعلان', '2026-10-13'), sit('a0', '2026-08-01', 'تأجيل إداري', '2026-09-01')]);
  const b = kase('B', [sit('b1', '2026-10-01', 'تأجيل لتقديم مستندات', '2026-10-05')]);
  const c = kase('C', [sit('c1', '2026-10-01', 'تأجيل للاطلاع والرد', '')]);
  const d = kase('D', [sit('d1', '2026-10-01', 'تأجيل إداري', '2026-10-16')]);
  const e = kase('E', [sit('e1', '2026-09-01', 'حجز للحكم', '2026-10-01')], { date: '' });
  const f = kase('F', [sit('f1', '2026-09-10', 'شطب الدعوى')]);
  const g = kase('G', [], { workflow: 'study' }), h = kase('H', [], { workflow: 'consultation' });
  const i = kase('I', [sit('i1', '2026-10-10', 'تأجيل إداري', '2026-10-13')], { archived: true });
  const all = [a, b, c, d, e, f, g, h, i];
  assert.equal(lastSitting(a).id, 'a1', 'Latest sitting by date'); assert.equal(nextSitting(a), '2026-10-13');
  assert.deepEqual(dueForPosting(all, '2026-10-13').map(x => x.id), ['A'], 'Archived cases are not posted');
  const errs = Object.fromEntries(all.map(x => [x.id, postingErrors(x, '2026-10-13').map(e => e.kind)]));
  assert.deepEqual(errs.B, ['notPosted']); assert.deepEqual(errs.C, ['noNextDate']); assert.deepEqual(errs.D, ['weekend'], '16 Oct 2026 is a Friday');
  assert.deepEqual(errs.E, ['judgmentPending']); assert.deepEqual(errs.F, [], 'Striking off ends the sittings'); assert.deepEqual(errs.A, []);
  assert.deepEqual(postingErrors(kase('X', [sit('x1', '2026-10-10', 'تأجيل إداري', '2026-10-01')]), '2026-09-01').map(e => e.kind), ['backwards']);
  // Written in a daily report, in its own words, with no next sitting: asked about, unless the case ended.
  for (const [text, want] of [['أُجّلت للمستندات', ['noNextDate']], ['صدر الحكم لصالحنا', []]]) assert.deepEqual(postingErrors(kase('R', [{ id: 'r', date: '2026-10-10', kind: 'جلسة', decision: '', text, followup: '', source: 'التقرير اليومي' }]), '2026-10-11').map(e => e.kind), want);
  assert.ok(isWeekend('2026-10-17') && !isWeekend('2026-10-18'));
  assert.deepEqual(sittingsBetween(all, '2026-10-13', '2026-10-20').map(s => [s.c.id, s.date, s.required]), [['A', '2026-10-13', 'متابعة إعلان الخصم'], ['D', '2026-10-16', 'حضور (تأجيل إداري)']]);
  assert.equal(requiredAction(undefined), 'حضور أول جلسة وتقديم الصحيفة والمستندات');
  // The hearings roll also takes the calendar's hearings brought from the court's roll, once each, with their place:
  // courthouse, circuit and number, floor and room (owner, 18 November 2026: «ذكر رقم الدور والقاعة الدائرة»).
  assert.deepEqual(placeParts('الأحمدى · ت جزئى / 7 · الدور 1 · غرفة 8'), { courthouse: 'الأحمدى', kind: 'ت جزئى', number: '7', floor: '1', room: '8' });
  assert.deepEqual(placeParts('الرقعى · ت كلى / 26 · قاعة 51 · الدور 12'), { courthouse: 'الرقعى', kind: 'ت كلى', number: '26', floor: '12', room: '51' });
  const cal = [
   { caseId: 'D', kind: 'hearing', dueDate: '2026-10-16', dueTime: '', status: 'open', location: 'الرقعى · ت كلى / 3 · الدور 2 · غرفة 9', notes: 'من رول الجلسات' },
   { caseId: 'E', kind: 'hearing', dueDate: '2026-10-18', dueTime: '', status: 'open', location: 'الأحمدى · ت جزئى / 7 · الدور 1 · غرفة 8', notes: 'من رول الجلسات · الغرض: لورود التقرير' },
   { caseId: 'I', kind: 'hearing', dueDate: '2026-10-18', dueTime: '', status: 'open', location: '', notes: '' },
   { caseId: 'F', kind: 'hearing', dueDate: '2026-10-19', dueTime: '', status: 'cancelled', location: '', notes: '' }];
  const rolled = rollSittings(all, cal, '2026-10-13', '2026-10-20');
  assert.deepEqual(rolled.map(s => [s.c.id, s.date]), [['A', '2026-10-13'], ['D', '2026-10-16'], ['E', '2026-10-18']], 'Once each; archived cases and cancelled hearings left out');
  assert.equal(rolled[1].place.room, '9', 'A sitting from the log takes the calendar place of the same day');
  assert.deepEqual([rolled[2].court, rolled[2].place.floor, rolled[2].required], ['ت جزئى / 7', '1', 'لورود التقرير'], 'From the calendar: its circuit, floor and the court\'s own purpose');
  // Court sittings or expert sittings only (owner, 7 December 2026). A case can sit before the court and an expert the same day.
  const both = rollSittings(all, [...cal, { caseId: 'E', kind: 'hearing', title: 'جلسة خبراء · أول درجة', dueDate: '2026-10-18', dueTime: '10:00', status: 'open', location: 'إدارة الخبراء · الخبراء الرقعى · يوسف بدر · قاعة 1110', notes: 'من رول الجلسات · الغرض: مناقشه' }], '2026-10-13', '2026-10-20');
  assert.equal(both.length, 4, 'The expert sitting is its own sitting');
  const ex = both.filter(s => venueMatches(s.venue, 'experts'));
  assert.deepEqual(ex.map(s => [s.c.id, s.venue, s.time, s.court]), [['E', EXPERTS, '10:00', 'الخبراء الرقعى · يوسف بدر · قاعة 1110']]);
  assert.equal(both.filter(s => venueMatches(s.venue, 'court')).length, 3); assert.equal(both.filter(s => venueMatches(s.venue, '')).length, 4);
  assert.equal(hearingVenue({ title: 'جلسة · أول درجة', location: 'الأحمدى · ت جزئى / 7' }), 'المحكمة');
  // What to do, from the court's own words as they are in the register (owner: «it should be already clear what to do»).
  const said = d => requiredAction({ id: 'x', date: '2026-11-01', kind: 'جلسة', decision: d, followup: '2026-11-20' });
  for (const [d, want] of [
    ['اول جلسه', 'حضور أول جلسة وتقديم الصحيفة والمستندات'], ['اول جلسه (تم الاعلان)', 'الخصم معلن: حضور أول جلسة وتقديم المستندات'],
    ['اول جلسه - تم الاعلان', 'الخصم معلن: حضور أول جلسة وتقديم المستندات'], ['اول جلسه (تترك للشطب ايميل من الشركه بالتسويه مع الخصم )', 'تُترك للشطب (لا حضور)'],
    ['لورود التقرير', 'متابعة ورود تقرير الخبير، والاطلاع عليه والتعقيب'], ['للاخطار بورود التقرير', 'متابعة ورود تقرير الخبير، والاطلاع عليه والتعقيب'],
    ['لورود الملف', 'متابعة ورود الملف'], ['للاطلاع منا', 'إعداد مذكرة الرد (الأجل لنا)'], ['للاطلاع منهم', 'حضور واستلام رد الخصم (الأجل لهم)'],
    ['للاطلاع والرد منا ومنهم', 'إعداد مذكرة الرد (الأجل لنا)'], ['للاعلان منا', 'إعلان الخصم (الإعلان علينا)'], ['للاعلان على السجن المركزي', 'متابعة إعلان الخصم'],
    ['للمذكرات الختاميه', 'تقديم المذكرة الختامية'], ['للحكم', 'حضور النطق بالحكم وتدوين المنطوق'], ['حجز للحكم', 'حضور النطق بالحكم وتدوين المنطوق'],
    ['للتعقيب على اقول الشهود', 'التعقيب على أقوال الشهود'], ['لادخال خصم جديد من منهم', 'إدخال الخصم الجديد وإعلانه'],
    ['لسداد الامانه', 'سداد أمانة الخبير'], ['صدور الحكم', 'راجع: صدر الحكم ولا تزال للقضية جلسة'], ['غرامه100دينار', 'حسب القرار: غرامه100دينار'],
  ]) assert.equal(said(d), want, d);
  const j = kase('J', [], { date: '2026-10-02', outcome: 'لصالحنا', stage: 'استئناف', stages: [{ level: 'ابتدائي', date: '2026-05-01', outcome: 'غير صالحنا', ruling: 'رفض', caseNumber: '1/2026', court: 'الكلية' }] });
  assert.deepEqual(judgmentsBetween([j, g], '2026-01-01', '2026-12-31').map(x => [x.level, x.date, x.current]), [['استئناف', '2026-10-02', true], ['ابتدائي', '2026-05-01', false]]);
  assert.deepEqual(judgmentsBetween([j], '2026-06-01').map(x => x.date), ['2026-10-02']);
  const stay = stayOf(f); assert.equal(stay.reason, 'شطب الدعوى'); assert.equal(renewalDeadline(stay), '2026-11-09', 'Renewal reminder sixty days after striking off');
  assert.equal(stayOf(kase('M', [], { stayed: true, stayReason: 'وقف تعليقي', stayDate: '2026-10-01' })).manual, true); assert.equal(stayOf(a), null);
  assert.deepEqual(withoutContract([a, kase('K', [], { contractNumber: 'ع-5' }), kase('W', [], { contractWaived: true }), g]).map(x => x.id), ['A']);
  assert.equal(workflowOf(g), 'study'); assert.equal(workflowOf({ workflow: 'other' }), ''); assert.equal(isFiled(h), false); assert.equal(isFiled(a), true);
}
console.log('Passed archive custody (latest posted movement, cancelled skipped, overdue, Code 39); collections money, import mapping, civil ID check, debtor grouping, round-robin, login suggestions, cases desk (posting, errors, sittings, judgments, stays, contracts, workflows) and follow-up helpers.');

// One code sequence for new cases; a case entered again is found before it is saved.
{const mk=(id,extra)=>({...emptyCase(),id,...extra});
 assert.equal(nextCaseCode([mk('a',{code:'5206'}),mk('b',{code:'167',insurance:true}),mk('c',{code:'R0812'}),mk('d',{code:''})]),'5207','The next code follows the highest number, whatever the register');
 assert.equal(nextCaseCode([]),'1');
 const old=mk('old',{code:'1803',autoNumber:'250974390',client:'شركة المنار',opponent:'سلمان الرشيدي',subject:'اقرار دين'});
 const level=mk('lvl',{code:'1803',autoNumber:'250974390',client:'شركة المنار',opponent:'سلمان الرشيدي',subject:'اقرار دين'});
 const ins=mk('ins',{code:'1803',insurance:true,client:'بوبيان',opponent:'خصم',subject:'تعويض'});
 const again=mk('new',{code:'3475',autoNumber:'250974390',client:'شركه المنار',opponent:'سلمان الرشيدي',subject:'اقرار دين'});
 const found=caseDuplicates(again,[old,ins]);
 assert.deepEqual(found.map(f=>[f.record.id,f.reasons]),[['old',['الرقم الآلي نفسه','الموكل والخصم والموضوع أنفسهم']]],'Same number, or same parties and subject (spelling aside)');
 assert.deepEqual(caseDuplicates(mk('n2',{code:'1803'}),[old,ins]).map(f=>f.record.id),['old'],'The same code within the same register');
 assert.deepEqual(caseDuplicates(old,[old,level,ins],r=>r.autoNumber===old.autoNumber&&r.code===old.code),[],'Records of the same case at another level are not duplicates');
 assert.deepEqual(caseDuplicates(mk('n3',{client:'شركة المنار',opponent:'سلمان الرشيدي'}),[old]),[],'Parties alone are not enough without a subject');}
{const mk=(id,code,autoNumber)=>({...emptyCase(),id,code,autoNumber});
 const list=[mk('a','5206','213260980'),mk('b','3260','1'),mk('c','326','2'),mk('d','1326','3')];
 assert.deepEqual(codeFirst(list,'326').map(c=>c.id),['c','b','a','d'],'The exact code first, then codes that begin with it, then the rest in order');
 assert.deepEqual(codeFirst(list,'٣٢٦').map(c=>c.id),['c','b','a','d'],'Arabic digits too');
 assert.deepEqual(codeFirst(list,'شركة').map(c=>c.id),['a','b','c','d'],'Words keep the order');}
// Generated passwords: 16 random characters, every kind in each, no words, no look-alikes, never the same twice.
{const many=Array.from({length:400},()=>generatePassword());
 for(const p of many){assert.equal(p.length,16);assert.ok(PASSWORD_SETS.every(set=>[...p].some(c=>set.includes(c))),p);assert.equal(/[0O1lI]/.test(p),false,p);assert.equal(/^[A-Z][a-z]{3}-\d{4}-/.test(p),false,'Not the old word form');}
 assert.equal(new Set(many).size,many.length,'Never the same twice');
 const counts=new Map();for(const p of many)for(const c of p)counts.set(c,(counts.get(c)||0)+1);
 assert.equal(counts.size,PASSWORD_SETS.join('').length,'Every allowed character turns up');}
console.log('Passed one code sequence, duplicate detection and code-first search.');
// Insurance cases keep their register numbers and are shown «ت-N»; «ت-12» in the search finds insurance case 12 first.
{
  const { caseCode } = await import('../lib/domain.ts');
  const { codeFirst } = await import('../lib/case-browse.ts');
  assert.equal(caseCode({ code: '12', insurance: true }), 'ت-12');
  assert.equal(caseCode({ code: '12', insurance: false }), '12');
  assert.equal(caseCode({ code: '', insurance: true }), '');
  const list = [{ id: 'b', code: '12' }, { id: 'i', code: '12', insurance: true }];
  assert.deepEqual(codeFirst(list, 'ت-12').map(r => r.id), ['i', 'b']);
  assert.deepEqual(codeFirst(list, '12').map(r => r.id), ['b', 'i']);
  console.log('insurance codes OK');
}

// The finer filters (owner, 25 November 2026: «add extreme filters here including cases with and without "طعن"»).
{
  const { matchesExtraFilters, extraFilterCounts, describeExtraFilters } = await import('../lib/case-browse.ts');
  const list = [
    fixture('appealed', { code: '1', date: '2026-01-10', type: 'حكم أول درجة', outcome: 'لصالحنا', appealRecorded: 'تم الاستئناف', court: 'الكلية', lawyer: 'أ. سالم', role: 'مدعي', caseNumber: '123/2026', subject: 'مطالبة مالية' }),
    fixture('none', { code: '2', date: '2026-02-10', type: 'حكم استئناف', outcome: 'غير صالحنا', appealRecorded: 'لا يوجد', court: 'الاستئناف', lawyer: '', role: 'مدعى عليه', caseNumber: '', subject: 'إيجارات' }),
    fixture('unsure', { code: '3', date: '', type: 'حكم أول درجة', outcome: 'غير محدد', court: 'الكلية', lawyer: 'أ. سالم', role: 'مدعي', procedures: [{ id: 'x', date: '2026-03-01', text: 'أحيلت إلى إدارة الخبراء' }] }),
  ];
  const pick = f => list.filter(c => matchesCaseFilters(c, { ...EMPTY_CASE_FILTERS, ...f })).map(c => c.id);
  assert.deepEqual(pick({ appeal: 'yes' }), ['appealed'], 'with an appeal');
  assert.deepEqual(pick({ appeal: 'no' }), ['none'], 'without an appeal');
  assert.deepEqual(pick({ appeal: 'unsure' }), ['unsure']);
  assert.deepEqual(pick({ judgmentType: 'حكم أول درجة', court: 'الكلية' }), ['appealed', 'unsure']);
  assert.deepEqual(pick({ result: 'غير صالحنا' }), ['none']);
  // Owner, 30 November 2026: «where is "experts"?».
  assert.deepEqual(pick({ experts: 'yes' }), ['unsure'], 'cases that have been with the experts');
  assert.deepEqual(pick({ experts: 'no' }), ['appealed', 'none']);
  assert.equal(caseLinkFilters(caseFiltersHash({ experts: 'yes', sessions: 'week' })).experts, 'yes', 'a link keeps the experts and sessions filters');
  assert.equal(caseLinkFilters(caseFiltersHash({ experts: 'yes', sessions: 'week' })).sessions, 'week');
  assert.deepEqual(pick({ lawyerName: '-' }), ['none'], 'no lawyer');
  assert.deepEqual(pick({ role: 'مدعى عليه' }), ['none']);
  assert.deepEqual(pick({ caseNumberSet: 'none' }), ['none', 'unsure']);
  assert.deepEqual(pick({ from: '2026-02-01' }), ['none'], 'judged from a date');
  assert.deepEqual(pick({ to: '2026-01-31' }), ['appealed'], 'judged up to a date; none without a date');
  assert.deepEqual(pick({ subject: 'ايجار' }), ['none'], 'words of the subject, spelling aside');
  assert.ok(matchesExtraFilters(list[0], {}), 'no choice keeps every case');
  const counts = extraFilterCounts(list, { appeal: 'yes' });
  assert.deepEqual(counts.appeal, [['yes', 1], ['no', 1], ['unsure', 1]], 'each choice counts the cases the other choices leave');
  assert.deepEqual(counts.court, [['الكلية', 1]], 'the other choices count within the picked appeal');
  assert.equal(describeExtraFilters({ appeal: 'no', court: 'الكلية', from: '2026-01-01' }), 'الطعن: لا طعن · المحكمة: الكلية · تاريخ الحكم: من 01/01/2026');
  console.log('finer filters OK');
}

// The execution file's movement (owner's boss, 7 December 2026: «وعمل حركة ملف التنفيذ بشكل اوضح»).
{
  const { executionSteps, executionSummary } = await import('../lib/execution-track.ts');
  const none = executionSteps({ date: '2026-10-01' });
  assert.equal(none[0].state, 'done');
  assert.equal(none[1].state, 'next', 'the step after the judgment comes next');
  assert.equal(none.filter(s => s.state === 'next').length, 1);
  assert.equal(executionSummary({ date: '2026-10-01' }, '2026-12-07'), '', 'nothing beyond the judgment is recorded yet');
  const some = executionSteps({ date: '2026-10-01', copyDate: '2026-11-01', originalDate: 'bad' });
  assert.deepEqual(some.map(s => s.state), ['done', 'waiting', 'done', 'next', 'waiting', 'waiting', 'waiting'], 'a skipped step waits; the next is after the last done');
  assert.equal(executionSummary({ date: '2026-10-01', copyDate: '2026-11-01', announcementDate: '2026-11-20' }, '2026-12-07'), 'بداية الإعلان · منذ 17 يوم');
  assert.equal(executionSummary({ date: '2026-10-01', executionOpenDate: '2026-12-07' }, '2026-12-07'), 'فتح ملف التنفيذ');
  // «نقل إلى التنفيذ»: the case goes on the execution list with a line in its log; its judgment, its degree and its appeal stay.
  const { inExecutionSince, moveToExecution, undoExecution } = await import('../lib/execution-track.ts');
  const { moveToNextLevel } = await import('../lib/case-stages.ts');
  const judged = { id: 'x', client: 'موكل', opponent: 'خصم', type: 'حكم أول درجة', date: '2026-10-01', outcome: 'لصالحنا', appealRecorded: '', appealConfirmation: 'غير مؤكد', archived: false, procedures: [{ id: 'p0', date: '2026-10-01', text: 'حكم' }] };
  const moved = moveToExecution(judged, { movedOn: '2026-12-30', note: ' بطلب الموكل ' }, 'm1');
  assert.deepEqual(moved.procedures.at(-1), { id: 'm1', date: '2026-12-30', kind: 'تنفيذ', text: 'نقل القضية إلى التنفيذ · بطلب الموكل', listed: true });
  assert.deepEqual([moved.executionFile, inExecutionSince(moved)], [true, '2026-12-30']);
  for (const k of ['type', 'date', 'outcome', 'appealRecorded', 'appealConfirmation', 'stage', 'archived']) assert.equal(moved[k], judged[k], k + ' stays');
  assert.equal(judged.procedures.length, 1, 'the case given is not touched');
  assert.equal(inExecutionSince({ executionFile: true }), '', 'a file of the old register says nothing about when');
  assert.equal(inExecutionSince({ executionOpenDate: '2026-05-01' }), '2026-05-01');
  const back = undoExecution(moved, 'm2'); assert.deepEqual([back.executionFile, inExecutionSince(back), back.procedures.length], [false, '', 3], 'going back keeps both lines in the log');
  assert.equal(undoExecution(moveToExecution({ ...judged, executionFile: true }, { movedOn: '2026-12-30', note: '' })).executionFile, true, 'a file already on the list stays on it');
  const up = moveToNextLevel(moved, { caseNumber: '', autoNumber: '', court: '', appealedBy: 'الخصم', movedOn: '2026-12-31', note: '' });
  assert.equal(inExecutionSince(up), '2026-12-30', 'an appeal after it leaves it in execution'); assert.equal(undoExecution(up).executionFile, false);
}
