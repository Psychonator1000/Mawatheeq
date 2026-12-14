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
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('admin',extensions.crypt($1,extensions.gen_salt('bf',4)),false)",['Fixture-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts;set role anon");
const rpc=async(name,args)=>(await db.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) result`,args)).rows[0].result;
const local=(token,action,data={})=>rpc('mawatheeq_local_request',[token,action,JSON.stringify(data)]);
const office=(token,action,data={})=>rpc('mawatheeq_office_request',[token,action,JSON.stringify(data)]);
const login=(username,password='Fixture-password-123')=>rpc('mawatheeq_local_login',[username,password]);
const admin=await login('admin');
const noAccess={sections:[],caseScope:'selected',caseIds:[],canEdit:false,canExport:false};
const ask=(token,action,data={})=>rpc('mawatheeq_assistant_request',[token,action,JSON.stringify(data)]);
const station=(key,action,data={})=>rpc('mawatheeq_assistant_station',[key,action,JSON.stringify(data)]);

// «المساعد» (owner, 30 November 2026): a station with its own key, one conversation a person, read only.
let state=await ask(admin.token,'state');
assert.equal(state.online,false);assert.equal(state.canManage,true);assert.deepEqual(state.messages,[]);
await assert.rejects(()=>ask(admin.token,'ask',{question:'سؤال'}),/غير متاح/,'No station: the question is refused, not queued');
const {key}=await ask(admin.token,'create_station',{name:'جهاز المكتب'});
assert.match(key,/^[a-f0-9]{64}$/);
await assert.rejects(()=>station('0'.repeat(64),'hello'),/غير صالح/,'Another key is refused');
assert.equal((await station(key,'hello',{version:'1.0.0'})).name,'جهاز المكتب');
assert.equal((await ask(admin.token,'state')).online,true);
assert.equal((await station(key,'next')).request,null,'Nothing waiting');
const {id}=await ask(admin.token,'ask',{question:'ما جلساتي اليوم؟',context:{today:'2026-11-30',cases:[{code:'1'}]}});
await assert.rejects(()=>ask(admin.token,'ask',{question:'ثانٍ'}),/السابق/,'One question at a time');
const taken=(await station(key,'next')).request;
assert.equal(taken.id,id);assert.equal(taken.question,'ما جلساتي اليوم؟');assert.deepEqual(taken.context.cases,[{code:'1'}]);assert.deepEqual(taken.history,[]);
assert.equal((await ask(admin.token,'poll',{id})).status,'taken');
await station(key,'answer',{id,answer:{text:'لا جلسات لك اليوم.',open:{page:'cases',filters:{appeal:'yes'}}}});
const done=await ask(admin.token,'poll',{id});
assert.equal(done.status,'done');assert.equal(done.answer.text,'لا جلسات لك اليوم.');
state=await ask(admin.token,'state');
assert.deepEqual(state.messages.map(m=>[m.role,m.text]),[['user','ما جلساتي اليوم؟'],['assistant','لا جلسات لك اليوم.']],'The conversation is kept');
assert.deepEqual(state.messages[1].open,{page:'cases',filters:{appeal:'yes'}});
// What was sent with the question is not kept once answered.
await db.exec('reset role');
assert.equal((await db.query('select context from mawatheeq_private.assistant_requests where id=$1',[id])).rows[0].context,null);
await db.exec('set role anon');
// The next question carries the conversation so far, oldest first after the station turns it round.
const second=(await ask(admin.token,'ask',{question:'وغداً؟'})).id;
const t2=(await station(key,'next')).request;
assert.equal(t2.id,second);assert.deepEqual(t2.history.map(m=>m.text),['لا جلسات لك اليوم.','ما جلساتي اليوم؟']);
await station(key,'fail',{id:second,error:'تعذر'});
assert.equal((await ask(admin.token,'poll',{id:second})).status,'failed');
// What a question is sent with (owner, 30 November 2026: «what an awful start»): a case found by its code in full, a day's
// sessions and the deadlines passed, as a few lines each, through the register's own list.
await db.exec('reset role');
await db.query('insert into public.mawatheeq_cases(id,payload,revision,archived) values($1,$2,1,false)',['f1',{code:'7001',client:'موكل تجريبي',opponent:'خصم تجريبي',
 type:'حكم أول درجة',date:'2026-10-01',outcome:'لصالحنا',ruling:'حكمت المحكمة',notes:'ملاحظة داخلية',procedures:[{id:'p1',date:'2026-11-20',kind:'جلسة',text:'أُجّلت',followup:'2026-11-30'}]}]);
await db.exec('set role anon');
const byCode=await ask(admin.token,'facts',{q:'7001'});
assert.equal(byCode.total,1);assert.equal(byCode.cases[0].code,'7001');assert.equal(byCode.cases[0].opponent,'خصم تجريبي');
assert.equal(byCode.cases[0].sessions[0].next,'2026-11-30');assert.equal(byCode.cases[0].notes,undefined,'Internal notes are not sent');
const day=await ask(admin.token,'facts',{list:{view:'deadlines',deadlineFilter:'followup',reportDate:'2026-11-30',limit:'5'}});
assert.equal(day.total,1,'The case with a session that day');
assert.equal((await ask(admin.token,'facts',{list:{view:'deadlines',deadlineFilter:'followup',reportDate:'2026-12-01'}})).total,0);
assert.ok(typeof (await ask(admin.token,'facts',{list:{view:'deadlines',deadlineFilter:'overdue',reportDate:'2026-11-30'}})).total==='number');
assert.deepEqual(await ask(admin.token,'facts',{}),{total:0,cases:[]});
// A payment order the computer could not read, read from pictures of its pages; the pictures not kept once read.
const before=(await ask(admin.token,'state')).messages.length;
await assert.rejects(()=>ask(admin.token,'read',{images:[]}),/صفحات غير صالحة/,'A reading needs pages');
const readId=(await ask(admin.token,'read',{images:['data:image/jpeg;base64,AAAA'],context:{fields:{orderAuto:'الرقم الآلي'}}})).id;
const t3=(await station(key,'next')).request;
assert.equal(t3.kind,'read');assert.deepEqual(t3.images,['data:image/jpeg;base64,AAAA']);assert.deepEqual(t3.history,[]);
await station(key,'answer',{id:readId,answer:{text:'',fields:{orderAuto:'123456789'}}});
assert.deepEqual((await ask(admin.token,'poll',{id:readId})).answer.fields,{orderAuto:'123456789'});
assert.equal((await ask(admin.token,'state')).messages.length,before,'A reading is not part of the conversation');
await db.exec('reset role');
assert.equal((await db.query('select images from mawatheeq_private.assistant_requests where id=$1',[readId])).rows[0].images,null);
await db.exec('set role anon');
// A client's own account never reaches it; nobody reads another person's question.
await office(admin.token,'create_member',{username:'staff_one',password:'Temporary-password-123',permissions:{...noAccess,sections:['cases']}});
let staff=await login('staff_one','Temporary-password-123');await local(staff.token,'password',{currentPassword:'Temporary-password-123',newPassword:'Fixture-password-456'});staff=await login('staff_one','Fixture-password-456');
await assert.rejects(()=>ask(staff.token,'poll',{id}),/غير موجود/,'Another person\'s question');
await assert.rejects(()=>ask(staff.token,'create_station',{name:'x'}),e=>e.code==='42501','Only the office manager links a station');
assert.deepEqual((await ask(staff.token,'state')).messages,[],'Each person their own conversation');
assert.equal((await ask(staff.token,'facts',{q:'7001'})).total,0,'Only the cases the person may see');
await ask(admin.token,'clear');assert.deepEqual((await ask(admin.token,'state')).messages,[]);
const s=(await ask(admin.token,'state')).stations[0];await ask(admin.token,'revoke_station',{id:s.id});
await assert.rejects(()=>station(key,'hello'),/أُوقف|غير صالح/,'A stopped station is refused');

// The station program: the rules it follows, a JSON answer read, the model's thinking dropped.
const {createStation,RULES}=await import('../public/helper/mawatheeq-assistant.mjs');
assert.ok(/لا تذكر أبداً ما أنت/.test(RULES)&&/«أنا المساعد في مواثيق.»/.test(RULES),'It never says what it is or runs on');
const fake=async(url,init)=>{if(String(url).endsWith('/models'))return new Response(JSON.stringify({data:[{id:'local'}]}));
 const body=JSON.parse(init.body);assert.equal(body.messages[0].role,'system');
 return new Response(JSON.stringify({choices:[{message:{content:'<think>…</think>{"text":"تم","open":{"page":"cases","filters":{"court":"الكلية"}}}'}}]}))};
const st=createStation({url:'http://x',apikey:'k',key:'0'.repeat(64),model:{base:'http://127.0.0.1:1/v1'}},fake);
const reader=createStation({url:'http://x',apikey:'k',key:'0'.repeat(64),model:{base:'http://127.0.0.1:1/v1'}},async(url,init)=>{if(String(url).endsWith('/models'))return new Response(JSON.stringify({data:[{id:'local'}]}));
 const body=JSON.parse(init.body);assert.equal(body.messages[1].content[1].type,'image_url');
 return new Response(JSON.stringify({choices:[{message:{content:'{"orderAuto":"123456789"}'}}]}))});
assert.deepEqual(await reader.answer({kind:'read',images:['data:image/jpeg;base64,AAAA'],context:{fields:{orderAuto:'الرقم الآلي'}}}),{text:'',fields:{orderAuto:'123456789'}});
assert.deepEqual(await st.answer({kind:'ask',question:'س',context:{},history:[]}),{text:'تم',open:{page:'cases',filters:{court:'الكلية'}}});
// A key the model program refuses is said as such, not as «no model is loaded» (owner, 14 December 2026).
const refused=createStation({url:'http://x',apikey:'k',key:'0'.repeat(64),model:{base:'http://127.0.0.1:1/v1'}},async()=>new Response(JSON.stringify({error:'Invalid API key'}),{status:401}));
await assert.rejects(()=>refused.answer({kind:'ask',question:'س',context:{},history:[]}),/refused the key/);
await db.close();
console.log('Passed «المساعد»: station key, one question at a time, answer and conversation kept, context not kept, history sent, the facts sent, client and other accounts kept out, pages read, station stopped, the program\'s rules and answers.');
