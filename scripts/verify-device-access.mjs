import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

// Full access only from the office (owner, 10 December 2026): each employee's main computer, at an office's internet
// address; anywhere else, phones included, the account's «away» permissions; admins are never limited.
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
await db.exec(fs.readFileSync('supabase/migrations/20270122000000_device_access.sql', 'utf8'));
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('admin',extensions.crypt($1,extensions.gen_salt('bf',4)),false)", ['Fixture-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts;set role anon");
// Each call comes from an internet address, as the server sees it.
let ip = '10.0.0.1';
const rpc = async (name, args) => {
  await db.query("select set_config('request.headers', $1, false)", [ip ? JSON.stringify({ 'x-forwarded-for': ip + ', 172.16.0.9' }) : '']);
  return (await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args)).rows[0].result;
};
const local = (token, action, data = {}) => rpc('mawatheeq_local_request', [token, action, JSON.stringify(data)]);
const office = (token, action, data = {}) => rpc('mawatheeq_office_request', [token, action, JSON.stringify(data)]);
const device = (token, action, data = {}) => rpc('mawatheeq_device_request', [token, action, JSON.stringify(data)]);
const login = (username, password = 'Fixture-password-123') => rpc('mawatheeq_local_login', [username, password]);
const key = n => String(n).repeat(64).slice(0, 64);
const admin = await login('admin');
const base = { caseScope: 'all', caseIds: [], canEdit: true, canExport: true };
const create = async (username, permissions) => {
  await office(admin.token, 'create_member', { username, password: 'Temporary-password-123', permissions });
  const t = await login(username, 'Temporary-password-123');
  await local(t.token, 'password', { currentPassword: 'Temporary-password-123', newPassword: 'Fixture-password-456' });
  return username;
};
await create('clerk', { ...base, sections: ['cases', 'work', 'secretary'] });
await create('manager', { ...base, sections: ['cases'], adminPowers: ['staff'] });
const signIn = async (user, deviceKey, mobile = false) => {
  const s = await login(user, 'Fixture-password-456');
  const status = await device(s.token, 'bind', { key: deviceKey, label: mobile ? 'iPhone · Safari' : 'Windows · Chrome', mobile });
  return { token: s.token, status };
};
const sections = async token => (await local(token, 'access')).sections.slice().sort();

// The office's line, typed by an admin here; normally followed from the office computer program.
const clerkPlain = await login('clerk', 'Fixture-password-456');
await assert.rejects(() => device(clerkPlain.token, 'overview'), e => e.code === '42501', 'Only admins manage offices');
await device(admin.token, 'save_office', { name: 'مكتب الكويت', ip: '10.0.0.1' });

// The first computer at the office is his main one by itself; a phone, even on the office Wi-Fi, is not.
const pc = await signIn('clerk', key('a'));
assert.equal(pc.status.status, 'main');
assert.equal(pc.status.away, false);
assert.equal(pc.status.office, 'مكتب الكويت');
const phone = await signIn('clerk', key('b'), true);
assert.equal(phone.status.status, 'other');
assert.equal(phone.status.away, true);
// Not enforced yet: devices register, nothing is limited.
assert.deepEqual(await sections(phone.token), ['cases', 'secretary', 'work']);
// Only the owner turns the limit on.
const managerSession = await signIn('manager', key('d'));
await assert.rejects(() => device(managerSession.token, 'enforce', { on: true }), e => e.code === '42501');
await device(admin.token, 'enforce', { on: true });

// Enforced: the main computer at the office has everything; the phone has nothing until away permissions are chosen.
assert.deepEqual(await sections(pc.token), ['cases', 'secretary', 'work']);
assert.deepEqual(await sections(phone.token), []);
await assert.rejects(() => local(phone.token, 'cases_page'), e => e.code === '42501', 'The phone reads no cases');
await db.exec('reset role');
const clerkId = (await db.query("select id from mawatheeq_private.accounts where username='clerk'")).rows[0].id;
await db.exec('set role anon');
// The set for outside the office is a whole set of its own, chosen on the same screen: here the cases of one code only.
await local(admin.token, 'save_case', { case: { id: 'c-77', client: 'موكل', opponent: 'خصم', code: '77', autoNumber: '700000001', date: '', procedures: [], revision: 0 } });
await local(admin.token, 'save_case', { case: { id: 'c-88', client: 'موكل', opponent: 'خصم', code: '88', autoNumber: '800000001', date: '', procedures: [], revision: 0 } });
await assert.rejects(() => device(admin.token, 'save_away', { userId: clerkId, away: { sections: ['nowhere'], caseScope: 'all', caseIds: [], canEdit: false, canExport: false } }));
const savedAway = await device(admin.token, 'save_away', { userId: clerkId, away: { sections: ['work', 'cases'], caseScope: 'selected', caseIds: [], caseFilters: { code: '77' }, canEdit: false, canExport: true, adminPowers: ['staff'] } });
assert.deepEqual(savedAway.away.caseIds, ['c-77'], 'The filter\'s cases now');
const away = await local(phone.token, 'access');
assert.deepEqual(away.sections, ['work', 'cases']);
assert.equal(away.canEdit, false);
assert.equal(away.canExport, true);
assert.deepEqual(away.adminPowers, [], 'Never admin powers outside');
assert.equal(away.away, true);
assert.deepEqual((await local(phone.token, 'cases_page')).map(c => c.id), ['c-77'], 'Outside: only the cases chosen for outside');
assert.deepEqual((await local(pc.token, 'cases_page')).map(c => c.id).sort(), ['c-77', 'c-88'], 'Inside: all his cases');
// A case that comes to match the outside filter joins its list.
await local(admin.token, 'save_case', { case: { ...(await local(admin.token, 'cases_page')).find(c => c.id === 'c-88').payload, id: 'c-88', code: '77', revision: (await local(admin.token, 'cases_page')).find(c => c.id === 'c-88').revision } });
assert.deepEqual((await local(phone.token, 'cases_page')).map(c => c.id).sort(), ['c-77', 'c-88']);
await device(admin.token, 'save_away', { userId: clerkId, away: { sections: ['work'], caseScope: 'selected', caseIds: [], canEdit: false, canExport: true } });

// The main computer taken home is limited there, and whole again back at the office.
ip = '5.5.5.5';
assert.deepEqual(await sections(pc.token), ['work']);
ip = '10.0.0.1';
assert.deepEqual(await sections(pc.token), ['cases', 'secretary', 'work']);
// A request relayed by the server's own functions carries no visitor's address: the session's last state stands.
ip = '5.5.5.5'; await sections(phone.token); ip = '';
assert.deepEqual(await sections(phone.token), ['work']);
ip = '10.0.0.1';

// Admins are never limited: the owner and the staff manager from home, on any device.
ip = '8.8.8.8';
assert.equal((await device(admin.token, 'status')).away, false);
assert.equal((await local(managerSession.token, 'access')).away, undefined);
ip = '10.0.0.1';

// A new computer at the office is not his main one: he asks, an admin approves, the old one is retired.
const newPc = await signIn('clerk', key('c'));
assert.equal(newPc.status.status, 'other');
assert.deepEqual(await sections(newPc.token), ['work']);
assert.equal((await device(newPc.token, 'request')).requested, true);
const overview = await device(managerSession.token, 'overview');
assert.equal(overview.requests.length, 1);
assert.equal(overview.requests[0].user, 'clerk');
await device(managerSession.token, 'approve', { id: overview.requests[0].id });
assert.deepEqual(await sections(newPc.token), ['cases', 'secretary', 'work']);
assert.deepEqual(await sections(pc.token), ['work'], 'The old computer is retired');
const list = await device(admin.token, 'devices', { userId: clerkId });
assert.deepEqual(list.devices.map(d => d.status).sort(), ['main', 'other']);

// The limit is the requester's only: a colleague's access read in the same request is his own.
await db.exec('reset role');
const colleague = await db.query("select set_config('mawatheeq.away_user', (select id::text from mawatheeq_private.accounts where username='clerk'), false), mawatheeq_private.access_for((select id from mawatheeq_private.accounts where username='manager'))->'sections' s");
assert.deepEqual(colleague.rows[0].s, ['cases']);
await db.exec("select set_config('mawatheeq.away_user', '', false)");

// Who is where: each person's device of the last half hour, a phone or a computer, at an office or not.
const where = await device(admin.token, 'presence');
assert.equal(where[clerkId].mobile, false);

// The office computer program keeps its office's address: the line changes, the office follows.
const adminId = (await db.query("select id from mawatheeq_private.accounts where username='admin'")).rows[0].id;
const bridge = (await db.query("insert into mawatheeq_private.file_bridges(name,key_hash,created_by) values('جهاز مكتب الكويت',extensions.digest($1,'sha256'),$2) returning id", [key('f'), adminId])).rows[0].id;
await db.query("update mawatheeq_private.offices set bridge_id=$1", [bridge]);
await db.exec('set role anon');
ip = '10.0.0.77';
await rpc('mawatheeq_files_bridge', [key('f'), 'hello', '{}']);
assert.equal((await device(admin.token, 'overview')).offices[0].ip, '10.0.0.77');
assert.deepEqual(await sections(newPc.token), ['cases', 'secretary', 'work'], 'His main computer at the office\'s new address');
ip = '10.0.0.1';
assert.deepEqual(await sections(newPc.token), ['work'], 'The old address is no office now');

// A read-only request (the staff activity page) from a new address still answers.
ip = '9.9.9.9';
assert.ok(await rpc('mawatheeq_activity_request', [managerSession.token, 'case_activity', JSON.stringify({ from: '2026-12-01', to: '2026-12-10' })]));
ip = '10.0.0.1';

// Turned off again, nobody is limited.
await device(admin.token, 'enforce', { on: false });
assert.deepEqual(await sections(phone.token), ['cases', 'secretary', 'work']);
await db.close();
console.log('device access ok');
