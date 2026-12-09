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

// A note is ready at once and anyone who sees the case may fill it; others may not see it.
const note = await paper(viewer.token, 'save', { paper: { caseId: 'paper-case', kind: 'note', title: 'نوتة حضور', sittingDate: '2026-12-10', fields: { requests: 'نطلب أجلاً' } } });
assert.equal(note.status, 'ready', 'A note needs no approval');
await assert.rejects(() => paper(advisorB.token, 'get', { id: note.id }), e => e.code === '42501', 'Not his case');
await assert.rejects(() => paper(viewer.token, 'save', { paper: { caseId: 'paper-case', kind: 'bundle', fields: {} } }), e => e.code === '42501', 'Read-only accounts make notes only');
const noteAfter = await paper(advisorA.token, 'save', { paper: { id: note.id, revision: note.revision, fields: { requests: 'نطلب أجلاً', decision: 'تأجيل' } } });
assert.equal(noteAfter.status, 'ready');
await assert.rejects(() => paper(advisorA.token, 'save', { paper: { id: note.id, revision: note.revision, fields: {} } }), e => e.code === 'PT409', 'A stale copy is refused');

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
await db.close();
console.log('Passed «تحضير الملفات»: notes ready at once for anyone on the case, papers approved, returned with a reason, reviewed, printed by the secretaries, reopened when changed after printing, re-assigned by the owner; advisors hand their work over only once the other confirms, and the staff page keeps each account\'s own access.');
