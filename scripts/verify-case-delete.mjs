// Deleting a case for good (owner's boss, 20 December 2026), on an in-memory database with every migration and synthetic
// data: owners only, a reason and the typed code, refused while money is recorded against it, everything that belongs to it
// gone with it, a log kept for good, and a restore within 30 days that puts it all back.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
alter table storage.objects enable row level security; grant usage on schema storage to anon,authenticated,service_role;
grant select,insert,update,delete on storage.objects to anon,authenticated;`);
for (const file of fs.readdirSync('supabase/migrations').filter(x => x.endsWith('.sql')).sort()) await db.exec(fs.readFileSync('supabase/migrations/' + file, 'utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20270203000000_case_delete.sql', 'utf8'));
const PW = 'Synthetic-password-123';
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('owner',extensions.crypt($1,extensions.gen_salt('bf',4)),false)", [PW]);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts; set role anon");
const rpc = async (name, args) => (await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args)).rows[0].result;
const owner = (await rpc('mawatheeq_local_login', ['owner', PW])).token;
const local = (t, action, data) => rpc('mawatheeq_local_request', [t, action, JSON.stringify(data)]);
const office = (t, action, data = {}) => rpc('mawatheeq_office_request', [t, action, JSON.stringify(data)]);
const del = (t, action, data = {}) => rpc('mawatheeq_case_delete_request', [t, action, JSON.stringify(data)]);
const direct = async (sql, args = []) => { await db.exec('reset role'); try { return (await db.query(sql, args)).rows; } finally { await db.exec('set role anon'); } };
// An admin with every power but not an owner.
await office(owner, 'create_member', { username: 'deputy', password: 'Temporary-password-123', permissions: { sections: ['cases', 'work'], caseScope: 'all', caseIds: [], canEdit: true, canExport: true, adminPowers: ['staff', 'settings'] } });
const t0 = (await rpc('mawatheeq_local_login', ['deputy', 'Temporary-password-123'])).token;
await local(t0, 'password', { currentPassword: 'Temporary-password-123', newPassword: PW });
const deputy = (await rpc('mawatheeq_local_login', ['deputy', PW])).token;
const me = (await office(owner, 'context')).user.id;
const save = (id, extra = {}) => local(owner, 'save_case', { case: { id, code: id, client: 'موكل تجريبي', opponent: 'خصم تجريبي', revision: 0, ...extra } });
await save('DEL-1', { notes: 'قضية للحذف' });
await local(owner, 'save_case', { case: { ...(await local(owner, 'case_full', { id: 'DEL-1' })).payload, revision: 1, notes: 'تعديل' } });
await save('KEEP-1');
const work = (id, caseId) => office(owner, 'save_work', { item: { id, revision: 0, caseId, title: 'عمل ' + id, kind: 'task', dueDate: '2026-12-21', dueTime: '', assigneeId: me, priority: 'normal', status: 'open', location: '', notes: '', completionNote: '' } });
await work('11111111-1111-4111-8111-111111111111', 'DEL-1'); await work('22222222-2222-4222-8222-222222222222', 'KEEP-1');
await rpc('mawatheeq_comment_request', [owner, 'post', JSON.stringify({ targetType: 'case', targetId: 'DEL-1', body: 'تعليق على القضية', mentions: [] })]);
await rpc('mawatheeq_comment_request', [owner, 'post', JSON.stringify({ targetType: 'work', targetId: '11111111-1111-4111-8111-111111111111', body: 'تعليق على المهمة', mentions: [] })]);
const archiveFile = (await direct("select id from mawatheeq_private.department_records where workspace='archive' and case_id='DEL-1' limit 1"))[0]?.id
  || (await direct("insert into mawatheeq_private.department_records(id,workspace,kind,case_id,payload,revision,archived,created_by,updated_by) values(gen_random_uuid(),'archive','file','DEL-1','{\"number\":\"DEL-1\",\"title\":\"x\"}',1,false,$1,$1) returning id", [me]))[0].id;
const counts = async () => (await direct(`select (select count(*) from public.mawatheeq_cases where id='DEL-1')::int c,
  (select count(*) from mawatheeq_private.work_items where payload->>'caseId'='DEL-1')::int w,
  (select count(*) from mawatheeq_private.comments where target_id in ('DEL-1','11111111-1111-4111-8111-111111111111'))::int m,
  (select count(*) from mawatheeq_private.case_changes where case_id='DEL-1')::int h,
  (select count(*) from mawatheeq_private.work_changes where work_id='11111111-1111-4111-8111-111111111111')::int wh,
  (select case_id from mawatheeq_private.department_records where id=$1) a`, [archiveFile]))[0];
const before = await counts();
assert.deepEqual([before.c, before.w, before.m, before.a], [1, 1, 2, 'DEL-1']); assert.ok(before.h >= 2 && before.wh >= 1);
try {
  // Owners only, even an admin with every power.
  await assert.rejects(del(deputy, 'check', { id: 'DEL-1' }), e => e.code === '42501');
  await assert.rejects(del(deputy, 'delete', { id: 'DEL-1', reason: 'سبب', confirm: 'DEL-1' }), e => e.code === '42501');
  const check = await del(owner, 'check', { id: 'DEL-1' });
  assert.deepEqual([check.blocked, check.work, check.comments], [[], 1, 1]);
  await assert.rejects(del(owner, 'delete', { id: 'DEL-1', reason: '', confirm: 'DEL-1' }), /سبب الحذف/);
  await assert.rejects(del(owner, 'delete', { id: 'DEL-1', reason: 'أُدخلت مرتين', confirm: 'DEL-2' }), /اكتب كود القضية «DEL-1»/);
  // Money recorded against it: refused, and the reason says what.
  await rpc('mawatheeq_finance_request', [owner, 'save_contract', JSON.stringify({ contract: { side: 'income', partyKind: 'company', party: 'شركة', title: 'عقد', startDate: '2026-12-01', amount: '100', frequency: 'once', caseIds: ['KEEP-1'] } })]);
  assert.deepEqual((await del(owner, 'check', { id: 'KEEP-1' })).blocked, ['عقد أتعاب في المحاسبة']);
  await assert.rejects(del(owner, 'delete', { id: 'KEEP-1', reason: 'سبب', confirm: 'KEEP-1' }), /لا تُحذف القضية وعليها: عقد أتعاب في المحاسبة/);
  // Deleted: the case and what is its alone; the paper file stays in the archive, unlinked; another case untouched.
  const gone = await del(owner, 'delete', { id: 'DEL-1', reason: '  أُدخلت مرتين   بالخطأ ', confirm: 'DEL-1' });
  assert.equal(gone.code, 'DEL-1');
  const after = await counts();
  assert.deepEqual([after.c, after.w, after.m, after.h, after.wh, after.a], [0, 0, 0, 0, 0, null]);
  await assert.rejects(local(owner, 'case_full', { id: 'DEL-1' }));
  assert.equal((await direct("select count(*)::int n from mawatheeq_private.work_items where payload->>'caseId'='KEEP-1'"))[0].n, 1, 'Another case keeps its own');
  // The log: what, why, who and when, kept for good.
  let log = await del(owner, 'list');
  assert.equal(log.length, 1); assert.deepEqual([log[0].code, log[0].client, log[0].reason, log[0].by, log[0].canRestore], ['DEL-1', 'موكل تجريبي', 'أُدخلت مرتين بالخطأ', 'owner', true]);
  assert.ok(Date.parse(log[0].at) && Date.parse(log[0].until));
  await assert.rejects(del(deputy, 'list'), e => e.code === '42501');
  // Restored within 30 days: all of it, as it was, and the paper file linked again.
  const back = await del(owner, 'restore', { id: log[0].id });
  assert.equal(back.caseId, 'DEL-1');
  const again = await counts();
  assert.deepEqual([again.c, again.w, again.m, again.a], [1, 1, 2, 'DEL-1']); assert.ok(again.h >= before.h && again.wh === before.wh);
  assert.equal((await local(owner, 'case_full', { id: 'DEL-1' })).payload.notes, 'تعديل');
  await assert.rejects(del(owner, 'restore', { id: log[0].id }), /من قبل/);
  log = await del(owner, 'list'); assert.equal(log[0].canRestore, false); assert.ok(log[0].restoredAt);
  // Thirty days on: only the log line is kept, and there is nothing to restore.
  await del(owner, 'delete', { id: 'DEL-1', reason: 'حذف ثانٍ', confirm: 'DEL-1' });
  await direct("update mawatheeq_private.deleted_cases set deleted_at=now()-interval '31 days' where restored_at is null");
  log = await del(owner, 'list');
  assert.equal(log.find(x => x.reason === 'حذف ثانٍ').canRestore, false);
  assert.equal((await direct("select count(*)::int n from mawatheeq_private.deleted_cases where snapshot is not null"))[0].n, 0, 'The copy let go');
  await assert.rejects(del(owner, 'restore', { id: log.find(x => x.reason === 'حذف ثانٍ').id }), /30 يوماً/);
  assert.equal((await direct("select prosecdef from pg_proc where proname='mawatheeq_case_delete_request'"))[0].prosecdef, false);
} finally { await db.close(); }
console.log('Passed case delete: owners only, a reason and the typed code, refused while money is recorded against it, the case and what is its alone deleted (its paper file kept in the archive, unlinked), a log kept for good, restored whole within 30 days, and after that only the log line.');
