// «توزيع الرول»: the sittings of a day given to a lawyer, an adviser and an administrator. Only management or whoever holds
// the permission sees and saves the distribution; whoever is named sees the sitting in their own day, without the case when
// it is not theirs; the names survive the calendar's own form. Then how the page arranges a day. Synthetic data only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { byPerson, distribution, groupsOf, isFar, missing, NOBODY, offered, personNamed, shared, shortNames, slotsOf, tally, toSave, twoPlaces, unsaved, wanted, whereOf } from '../lib/roll-distribution.ts';
import { isOn, onlyFollows } from '../lib/office.ts';
import { missionsFor } from '../lib/daily-report.ts';
import { DEFAULT_RULES } from '../lib/domain.ts';
import { personRollsHtml, sessionRow } from '../lib/sessions-roll.ts';

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
alter table storage.objects enable row level security;
grant usage on schema storage to anon,authenticated,service_role;
grant select,insert,update,delete on storage.objects to anon,authenticated;
`);
const files = fs.readdirSync('supabase/migrations').filter(x => x.endsWith('.sql')).sort(), mine = '20270307000000_roll_distribution.sql', run = f => db.exec(fs.readFileSync('supabase/migrations/' + f, 'utf8'));
for (const f of files.filter(f => f < mine)) await run(f);
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('owner',extensions.crypt($1,extensions.gen_salt('bf',4)),false)", ['Synthetic-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts;set role anon");
const rpc = async (name, args) => (await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args)).rows[0].result;
const office = (p, action, data = {}) => rpc('mawatheeq_office_request', [p.token, action, JSON.stringify(data)]);
const daily = (p, action, data = {}) => rpc('mawatheeq_daily_request', [p.token, action, JSON.stringify(data)]);
const login = username => rpc('mawatheeq_local_login', [username, 'Synthetic-password-123']);
const denied = fn => assert.rejects(fn, e => e.code === '42501');
const owner = await login('owner');
async function member(username, extra = {}) {
  await db.exec('reset role');
  const m = (await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values($1,extensions.crypt('Synthetic-password-123',extensions.gen_salt('bf',4)),false) returning id", [username])).rows[0];
  await db.query("insert into public.mawatheeq_members(user_id,role) values($1,'editor')", [m.id]); await db.exec('set role anon');
  await office(owner, 'set_member_access', { id: m.id, revision: 0, permissions: { sections: ['cases', 'work', 'daily'], caseScope: 'selected', caseIds: [], canEdit: true, canExport: false, ...extra } });
  return { id: m.id, token: (await login(username)).token, name: username };
}
const access = async p => (await rpc('mawatheeq_local_request', [p.token, 'access', '{}'])).adminPowers || [];

// Management has the right from the start; anyone else is ticked.
const manager = await member('manager', { caseScope: 'all', adminPowers: ['settings'] }), staffHead = await member('staff_head', { caseScope: 'all', adminPowers: ['staff'] });
await db.exec('reset role'); for (const f of files.filter(f => f >= mine)) await run(f); await db.exec('set role anon');
assert.ok((await access(manager)).includes('roll'), 'Whoever holds the office settings hands out the roll');
assert.ok(!(await access(staffHead)).includes('roll'));
const giver = await member('giver', { caseScope: 'all', adminPowers: ['roll'] }), reader = await member('reader', { caseScope: 'all', canEdit: false, adminPowers: ['roll'] });
const lawyer = await member('lawyer'), adviser = await member('adviser', { caseScope: 'all' }), clerk = await member('clerk', { sections: ['work', 'daily'] }), other = await member('other'), colleague = await member('colleague', { caseScope: 'all' });
assert.deepEqual(await access(giver), ['roll']);

const save = c => rpc('mawatheeq_local_request', [owner.token, 'save_case', JSON.stringify({ case: { autoNumber: '', client: 'موكل تجريبي', clientGroup: 'موكل تجريبي', opponent: 'خصم تجريبي', type: '', outcome: 'غير محدد', date: '', archived: false, procedures: [], ...c } })]);
const day = '2027-02-07', before = '2027-02-01';
await save({ id: 'c-1', code: '7001', autoNumber: '270007001' }); await save({ id: 'c-2', code: '7002', autoNumber: '270007002' });
await save({ id: 'c-3', code: '7003', autoNumber: '270007003', procedures: [{ id: 'p1', date: before, kind: 'جلسة', text: 'تأجيل للاطلاع', followup: day }] });
const booked = (id, caseId, over = {}) => ({ id, revision: 0, caseId, title: 'جلسة · أول درجة · ' + caseId, kind: 'hearing', dueDate: day, dueTime: '', assigneeId: '', priority: 'normal', status: 'open', location: 'الأحمدى · ت جزئى / 7 · قاعة 8 · الدور 1', notes: '', completionNote: '', ...over });
const h1 = '11111111-1111-4111-8111-111111111111', h2 = '22222222-2222-4222-8222-222222222222';
await office(owner, 'save_work', { item: booked(h1, 'c-1') });
await office(owner, 'save_work', { item: booked(h2, 'c-2', { title: 'جلسة خبراء · أول درجة · 7002', location: 'إدارة الخبراء · خبراء الرقعى · قاعة 510 · الدور 3', dueTime: '09:30', assigneeId: adviser.id }) });

// Who sees and who saves.
const span = { from: '2027-02-01', to: '2027-02-28' };
for (const p of [staffHead, lawyer, adviser, clerk, other]) await denied(() => office(p, 'roll_days', span));
const seen = await office(giver, 'roll_days', span);
assert.deepEqual(seen.hearings.map(h => h.id).sort(), [h1, h2]); assert.ok(seen.people.some(p => p.id === lawyer.id) && seen.people.every(p => p.name && Array.isArray(p.jobs)));
assert.equal((await office(reader, 'roll_days', span)).hearings.length, 2, 'Reading alone is enough to see it');
await assert.rejects(() => office(giver, 'roll_days', { from: '2027-01-01', to: '2027-12-31' }), /نطاق التاريخ/);
const line = (caseId, workId, revision, names, over = {}) => ({ caseId, workId, revision, title: 'جلسة · أول درجة · ' + caseId, dueTime: '', location: '', lead: 'lawyer', lawyerId: '', counselId: '', clerkId: '', ...names, ...over });
const first = [line('c-1', h1, 1, { lawyerId: lawyer.id, clerkId: clerk.id }), line('c-2', h2, 1, { counselId: adviser.id, clerkId: clerk.id }, { lead: 'counsel' }), line('c-3', '', 0, { lawyerId: lawyer.id, clerkId: clerk.id })];
await denied(() => office(reader, 'roll_save', { date: day, rows: first })); await denied(() => office(lawyer, 'roll_save', { date: day, rows: first })); await denied(() => office(staffHead, 'roll_save', { date: day, rows: first }));
await assert.rejects(() => office(giver, 'roll_save', { date: day, rows: [line('c-1', h1, 1, { lawyerId: '99999999-9999-4999-8999-999999999999' })] }), /موظفاً فعالاً/);
await assert.rejects(() => office(giver, 'roll_save', { date: '2027-02-09', rows: [line('c-3', '', 0, { lawyerId: lawyer.id })] }), /لا جلسة للقضية 7003/);
assert.deepEqual(await office(giver, 'roll_save', { date: day, rows: first }), { saved: 3 });
await assert.rejects(() => office(giver, 'roll_save', { date: day, rows: first.slice(0, 1) }), e => e.code === 'PT409' && /7001/.test(e.message), 'A sitting changed since the page opened is not written over');
await assert.rejects(() => office(giver, 'roll_save', { date: day, rows: first.slice(2) }), e => e.code === 'PT409', 'The same sitting is never made twice');
const after = Object.fromEntries((await office(giver, 'roll_days', span)).hearings.map(h => [h.caseId, h]));
assert.equal(after['c-1'].assigneeId, lawyer.id); assert.equal(after['c-2'].assigneeId, adviser.id); assert.equal(after['c-3'].lawyerId, lawyer.id); assert.equal(after['c-3'].title, 'جلسة · أول درجة · c-3');

// Whoever is named has it in their day: the lawyer without the case, the administrator to follow, and nobody else.
const page = async p => Object.fromEntries((await office(p, 'work_page')).map(w => [w.caseId, w]));
const his = await page(lawyer); assert.deepEqual(Object.keys(his).sort(), ['c-1', 'c-3']); assert.match(his['c-1'].caseRef, /7001 · موكل تجريبي ضد خصم تجريبي/); assert.equal(his['c-1'].posted, false);
assert.deepEqual(Object.keys(await page(clerk)).sort(), ['c-1', 'c-2', 'c-3']); assert.deepEqual(Object.keys(await page(other)), []);
assert.equal((await page(adviser))['c-2'].caseRef, undefined, 'Whoever opens the case reads it from the case');
assert.equal((await rpc('mawatheeq_local_request', [lawyer.token, 'cases_page', '{}'])).length, 0, 'The name does not open the case');
const plan = async p => (await office(p, 'my_schedule', span)).map(w => [w.caseRef.slice(0, 4), w.follow]).sort();
assert.deepEqual(await plan(lawyer), [['7001', false], ['7003', false]]); assert.deepEqual(await plan(clerk), [['7001', true], ['7002', true], ['7003', true]]); assert.deepEqual(await plan(other), []);
assert.equal((await daily(lawyer, 'mine', { date: day })).revision ?? 0, 0);

// The calendar's own form keeps the names, takes none from the request, and moves the one who attends.
const one = async () => (await office(giver, 'roll_days', span)).hearings.find(h => h.id === h1);
let w = await one(); await office(colleague, 'save_work', { item: { ...w, dueTime: '10:00', lawyerId: other.id, clerkId: '' } });
w = await one(); assert.deepEqual([w.dueTime, w.lawyerId, w.clerkId], ['10:00', lawyer.id, clerk.id], 'The names are given on the distribution page only');
await office(colleague, 'save_work', { item: { ...w, assigneeId: adviser.id } });
w = await one(); assert.deepEqual([w.assigneeId, w.lawyerId, w.clerkId], [adviser.id, adviser.id, clerk.id], 'A new attendant takes the place of the one before');
// Nobody chosen on the page: the attendant it gave is taken off, and one given elsewhere stays.
await office(giver, 'roll_save', { date: day, rows: [line('c-1', h1, w.revision, { clerkId: clerk.id })] }); assert.equal((await one()).assigneeId, '');
w = await one(); await office(colleague, 'save_work', { item: { ...w, assigneeId: adviser.id } }); w = await one();
await office(giver, 'roll_save', { date: day, rows: [line('c-1', h1, w.revision, {})] }); assert.equal((await one()).assigneeId, adviser.id);
const history = await office(giver, 'work_history', { id: h1 }); assert.equal(history[0].actor, 'giver', 'Every change says who made it');
console.log('roll distribution: the server');

// A lead gives the sittings to the people under them alone (the owner, 31 December 2026): their columns, their names, every
// sitting of the day by what a roll says of it, and nothing of anyone else but that the place is taken.
const roles = r => ({ jobRole: r, jobRoles: [r] });
const headLaw = await member('head_law', { ...roles('lawyer'), lawyerNames: ['سالم فهد'] }), young = await member('young', roles('lawyer')), trainee = await member('trainee', roles('traineeLawyer')), headAdv = await member('head_adv', { ...roles('counsel'), canEdit: false }), adv2 = await member('adv2', { accountKind: 'counsel' }), alone = await member('alone', roles('lawyer')), keeper = await member('keeper', roles('archivist')), headKeep = await member('head_keep', roles('archivist'));
await db.exec('reset role');
for (const [who, boss] of [[young, headLaw], [trainee, headLaw], [adv2, headAdv], [keeper, headKeep]]) await db.query('insert into mawatheeq_private.team_lines(user_id,manager_id) values($1,$2)', [who.id, boss.id]);
await db.query("update mawatheeq_private.accounts set display_name='ناصر علي' where id=$1", [young.id]); await db.exec('set role anon');
const leads = async p => (await rpc('mawatheeq_local_request', [p.token, 'access', '{}'])).leadsRoll;
assert.deepEqual([await leads(headLaw), await leads(headAdv), await leads(alone), await leads(young), await leads(headKeep)], [true, true, undefined, undefined, undefined], 'Whoever has people of the roll under them is told so');
for (const p of [alone, young, headKeep]) await denied(() => office(p, 'roll_days', span));
await save({ id: 'c-4', code: '7004', autoNumber: '270007004', lawyer: 'ناصر علي', notes: 'سر', procedures: [{ id: 'p4', date: before, kind: 'جلسة', text: 'تأجيل للإعلان — كلام داخلي', followup: day, recordedBy: 'x' }, { id: 'n4', date: before, kind: 'ملاحظة', text: 'داخلي' }] });
const h5 = '55555555-5555-4555-8555-555555555555', h6 = '66666666-6666-4666-8666-666666666666', h7 = '77777777-7777-4777-8777-777777777777';
for (const [i, id, over] of [[5, h5, {}], [6, h6, { title: 'جلسة خبراء · أول درجة · 7006', location: 'إدارة الخبراء · خبراء الرقعى', assigneeId: adviser.id }], [7, h7, {}]]) { await save({ id: 'c-' + i, code: '700' + i, autoNumber: '27000700' + i, lawyer: 'زميل آخر' }); await office(owner, 'save_work', { item: booked(id, 'c-' + i, over) }); }
await db.exec('reset role'); await db.query("update mawatheeq_private.work_items set payload=payload||jsonb_build_object('assigneeId',$2::text) where id=$1", [h5, alone.id]); await db.query("update mawatheeq_private.member_access set permissions=permissions||'{\"jobRole\":\"lawyer\",\"jobRoles\":[\"lawyer\"]}' where user_id=any($1::uuid[])", [[lawyer.id]]); await db.query("update mawatheeq_private.member_access set permissions=permissions||'{\"jobRole\":\"counsel\",\"jobRoles\":[\"counsel\"]}' where user_id=$1", [adviser.id]); await db.exec('set role anon');
const all = await office(giver, 'roll_days', span); assert.deepEqual([all.slots, all.mayEdit, all.cases], [undefined, true, []]); assert.equal((await office(reader, 'roll_days', span)).mayEdit, false); assert.deepEqual(all.people.find(p => p.id === adv2.id).jobs, ['counsel'], 'An adviser\'s account without a job is an adviser');
const sees = async p => { const d = await office(p, 'roll_days', span); return { ...d, by: Object.fromEntries(d.hearings.map(h => [h.caseId, h])) }; };
let law = await sees(headLaw); const adv = await sees(headAdv);
assert.deepEqual([law.slots, law.mayEdit, law.people.map(p => p.id).sort()], [['lawyer'], true, [headLaw.id, young.id, trainee.id].sort()], 'Their lawyers and themself, in the lawyers\' column'); assert.deepEqual([adv.slots, adv.mayEdit, adv.people.map(p => p.id).sort()], [['counsel'], true, [headAdv.id, adv2.id].sort()]);
for (const d of [law, adv]) for (const p of [lawyer, adviser, clerk, alone, giver]) assert.ok(!JSON.stringify(d).includes(p.id), 'Nobody else\'s name is sent');
assert.deepEqual([law.by['c-2'].counselId, law.by['c-2'].clerkId, law.by['c-2'].assigneeId, law.by['c-5'].assigneeId, law.by['c-5'].lawyerId], ['*', '*', '*counsel', '*lawyer', undefined]);
const told = Object.fromEntries(law.cases.map(c => [c.id, c])); assert.deepEqual(Object.keys(told).sort(), ['c-1', 'c-2', 'c-3', 'c-4', 'c-5', 'c-6', 'c-7']);
assert.deepEqual([told['c-4'].code, told['c-4'].lawyer, told['c-5'].lawyer, told['c-4'].notes, told['c-4'].procedures.map(p => [p.id, p.decision, p.text])], ['7004', 'ناصر علي', '', undefined, [['p4', 'تأجيل للإعلان', '']]], 'What a roll says, and the file\'s lawyer when it is one of theirs');
assert.ok(!JSON.stringify(law.cases).includes('داخلي')); assert.equal((await rpc('mawatheeq_local_request', [headLaw.token, 'cases_page', '{}'])).length, 0, 'The page does not open the file');
const own1 = (caseId, workId, revision, names, over = {}) => ({ caseId, workId, revision, title: 'جلسة', dueTime: '', location: '', lead: 'lawyer', ...names, ...over }), put = (p, ...rows) => office(p, 'roll_save', { date: day, rows });
const rev = async id => (await sees(giver)).hearings.find(h => h.id === id).revision;
assert.deepEqual(await put(headLaw, own1('c-4', '', 0, { lawyerId: young.id }), own1('c-7', h7, 1, { lawyerId: headLaw.id })), { saved: 2 }, 'Theirs to give, on a file that is not theirs too');
await denied(() => put(headLaw, own1('c-7', h7, 2, { lawyerId: alone.id }))); await denied(() => put(headLaw, own1('c-7', h7, 2, { lawyerId: lawyer.id }))); await denied(() => put(headLaw, own1('c-7', h7, 2, { clerkId: young.id }))); await denied(() => put(headLaw, own1('c-7', h7, 2, { counselId: young.id }))); await denied(() => put(alone, own1('c-7', h7, 2, { lawyerId: alone.id })));
await assert.rejects(() => put(headLaw, own1('c-5', h5, 1, { lawyerId: young.id })), e => e.code === 'PT409' && /7005/.test(e.message), 'Somebody else\'s sitting is not taken'); await assert.rejects(() => put(headLaw, own1('c-3', after['c-3'].id, after['c-3'].revision, { lawyerId: young.id })), e => e.code === 'PT409');
let full = await sees(giver); assert.deepEqual([full.by['c-7'].lawyerId, full.by['c-7'].assigneeId, full.by['c-7'].counselId, full.by['c-7'].clerkId], [headLaw.id, headLaw.id, undefined, undefined], 'The columns that are not theirs stay to be given'); assert.equal(full.by['c-4'].assigneeId, young.id);
await put(headLaw, own1('c-6', h6, 1, { lawyerId: trainee.id }, { lead: 'counsel' })); full = await sees(giver); assert.deepEqual([full.by['c-6'].lawyerId, full.by['c-6'].assigneeId], [trainee.id, adviser.id], 'The adviser who had the experts\' sitting still attends it');
assert.deepEqual(await put(headAdv, own1('c-7', h7, await rev(h7), { counselId: adv2.id })), { saved: 1 }); full = await sees(giver); assert.deepEqual([full.by['c-7'].lawyerId, full.by['c-7'].counselId, full.by['c-7'].assigneeId], [headLaw.id, adv2.id, headLaw.id], 'Each lead keeps the other\'s');
await put(headLaw, own1('c-7', h7, await rev(h7), { lawyerId: '' })); full = await sees(giver); assert.deepEqual([full.by['c-7'].lawyerId, full.by['c-7'].assigneeId], ['', adv2.id]);
await office(giver, 'roll_save', { date: day, rows: [line('c-7', h7, await rev(h7), { lawyerId: alone.id, clerkId: clerk.id })] }); law = await sees(headLaw); assert.deepEqual([law.by['c-7'].lawyerId, law.by['c-7'].clerkId], ['*', '*'], 'Whoever gives everyone still may');
// Allowed the rest by the owner: «توزيع الرول» on the lead's account opens every column and everyone, and still saves.
await db.exec('reset role'); await db.query(`update mawatheeq_private.member_access set permissions=permissions||'{"adminPowers":["roll"]}' where user_id=any($1::uuid[])`, [[headLaw.id, headAdv.id]]); await db.exec('set role anon');
law = await sees(headLaw); assert.deepEqual([law.slots, law.mayEdit, law.by['c-7'].lawyerId, law.by['c-7'].clerkId], [undefined, true, alone.id, clerk.id]); assert.ok(law.people.some(p => p.id === adviser.id)); assert.equal((await sees(headAdv)).mayEdit, true);
assert.deepEqual(await office(headAdv, 'roll_save', { date: day, rows: [line('c-7', h7, await rev(h7), { lawyerId: lawyer.id, clerkId: clerk.id })] }), { saved: 1 });
console.log('roll distribution: a lead and their own people');

// ── The page's own arrangement ──
const people = [
  { id: 'L1', name: 'أ/ سعود ناصر', jobs: ['lawyer'], lawyerNames: [] }, { id: 'L2', name: 'منى عادل', jobs: ['traineeLawyer'], lawyerNames: [] }, { id: 'C1', name: 'فيصل كامل', jobs: ['counsel'], lawyerNames: ['فيصل'] },
  { id: 'C2', name: 'سعود سالم', jobs: ['counsel'], lawyerNames: [] }, { id: 'S1', name: 'عبد الله حمد', jobs: ['secretary'], lawyerNames: [] }, { id: 'O', name: 'المالك', owner: true, jobs: [], lawyerNames: [] }];
assert.deepEqual(people.map(p => slotsOf(p)), [['lawyer'], ['lawyer'], ['counsel'], ['counsel'], ['clerk'], []]);
assert.deepEqual(offered(people, 'lawyer').map(p => p.id), ['L1', 'L2', 'C1', 'C2'], 'Lawyers first, then advisers'); assert.deepEqual(offered(people, 'clerk').map(p => p.id), ['S1', 'O']);
assert.equal(personNamed('سعود ناصر', people)?.id, 'L1'); assert.equal(personNamed('سعود', people), undefined, 'Two people share it: nobody is guessed');
assert.deepEqual([...shortNames(people).values()], ['سعود ناصر', 'منى', 'فيصل', 'سعود سالم', 'عبد\u00a0الله', 'المالك']);
const kase = (id, over = {}) => ({ id, code: id, autoNumber: '', client: 'موكل ' + id, clientGroup: '', opponent: 'خصم', type: '', outcome: 'غير محدد', date: '', archived: false, procedures: [], lawyer: '', ...over });
const cases = [kase('A', { lawyer: 'سعود ناصر' }), kase('B'), kase('C'), kase('D', { lawyer: 'فيصل كامل' }), kase('E'), kase('F'), kase('G', { lawyer: 'فيصل كامل' })];
const sit = (caseId, dueDate, location, over = {}) => ({ id: 'w' + caseId + dueDate, revision: 1, caseId, kind: 'hearing', title: 'جلسة · أول درجة', dueDate, dueTime: '', status: 'open', location, notes: '', assigneeId: '', ...over });
const hearings = [sit('B', before, 'الرقعى · ت كلى / 26 · قاعة 51 · الدور 12', { lawyerId: 'L2', counselId: '', clerkId: 'S1', assigneeId: 'L2' }),
  sit('B', day, 'الرقعى · ت كلى / 35 · قاعة 54 · الدور 12'), sit('A', day, 'الأحمدى · ت جزئى / 7 · قاعة 8 · الدور 1'), sit('C', day, 'حولى · ت / 1 · قاعة 2 · الدور 1', { assigneeId: 'C1' }), sit('G', day, 'حولى · ت / 2 · قاعة 3 · الدور 1'),
  sit('D', day, 'إدارة الخبراء · خبراء الرقعى · قاعة 510 · الدور 3', { title: 'جلسة خبراء · أول درجة', dueTime: '09:30' }), sit('E', day, 'إدارة الخبراء · خبراء الأحمدى · قاعة 204 · الدور 2', { title: 'جلسة خبراء', dueTime: '10:00', lawyerId: '', counselId: 'C1', clerkId: 'S1', assigneeId: 'C1' }),
  sit('F', day, 'إدارة علاقات العمل · قاعة 3 · الدور 1', { title: 'جلسة تحقيق' })];
const rows = distribution(cases, hearings, day, people), at = id => rows.find(r => r.s.c.id === id), names = new Map(rows.map(r => [r.id, r.names]));
assert.deepEqual(groupsOf(rows).map(([g, l]) => [g, l.map(r => r.s.c.id).join('')]), [['الأحمدي', 'A'], ['حولي', 'CG'], ['الرقعي', 'B'], ['الخبراء', 'DE'], ['الشئون والتحقيقات', 'F']].sort((a, b) => groupsOf(rows).findIndex(x => x[0] === a[0]) - groupsOf(rows).findIndex(x => x[0] === b[0])));
assert.equal(groupsOf(rows).at(-1)[0], 'الشئون والتحقيقات'); assert.equal(groupsOf(rows).at(-2)[0], 'الخبراء');
assert.deepEqual(at('A').names, { lawyer: 'L1', counsel: '', clerk: '' }, 'The file\'s own lawyer'); assert.deepEqual(at('B').names, { lawyer: 'L2', counsel: '', clerk: 'S1' }, 'Whoever had that court last');
assert.deepEqual(at('C').names, NOBODY, 'The file\'s adviser is not sent to court by the page'); assert.deepEqual(at('G').names, NOBODY); assert.equal(at('D').names.counsel, 'C1', 'Before experts the adviser goes');
assert.deepEqual([at('D').lead, at('F').lead, at('A').lead], ['counsel', 'counsel', 'lawyer']); assert.ok(at('E').stored && !at('D').stored);
assert.deepEqual([whereOf(at('A')), whereOf(at('D')), whereOf(at('F'))], ['تجاري جزئي / 7', 'خبراء الرقعى', 'إدارة علاقات العمل']);
assert.deepEqual([missing(at('C').names), missing(at('E').names)], [true, false]); assert.deepEqual([wanted(at('A'), 'lawyer'), wanted(at('A'), 'counsel'), wanted(at('D'), 'counsel'), wanted(at('D'), 'clerk')], [true, false, true, true]);
const two = twoPlaces(rows, names); assert.deepEqual([[...two.people], [...two.at]], [['C1'], [at('E').id + '|counsel']], 'In two experts\' offices on one day; the administrator is not asked to attend');
assert.equal(tally(rows, names, 'counsel').get('C1'), 2); assert.equal(shared([at('A'), at('C')], names, 'lawyer'), 'L1'); assert.equal(shared([at('A'), at('B')], names, 'lawyer'), null);
assert.equal(unsaved(at('E'), at('E').names), false); assert.equal(unsaved(at('C'), NOBODY), false, 'Nothing chosen is nothing to save');
// A lead's page: places somebody else has stay, what they gave in their own column leaves the others to be suggested.
{ const mine = [people[0], people[1]], part = [sit('A', day, 'الأحمدى · ت جزئى / 7', { assigneeId: '*lawyer' }), sit('B', day, 'الرقعى · ت كلى / 35', { lawyerId: 'L2', counselId: '*', clerkId: '*', assigneeId: 'L2' }), sit('C', day, 'حولى · ت / 1', { assigneeId: '*counsel' }), sit('D', day, 'إدارة الخبراء · خبراء الرقعى', { title: 'جلسة خبراء', assigneeId: '*counsel' })], of = distribution(cases, part, day, mine), on = id => of.find(r => r.s.c.id === id), n = new Map(of.map(r => [r.id, r.names]));
  assert.deepEqual([on('A').names, on('B').names.lawyer, on('C').names, on('D').names], [{ lawyer: '*', counsel: '', clerk: '' }, 'L2', NOBODY, { lawyer: '', counsel: '*', clerk: '' }]); assert.ok(isFar('*') && isFar('*lawyer') && !isFar('L1') && !isFar('')); assert.equal(missing(on('A').names), false);
  assert.deepEqual(toSave(of, n, ['lawyer']), [], 'Nothing of theirs to keep'); assert.equal(twoPlaces(of, n).people.size, 0); assert.equal(shared(of, n, 'lawyer'), 'L2'); n.set(on('C').id, { ...NOBODY, lawyer: 'L1' });
  const [one] = toSave(of, n, ['lawyer']); assert.deepEqual([one.caseId, one.lawyerId, 'counselId' in one, 'clerkId' in one], ['C', 'L1', false, false], 'Only their own column is sent');
  assert.deepEqual(offered(people, 'lawyer', true).map(p => p.id), ['L1', 'L2']);
  const some = distribution(cases, [hearings[0], sit('D', day, 'إدارة الخبراء · خبراء الرقعى', { title: 'جلسة خبراء', lawyerId: 'L1', assigneeId: 'L1' })], day, people).find(r => r.s.c.id === 'D'); assert.deepEqual([some.names, some.stored], [{ lawyer: 'L1', counsel: 'C1', clerk: '' }, { lawyer: 'L1' }], 'What a lead gave is kept and the rest is suggested'); assert.equal(unsaved(some, some.names), true); }
const out = toSave(rows, names); assert.deepEqual(out.map(r => r.caseId).sort(), ['A', 'B', 'D']); assert.deepEqual([out.find(r => r.caseId === 'D').lead, out.find(r => r.caseId === 'D').counselId], ['counsel', 'C1']);
const each = byPerson(rows, names, people); assert.deepEqual(each.map(x => [x.person.id, x.rows.length]), [['L1', 1], ['L2', 1], ['C1', 2], ['S1', 2]]);
const html = personRollsHtml(day, each.map(x => ({ name: x.person.name, job: 'محامٍ', rows: x.rows.map(r => sessionRow(r.s)) })), '30/12/2026');
assert.equal((html.match(/class="list cr own"/g) || []).length, 4); assert.equal((html.match(/<td class="n">1<\/td>/g) || []).length, 4, 'Each person\'s roll is numbered from one'); assert.match(html, /break-before:page/); assert.match(html, /أ\/ سعود ناصر · محامٍ \(1\)/);
// The day list: the attendant attends, the administrator follows, and a case that is not theirs still says which it is.
const work = [{ ...sit('Z', day, 'الأحمدى'), lawyerId: 'L1', counselId: '', clerkId: 'S1', assigneeId: 'L1', caseRef: '7001 · موكل ضد خصم', posted: false }];
assert.ok(isOn(work[0], 'S1') && onlyFollows(work[0], 'S1') && !onlyFollows(work[0], 'L1') && !isOn(work[0], 'L2') && !isOn({ assigneeId: '' }, ''));
const members = people.map(p => ({ id: p.id, username: p.id, displayName: p.name, enabled: true, role: 'editor', permissions: {} }));
const list = id => missionsFor({ records: [], work, members, rules: DEFAULT_RULES, date: day, today: day, person: members.find(m => m.id === id), viewerId: id, ownCasesOnly: false }).filter(m => m.kind === 'hearing');
assert.deepEqual(list('L1').map(m => [m.title.includes('7001'), !!m.follows]), [[true, false]]); assert.deepEqual(list('S1').map(m => !!m.follows), [true]); assert.equal(list('L2').length, 0);
console.log('Passed roll distribution: who sees and saves it, the names in each one\'s day, kept by the calendar, suggestions, warnings and a roll for each person');
