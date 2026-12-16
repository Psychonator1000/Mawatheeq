// Announcements (owner, 16 December 2026: the office's management wants them «in a strip line»; «announcement makers are
// admins only»), end to end on an in-memory database with every migration and synthetic accounts: admins write, change and
// remove them; everyone else in the office sees the running ones and hides each with «اطلعت»; client accounts see none.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { stripItems, LEVELS } from '../lib/announcements.ts';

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
// Run again: nothing changes.
await db.exec(fs.readFileSync('supabase/migrations/20270131000000_announcements.sql', 'utf8'));
const PW = 'Synthetic-password-123';
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('owner',extensions.crypt($1,extensions.gen_salt('bf',4)),false)", [PW]);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts; set role anon");
const rpc = async (name, args) => (await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args)).rows[0].result;
const login = username => rpc('mawatheeq_local_login', [username, PW]);
const owner = await login('owner');
const base = { sections: ['cases'], caseScope: 'all', caseIds: [], canEdit: true, canExport: true };
async function member(username, permissions, display = '') {
  await db.exec('reset role');
  const m = (await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password,display_name) values($1,extensions.crypt($2,extensions.gen_salt('bf',4)),false,$3) returning id", [username, PW, display])).rows[0];
  await db.query("insert into public.mawatheeq_members(user_id,role) values($1,'editor')", [m.id]); await db.exec('set role anon');
  await rpc('mawatheeq_office_request', [owner.token, 'set_member_access', JSON.stringify({ id: m.id, revision: 0, permissions })]);
  return { ...await login(username), id: m.id };
}
const admin = await member('ann_admin', { ...base, adminPowers: ['settings'] }, 'مدير');
const staffer = await member('ann_staff', { ...base, adminPowers: ['staff'] }, 'موظف');
const lawyer = await member('ann_lawyer', base, 'محامٍ');
const client = await member('ann_client', base);
await db.exec(`reset role; update mawatheeq_private.member_access set permissions=permissions||'{"accountKind":"client"}' where user_id='${client.id}'; set role anon`);
const ann = (who, action, data = {}) => rpc('mawatheeq_announcement_request', [who.token, action, JSON.stringify(data)]);
const denied = p => assert.rejects(p, e => e.code === '42501' || /صلاحية|غير مصرح|denied/i.test(e.message));

try {
  // Only admins write: the owner and staff with the settings power; the staff power alone is not enough.
  await denied(ann(staffer, 'save', { level: 'notice', body: 'x' }));
  await denied(ann(lawyer, 'save', { level: 'notice', body: 'x' }));
  assert.equal((await ann(admin, 'active')).canManage, true);
  assert.equal((await ann(staffer, 'active')).canManage, false);
  const today = (await db.query("select ((now() at time zone 'Asia/Kuwait')::date)::text d")).rows[0].d;
  const { id: closed } = await ann(admin, 'save', { level: 'warning', body: '  المكتب   مغلق يوم الخميس  ', endsOn: today });
  const { id: urgent } = await ann(owner, 'save', { level: 'urgent', body: 'اجتماع عاجل الساعة 1' });
  const { id: note } = await ann(admin, 'save', { level: 'notice', body: 'تحديث النظام مساء اليوم' });
  for (const [bad, re] of [[{ level: 'notice', body: '' }, /اكتب نص/], [{ level: 'notice', body: 'x'.repeat(301) }, /اكتب نص/], [{ level: 'loud', body: 'x' }, /درجة/],
    [{ level: 'notice', body: 'x', endsOn: '2020-01-01' }, /مضى/], [{ level: 'notice', body: 'x', endsOn: 'soon' }, /غير صالح/]]) await assert.rejects(ann(admin, 'save', bad), re);

  // Everyone in the office sees them, urgent first; spaces tidied; a client account sees none.
  let seen = await ann(lawyer, 'active');
  assert.deepEqual(seen.items.map(x => x.id), [urgent, closed, note]);
  assert.equal(seen.items[1].body, 'المكتب مغلق يوم الخميس');
  assert.equal(seen.items[0].by, 'owner'); assert.ok(seen.items[0].pinnedUntil, 'An urgent one stays its first day');
  assert.equal(seen.items[1].pinnedUntil, null);
  await denied(ann(client, 'active'));
  await denied(ann(client, 'read', { id: note }));

  // «اطلعت»: for this person only.
  await ann(lawyer, 'read', { id: note }); await ann(lawyer, 'read', { id: note });
  seen = await ann(lawyer, 'active');
  assert.ok(seen.items.find(x => x.id === note).readAt);
  assert.equal((await ann(staffer, 'active')).items.find(x => x.id === note).readAt, null, 'Others still see it');
  const counted = (await ann(admin, 'active')).items.find(x => x.id === note);
  assert.deepEqual([counted.readCount, counted.audience], [1, 4], 'Admins see read 1 of the 4 office accounts (not the client account)');
  assert.equal((await ann(lawyer, 'active')).items[0].readCount, undefined, 'Others do not');
  let who = await ann(admin, 'readers', { id: note });
  assert.deepEqual(who.read.map(x => x.name), ['محامٍ']); assert.ok(Date.parse(who.read[0].at), 'With when they read it');
  assert.ok(who.unread.includes('مدير') && who.unread.includes('موظف') && who.unread.includes('owner'));
  assert.ok(!who.unread.includes('ann_client'), 'Client accounts are not counted');
  await denied(ann(staffer, 'readers', { id: note }));

  // A new level or end date keeps who read it; a new text is read again by everyone.
  await ann(admin, 'save', { id: note, level: 'warning', body: 'تحديث النظام مساء اليوم' });
  assert.ok((await ann(lawyer, 'active')).items.find(x => x.id === note).readAt);
  await ann(admin, 'save', { id: note, level: 'warning', body: 'تحديث النظام مساء الغد' });
  assert.equal((await ann(lawyer, 'active')).items.find(x => x.id === note).readAt, null);

  // Ended (its date passed) or removed: gone from the strip; only admins remove.
  await db.exec(`reset role; update mawatheeq_private.announcements set ends_on=current_date-2 where id='${closed}'; set role anon`);
  await denied(ann(lawyer, 'remove', { id: urgent }));
  await ann(admin, 'remove', { id: urgent });
  await assert.rejects(ann(admin, 'remove', { id: urgent }), /غير موجود/);
  await assert.rejects(ann(lawyer, 'read', { id: urgent }), /غير موجود/);
  assert.deepEqual((await ann(lawyer, 'active')).items.map(x => x.id), [note]);
  await db.exec('reset role');
  const audit = (await db.query("select action from public.mawatheeq_audit where action like 'announcement%'")).rows.map(r => r.action).sort();
  await db.exec('set role anon');
  assert.deepEqual(audit, ['announcement_removed', 'announcement_saved', 'announcement_saved', 'announcement_saved', 'announcement_saved', 'announcement_saved'], 'Each write recorded');
  await db.exec('reset role');
  const wrapper = (await db.query("select prosecdef from pg_proc where proname='mawatheeq_announcement_request'")).rows[0];
  await db.exec('set role anon');
  assert.equal(wrapper.prosecdef, false, 'The public door runs as the caller');
} finally { await db.close(); }

// What the strip shows: unread ones, and an urgent one through its first day even when read; urgent first.
{const now = Date.parse('2026-12-16T10:00:00Z'), item = (id, level, read, pinned) => ({ id, level, body: id, endsOn: null, createdAt: '', updatedAt: '', by: '', readAt: read ? '2026-12-16T09:00:00Z' : null, pinnedUntil: pinned || null });
 const list = [item('u-new', 'urgent', true, '2026-12-17T08:00:00Z'), item('u-old', 'urgent', true, '2026-12-16T08:00:00Z'), item('w', 'warning', false), item('n', 'notice', true)];
 assert.deepEqual(stripItems(list, now).map(x => x.id), ['u-new', 'w']);
 assert.deepEqual(stripItems([], now), []);
 assert.deepEqual(Object.keys(LEVELS), ['urgent', 'warning', 'notice']);}
console.log('Passed announcements: admins only write, change and remove them; everyone in the office (not client accounts) sees the running ones urgent first and hides each with «اطلعت»; an urgent one stays its first day; a new text is read again; admins see who read each; ended and removed ones leave the strip.');
