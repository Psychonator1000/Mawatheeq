// Each person's look of the app kept with their account (owner, 17 November 2026): read and written by its owner only,
// through the session, an object of bounded size, never anyone else's.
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
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('owner',extensions.crypt($1,extensions.gen_salt('bf',4)),false)", ['Synthetic-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts; set role anon");
const rpc = async (name, args) => (await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args)).rows[0].result;
const login = username => rpc('mawatheeq_local_login', [username, 'Synthetic-password-123']);
const owner = await login('owner');
async function member(username, permissions) {
  await db.exec('reset role');
  const m = (await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values($1,extensions.crypt('Synthetic-password-123',extensions.gen_salt('bf',4)),false) returning id", [username])).rows[0];
  await db.query("insert into public.mawatheeq_members(user_id,role) values($1,'editor')", [m.id]); await db.exec('set role anon');
  await rpc('mawatheeq_office_request', [owner.token, 'set_member_access', JSON.stringify({ id: m.id, revision: 0, permissions })]);
  return login(username);
}
const other = await member('other_staff', { sections: ['collections'], caseScope: 'selected', caseIds: [], canEdit: false, canExport: false });
const look = (s, action, data = {}) => rpc('mawatheeq_appearance_request', [s.token, action, JSON.stringify(data)]);
const refused = (p, re) => assert.rejects(p, e => (re ? re.test(e.message) : true));

assert.deepEqual((await look(owner, 'get')).appearance, {}, 'Nothing kept yet');
const saved = await look(owner, 'save', { appearance: { theme: 'noir', backdrop: 'none', motion: 'calm' } });
assert.ok(Date.parse(saved.at) > 0);
const back = await look(owner, 'get');
assert.deepEqual(back.appearance, { theme: 'noir', backdrop: 'none', motion: 'calm' }); assert.equal(back.at, saved.at);
assert.deepEqual((await look(other, 'get')).appearance, {}, 'Each account has its own');
await look(other, 'save', { appearance: { theme: 'sky' } });
assert.equal((await look(owner, 'get')).appearance.theme, 'noir', 'Saving one account never touches another');
await refused(look(owner, 'save', { appearance: 'noir' }), /غير صالح/);
await refused(look(owner, 'save', { appearance: { theme: 'x'.repeat(6000) } }), /كبير جداً/);
await refused(look({ token: 'not-a-session' }, 'get'));
await db.exec('reset role');
await assert.rejects(db.query('set role anon; select * from mawatheeq_private.account_appearance'), 'The table itself is closed');
console.log('Passed account appearance: kept per account through the session, never another\'s, bounded, table closed.');
