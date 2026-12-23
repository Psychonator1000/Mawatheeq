import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

// «تحضير الملفات» (owner, 9 December 2026): papers made inside the case, approved, reviewed and printed; and the
// handover of an advisor's work to another, who confirms.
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
const files = fs.readdirSync('supabase/migrations').filter(x => x.endsWith('.sql')).sort();
for (const file of files) await db.exec(fs.readFileSync('supabase/migrations/' + file, 'utf8'));
// Run again: the migration is safe to repeat.
await db.exec(fs.readFileSync('supabase/migrations/20270120000000_case_papers.sql', 'utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20270121000000_note_send_to_print.sql', 'utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20270123000000_printed_papers.sql', 'utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20270127000000_contract_papers.sql', 'utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20270127000000_contract_papers.sql', 'utf8'));
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('admin',extensions.crypt($1,extensions.gen_salt('bf',4)),false)", ['Fixture-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts;set role anon");
const rpc = async (name, args) => (await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args)).rows[0].result;
const local = (token, action, data = {}) => rpc('mawatheeq_local_request', [token, action, JSON.stringify(data)]);
const office = (token, action, data = {}) => rpc('mawatheeq_office_request', [token, action, JSON.stringify(data)]);
const paper = (token, action, data = {}) => rpc('mawatheeq_paper_request', [token, action, JSON.stringify(data)]);
const login = (username, password = 'Fixture-password-123') => rpc('mawatheeq_local_login', [username, password]);
const admin = await login('admin');
const base = { caseScope: 'selected', caseIds: [], canEdit: true, canExport: false };
const create = async (username, permissions) => {
  await office(admin.token, 'create_member', { username, password: 'Temporary-password-123', permissions });
  const t = await login(username, 'Temporary-password-123');
  await local(t.token, 'password', { currentPassword: 'Temporary-password-123', newPassword: 'Fixture-password-456' });
  return login(username, 'Fixture-password-456');
};
const advisorA = await create('advisor_a', { ...base, sections: ['cases'], lawyerNames: ['مستشار أول'], jobRoles: ['counsel'], jobRole: 'counsel' });
const advisorB = await create('advisor_b', { ...base, sections: ['cases'], lawyerNames: ['مستشار ثان'], jobRoles: ['counsel'], jobRole: 'counsel' });
const chief = await create('chief', { ...base, sections: ['cases'], jobRoles: ['counsel'], jobRole: 'counsel' });
const clerk = await create('clerk', { ...base, sections: ['secretary', 'work'], jobRoles: ['secretary'], jobRole: 'secretary' });
const viewer = await create('viewer', { ...base, canEdit: false, sections: ['cases'], lawyerNames: ['مستشار أول'] });
const saved = await local(admin.token, 'save_case', { case: { id: 'paper-case', client: 'موكل تجريبي', opponent: 'خصم تجريبي', autoNumber: '111222333', code: '77', lawyer: 'مستشار أول', date: '', procedures: [], revision: 0 } });
assert.ok(saved.revision, 'The case is saved');

// The office's approver and reviewer are set by the owner.
const people = (await paper(admin.token, 'settings')).people;
const id = name => people.find(p => p.name === name).id;
await assert.rejects(() => paper(advisorA.token, 'save_settings', { approver: id('chief') }), e => e.code === '42501', 'Only the owner or a manager');
await paper(admin.token, 'save_settings', { approver: id('chief'), reviewer: id('chief') });
assert.equal((await paper(advisorA.token, 'settings')).reviewer.name, 'chief');

// A note is a draft until it is sent; sent, it is ready to print at once (no approval or review). Anyone who sees the
// case may fill it; others may not see it.
const draftNote = await paper(viewer.token, 'save', { paper: { caseId: 'paper-case', kind: 'note', title: 'نوتة حضور', sittingDate: '2026-12-10', fields: { requests: 'نطلب أجلاً' } } });
assert.equal(draftNote.status, 'draft', 'A new note waits to be sent');
assert.deepEqual((await paper(clerk.token, 'inbox')).ready, [], 'The secretaries do not see an unsent note');
const note = await paper(viewer.token, 'send', { id: draftNote.id, revision: draftNote.revision });
assert.equal(note.status, 'ready', 'A note needs no approval');
assert.deepEqual((await paper(clerk.token, 'inbox')).ready.map(x => x.id), [note.id], 'Sent, it is in the secretaries\' list');
await assert.rejects(() => paper(advisorB.token, 'get', { id: note.id }), e => e.code === '42501', 'Not his case');
await assert.rejects(() => paper(viewer.token, 'save', { paper: { caseId: 'paper-case', kind: 'bundle', fields: {} } }), e => e.code === '42501', 'Read-only accounts make notes only');
const noteAfter = await paper(advisorA.token, 'save', { paper: { id: note.id, revision: note.revision, fields: { requests: 'نطلب أجلاً', decision: 'تأجيل' } } });
assert.equal(noteAfter.status, 'ready', 'Writing the result keeps it where it stands');
const notePrinted = await paper(clerk.token, 'printed', { id: note.id });
assert.equal(notePrinted.status, 'printed', 'Printing a note marks it printed');
assert.deepEqual((await paper(clerk.token, 'inbox')).ready, [], 'And it leaves the list');
await assert.rejects(() => paper(advisorA.token, 'save', { paper: { id: note.id, revision: noteAfter.revision, fields: {} } }), e => e.code === 'PT409', 'A stale copy is refused');

// A bundle: draft → approval → review → ready → printed, with a return on the way.
let b = await paper(advisorA.token, 'save', { paper: { caseId: 'paper-case', kind: 'bundle', title: 'حافظة مستندات', fields: { rows: [{ subject: 'صورة عقد', pages: '2' }] } } });
assert.equal(b.status, 'draft'); assert.equal(b.approver.name, 'chief');
await assert.rejects(() => paper(advisorA.token, 'approve', { id: b.id }), e => e.code === '42501', 'Not before it is sent');
b = await paper(advisorA.token, 'send', { id: b.id, revision: b.revision });
assert.equal(b.status, 'approval');
let inbox = await paper(chief.token, 'inbox');
assert.deepEqual(inbox.approve.map(x => x.id), [b.id], 'The approver sees it');
assert.equal(inbox.approve[0].caseLabel, '77 · 111222333 · موكل تجريبي ضد خصم تجريبي');
await assert.rejects(() => paper(advisorA.token, 'approve', { id: b.id }), e => e.code === '42501', 'The author does not approve his own');
await assert.rejects(() => paper(chief.token, 'return', { id: b.id, note: '' }), /اكتب/, 'A return says why');
b = await paper(chief.token, 'return', { id: b.id, note: 'أضف المستند الثاني' });
assert.equal(b.status, 'draft');
assert.equal((await paper(advisorA.token, 'inbox')).returned[0].lastNote.note, 'أضف المستند الثاني', 'The author sees why');
b = await paper(advisorA.token, 'save', { paper: { id: b.id, revision: b.revision, fields: { rows: [{ subject: 'صورة عقد', pages: '2' }, { subject: 'كشف حساب', pages: '1' }] } } });
b = await paper(advisorA.token, 'send', { id: b.id });
b = await paper(chief.token, 'save', { paper: { id: b.id, revision: b.revision, fields: { ...b.fields, note: 'تصحيح' } } });
assert.equal(b.status, 'approval', 'The approver corrects it without sending it back');
b = await paper(chief.token, 'approve', { id: b.id });
assert.equal(b.status, 'review');
assert.deepEqual((await paper(clerk.token, 'inbox')).ready, [], 'Nothing to print yet');
b = await paper(chief.token, 'review', { id: b.id });
assert.equal(b.status, 'ready');
inbox = await paper(clerk.token, 'inbox');
assert.equal(inbox.printer, true); assert.deepEqual(inbox.ready.map(x => x.id), [b.id], 'The secretary sees it ready to print');
assert.equal((await paper(clerk.token, 'get', { id: b.id })).fields.rows.length, 2, 'And may open it without the case');
assert.deepEqual((await paper(advisorB.token, 'inbox')).ready, [], 'Not a printer');
b = await paper(clerk.token, 'printed', { id: b.id });
assert.equal(b.status, 'printed'); assert.equal(b.printedBy, 'clerk');
assert.deepEqual((await paper(clerk.token, 'inbox')).ready, []);
{const done=(await paper(clerk.token, 'inbox')).printed;
 assert.deepEqual(done.map(x => [x.id, x.kind]), [[b.id, b.kind], [note.id, 'note']], 'What was printed, newest first, with its kind');
 assert.ok(done.every(x => x.printedAt && x.printedBy === 'clerk'), 'When and by whom');
 assert.deepEqual((await paper(advisorB.token, 'inbox')).printed, [], 'Only those who print see the list');}
{const found=await paper(clerk.token, 'printed_search', { q: '111222333' });
 assert.deepEqual(found.map(x => x.id), [b.id, note.id], 'Searched by the case, every print of its papers');
 assert.deepEqual((await paper(clerk.token, 'printed_search', { q: '111222333', kind: 'note' })).map(x => x.id), [note.id], 'Of one kind');
 assert.deepEqual(await paper(clerk.token, 'printed_search', { q: 'لا يوجد' }), [], 'Nothing printed for it');
 await assert.rejects(() => paper(advisorB.token, 'printed_search', { q: '111222333' }), e => e.code === '42501', 'Only those who print');}
// Changed after printing by the case's people, it goes back to draft.
b = await paper(advisorA.token, 'save', { paper: { id: b.id, revision: b.revision, fields: { rows: [] } } });
assert.equal(b.status, 'draft'); assert.equal(b.log.at(-1).action, 'reopen');
// The owner re-assigns who approves this one.
b = await paper(admin.token, 'assign', { id: b.id, approver: id('advisor_b') });
assert.equal(b.approver.name, 'advisor_b');
assert.equal((await paper(advisorA.token, 'list', { caseId: 'paper-case' })).papers.length, 2);

// The handover: advisor A goes on leave; advisor B sees his cases only once he confirms, and not after it ends.
const cases = async t => { const r = await local(t.token, 'cases_page', { offset: 0 }); return (Array.isArray(r) ? r : r.cases || r.rows || []).map(c => c.id); };
assert.ok((await cases(advisorA)).includes('paper-case'), 'A sees his own case');
assert.ok(!(await cases(advisorB)).includes('paper-case'), 'B does not see A\'s case');
const h = await paper(advisorA.token, 'handover_create', { to: id('advisor_b'), starts: '2026-01-01', note: 'إجازة' });
assert.ok(!(await cases(advisorB)).includes('paper-case'), 'Not before B confirms');
assert.equal((await paper(advisorB.token, 'inbox')).handovers.length, 1, 'B is asked to confirm');
await assert.rejects(() => paper(advisorA.token, 'handover_answer', { id: h.id, accept: true }), e => e.code === '42501', 'Only B confirms');
await paper(advisorB.token, 'handover_answer', { id: h.id, accept: true });
assert.ok((await cases(advisorB)).includes('paper-case'), 'B sees A\'s case while it lasts');
assert.equal((await paper(advisorB.token, 'get', { id: note.id })).id, note.id, 'And its papers');
await assert.rejects(() => paper(advisorA.token, 'handover_create', { to: id('chief'), starts: '2026-02-01' }), /تسليم آخر/, 'One at a time');
// The staff page still shows and saves only what B was given.
const bRow = (await office(admin.token, 'context')).members.find(m => m.username === 'advisor_b');
assert.deepEqual(bRow.permissions.lawyerNames, ['مستشار ثان'], 'The handover is not part of B\'s saved access');
await paper(advisorA.token, 'handover_end', { id: h.id });
assert.ok(!(await cases(advisorB)).includes('paper-case'), 'Ended: back to his own cases');
// The writer chooses who approves and reviews while it is a draft (owner, 10 December 2026: the writer «wanted to make it
// so that etemad is for him but he was surprised it switched to mohammed yehea»); once sent, only a manager changes them.
{let m = await paper(advisorA.token, 'save', { paper: { caseId: 'paper-case', kind: 'memo', title: 'مذكرة', fields: {} } });
 assert.equal(m.approver.name, 'chief', 'The office default first');
 await assert.rejects(() => paper(viewer.token, 'assign', { id: m.id, approver: id('viewer') }), e => e.code === '42501', 'Not by a read-only account');
 m = await paper(advisorA.token, 'assign', { id: m.id, approver: id('advisor_a') });
 assert.equal(m.approver.name, 'advisor_a', 'The writer picks himself');
 m = await paper(advisorA.token, 'send', { id: m.id });
 assert.equal(m.status, 'approval'); assert.equal(m.approver.name, 'advisor_a', 'Sending keeps the choice');
 await assert.rejects(() => paper(advisorA.token, 'assign', { id: m.id, approver: id('chief') }), e => e.code === '42501', 'Not after it is sent');
 await paper(admin.token, 'delete', { id: m.id });}
// A contract goes through the same approval and review (owner, 12 December 2026).
{let k = await paper(advisorA.token, 'save', { paper: { caseId: 'paper-case', kind: 'contract', title: 'عقد', fields: {} } });
 assert.equal(k.kind, 'contract');
 k = await paper(advisorA.token, 'send', { id: k.id });
 assert.equal(k.status, 'approval', 'Sent for approval like a memo');
 await paper(admin.token, 'delete', { id: k.id });}
await assert.rejects(() => paper(advisorA.token, 'save', { paper: { caseId: 'paper-case', kind: 'lease', fields: {} } }), /نوع/, 'Only the known kinds');
// The first sitting's papers (owner, 23 December 2026): made from the claim's payment order in التحصيل.
{
  const { firstSittingDate, orderRows, makeFirstPapers } = await import('../lib/first-sitting.ts');
  await db.exec('reset role');
  await db.exec(fs.readFileSync('supabase/migrations/20270219000000_first_sitting.sql', 'utf8'));
  const owner = (await db.query("select id from mawatheeq_private.accounts where username='admin'")).rows[0].id;
  const file = async (company, account, defendant, extra, delivery) => {
    const id = (await db.query("insert into mawatheeq_private.department_records(id,workspace,kind,payload,created_by,updated_by) values(gen_random_uuid(),'collections','file',$1,$2,$2) returning id",
      [JSON.stringify({ company, account, defendant, amount: '708.440', phone: '99990000', orderNumber: '500111/2026', demandDate: '2026-03-31', statementDate: '2026-03-01', evidence: [], ...extra }), owner])).rows[0].id;
    if (delivery) await db.query('insert into mawatheeq_private.collection_deliveries(record_id,delivery,set_by) values($1,$2,$3)', [id, delivery, owner]);
  };
  await file('شركة الاتصالات المتنقلة Zain', '3613114', 'عبدالله تجريبي سالم', { rejectedDate: '2026-12-01' });
  await file('شركة الاتصالات المتنقلة Zain', '3613115', 'شخص آخر تماماً', { rejectedDate: '2026-12-01' });
  await file('الشركة الوطنية للاتصالات المتنقلة', '1.34306885', 'منى تجريبية فهد', {});
  await file('الشركة الوطنية للاتصالات المتنقلة', '1.34306886', 'منى تجريبية فهد', {}, 'تسليم امر اداء رفض');
  await db.exec('set role anon');
  const mk = async (id, client, opponent, subject, stage = 'ابتدائي') => { await local(admin.token, 'save_case', { case: { id, client, opponent, subject, stage, role: 'مدعيه', autoNumber: '', code: id, lawyer: '', date: '', procedures: [], revision: 0 } }); return { id, client, opponent, subject, stage, role: 'مدعيه', procedures: [] }; };
  const zain = await mk('fs-1', 'شركة الاتصالات المتنقلة Zain', 'عبد الله تجريبی سالم', 'مطالبه بمبلغ708.440د.ك العقد3613114');
  const wrong = await mk('fs-2', 'شركة الاتصالات المتنقلة Zain', 'فلان بن فلان', 'مطالبه بمبلغ708.440د.ك3613115');
  const open = await mk('fs-3', 'الشركة الوطنية للاتصالات المتنقلة Ooredoo', 'منى تجريبية فهد', 'مطالبه بمبلغ1573د.ك1.34306885');
  const batch = await mk('fs-4', 'الشركة الوطنية للاتصالات المتنقلة Ooredoo', 'منى تجريبية فهد', 'مطالبه بمبلغ1573د.ك1.34306886');
  const appeal = await mk('fs-5', 'شركة الاتصالات المتنقلة Zain', 'عبدالله تجريبي سالم', 'مطالبه 3613114', 'استئناف');
  const ask = (action, data) => paper(admin.token, action, data);
  await assert.rejects(() => paper(advisorB.token, 'first_sitting', { caseId: 'fs-1' }), e => e.code === '42501', 'Only who sees the case');
  assert.equal((await ask('first_sitting', { caseId: 'fs-2' })).orders.length, 0, 'Another debtor\'s order is not taken');
  assert.equal((await ask('first_sitting', { caseId: 'fs-3' })).orders[0].refused, false);
  assert.equal((await ask('first_sitting', { caseId: 'fs-4' })).orders[0].refused, true, 'The delivery says it was refused');
  const one = await makeFirstPapers(zain, 'ابتدائي', '2027-01-10', ask);
  assert.deepEqual(one.made.map(p => [p.kind, p.status, p.sittingDate]), [['note', 'draft', '2027-01-10'], ['bundle', 'draft', '2027-01-10']]);
  const rows = one.made[1].fields.rows;
  assert.equal(rows.length, 4); assert.deepEqual(rows.map(r => r.pages), ['2', '1', '2', '1']);
  assert.match(rows[0].subject, /رقم \(3613114\)، الخاص بالرقم \(99990000\)/); assert.match(rows[1].subject, /440\/708 د\.ك/);
  assert.equal(rows[3].subject, 'صورة أمر الأداء رقم (500111 /2026) والذي قضي فيه بالرفض.'); assert.equal(rows[3].date, '2026-12-01');
  assert.equal(one.words, 'أُنشئت نوتة الجلسة الأولى وحافظتها من أمر الأداء.');
  assert.deepEqual(await makeFirstPapers(zain, 'ابتدائي', '2027-01-10', ask), { made: [], words: '' }, 'Never twice');
  const two = await makeFirstPapers(open, 'ابتدائي', '2027-01-10', ask);
  assert.equal(two.made[1].fields.rows[3].subject, 'صورة أمر الأداء رقم (500111 /2026).', 'No result is claimed'); assert.match(two.words, /ما قُضي به في أمر الأداء/);
  assert.match((await makeFirstPapers(batch, 'ابتدائي', '2027-01-10', ask)).words, /أكمل: تاريخ رفض الأمر\./);
  const none = await makeFirstPapers(wrong, 'ابتدائي', '2027-01-10', ask);
  assert.equal(none.made.length, 2); assert.match(none.words, /لا يوجد في التحصيل/);
  assert.deepEqual((await makeFirstPapers(appeal, 'استئناف', '2027-01-10', ask)).made.map(p => p.kind), ['note']);
  assert.ok(!orderRows([{ ...(await ask('first_sitting', { caseId: 'fs-1' })).orders[0] }], 'تظلم من امر اداء').some(r => /بالرفض/.test(r.subject)), 'An objection is to a granted order');
  const s = (date, decision, followup = '', id = date + decision) => ({ id, kind: 'جلسة', date, decision, followup, text: decision });
  assert.equal(firstSittingDate([], s('2026-12-23', 'أول جلسة', '2027-01-10'), '2026-12-23'), '2027-01-10');
  assert.equal(firstSittingDate([], s('2027-01-10', 'تأجيل إداري', '2027-02-10'), '2026-12-23'), '2027-01-10');
  assert.equal(firstSittingDate([], s('2026-12-23', 'تأجيل للإعلان', '2027-01-10'), '2026-12-23'), '', 'Held already: the next is the second');
  assert.equal(firstSittingDate([s('2026-01-01', 'أول جلسة')], s('2026-12-23', 'أول جلسة', '2027-01-10'), '2026-12-23'), '');
  assert.equal(firstSittingDate([s('2026-01-01', 'صدور الحكم')], s('2026-12-23', 'أول جلسة استئناف', '2027-01-10'), '2026-12-23'), '2027-01-10');
}
await db.close();
console.log('Passed «تحضير الملفات»: notes sent straight to the secretaries\' print list by anyone on the case, approver and reviewer chosen by the writer while a draft, papers approved, returned with a reason, reviewed, printed by the secretaries, reopened when changed after printing, re-assigned by the owner; advisors hand their work over only once the other confirms, and the staff page keeps each account\'s own access.');
