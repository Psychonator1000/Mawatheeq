// Fee contracts and their numbers (owner, 19 December 2026), on an in-memory database with every migration and synthetic
// cases: one number per case, never two cases with the same one, the next free number when none is typed, the case card
// still typed in the case, and accounting's contract (one per case) filling its case's card while it is linked.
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
await db.exec(fs.readFileSync('supabase/migrations/20270202000000_contract_numbers.sql', 'utf8'));
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('admin',extensions.crypt($1,extensions.gen_salt('bf',4)),false)", ['Synthetic-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts; set role anon");
const rpc = async (name, args) => (await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args)).rows[0].result;
const { token } = await rpc('mawatheeq_local_login', ['admin', 'Synthetic-password-123']);
const local = (action, data) => rpc('mawatheeq_local_request', [token, action, JSON.stringify(data)]);
const fin = (action, data) => rpc('mawatheeq_finance_request', [token, action, JSON.stringify(data)]);
const next = async () => (await rpc('mawatheeq_contract_request', [token, 'next', '{}'])).next;
const card = async id => { const p = (await local('case_full', { id })).payload; return [p.contractNumber || '', p.contractDate || '', p.contractFee || '', p.contractSource || '']; };
async function save(id, extra = {}) { const now = await local('case_full', { id }).catch(() => null); return local('save_case', { case: { ...(now?.payload || { id, code: id, client: 'موكل تجريبي', opponent: 'خصم تجريبي' }), revision: now?.revision || 0, ...extra } }); }
const contract = (extra = {}) => ({ side: 'income', partyKind: 'company', party: 'شركة تجريبية', title: 'عقد أتعاب', startDate: '2026-12-01', amount: '750', frequency: 'once', ...extra });
try {
  for (const id of ['A', 'B', 'C', 'D', 'E']) await save(id);
  assert.equal(await next(), '1', 'The first number when none is used');
  // Typed in the case: a contract with no number takes the next one.
  await save('A', { contractDate: '2026-12-19', contractFee: '1000' });
  assert.deepEqual(await card('A'), ['1', '2026-12-19', '1000', '']);
  // Never two cases with the same number; the message names the case and the next free number.
  await assert.rejects(save('B', { contractNumber: '1' }), /رقم العقد 1 مستخدم في القضية A\. الرقم التالي المتاح: 2/);
  await save('B', { contractNumber: '7', contractFee: '200' });
  assert.equal(await next(), '8', 'The highest number in use, plus one');
  await save('B', { notes: 'ملاحظة' }); assert.equal((await card('B'))[0], '7', 'Saving again with its own number is fine');
  // Accounting: one case per fee contract, a number given when blank, and the case's card filled.
  await assert.rejects(fin('save_contract', { contract: contract({ caseIds: ['C', 'D'] }) }), /بقضية واحدة/);
  const c = (await fin('save_contract', { contract: contract({ caseIds: ['C'] }) })).contract;
  assert.equal(c.number, '8');
  assert.deepEqual(await card('C'), ['8', '2026-12-01', '750', 'accounting']);
  await assert.rejects(fin('save_contract', { contract: contract({ caseIds: ['C'], number: '20' }) }), /لهذه القضية عقد أتعاب في المحاسبة \(رقم 8\)/, 'One contract per case');
  await assert.rejects(fin('save_contract', { contract: contract({ caseIds: ['D'], number: '7' }) }), /مستخدم في القضية B/, 'A number a case has');
  await assert.rejects(fin('save_contract', { contract: contract({ caseIds: ['D'], number: '8' }) }), /مستخدم في القضية C/, 'A number another contract has (named by its case)');
  // The case's own number moves into accounting with it.
  await fin('save_contract', { contract: contract({ caseIds: ['B'], number: '7', amount: '250.500' }) });
  assert.deepEqual(await card('B'), ['7', '2026-12-01', '250.5', 'accounting']);
  // While linked, the case's save keeps accounting's values; other changes are saved.
  await save('C', { contractNumber: '99', contractFee: '1', notes: 'تغيير' });
  assert.deepEqual(await card('C'), ['8', '2026-12-01', '750', 'accounting']); assert.equal((await local('case_full', { id: 'C' })).payload.notes, 'تغيير');
  // Changed in accounting: the card follows; cancelled or moved to another case: the card is cleared.
  await db.exec('reset role'); const row = (await db.query("select id,revision from mawatheeq_private.fin_contracts where number='8'")).rows[0]; await db.exec('set role anon');
  await fin('save_contract', { contract: contract({ id: row.id, revision: row.revision, caseIds: ['C'], number: '8', amount: '900' }) });
  assert.equal((await card('C'))[2], '900');
  await fin('save_contract', { contract: contract({ id: row.id, revision: row.revision + 1, caseIds: ['E'], number: '8', amount: '900' }) });
  assert.deepEqual(await card('C'), ['', '', '', ''], 'Moved away: back to no contract');
  assert.deepEqual(await card('E'), ['8', '2026-12-01', '900', 'accounting']);
  await fin('save_contract', { contract: contract({ id: row.id, revision: row.revision + 2, caseIds: ['E'], number: '8', amount: '900', status: 'cancelled' }) });
  assert.deepEqual(await card('E'), ['', '', '', ''], 'Cancelled: back to no contract');
  // Expense contracts (suppliers) are not fee contracts: no such rules.
  await fin('save_contract', { contract: contract({ side: 'expense', caseIds: ['C', 'D'], number: '1' }) });
} finally { await db.close(); }
console.log('Passed contract numbers: one number per case and never two cases with the same one (the message names the case and the next free number), the next number when none is typed, the case card still typed in the case, one accounting fee contract per case filling its card (kept while linked, cleared when cancelled or moved), expense contracts left alone.');
