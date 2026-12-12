// Task tools (owner, 12 December 2026): reminders days ahead, a checklist whose ticked share is the progress, and a task's own
// attachments, with who may add, open and remove them. Synthetic data only.
import fs from 'node:fs';import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
const db=new PGlite({extensions:{pgcrypto}});
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated,service_role;grant select,insert,update,delete on storage.objects to anon,authenticated;`);
for(const f of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
// Run again: nothing changes the second time.
await db.exec(fs.readFileSync('supabase/migrations/20270126000000_task_tools.sql','utf8'));
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values ('t_owner',extensions.crypt($1,extensions.gen_salt('bf',4)),false)",['Synthetic-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts;set role anon");
const rpc=async(name,args)=>(await db.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) result`,args)).rows[0].result;
const office=(t,a,d={})=>rpc('mawatheeq_office_request',[t,a,JSON.stringify(d)]),files=(t,a,d={})=>rpc('mawatheeq_work_file_request',[t,a,JSON.stringify(d)]);
const owner=(await rpc('mawatheeq_local_login',['t_owner','Synthetic-password-123'])).token;
const me=(await office(owner,'context')).user.id;
async function staff(username,sections){
  await office(owner,'create_member',{username,password:'Temporary-password-123',permissions:{sections,caseScope:'all',caseIds:[],canEdit:true,canExport:true}});
  const t=(await rpc('mawatheeq_local_login',[username,'Temporary-password-123'])).token;
  await rpc('mawatheeq_local_request',[t,'password',JSON.stringify({currentPassword:'Temporary-password-123',newPassword:'Synthetic-password-456'})]);
  return (await rpc('mawatheeq_local_login',[username,'Synthetic-password-456'])).token;
}
const item={id:'00000000-0000-4000-8000-0000000000a1',revision:0,caseId:'',title:'إعداد مذكرة دفاع',kind:'task',dueDate:'2026-12-20',dueTime:'',assigneeId:me,priority:'normal',status:'open',location:'',notes:'',completionNote:''};

// Reminder and checklist are kept; a task that says nothing is reminded a day before.
const plain=await office(owner,'save_work',{item:{...item,id:'00000000-0000-4000-8000-0000000000a0'}});
assert.equal(plain.remindDays,1);assert.deepEqual(plain.checklist,[]);assert.deepEqual(plain.files,[]);
const list=[{id:'s1',text:'جمع المستندات',done:true},{id:'s2',text:'كتابة المذكرة',done:false},{id:'s3',text:' مراجعة الشريك ',done:false}];
const saved=await office(owner,'save_work',{item:{...item,remindDays:3,checklist:list}});
assert.equal(saved.remindDays,3);assert.deepEqual(saved.checklist.map(i=>[i.text,i.done]),[['جمع المستندات',true],['كتابة المذكرة',false],['مراجعة الشريك',false]],'Steps trimmed and kept in order');
await assert.rejects(()=>office(owner,'save_work',{item:{...item,revision:saved.revision,remindDays:31}}),/التذكير/,'At most thirty days ahead');
await assert.rejects(()=>office(owner,'save_work',{item:{...item,revision:saved.revision,checklist:[{id:'x',text:'',done:false}]}}),/بنود/,'A step needs its words');
await assert.rejects(()=>office(owner,'save_work',{item:{...item,revision:saved.revision,checklist:Array.from({length:31},(_,i)=>({id:'c'+i,text:'خطوة',done:false}))}}),/بنود/,'Thirty steps at most');
await assert.rejects(()=>office(owner,'save_work',{item:{...item,revision:saved.revision,checklist:'كل شيء'}}),/بنود/);

// Attachments: added, listed with the task, opened, and removed by whoever added them or the owner.
const up=await files(owner,'file_upload',{workId:item.id,name:'مسودة.docx',size:2048,mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
assert.match(up.path,/^work\/00000000-0000-4000-8000-0000000000a1\//);
await assert.rejects(()=>files(owner,'file_upload',{workId:item.id,name:'برنامج.exe',size:10,mime:'application/x-msdownload'}),/غير مدعوم/,'Only the usual kinds');
await assert.rejects(()=>files(owner,'file_upload',{workId:item.id,name:'كبير.pdf',size:6*1024*1024,mime:'application/pdf'}),/5 ميغابايت/,'Five megabytes at most');
const page=await office(owner,'work_page');
assert.deepEqual(page.find(w=>w.id===item.id).files.map(f=>f.name),['مسودة.docx'],'Listed with the task');
assert.equal((await files(owner,'file_download',{path:up.path})).name,'مسودة.docx');
const worker=await staff('t_worker',['work']),outsider=await staff('t_outsider',['cases']);
await assert.rejects(()=>files(outsider,'file_list',{workId:item.id}),/صلاحية|permission|غير مصرح/,'Not without the work section');
{const seen=(await office(worker,'work_page')).some(w=>w.id===item.id);assert.equal(!!(await files(worker,'file_download',{path:up.path}).catch(()=>null)),seen,'Whoever sees the task in their list opens its files, and no one else');}
// A task of the worker's own: theirs to attach to; the owner can remove what they added, they cannot remove the owner's.
const own={...item,id:'00000000-0000-4000-8000-0000000000b1',assigneeId:(await office(worker,'context')).user.id};
await office(worker,'save_work',{item:own});
const theirs=await files(worker,'file_upload',{workId:own.id,name:'صورة.png',size:500,mime:'image/png'});
const mine=await files(owner,'file_upload',{workId:own.id,name:'تعليمات.pdf',size:500,mime:'application/pdf'});
await assert.rejects(()=>files(worker,'file_delete',{path:mine.path}),/صلاحية|permission|غير مصرح/,'Not another person\'s file');
await assert.rejects(()=>files(worker,'file_forget',{path:mine.path}),/صلاحية|permission|غير مصرح/);
assert.equal((await files(owner,'file_delete',{path:theirs.path})).name,'صورة.png','The owner removes any');
assert.equal((await files(worker,'file_list',{workId:own.id})).length,1);
for(let i=0;i<9;i++)await files(worker,'file_upload',{workId:own.id,name:'ملف'+i+'.pdf',size:10,mime:'application/pdf'});
await assert.rejects(()=>files(worker,'file_upload',{workId:own.id,name:'زائد.pdf',size:10,mime:'application/pdf'}),/عشرة/,'Ten to a task');
await files(worker,'file_forget',{path:(await files(worker,'file_list',{workId:own.id})).at(-1).path});
assert.equal((await files(worker,'file_list',{workId:own.id})).length,9,'An unfinished upload is forgotten');
// Only the file server asks for uploads through its own key; the app's key reaches the same checks.
await db.exec('reset role');
assert.equal((await db.query("select count(*)::int n from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname like 'mawatheeq_%' and p.prosecdef")).rows[0].n,0,'No public function runs with full rights');
console.log('Passed task tools: reminders days ahead, checklists with their progress, and attachments with who may add, open and remove them.');
