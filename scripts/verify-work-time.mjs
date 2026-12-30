// «وقت العمل»: the seconds the open app was in use, said with its «ping», read by the week by whoever manages the staff
// (owner, 30 December 2026). Synthetic data only.
import fs from 'node:fs'; import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite'; import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { clockOf, hoursMinutes, hoursShown, nowOf, peopleTime, sittingsWord, usageMeter, weekDays, weekStart } from '../lib/work-time.ts';

// ── Counting in the open app ──
{
  let now = 0, on = true; const m = usageMeter(() => on, () => now), step = (s, active = on) => { now += s * 1000; on = active; m.look(); };
  step(15); step(15.6); assert.equal(m.take(), 30); step(15.6); assert.equal(m.take(), 16, 'What is left of a second is not lost');
  step(10, false); step(40); assert.equal(m.take(), 10, 'Behind another window, or untouched for ten minutes: not counted');
  step(5, true); step(20); assert.equal(m.take(), 20, 'Counted again from the moment of coming back');
  step(4000); assert.equal(m.take(), 0, 'A computer that slept did not work'); step(30); m.back(25); assert.equal(m.take(), 55, 'What could not be sent goes with the next one');
  m.back(600); assert.equal(m.take(), 120, 'Two minutes at most');
}
// ── The week as the page shows it ──
assert.equal(weekStart('2026-12-30'), '2026-12-27'); assert.equal(weekStart('2026-12-27'), '2026-12-27'); assert.equal(weekStart('2027-01-02'), '2026-12-27');
assert.equal(hoursMinutes(24_720), '6:52'); assert.equal(hoursMinutes(59 * 60 + 40), '1:00'); assert.equal(clockOf(495), '8:15 ص'); assert.equal(clockOf(730), '12:10 م'); assert.equal(clockOf(5), '12:05 ص');
assert.deepEqual([1, 2, 3, 11].map(sittingsWord), ['جلسة', 'جلستان', '3 جلسات', '11 جلسة']);
{
  const sit = (day, time, o) => ({ day, time, assigneeId: '', lawyerId: '', counselId: '', ...o });
  const data = { now: '2026-12-30T10:00:00Z', since: '2026-12-28', staff: ['a', 'b', 'c'], seen: { a: { at: '2026-12-30T09:59:20Z', away: false }, b: { at: '2026-12-30T09:59:20Z', away: true }, c: { at: '2026-12-22T09:00:00Z', away: false } },
    last: { a: '2026-12-30T09:59:20Z', b: '2026-12-30T09:46:00Z' }, days: [{ userId: 'a', day: '2026-12-28', seconds: 3600, spells: [[490, 560]] }, { userId: 'a', day: '2026-12-29', seconds: 20, spells: [[600, 601]] }, { userId: 'b', day: '2027-01-02', seconds: 900, spells: [[1200, 1215]] }],
    sittings: [sit('2026-12-28', '09:30', { assigneeId: 'a' }), sit('2026-12-28', '', { counselId: 'a', assigneeId: 'c' }), sit('2026-12-28', '08:30', { lawyerId: 'a' }), sit('2026-12-31', '08:30', { lawyerId: 'a' })] };
  assert.deepEqual(weekDays('2026-12-27', data, '2027-01-02'), ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-02'], 'Saturday only because someone worked on it');
  assert.equal(weekDays('2026-12-27', null, '2026-12-30').length, 5);
  const [a, b, c] = peopleTime(['a', 'b', 'c'], weekDays('2026-12-27', data, '2026-12-30'), data, '2026-12-30', id => id !== 'c');
  assert.deepEqual([a.seconds, a.sittings, a.cells[1].sittings], [3600, 3, [510, 570, null]], 'Given to, or named on; the hour first, and the one without an hour last');
  assert.equal(a.cells[2].seconds, 0, 'Half a minute is the least'); assert.equal(a.cells[4].sittings.length, 0, 'A sitting still ahead is not work yet');
  assert.equal(b.seconds, 900); assert.equal(c.sittings, 0, 'Whoever recorded a sitting did not go to it');
  assert.deepEqual(hoursShown(a.cells), { from: 480, to: 1080, marks: [480, 600, 720, 840, 960, 1080] }); assert.deepEqual(hoursShown(b.cells).to, 21 * 60, 'Wider when someone worked late');
  assert.deepEqual([nowOf('a', data), nowOf('b', data), nowOf('c', data), nowOf('d', data)].map(n => n.state + ' ' + n.words), ['on على التطبيق الآن', 'idle دون استخدام منذ 14 د', 'off آخر استخدام 22/12', 'never لا دخول بعد']);
}

// ── The server ──
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated,service_role;grant select,insert,update,delete on storage.objects to anon,authenticated;`);
for (const f of fs.readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort()) await db.exec(fs.readFileSync('supabase/migrations/' + f, 'utf8'));
// Run again: safe to repeat.
await db.exec(fs.readFileSync('supabase/migrations/20270308000000_work_time.sql', 'utf8'));
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password,display_name) values('time_owner',extensions.crypt('Fixture-password-123',extensions.gen_salt('bf',4)),false,'المالك')");
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts");
const as = async (role, fn) => { await db.exec('set role ' + role); try { return await fn(); } finally { await db.exec('reset role'); } };
const rpc = (name, args) => as('anon', async () => (await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args)).rows[0].result);
const local = (token, action, data = {}) => rpc('mawatheeq_local_request', [token, action, JSON.stringify(data)]);
const office = (token, action, data = {}) => rpc('mawatheeq_office_request', [token, action, JSON.stringify(data)]);
const activity = (token, action, data = {}) => rpc('mawatheeq_activity_request', [token, action, JSON.stringify(data)]);
const daily = (token, action, data = {}) => rpc('mawatheeq_daily_request', [token, action, JSON.stringify(data)]);
const login = (username, password = 'Fixture-password-123') => rpc('mawatheeq_local_login', [username, password]);
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuwait' }).format(new Date());
const owner = await login('time_owner');
const create = async (username, permissions) => {
  await office(owner.token, 'create_member', { username, password: 'Temporary-password-123', permissions });
  const t = await login(username, 'Temporary-password-123');
  await local(t.token, 'password', { currentPassword: 'Temporary-password-123', newPassword: 'Fixture-password-123' });
  return login(username);
};
const base = { caseScope: 'all', caseIds: [], canEdit: true, canExport: true };
const clerk = await create('time_clerk', { ...base, sections: ['secretary'] }), lawyer = await create('time_lawyer', { ...base, sections: ['cases', 'work'] }), manager = await create('time_manager', { ...base, sections: ['cases'], adminPowers: ['staff'] });
const client = await create('time_client', { ...base, canEdit: false, sections: ['cases'] });
const ids = Object.fromEntries((await db.query('select username,id from mawatheeq_private.accounts')).rows.map(r => [r.username, r.id]));
await db.query("update mawatheeq_private.member_access set permissions=permissions||'{\"accountKind\":\"client\"}' where user_id=$1", [ids.time_client]);
const spells = async who => (await db.query('select seconds,extract(epoch from ended_at-started_at)::float long,day::text from mawatheeq_private.work_spells where user_id=$1 order by ended_at', [ids[who]])).rows;
/** The person's time so far, moved back: the next ping comes that many seconds later. */
const wait = (who, secs) => db.query("update mawatheeq_private.work_spells set started_at=started_at-make_interval(secs=>$2),ended_at=ended_at-make_interval(secs=>$2) where user_id=$1", [ids[who], secs]);

// A clerk with no cases at all is counted like anyone.
await daily(clerk.token, 'ping', { away: false, used: 0 }); assert.equal((await spells('time_clerk')).length, 0, 'Opening the app is not yet time');
await daily(clerk.token, 'ping', { away: false, used: 60 }); let s = await spells('time_clerk'); assert.deepEqual([s.length, s[0].seconds, Math.round(s[0].long)], [1, 60, 60]);
await daily(clerk.token, 'ping', { away: false, used: 60 }); assert.equal((await spells('time_clerk'))[0].seconds, 60, 'A second open copy does not count the same minute twice');
await wait('time_clerk', 60); await daily(clerk.token, 'ping', { away: false, used: 60 }); s = await spells('time_clerk'); assert.ok(s.length === 1 && s[0].seconds >= 119 && s[0].seconds <= 121, 'The next minute joins it');
await wait('time_clerk', 240); await daily(clerk.token, 'ping', { away: true, used: 30 }); s = await spells('time_clerk'); assert.ok(s.length === 1 && s[0].seconds <= 151 && s[0].long > 340, 'A short pause stays inside the stretch, uncounted');
await wait('time_clerk', 1200); await daily(clerk.token, 'ping', { away: false, used: 60 }); assert.equal((await spells('time_clerk')).length, 2, 'A long one begins another');
await wait('time_clerk', 3600); await daily(clerk.token, 'ping', { away: false, used: 99999 }); assert.equal((await spells('time_clerk')).at(-1).seconds, 150, 'No more than two and a half minutes at once, whatever is said');
for (const used of ['60', null, -5, {}, 1e300]) await daily(lawyer.token, 'ping', { away: false, used }).catch(() => assert.fail('ping with used=' + JSON.stringify(used)));
assert.equal((await spells('time_lawyer')).length, 1, 'Only a number is read'); await db.query('delete from mawatheeq_private.work_spells where user_id=$1', [ids.time_lawyer]);
await daily(lawyer.token, 'ping', { away: false }); assert.equal((await spells('time_lawyer')).length, 0, 'A copy from before the update still says it is there');
// Yesterday's stretch is not carried into today.
await db.query("insert into mawatheeq_private.work_spells(user_id,day,started_at,ended_at,seconds) values($1,$2::date-1,clock_timestamp()-interval '3 minutes',clock_timestamp()-interval '61 seconds',100)", [ids.time_lawyer, today]);
await daily(lawyer.token, 'ping', { away: false, used: 60 }); s = await spells('time_lawyer'); assert.deepEqual(s.map(x => [x.day === today, x.seconds]), [[false, 100], [true, 60]]);
// Clients, and the owner working inside someone else's account.
assert.ok(client.token); await daily(client.token, 'ping', { away: false, used: 60 }); assert.equal((await spells('time_client')).length, 0, 'A client is not staff');
const inside = await office(owner.token, 'switch_user', { id: ids.time_manager });
assert.ok(inside.token); await daily(inside.token, 'ping', { away: false, used: 60 }); assert.equal((await spells('time_manager')).length, 0, 'Not the time of whoever\'s account it is');

// The sittings: their times alone, once for a case a day, none cancelled.
const hearing = (id, extra) => db.query("insert into mawatheeq_private.work_items(id,payload,created_by,updated_by) values($1,$2,$3,$3)", [id, JSON.stringify({ id, kind: 'hearing', title: 'سر', dueDate: today, dueTime: '09:30', status: 'planned', assigneeId: ids.time_lawyer, ...extra }), ids.time_owner]);
const cols = (await db.query("select data_type from information_schema.columns where table_schema='mawatheeq_private' and table_name='work_items' and column_name='id'")).rows[0].data_type;
const wid = n => cols === 'uuid' ? `00000000-0000-4000-8000-00000000000${n}` : 'time-' + n;
await hearing(wid(1), { caseId: 'c1' }); await hearing(wid(2), { caseId: 'c1', lawyerId: ids.time_lawyer }); await hearing(wid(3), { caseId: 'c2', status: 'cancelled' }); await hearing(wid(4), { caseId: 'c3', kind: 'task' });
const read = (token, data = {}) => activity(token, 'work_time', { from: weekStart(today), to: today, ...data });
const seen = await read(manager.token); assert.equal(JSON.stringify(seen), JSON.stringify({ ...await read(owner.token), now: seen.now }), 'An admin who manages the staff reads what the owner reads');
assert.deepEqual([...seen.staff].sort(), ['time_owner', 'time_clerk', 'time_lawyer', 'time_manager'].map(n => ids[n]).sort(), 'Everyone of the office, whatever the job; no clients');
assert.equal(seen.days.find(d => d.userId === ids.time_clerk && d.day === today)?.spells.length ?? 0, (await spells('time_clerk')).filter(x => x.day === today).length);
assert.deepEqual(seen.sittings, [{ day: today, time: '09:30', assigneeId: ids.time_lawyer, lawyerId: ids.time_lawyer, counselId: '' }]); assert.ok(!JSON.stringify(seen).includes('سر'));
for (const t of [clerk, lawyer]) await assert.rejects(() => read(t.token), /لمسؤول المكتب ومن يدير الموظفين/);
await assert.rejects(() => read(manager.token, { from: '2026-01-01' }), /شهر على الأكثر/);
for (const role of ['anon', 'authenticated']) { await assert.rejects(() => as(role, () => db.query('select * from mawatheeq_private.work_spells')), /permission denied/);
  await assert.rejects(() => as(role, () => db.query("select mawatheeq_private.work_time(current_date,current_date)")), /permission denied/); }
// A connection key's account and a stopped account are not staff.
await office(owner.token, 'set_member_enabled', { id: ids.time_clerk, enabled: false }); assert.ok(!(await read(owner.token)).staff.includes(ids.time_clerk));
console.log('Work time: counted while in use, once however many copies are open, for everyone of the office, and read only by whoever manages the staff.');
await db.close();
