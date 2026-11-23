// Passkeys (owner, 23 November 2026: «can we add passkey feature in the app? so that we don't have to enter password each
// time»): the «passkey» edge function's checks (supabase/functions/passkey/core.ts) against the real database functions,
// with keys made here as a phone (ES256) and Windows Hello (RS256) would, and every way a sign-in must be refused.
import fs from 'node:fs';import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { handle, b64url, unb64url, derToRaw, cbor } from '../supabase/functions/passkey/core.ts';

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
alter table storage.objects enable row level security; grant usage on schema storage to anon,authenticated,service_role;
grant select,insert,update,delete on storage.objects to anon,authenticated;`);
for (const f of fs.readdirSync('supabase/migrations').filter(x => x.endsWith('.sql')).sort()) await db.exec(fs.readFileSync('supabase/migrations/' + f, 'utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20270102000000_passkeys.sql', 'utf8')); // Safe to run again.
for (const [u, role] of [['owner', 'owner'], ['clerk', 'editor']]) await db.query(`insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values($1,extensions.crypt('Synthetic-password-123',extensions.gen_salt('bf',4)),false)`, [u]);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,case when username='owner' then 'owner' else 'editor' end from mawatheeq_private.accounts");
const as = async (role, sql, args) => { await db.exec('set role ' + role); try { return (await db.query(sql, args)).rows[0]; } finally { await db.exec('reset role'); } };
const call = (role, fn, args) => as(role, `select public.${fn}(${args.map((_, i) => '$' + (i + 1)).join(',')}) r`, args).then(r => r.r);
const login = async u => (await call('anon', 'mawatheeq_local_login', [u, 'Synthetic-password-123'])).token;
const ownerToken = await login('owner'), clerkToken = await login('clerk');

const ORIGIN = 'http://localhost:4175', RP = 'localhost';
const deps = { rpId: RP, origins: [ORIGIN], rpc: async (action, data) => {
  try { return await call('service_role', 'mawatheeq_passkey_service', [action, JSON.stringify(data)]) || {}; }
  catch (e) { throw Object.assign(new Error(e.message), { code: e.code, db: true }); } } };
const run = body => handle(deps, body);

// ---- A device, made here: its keys, its attestation and its signatures ----
const enc = new TextEncoder(), sha = async b => new Uint8Array(await crypto.subtle.digest('SHA-256', b));
const join = (...parts) => { const o = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { o.set(p, at); at += p.length; } return o; };
function cborOut(v) {
  const head = (major, n) => n < 24 ? [major << 5 | n] : n < 256 ? [major << 5 | 24, n] : n < 65536 ? [major << 5 | 25, n >> 8, n & 255] : [major << 5 | 26, n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  if (typeof v === 'number') return Uint8Array.from(v >= 0 ? head(0, v) : head(1, -1 - v));
  if (v instanceof Uint8Array) return join(Uint8Array.from(head(2, v.length)), v);
  if (typeof v === 'string') { const b = enc.encode(v); return join(Uint8Array.from(head(3, b.length)), b); }
  if (v instanceof Map) return join(Uint8Array.from(head(5, v.size)), ...[...v].flatMap(([k, x]) => [cborOut(k), cborOut(x)]));
  throw new Error('cbor');
}
function rawToDer(raw) {
  const int = b => { let i = 0; while (i < b.length - 1 && b[i] === 0) i++; let x = b.slice(i); if (x[0] & 0x80) x = join(Uint8Array.of(0), x); return join(Uint8Array.of(2, x.length), x); };
  const body = join(int(raw.slice(0, 32)), int(raw.slice(32)));
  return join(Uint8Array.of(0x30, body.length), body);
}
async function device(kind) {
  const ec = kind === 'ES256';
  const pair = await crypto.subtle.generateKey(ec ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: Uint8Array.of(1, 0, 1), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const cose = ec ? new Map([[1, 2], [3, -7], [-1, 1], [-2, unb64url(jwk.x)], [-3, unb64url(jwk.y)]]) : new Map([[1, 3], [3, -257], [-1, unb64url(jwk.n)], [-2, unb64url(jwk.e)]]);
  const id = crypto.getRandomValues(new Uint8Array(32)), counter = { n: 0 };
  const rpHash = async (rp = RP) => sha(enc.encode(rp));
  const head = async (flags, n, rp) => join(await rpHash(rp), Uint8Array.of(flags, n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255));
  const client = (type, challenge, origin = ORIGIN) => b64url(enc.encode(JSON.stringify({ type, challenge, origin, crossOrigin: false })));
  return {
    id: b64url(id),
    async attest(challenge, { flags = 0x45, origin, rp } = {}) {
      const authData = join(await head(flags, 0, rp), new Uint8Array(16), Uint8Array.of(0, id.length), id, cborOut(cose));
      return { id: b64url(id), response: { clientDataJSON: client('webauthn.create', challenge, origin), attestationObject: b64url(cborOut(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', authData]]))), transports: ['internal', 'hybrid'] } };
    },
    async assert(challenge, userHandle, { flags = 0x05, origin, rp, counterTo, tamper } = {}) {
      counter.n = counterTo ?? counter.n + 1;
      const authData = await head(flags, counter.n, rp), clientDataJSON = client('webauthn.get', challenge, origin);
      const signed = join(authData, await sha(unb64url(clientDataJSON)));
      let sig = new Uint8Array(await crypto.subtle.sign(ec ? { name: 'ECDSA', hash: 'SHA-256' } : 'RSASSA-PKCS1-v1_5', pair.privateKey, signed));
      if (ec) sig = rawToDer(sig);
      if (tamper) sig[sig.length - 1] ^= 1;
      return { id: b64url(id), response: { clientDataJSON, authenticatorData: b64url(authData), signature: b64url(sig), userHandle } };
    },
  };
}
const add = async (token, dev, name, opts) => { const o = await run({ action: 'register_options', sessionToken: token }); assert.equal(o.status, 200, JSON.stringify(o.data)); return run({ action: 'register_finish', sessionToken: token, challengeId: o.data.challengeId, name, credential: await dev.attest(o.data.publicKey.challenge, opts) }); };
const signIn = async (dev, handleOf, opts) => { const o = await run({ action: 'login_options' }); return { o, r: await run({ action: 'login_finish', challengeId: o.data.challengeId, credential: await dev.assert(o.data.publicKey.challenge, handleOf, opts) }) }; };
const ownerId = (await as('anon', "select public.mawatheeq_local_request($1,'session') r", [ownerToken])).r.id;
const handleOf = id => b64url(Uint8Array.from(id.replace(/-/g, '').match(/../g).map(h => parseInt(h, 16))));

// The options ask for a passkey kept on the device, with the person's PIN, fingerprint or face, for this site only.
{const o = await run({ action: 'register_options', sessionToken: ownerToken });
 assert.equal(o.data.publicKey.rp.id, RP); assert.equal(o.data.publicKey.authenticatorSelection.residentKey, 'required'); assert.equal(o.data.publicKey.authenticatorSelection.userVerification, 'required');
 assert.deepEqual(o.data.publicKey.pubKeyCredParams.map(p => p.alg), [-7, -257]); assert.equal(o.data.publicKey.user.id, handleOf(ownerId)); assert.equal(o.data.publicKey.user.name, 'owner');}
assert.equal((await run({ action: 'register_options', sessionToken: 'f'.repeat(64) })).status, 401, 'No passkey without a live session');

// A phone (ES256) and Windows Hello (RS256) are added; refused: another site, no PIN/fingerprint, a stale challenge.
const phone = await device('ES256'), windows = await device('RS256');
assert.equal((await add(ownerToken, phone, 'iPhone', { origin: 'https://evil.example' })).status, 400, 'Made on another site');
assert.equal((await add(ownerToken, phone, 'iPhone', { rp: 'evil.example' })).status, 400, 'For another site');
assert.equal((await add(ownerToken, phone, 'iPhone', { flags: 0x41 })).status, 400, 'Without the PIN, fingerprint or face');
{const r=await add(ownerToken, phone, "iPhone");assert.equal(r.status, 200, JSON.stringify(r.data));}
assert.equal((await add(ownerToken, windows, 'Windows · Chrome')).status, 200);
assert.equal((await add(ownerToken, phone, 'again')).status, 400, 'The same passkey twice');
{const o = await run({ action: 'register_options', sessionToken: ownerToken });
 assert.deepEqual(o.data.publicKey.excludeCredentials.map(c => c.id).sort(), [phone.id, windows.id].sort(), 'The browser is told which passkeys the account already has');
 assert.equal((await run({ action: 'register_finish', sessionToken: clerkToken, challengeId: o.data.challengeId, credential: await (await device('ES256')).attest(o.data.publicKey.challenge) })).status, 400, 'Another account cannot use the owner\'s challenge');}
let mine = await call('anon', 'mawatheeq_passkey_request', [ownerToken, 'list', '{}']);
assert.deepEqual(mine.map(k => k.name).sort(), ['Windows · Chrome', 'iPhone']);

// Signing in with either; the session is the account's, as with the password.
for (const dev of [phone, windows]) {
  const { r } = await signIn(dev, handleOf(ownerId));
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.user.username, 'owner');
  assert.equal((await as('anon', "select public.mawatheeq_local_request($1,'session') r", [r.data.token])).r.username, 'owner');
}
{const r = (await signIn(phone, '')).r; assert.equal(r.status, 200, 'A passkey without the user handle still signs in by its id');}
// Refused: a challenge used twice, a copied key (counter not moving), a wrong signature, another site, no PIN, a wrong user, an expired challenge.
{const o = await run({ action: 'login_options' }), cred = await phone.assert(o.data.publicKey.challenge, handleOf(ownerId));
 assert.equal((await run({ action: 'login_finish', challengeId: o.data.challengeId, credential: cred })).status, 200);
 assert.equal((await run({ action: 'login_finish', challengeId: o.data.challengeId, credential: cred })).status, 400, 'A challenge works once');}
assert.equal((await signIn(phone, handleOf(ownerId), { counterTo: 1 })).r.status, 400, 'A counter going back is a copied key');
assert.equal((await signIn(phone, handleOf(ownerId), { tamper: true })).r.status, 400, 'A wrong signature');
assert.equal((await signIn(windows, handleOf(ownerId), { origin: 'https://evil.example' })).r.status, 400, 'Signed on another site');
assert.equal((await signIn(windows, handleOf(ownerId), { rp: 'evil.example' })).r.status, 400, 'For another site');
assert.equal((await signIn(windows, handleOf(ownerId), { flags: 0x01 })).r.status, 400, 'Without the PIN, fingerprint or face');
assert.equal((await signIn(windows, handleOf(crypto.randomUUID()))).r.status, 400, 'Another account\'s handle');
{const o = await run({ action: 'login_options' }); await db.exec("update mawatheeq_private.passkey_challenges set expires_at=now()-interval '1 second'");
 assert.equal((await run({ action: 'login_finish', challengeId: o.data.challengeId, credential: await windows.assert(o.data.publicKey.challenge, handleOf(ownerId)) })).status, 400, 'An expired challenge');}
assert.equal((await signIn(await device('ES256'), handleOf(ownerId))).r.status, 400, 'A passkey never added');
assert.match(String((await signIn(await device('ES256'), '')).r.data.error), /غير مسجل/);
// The database service is the edge function's only: the site cannot call it.
await assert.rejects(call('anon', 'mawatheeq_passkey_service', ['login', JSON.stringify({ id: phone.id, counter: 99 })]), /permission denied/);
await assert.rejects(call('authenticated', 'mawatheeq_passkey_service', ['challenge_take', '{}']), /permission denied/);

// Each person their own; the clerk cannot see or remove the owner's; the owner removes the clerk's lost phone's.
const clerkPhone = await device('ES256');assert.equal((await add(clerkToken, clerkPhone, 'Android')).status, 200);
const clerkId = (await as('anon', "select public.mawatheeq_local_request($1,'session') r", [clerkToken])).r.id;
assert.deepEqual((await call('anon', 'mawatheeq_passkey_request', [clerkToken, 'list', '{}'])).map(k => k.name), ['Android']);
await assert.rejects(call('anon', 'mawatheeq_passkey_request', [clerkToken, 'list', JSON.stringify({ userId: ownerId })]), /صلاحية/);
await assert.rejects(call('anon', 'mawatheeq_passkey_request', [clerkToken, 'remove', JSON.stringify({ id: phone.id })]), /غير موجود/);
assert.equal((await call('anon', 'mawatheeq_passkey_request', [ownerToken, 'list', JSON.stringify({ userId: clerkId })])).length, 1);
assert.equal((await call('anon', 'mawatheeq_passkey_request', [ownerToken, 'remove_all', JSON.stringify({ userId: clerkId })])).removed, 1);
assert.equal((await signIn(clerkPhone, handleOf(clerkId))).r.status, 400, 'A removed passkey no longer signs in');
// A disabled account cannot sign in with its passkey; removing one's own passkey works.
await db.exec("update mawatheeq_private.accounts set enabled=false where username='owner'");
assert.equal((await signIn(phone, handleOf(ownerId))).r.status, 400, 'A disabled account');
await db.exec("update mawatheeq_private.accounts set enabled=true where username='owner'");
const ownerToken2 = (await signIn(windows, handleOf(ownerId))).r.data.token;
assert.equal((await call('anon', 'mawatheeq_passkey_request', [ownerToken2, 'remove', JSON.stringify({ id: phone.id })])).removed, 1);
assert.deepEqual((await call('anon', 'mawatheeq_passkey_request', [ownerToken2, 'list', '{}'])).map(k => k.name), ['Windows · Chrome']);
// An owner looking through a staff account adds nothing to it.
await db.exec(`update mawatheeq_private.sessions set impersonated_by=(select id from mawatheeq_private.accounts where username='owner') where token_hash=extensions.digest('${clerkToken}','sha256')`);
assert.equal((await run({ action: 'register_options', sessionToken: clerkToken })).status, 401, 'Not while looking through another account');
// Encodings.
assert.deepEqual(derToRaw(rawToDer(Uint8Array.from({ length: 64 }, (_, i) => i === 0 || i === 32 ? 0x80 : i))).slice(0, 2), Uint8Array.of(0x80, 1));
assert.deepEqual(cbor(cborOut(new Map([[-1, 1], ['a', Uint8Array.of(1, 2)]])))[0], new Map([[-1, 1], ['a', Uint8Array.of(1, 2)]]));
console.log('Passed passkeys: added from a live session for this site with the PIN, fingerprint or face (a phone\'s ES256 and Windows Hello\'s RS256), signed in as with the password; refused: another site, no verification, a challenge used twice or expired, a copied key, a wrong signature or account, an unknown or removed passkey, a disabled account, the service from the site, looking through another account; each person their own list, the staff power anyone\'s.');
