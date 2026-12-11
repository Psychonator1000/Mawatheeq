// «سجل النشاط»: sign-ins, sign-outs, switches, failed tries, sections and cases opened, prints, exports and files, read by
// the owner accounts only (owner, 11 December 2026). Synthetic data only.
import fs from 'node:fs'; import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite'; import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated,service_role;grant select,insert,update,delete on storage.objects to anon,authenticated;`);
for (const f of fs.readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort()) await db.exec(fs.readFileSync('supabase/migrations/' + f, 'utf8'));
// Run again: the migrations are safe to repeat.
await db.exec(fs.readFileSync('supabase/migrations/20270124000000_activity_log.sql', 'utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20270125000000_activity_heavy_days.sql', 'utf8'));
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password,display_name) values('log_owner',extensions.crypt('Fixture-password-123',extensions.gen_salt('bf',4)),false,'المالك')");
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts");
await db.exec("insert into mawatheeq_private.offices(name,ip) values('مكتب تجريبي','10.0.0.5');set role anon");
let ip = '';
const rpc = async (name, args) => {
  await db.query("select set_config('request.headers', $1, false)", [ip ? JSON.stringify({ 'x-forwarded-for': ip + ', 172.16.0.9' }) : '']);
  return (await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args)).rows[0].result;
};
const local = (token, action, data = {}) => rpc('mawatheeq_local_request', [token, action, JSON.stringify(data)]);
const office = (token, action, data = {}) => rpc('mawatheeq_office_request', [token, action, JSON.stringify(data)]);
const activity = (token, action, data = {}) => rpc('mawatheeq_activity_request', [token, action, JSON.stringify(data)]);
const login = (username, password = 'Fixture-password-123') => rpc('mawatheeq_local_login', [username, password]);
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuwait' }).format(new Date());
const read = (token, data = {}) => activity(token, 'log_read', { from: today, to: today, ...data });

const owner = await login('log_owner');
const create = async (username, permissions) => {
  await office(owner.token, 'create_member', { username, password: 'Temporary-password-123', permissions });
  const t = await login(username, 'Temporary-password-123');
  await local(t.token, 'password', { currentPassword: 'Temporary-password-123', newPassword: 'Fixture-password-123' });
};
const base = { caseScope: 'all', caseIds: [], canEdit: true, canExport: true };
await create('log_clerk', { ...base, sections: ['cases'] });
await create('log_manager', { ...base, sections: ['cases'], adminPowers: ['staff'] });
const ids = Object.fromEntries((await office(owner.token, 'context')).members.map(m => [m.username, m.id]));

// Failed tries: a wrong password, and a username nobody has.
assert.ok((await login('log_clerk', 'Wrong-password-999')).error);
assert.ok((await login('nobody_here', 'Wrong-password-999')).error);
// The clerk signs in at the office.
ip = '10.0.0.5';
const clerk = await login('log_clerk');
ip = '';
const manager = await login('log_manager');

// What the app reports: a section, a case, a print, an export; an unknown kind and a case nobody has are left out.
const caseBase = { autoNumber: '', client: 'شركة تجريبية', clientGroup: 'شركة تجريبية', opponent: 'خصم تجريبي', date: '', type: '', outcome: '', ruling: '', appealConfirmation: '', procedures: [] };
await local(owner.token, 'save_case', { case: { ...caseBase, id: 'log-1', code: 'LOG-1', revision: 0 } });
ip = '10.0.0.5';
await activity(clerk.token, 'log', { events: [{ kind: 'section', section: 'سجل الأحكام' }, { kind: 'case', caseId: 'log-1' }, { kind: 'case', caseId: 'no-such-case' },
  { kind: 'print', title: 'رول الجلسات' }, { kind: 'export', title: 'القضايا.xlsx' }, { kind: 'drop_table', title: 'x' }] });
ip = '';
await assert.rejects(() => activity(clerk.token, 'log', { events: Array.from({ length: 51 }, () => ({ kind: 'section', section: 'x' })) }), /غير صالح/, 'Fifty at a time');

// Files: written by the file server only, with the address it saw.
await assert.rejects(() => rpc('mawatheeq_activity_service', [clerk.token, 'download', JSON.stringify({ area: 'case', name: 'حكم.pdf' }), '1.2.3.4']), /permission denied/, 'Not with the app\'s key');
await db.exec('reset role;set role service_role');
await rpc('mawatheeq_activity_service', [clerk.token, 'download', JSON.stringify({ area: 'case', name: 'حكم.pdf', caseId: 'log-1' }), '1.2.3.4']);
await rpc('mawatheeq_activity_service', [clerk.token, 'format_disk', '{}', '1.2.3.4']);
await db.exec('reset role;set role anon');

// The owner opens the clerk's account; what is done there says so.
const switched = await office(owner.token, 'switch_user', { id: ids.log_clerk });
await activity(switched.token, 'log', { events: [{ kind: 'section', section: 'التحليل والإحصائيات' }] });
await local(clerk.token, 'logout');

const all = await read(owner.token);
const lines = all.rows.slice().reverse();
const kinds = lines.map(r => r.kind);
for (const k of ['login', 'login_failed', 'section', 'case', 'print', 'export', 'download', 'switch', 'logout']) assert.ok(kinds.includes(k), 'Written: ' + k + ' in ' + kinds);
assert.ok(!kinds.includes('drop_table') && !kinds.includes('format_disk'), 'Unknown kinds are left out');
assert.equal(lines.filter(r => r.kind === 'case').length, 1, 'A case nobody has is left out');
const failed = lines.filter(r => r.kind === 'login_failed');
assert.deepEqual(failed.map(r => r.name || r.detail.username).sort(), ['log_clerk', 'nobody_here'], 'Both failed tries: ' + JSON.stringify(failed));
const clerkLogin = lines.filter(r => r.kind === 'login' && r.userId === ids.log_clerk).at(-1);
assert.equal(clerkLogin.office, 'مكتب تجريبي', 'Where: the office of that address');
const caseLine = lines.find(r => r.kind === 'case');
assert.match(caseLine.detail.case, /LOG-1/, 'The case named');
const download = lines.find(r => r.kind === 'download');
assert.deepEqual([download.ip, download.office, download.detail.name, download.detail.area], ['1.2.3.4', null, 'حكم.pdf', 'case'], 'The file and where from');
const sw = lines.find(r => r.kind === 'switch');
assert.equal(sw.userId, ids.log_clerk); assert.equal(sw.by, 'المالك', 'Who opened the account');
assert.equal(lines.find(r => r.kind === 'section' && r.detail.section === 'التحليل والإحصائيات').by, 'المالك', 'Done in a switched account');
const clerkLine = all.people.find(p => p.userId === ids.log_clerk);
assert.deepEqual([clerkLine.failed, clerkLine.cases, clerkLine.downloads, clerkLine.outs, clerkLine.outside], [1, 1, 1, 2, 0], 'The clerk\'s day: ' + JSON.stringify(clerkLine));
assert.ok(all.people.some(p => p.userId === null && p.failed === 1), 'Tries with a username nobody has');

const sign = await read(owner.token, { kind: 'sign' });
assert.ok(sign.rows.every(r => ['login', 'switch', 'logout', 'login_failed'].includes(r.kind)) && sign.rows.length >= 5, 'Sign-ins only');
const one = await read(owner.token, { actorId: ids.log_clerk, kind: 'out' });
assert.deepEqual(one.rows.map(r => r.kind).sort(), ['export', 'print'], 'One person, prints and exports');

// Nobody else reads it: not an admin who manages staff, not an account opened by «switch».
await assert.rejects(() => read(manager.token), /لمالك المكتب/, 'Not for admins');
await assert.rejects(() => read(switched.token), /لمالك المكتب/, 'Not from a switched account');
await assert.rejects(() => read(owner.token, { from: '2025-01-01' }), /سنة/, 'A year at most');

// A second owner (owner, 11 December 2026: «why can't my account be an owner»): reads the log, and no admin can change it.
await db.exec(`reset role;update public.mawatheeq_members set role='owner' where user_id='${ids.log_manager}';set role anon`);
const second = await login('log_manager');
assert.ok((await read(second.token)).rows.length, 'A second owner reads it');
await assert.rejects(() => office(owner.token, 'set_member_access', { id: ids.log_manager, revision: 0, permissions: { ...base, sections: [] } }), /محفوظ/, 'An owner\'s access is never changed by anyone else');
await assert.rejects(() => office(owner.token, 'switch_user', { id: ids.log_manager }), /الموظفين فقط/, 'Nor opened by switch');
// A heavy day: 50 cases opened or 20 files taken in one day is named; an ordinary day is not.
assert.deepEqual(all.limits, { cases: 50, downloads: 20, outs: 20 });
assert.deepEqual(clerkLine.heavy, [], 'An ordinary day');
await db.exec(`reset role;insert into mawatheeq_private.activity_log(user_id,kind,detail) select '${ids.log_clerk}','case',jsonb_build_object('caseId','bulk-'||i) from generate_series(1,49) i;
insert into mawatheeq_private.activity_log(user_id,kind,detail) select '${ids.log_clerk}','download','{"area":"case"}' from generate_series(1,19);set role anon`);
const heavy = (await read(owner.token)).people.find(p => p.userId === ids.log_clerk).heavy;
assert.deepEqual(heavy.map(h => [h.day, h.cases, h.downloads]), [[today, 50, 20]], 'The day named with its counts: ' + JSON.stringify(heavy));
assert.deepEqual((await read(owner.token)).people.find(p => p.userId === ids.log_manager).heavy, [], 'Not someone else');
console.log('Passed activity log: sign-ins, failed tries, switches, sign-outs, sections, cases, prints, exports and files, with the office and the heavy days, for the owners only.');
