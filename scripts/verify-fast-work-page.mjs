import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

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
for (const file of fs.readdirSync('supabase/migrations').filter(x => x.endsWith('.sql')).sort()) await db.exec(fs.readFileSync('supabase/migrations/' + file,'utf8'));
// The task list worked out once per person (14 December 2026: an advisor who sees cases by her name timed out on her
// phone). It must give exactly what the rule one task at a time gave, for every kind of account. Synthetic data only.
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('owner',extensions.crypt($1,extensions.gen_salt('bf',4)),false)",['Synthetic-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts;set role anon");
const rpc=async(name,args)=>(await db.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) result`,args)).rows[0].result;
const local=(token,action,data={})=>rpc('mawatheeq_local_request',[token,action,JSON.stringify(data)]);
const office=(token,action,data={})=>rpc('mawatheeq_office_request',[token,action,JSON.stringify(data)]);
const login=(username,password='Synthetic-password-123')=>rpc('mawatheeq_local_login',[username,password]);
const owner=await login('owner');
const base={client:'Synthetic Client',clientGroup:'Synthetic Client',opponent:'Synthetic Opponent',date:'2026-10-01',procedures:[],revision:0};
for(const [id,lawyer,lawyer2] of [['c-amal','أمل',''],['c-amal2','','أَمل'],['c-sami','سامي',''],['c-none','','']])await local(owner.token,'save_case',{case:{...base,id,code:id,autoNumber:'',lawyer,lawyer2}});
async function member(username,permissions){
 await db.exec('reset role');
 const m=(await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values($1,extensions.crypt('Synthetic-password-123',extensions.gen_salt('bf',4)),false) returning id",[username])).rows[0];
 await db.query("insert into public.mawatheeq_members(user_id,role) values($1,'editor')",[m.id]);await db.exec('set role anon');
 await office(owner.token,'set_member_access',{id:m.id,revision:0,permissions});return {...await login(username),id:m.id};
}
const amal=await member('amal',{sections:['cases','work'],caseScope:'selected',caseIds:[],lawyerNames:['أمل'],canEdit:true,canExport:false});
const picked=await member('picked',{sections:['cases','work'],caseScope:'selected',caseIds:['c-sami'],canEdit:true,canExport:false});
const everyone=await member('everyone',{sections:['cases','work'],caseScope:'all',caseIds:[],canEdit:true,canExport:false});
const noWork=await member('nowork',{sections:['cases'],caseScope:'all',caseIds:[],canEdit:true,canExport:false});
const me=(await office(owner.token,'context')).user.id;
let n=0;const item=(caseId,assigneeId)=>({id:`00000000-0000-4000-8000-${String(++n).padStart(12,'0')}`,revision:0,caseId,title:'مهمة '+n,kind:'task',dueDate:'2026-12-20',dueTime:'',assigneeId,priority:'normal',status:'open',location:'',notes:'',completionNote:''});
// Given to everyone it may be given to (saving refuses someone who cannot see the case).
for(const c of ['c-amal','c-amal2','c-sami','c-none',''])for(const who of [me,amal.id,picked.id,everyone.id])await office(owner.token,'save_work',{item:item(c,who)}).catch(e=>{if(!/اختر موظفاً/.test(e.message))throw e});
// A general task each makes for themselves.
for(const u of [amal,picked,everyone])await office(u.token,'save_work',{item:item('',me)});
await db.exec('reset role');
for(const u of [amal,picked,everyone,noWork,{id:me}]){
 const old=(await db.query(`select id from mawatheeq_private.work_items where mawatheeq_private.can_work_payload($1,payload) or (mawatheeq_private.can_access_work($1) and coalesce(payload->>'caseId','')='' and created_by=$1) order by id`,[u.id])).rows.map(r=>r.id);
 const now=(await db.query('select id from mawatheeq_private.work_visible_ids($1) id order by id',[u.id])).rows.map(r=>r.id);
 assert.deepEqual(now,old,'The same tasks as before');
 if(u.token){await db.exec('set role anon');
  if(u===noWork)await assert.rejects(()=>office(u.token,'work_page'),e=>e.code==='42501');
  else assert.deepEqual((await office(u.token,'work_page')).map(w=>w.id).sort(),old,'The page gives them');
  await db.exec('reset role')}
}
const counts=(await db.query("select count(*)::int n from mawatheeq_private.work_visible_ids($1)",[amal.id])).rows[0].n;
assert.ok(counts>0&&counts<(await db.query('select count(*)::int n from mawatheeq_private.work_items')).rows[0].n,'Her name\'s cases only');
await db.close();
console.log('Passed the task list worked out once: the same tasks as the task-by-task rule for an account by lawyer name, by picked cases, for all cases, without the tasks section, and for the owner.');
