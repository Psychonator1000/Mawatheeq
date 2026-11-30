import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

// An account's fixed filter (owner, 30 November 2026: «see how I filter inside the app? why don't I have the same
// flexibility»): the server's list of an account's cases (`filter_case_ids`, kept by `case_fits`) must be the cases the
// register's own filters show (`matchesCaseFilters`), for hundreds of filters over a varied office; a case saved joins or
// leaves the lists at once; saving an account keeps its filters and gives it those cases and no others.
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
for (const file of fs.readdirSync('supabase/migrations').filter(x => x.endsWith('.sql')).sort()) await db.exec(fs.readFileSync('supabase/migrations/' + file, 'utf8'));
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('owner',extensions.crypt($1,extensions.gen_salt('bf',4)),false)", ['Synthetic-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts");
await db.query("select set_config('request.jwt.claim.sub',(select id::text from mawatheeq_private.accounts where username='owner'),false)");
const { DEFAULT_RULES, emptyCase } = await import('../lib/domain.ts');
const { EMPTY_CASE_FILTERS, matchesCaseFilters } = await import('../lib/case-browse.ts');
const { enrichCase } = await import('../lib/clients.ts');

let seed = Number(process.env.FIXED_FILTER_SEED || 11); const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, pick = a => a[Math.floor(rand() * a.length)];
const entities = [];
for (const name of ['شركة الاتصالات المتنقلة', 'بنك الكويت الوطني', 'مؤسسة إيلاف']) entities.push((await db.query('insert into mawatheeq_private.client_entities(payload) values($1) returning id', [{ name, kind: 'organization', sector: 'other', contacts: [], aliases: [], notes: '', needsReview: false }])).rows[0].id);
const V = {
  code: ['12', '120', '٣٢٦', 'ت-15', 'A12', '', undefined], opponent: ['محمد عبدالله', 'شركة زين', 'فاطمه', '', undefined], lawyer: ['عمرو عاطف', 'عمرو عاطف ', 'سارة', '', '  ', undefined],
  date: ['', '2025-01-15', '2025-09-30', '2026-03-01', '2026-11-20', ' 2026-05-05 ', 'bad', undefined], type: ['حكم أول درجة', 'حكم ابتدائي', 'حكم استئناف', 'إشكال', '', undefined],
  outcome: ['لصالحنا', 'غير صالحنا', 'غير محدد', '', undefined], role: ['مدعي', 'مدعى عليه', ' متهم ', '', undefined], court: ['الكلية', 'الاستئناف', ' الكلية ', '', undefined],
  executionNote: ['تم عمل اجراءات التنفيذ', 'غير متداول', '', undefined], caseNumber: ['123/2025', '', '  ', undefined], legacyStatus: ['منتهي', 'تنفيذ', ' متداول ', '', undefined],
  appealRecorded: ['', 'لا يوجد', 'تم', 'تم الاستئناف', undefined], appealConfirmation: ['', 'لا يوجد', 'تم', undefined], subject: ['مطالبة مالية', 'إيجارات', 'تعويض', '', undefined],
  ruling: ['إلزام المدعى عليه بالمبلغ', 'رفض الدعوى', '', undefined],
};
const procedure = i => pick([
  { id: 'e' + i, date: '2026-01-01', kind: 'جلسة خبراء', text: '' }, { id: 'v' + i, date: '2026-01-02', kind: 'جلسة', venue: 'إدارة الخبراء', text: '' },
  { id: 'd' + i, date: '2026-01-03', kind: 'جلسة', decision: 'إحالة الدعوى إلى الخبير', text: '' }, { id: 'p' + i, date: '2026-01-04', kind: 'جلسة', text: 'تأجيل للاطلاع' },
]);
for (let i = 0; i < 700; i++) {
  const p = Object.fromEntries(Object.entries(V).map(([k, list]) => [k, pick(list)]).filter(([, v]) => v !== undefined));
  if (rand() < 0.5) p.clientEntityId = pick(entities);
  p.procedures = rand() < 0.45 ? [procedure(i), ...(rand() < 0.3 ? [procedure(i + 1000)] : [])] : [];
  await db.query('insert into public.mawatheeq_cases(id,payload,revision,archived) values($1,$2,1,$3)', ['c' + String(i).padStart(4, '0'), { ...emptyCase(), ...p, id: undefined }, rand() < 0.1]);
}

const page = async () => {
  const clients = (await db.query('select id,payload from mawatheeq_private.client_entities')).rows.map(r => ({ id: r.id, ...r.payload }));
  return (await db.query('select id,payload,revision,archived from public.mawatheeq_cases order by id')).rows.map(r => enrichCase({ ...r.payload, id: r.id, revision: r.revision, archived: r.archived }, clients));
};
const FILTERS = {
  search: ['12', 'الاتصالات', 'إلزام', 'محمد', '٢٠٢٥'], code: ['12', 'ت', '٣'], opponent: ['محمد', 'زين', 'فاطمة'], clientEntityId: entities, year: ['2025', '2026'], month: ['01', '09', '11'],
  lawyerSet: ['none', 'set'], fileStatus: ['منتهي', 'متداول', '-'], appeal: ['yes', 'no', 'unsure'], experts: ['yes', 'no'], judgmentType: ['حكم أول درجة', 'حكم استئناف', '-'],
  result: ['لصالحنا', 'غير محدد', '-'], court: ['الكلية', 'الاستئناف', '-'], lawyerName: ['عمرو عاطف', 'سارة', '-'], role: ['مدعي', 'متهم', '-'], execution: ['غير متداول', '-'],
  caseNumberSet: ['set', 'none'], from: ['2025-06-01', '2026-01-01'], to: ['2025-12-31', '2026-06-30'], subject: ['ايجار', 'مطالبه', 'المبلغ'],
};
const serverIds = async f => (await db.query('select mawatheeq_private.filter_case_ids($1) ids', [f])).rows[0].ids;
async function compare(n) {
  const records = await page();
  for (let i = 0; i < n; i++) {
    const keys = Object.keys(FILTERS).filter(() => rand() < 0.18); if (!keys.length) keys.push(pick(Object.keys(FILTERS)));
    const f = Object.fromEntries(keys.map(k => [k, pick(FILTERS[k])]));
    const want = records.filter(c => matchesCaseFilters(c, { ...EMPTY_CASE_FILTERS, ...f }, undefined, DEFAULT_RULES)).map(c => c.id).sort();
    assert.deepEqual(await serverIds(f), want, 'The server and the register agree: ' + JSON.stringify(f));
  }
}
await compare(250);
// Each filter alone, every value.
{ const records = await page();
  for (const [k, values] of Object.entries(FILTERS)) for (const v of values) {
    const want = records.filter(c => matchesCaseFilters(c, { ...EMPTY_CASE_FILTERS, [k]: v }, undefined, DEFAULT_RULES)).map(c => c.id).sort();
    assert.deepEqual(await serverIds({ [k]: v }), want, `${k}=${v}`);
  } }

// A case read without its older sessions (the app's lists keep six months and the last three) still says it was with
// the experts: 1,075 of the office's cases had their expert sessions cut and the register's «الخبراء» missed them.
{ const old = [{ id: 'o1', date: '2024-01-10', kind: 'جلسة خبراء', text: '' }, ...[1, 2, 3, 4, 5].map(n => ({ id: 's' + n, date: '2024-0' + (n + 2) + '-01', kind: 'جلسة', text: 'تأجيل' }))];
  await db.query("insert into public.mawatheeq_cases(id,payload,revision,archived) values('old1',$1,1,false)", [{ ...emptyCase(), code: 'OLD-1', procedures: old, id: undefined }]);
  const light = (await db.query("select light from public.mawatheeq_cases where id='old1'")).rows[0].light;
  assert.equal(light.proceduresTrimmed, true); assert.ok(!light.procedures.some(x => x.kind === 'جلسة خبراء'), 'The expert session is cut from the list');
  assert.equal(light.withExperts, true, 'The answer is kept');
  assert.ok(matchesCaseFilters({ ...light, id: 'old1' }, { ...EMPTY_CASE_FILTERS, experts: 'yes' }), 'The register finds it among the experts\' cases');
  assert.ok((await serverIds({ experts: 'yes' })).includes('old1')); }

// An account with a fixed filter: saved with its filters, given the matching cases and no others, kept as cases change.
await db.exec('set role anon');
const rpc = async (name, args) => (await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args)).rows[0].result;
const owner = await rpc('mawatheeq_local_login', ['owner', 'Synthetic-password-123']);
const office = (action, data) => rpc('mawatheeq_office_request', [owner.token, action, JSON.stringify(data)]);
const filters = { experts: 'yes', court: 'الكلية', bogus: 'x', year: '' };
await office('create_member', { username: 'fixed_one', password: 'Temporary-password-123', permissions: { sections: ['cases'], caseScope: 'all', caseIds: ['c0001'], lawyerNames: ['سارة'], canEdit: false, canExport: false, caseFilters: filters } });
await db.exec('reset role');
const access = async () => (await db.query("select ma.permissions p from mawatheeq_private.member_access ma join mawatheeq_private.accounts a on a.id=ma.user_id where a.username='fixed_one'")).rows[0].p;
let a = await access();
assert.deepEqual(a.caseFilters, { experts: 'yes', court: 'الكلية' }, 'Known filters kept, unknown and empty ones dropped');
assert.equal(a.caseScope, 'selected'); assert.equal(a.lawyerNames, undefined, 'Nothing else opens cases to it');
const fit = c => matchesCaseFilters(c, { ...EMPTY_CASE_FILTERS, experts: 'yes', court: 'الكلية' }, undefined, DEFAULT_RULES);
assert.deepEqual([...a.caseIds].sort(), (await page()).filter(fit).map(c => c.id).sort(), 'Exactly the cases that match');
// A case that comes to match joins; one that stops matching leaves.
const outside = (await page()).find(c => !fit(c) && !c.archived), inside = (await page()).find(fit);
await db.query("update public.mawatheeq_cases set payload=payload||$2 where id=$1", [outside.id, { court: 'الكلية', procedures: [{ id: 'x', date: '2026-02-02', kind: 'جلسة خبراء', text: '' }] }]);
await db.query("update public.mawatheeq_cases set payload=payload||$2 where id=$1", [inside.id, { court: 'الاستئناف' }]);
a = await access();
assert.ok(a.caseIds.includes(outside.id), 'A case that now matches joins'); assert.ok(!a.caseIds.includes(inside.id), 'A case that no longer matches leaves');
await db.query("insert into public.mawatheeq_cases(id,payload,revision,archived) values('new1',$1,1,false)", [{ ...emptyCase(), court: 'الكلية', procedures: [{ id: 'n', date: '2026-03-03', kind: 'جلسة', venue: 'إدارة الخبراء', text: '' }], id: undefined }]);
assert.ok((await access()).caseIds.includes('new1'), 'A new case that matches joins');
await db.close();
console.log('Passed fixed filters: the server and the register agree on 250 mixed filters and every filter alone; a case without its older sessions still counts as with the experts; an account keeps its filters and exactly the matching cases, joining and leaving as cases change.');
