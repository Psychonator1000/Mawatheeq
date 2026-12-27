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
const second=(await ask(admin.token,'ask',{question:'وغداً؟',context:{lang:'en'}})).id;
const t2=(await station(key,'next')).request;
assert.equal(t2.question,'وغداً؟\n\nIMPORTANT: the question is in English, so the value of "text" must be written in English, not Arabic. Names stay as they are. Do not mention this note.','A question in English is handed over with its language');
assert.equal(t2.id,second);assert.deepEqual(t2.history,[],'Without the Arabic answers before it');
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
assert.deepEqual(byCode.cases[0].events,[{date:'2026-11-20',kind:'جلسة',what:'أُجّلت'}]);assert.equal(byCode.cases[0].alert,undefined);assert.equal(byCode.cases[0].notes,undefined,'Internal notes are not sent');
const day=await ask(admin.token,'facts',{list:{view:'deadlines',deadlineFilter:'followup',reportDate:'2026-11-30',limit:'5'}});
assert.equal(day.total,1,'The case with a session that day');
// A case named by its number is that case alone, whole and in order, its earlier level included, whatever else holds the number.
await db.exec('reset role');
await db.query('insert into public.mawatheeq_cases(id,payload,revision,archived) values($1,$2,1,false),($3,$4,1,false)',['f2',{code:'7055',client:'موكل ب',opponent:'خصم ب',outcome:'غير محدد',ruling:'التأييد',date:'2025-05-01',
 stages:[{level:'ابتدائي',date:'2024-02-01',ruling:'الإلزام',procedures:[{date:'2024-01-01',kind:'جلسة',text:'أول جلسة',decision:'للاطلاع'},{date:'',kind:'بيانات القضية من PDF',text:'س'}]}],
 procedures:[{date:'2025-04-01',kind:'جلسة',text:'للاطلاع',decision:'للحكم'},{date:'2025-03-01',kind:'جلسة',text:'أول جلسة استئناف',decision:'للمذكرات'}]},'f3',{code:'7056',client:'موكل ج',opponent:'خصم ج',autoNumber:'247055000'}]);
await db.exec('set role anon');
{const one=await ask(admin.token,'facts',{q:'7055'});assert.equal(one.total,1);const c=one.cases[0];assert.deepEqual(c.events.map(e=>e.what),['للاطلاع','للمذكرات','للحكم']);assert.equal(c.earlierLevels[0].ruling,'الإلزام');assert.equal(c.outcome,undefined);
 assert.equal((await ask(admin.token,'facts',{q:'705'})).total,2,'A part of a number still searches');
 const {caseNumbers}=await import('../lib/assistant-ask.ts');
 assert.deepEqual(['what does case 31 say','لخص القضية رقم ٣١','case code 4096','latest 10 cases','المادة 31 من الدستور','القضية 5 ضد 247055000'].map(caseNumbers),[['31'],['31'],['4096'],[],[],['247055000','5']]);
 const {askedLanguage,asksStory}=await import('../lib/assistant-ask.ts');
 assert.deepEqual(['give me a summary story in arabic of what happened in case code 4096','لخص 4027 بالإنجليزية','لخص 4027','Arabic Bank cases'].map(askedLanguage),['ar','en','','']);
 assert.ok(['give me a summary story in arabic','what happened in case 4096','لخّص القضية رقم 4096','احكِ لي قصة القضية'].every(asksStory)&&!['next session of case 4096','ما جلساتي اليوم؟'].some(asksStory))}
// The app shows the list itself, and an answer of «I find nothing» beside it is not shown (owner, 23 December 2026).
{const {answerLists,factsToSend,saysNothing,asksHow}=await import('../lib/assistant-ask.ts');const facts={'جلسات ومتابعات يوم 2026-11-30':day,'دليل التطبيق':['x']},[l]=answerLists(facts);
 assert.equal(answerLists(facts).length,1);assert.deepEqual([l.total,l.rows[0].id,l.rows[0].code,l.rows[0].opponent],[1,'f1','7001','خصم تجريبي']);
 assert.equal(factsToSend(facts)['جلسات ومتابعات يوم 2026-11-30'].cases[0].id,undefined);
 assert.ok(['لا أجد في المعطيات قائمة','I cannot find a list','I don’t see any'].every(saysNothing));assert.ok(!['34 جلسة اليوم','There are 34 hearings'].some(saysNothing));
 assert.ok(asksHow('كيف أسجل جلسة')&&asksHow('where do I add')&&!asksHow('sittings this week'))}
assert.equal((await ask(admin.token,'facts',{list:{view:'deadlines',deadlineFilter:'followup',reportDate:'2026-12-01'}})).total,0);
assert.ok(typeof (await ask(admin.token,'facts',{list:{view:'deadlines',deadlineFilter:'overdue',reportDate:'2026-11-30'}})).total==='number');
assert.deepEqual(await ask(admin.token,'facts',{}),{total:0,cases:[]});
// The cases added last, by when each was first recorded, asked in either language (owner, 23 December 2026).
{const {newestAsked}=await import('../lib/assistant-ask.ts');
 for(const [q,n] of [["what's the latest10 added cases",10],['show me the newest cases',10],['last 5 cases added',5],['أحدث ٥ قضايا',5],['ما آخر القضايا المضافة؟',10],['القضايا الجديدة',10],['latest 90 cases',25],
  ['what is the last session of case 4027',0],['ما آخر جلسة في القضية 4027',0],['لخص القضية رقم 4027',0],['القبض',0],['hi',0]])assert.equal(newestAsked(q),n,q);
 await db.exec('reset role');
 for(const [i,h] of [[1,30],[2,200],[3,2],[4,1]]){await db.query('insert into public.mawatheeq_cases(id,payload,revision,archived) values($1,$2,1,$3)',['n'+i,{code:String(8000+i),client:'موكل',opponent:'خصم '+i,ruling:'x'},i===4]);
  await db.query("insert into public.mawatheeq_audit(actor,record_id,action,created_at) select id,$1,'create_case',now()-make_interval(hours=>$2) from mawatheeq_private.accounts limit 1",['n'+i,h]);
  await db.query("insert into public.mawatheeq_audit(actor,record_id,action,created_at) select id,$1,'update_case',now() from mawatheeq_private.accounts limit 1",['n'+i])}
 await db.exec('set role anon');
 const got=await ask(admin.token,'facts',{list:{view:'newest',limit:2}});
 assert.deepEqual(got.cases.map(c=>c.code),['8003','8001'],'Newest first; a later change or an archived case does not count');assert.match(got.cases[0].added,/^\d{4}-\d{2}-\d{2}$/);
 assert.equal(got.total,2);assert.equal(got.addedLast7Days,2);assert.equal(got.cases[0].ruling,undefined)}
// Several laws with the number asked for are shown, not written about; a long answer is cut at a sentence.
{const {manyLaws,shortOf}=await import('../lib/assistant-ask.ts'),h=(id,direct=true)=>({direct,law:{id}});
 assert.ok(manyLaws({sure:true,hits:[h('a'),h('b')]}));assert.ok(!manyLaws({sure:true,hits:[h('a'),h('a')]})&&!manyLaws({sure:false,hits:[h('a'),h('b')]})&&!manyLaws({sure:true,hits:[h('a'),h('b',false)]})&&!manyLaws(null));
 assert.equal(shortOf('قصيرة.'),'');const cut=shortOf('جملة كاملة هنا. '.repeat(100));assert.ok(cut.length<=600&&cut.endsWith('هنا.'))}
// One lookup for any question about the records: what the assistant fills in is checked, and the search is the server's.
{const {readPlan,planTitle,planList,needsLookup,lookupGuide,planFacts}=await import('../lib/assistant-plan.ts');
 const w=(about,where,rest={})=>readPlan({text:'',open:{page:'lookup',filters:{about,where,...rest}}});
 assert.deepEqual(w('cases',[['outcome','is','لصالحنا'],['judgmentDate','is','2026']],{groupBy:'lawyer'}),{about:'cases',where:[['outcome','is','لصالحنا'],['judgmentDate','from','2026'],['judgmentDate','to','2026']],groupBy:'lawyer'});
 assert.deepEqual(w('hearings',[{field:'date',op:'>=',value:'2026-12-23'}]),{about:'sessions',where:[['date','from','2026-12-23']],sort:['date','asc']},'Said another way');
 assert.equal(w('cases',[['shoeSize','is','4']]),null,'A condition that cannot be searched is not left out');assert.equal(w('salaries',[]),null);assert.equal(w('cases',[['judgmentDate','from','yesterday']]),null);
 assert.equal(readPlan({text:'none',open:null}),null);assert.equal(readPlan(null),null);assert.equal(readPlan({text:'{"about":"cases","where":[]}'}).about,'cases');
 assert.deepEqual(w('cases',[['insurance','has','yes']]).where,[['insurance','is','true']]);
 assert.equal(planTitle(w('cases',[['outcome','is','لصالحنا'],['judgmentDate','is','2026']],{groupBy:'lawyer'}),true),'Cases: outcome «لصالحنا», judgment date 2026, by lawyer');
 assert.equal(planTitle(w('cases',[['court','has','حولي'],['nextSession','empty','']]),false),'القضايا: المحكمة «حولي»، بلا الجلسة القادمة');
 for(const [q,ready,want] of [["what's the latest10 added cases",true,false],['okay what about the next coming sittings this week',true,false],['ما جلساتي اليوم وغداً؟',true,false],['ما القضايا التي انتهت مهلة الطعن فيها؟',true,false],['hi',false,false],['شكراً',false,false],
  ['sittings this week for haitham',true,true],['جلسات هذا الأسبوع في حولي',true,true],['how many cases do we have',true,true],['كم قضية لدينا',true,true],['which clients have the most cases',false,true],['who has file 4027',false,true]])assert.equal(needsLookup(q,ready),want,q);
 assert.deepEqual(Object.keys(lookupGuide(['cases']).records),['laws','cases','sessions'],'The laws, and only the records this person has');assert.equal(readPlan({open:{page:'lookup',filters:{about:'laws',where:[['text','has','غياب الخصوم']]}}}),null,'The laws are no records');
 await db.exec('reset role');
 const P=(date,followup,decision)=>({date,kind:'جلسة',text:'x',decision,followup,court:'محكمة الرقعي'});
 for(const [i,lawyer,court,outcome,procedures] of [['q1','هيثم العليمي','محكمة الرقعي','لصالحنا',[P('2026-01-01','2099-01-05','للاطلاع')]],['q2','هيثم العليمى','محكمة حولي','غير صالحنا',[P('2026-02-01','2026-02-20','للحكم')]],['q3','غيره','محكمة الرقعى','لصالحنا',[]]])
  await db.query('insert into public.mawatheeq_cases(id,payload,revision,archived) values($1,$2,1,false)',[i,{code:'9'+i.slice(1)+'00',lawyer,court,outcome,client:'موكل البحث',opponent:'خصم '+i,date:'2026-0'+i.slice(1)+'-10',type:'حكم أول درجة',procedures}]);
 await db.query("insert into mawatheeq_private.work_items(id,payload,revision,created_by,updated_by) select gen_random_uuid(),jsonb_build_object('kind','hearing','title','جلسة','status','open','caseId','q3','dueDate','2099-01-06','assigneeId',id),1,id,id from mawatheeq_private.accounts where username='admin'");
 await db.exec('set role anon');
 const mine=['client','is','موكل البحث'],q=s=>ask(admin.token,'lookup',s);
 // Answers come from every case's state today, not as it was last worked out.
 for(const [action,data] of [['lookup',{about:'cases',where:[mine]}],['facts',{list:{view:'newest',limit:'3'}}]]){await db.exec("reset role;update mawatheeq_private.case_list set state_day=state_day-3,state=state||'{\"remaining\":99}';set role anon");await ask(admin.token,action,data);
  await db.exec('reset role');assert.equal((await db.query("select count(*)::int n from mawatheeq_private.case_list where state_day<>mawatheeq_private.kuwait_today() or state->>'remaining'='99'")).rows[0].n,0,action);await db.exec('set role anon')}
 assert.deepEqual((await q({about:'cases',where:[mine,['lawyer','has','هيثم العليمي']],sort:['judgmentDate','desc']})).rows.map(r=>r.code),['9200','9100'],'However the name is spelled');
 const by=await q(w('cases',[mine,['court','has','الرقعي']],{groupBy:'outcome'}));assert.deepEqual([by.total,by.groups],[2,[{name:'لصالحنا',count:2}]]);
 assert.deepEqual((await q({about:'cases',where:[mine],groupBy:'judgmentDate:month'})).groups.map(g=>g.name),['2026-03','2026-02','2026-01']);
 assert.equal((await q({about:'cases',where:[mine,['court','not','حولي']]})).total,2);assert.equal((await q({about:'cases',where:[mine,['nextSession','empty','']]})).total,2);
 const next=await q(w('sessions',[mine,['state','is','قادمة']]));assert.deepEqual(next.rows.map(r=>[r.code,r.date,r.assignee]),[['9100','2099-01-05',undefined],['9300','2099-01-06','admin']],'A session only in the diary counts, with who attends it');
 assert.equal((await q({about:'sessions',where:[mine,['state','is','لم تُسجل نتيجتها']]})).rows[0].date,'2026-02-20');
 assert.equal((await q({about:'sessions',where:[mine,['assignee','is','me']]})).total,1);
 const l=planList(w('sessions',[mine,['state','is','قادمة']]),next,true);assert.equal(l.rows[0].id,'q1');assert.equal(l.rows[0].when,'05/01/2099');assert.equal(planFacts(next).firstRows[0].caseId,undefined);
 await assert.rejects(()=>q({about:'accounts'}),/غير صالح/);await assert.rejects(()=>q({about:'cases',where:[["x' or 1=1",'is','1']]}),/غير صالح/)}
// What speaks of the question before it is taken with it.
{const {followUp,asksLaws,storiesIn}=await import('../lib/assistant-ask.ts');
 for(const [q,want] of [['try again','again'],['ok try again please','again'],['حاول مرة أخرى','again'],['alright say that again in arabic','restate'],['in english','restate'],['translate it','restate'],['make it shorter','restate'],['بالعربي','restate'],['اختصرها','restate'],
  ['and what laws would justify the outcome','about'],['when is its next session','about'],['ما نتيجة هذه القضية','about'],['who is the opponent','about'],['hi',''],['summarize case code 100',''],['and in 2025?',''],['which cases did we lose and what was the outcome',''],['sittings this week',''],['what about the law 31',''],['المادة 31 من الدستور',''],['ما عقوبة السرقة','']])assert.equal(followUp(q),want,q);
 assert.ok(asksLaws('and what laws would justify the outcome'));assert.ok(asksLaws('ما المواد القانونية لهذا الحكم'));assert.ok(!asksLaws('who is the opponent'));
 assert.equal(storiesIn({'قضايا تطابق «100»':{total:1,cases:[{code:'100',events:[]}]},'x':{cases:[{events:[]}]}}).length,1);
 {const {caseLaws}=await import('../lib/case-laws.ts'),{mergeLaws}=await import('../lib/law-library.ts'),law=n=>JSON.parse(fs.readFileSync('public/law/'+n,'utf8'));
  const book=mergeLaws(law('kuwait-laws.json'),law('kuwait-laws-2.json').laws),of=c=>caseLaws(book,c).map(h=>h.law.id+':'+h.article.k);
  assert.deepEqual(of({client:'شركة للتأمين التكافلي',subject:'مطالبه بمبلغ421.500د.ك والتعويض2022/625',ruling:'الزام بمبلغ406.423د ك بالتضامم +20اتعاب'}),['civil:801','civil:227','civil:230','proc:119','proc:119 مكرر']);
  const custody=of({client:'موكلة',subject:'اسقاط حضانه',events:[{what:'للحكم )وقف تعليقي لحين الفصل في الدعوي'}]});assert.ok(custody.includes('family:189')&&custody.includes('proc:90'),String(custody));
  assert.deepEqual(of({client:'شركة اتصالات',subject:'مطالبه بمبلغ 500 د.ك'}),['civil:196','civil:197','evid:1']);assert.ok(of({subject:'مستحقات عماليه'}).includes('labor:51'));assert.ok(of({subject:'اخلاء'}).every(x=>x.startsWith('rent:')));
  assert.deepEqual(of({subject:'جنح تجاريه'}),[],'Nothing said rather than articles about something else');assert.deepEqual(of({}),[])}
 const fix=async(t,f)=>{await db.exec('reset role');const r=(await db.query('select mawatheeq_private.assistant_figures($1,$2) v',[t,f])).rows[0].v;await db.exec('set role anon');return r},F='بمبلغ421.500د.ك الزام بمبلغ406.423د ك +20اتعاب و 1,250 دينار';
 assert.equal(await fix('مبلغ 421,500 د.ك، حكم 406,423. و 20% أتعاب و1,250',F),'مبلغ 421.500 د.ك، حكم 406.423. و 20 أتعاب و1,250','An amount said again stays the amount');
 assert.equal(await fix('2,421,500 and 999,111 and 20% of cases',F),'2,421,500 and 999,111 and 20% of cases')}
// The box follows the language typed (owner, 23 December 2026).
{const {textDir}=await import('../lib/text-dir.ts');assert.deepEqual(['','okay','مرحبا','123','12 cases','١٢ قضية','#4027 hello','okay مرحبا'].map(textDir),['rtl','ltr','rtl','rtl','ltr','rtl','ltr','ltr'])}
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
assert.deepEqual(await ask(staff.token,'facts',{list:{view:'newest'}}),{total:0,addedToday:0,addedLast7Days:0,cases:[]});
for(const about of ['cases','sessions','staff','collections','archive'])assert.equal((await ask(staff.token,'lookup',{about})).total,0,'Nothing beyond what the person may see: '+about);
assert.equal((await ask(staff.token,'names')).lawyer,undefined);
// Someone with one case finds that one, its sessions and nothing of the others.
{await office(admin.token,'create_member',{username:'one_case',password:'Temporary-password-123',permissions:{...noAccess,sections:['cases'],caseIds:['q1']}});
 let one=await login('one_case','Temporary-password-123');await local(one.token,'password',{currentPassword:'Temporary-password-123',newPassword:'Fixture-password-456'});one=await login('one_case','Fixture-password-456');
 assert.deepEqual((await ask(one.token,'lookup',{about:'cases'})).rows.map(r=>r.code),['9100']);assert.deepEqual([...new Set((await ask(one.token,'lookup',{about:'sessions'})).rows.map(r=>r.code))],['9100']);
 for(const about of ['tasks','clients','collections','archive','staff'])assert.equal((await ask(one.token,'lookup',{about})).total,0,about)}
await ask(admin.token,'clear');assert.deepEqual((await ask(admin.token,'state')).messages,[]);
// The program on that computer closed: the station waits and is not counted as available; opened again, it is (23 December 2026).
await station(key,'hello');assert.equal((await ask(admin.token,'state')).online,true);
await station(key,'waiting',{reason:'off'});
state=await ask(admin.token,'state');assert.equal(state.online,false);assert.equal(state.stations[0].online,false);assert.equal(state.stations[0].waiting,'off');
await assert.rejects(()=>ask(admin.token,'ask',{question:'س'}),/غير متاح/,'Nothing is queued while it waits');
await station(key,'waiting',{reason:'<x>'});assert.equal((await ask(admin.token,'state')).stations[0].waiting,'');
await station(key,'next');state=await ask(admin.token,'state');assert.equal(state.online,true);assert.equal(state.stations[0].waiting,'');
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
// Finding the model program by itself: the saved address, else the usual ones; the key sent only where it was saved for.
const {findModel,pickModel,readCode,launcherVbs,startupVbs,runnerCmd,holdPlace,PLACES}=await import('../public/helper/mawatheeq-assistant.mjs');
assert.equal(pickModel([{id:'text-embedding-x'},{id:'chat-x'}]),'chat-x');assert.equal(pickModel([{id:'bge-m3'}]),'');
const at=(where,make)=>{const seen=[];const f=async(url,init)=>{seen.push([String(url),init.headers?.Authorization||'']);if(String(url)!==where+'/models')throw new Error('refused');return make(init)};f.seen=seen;return f};
const models=()=>new Response(JSON.stringify({data:[{id:'chat-x'}]}));
assert.deepEqual(await findModel({},async()=>{throw new Error('refused')}),{state:'off'});
const other=at(PLACES[1],models);
assert.deepEqual(await findModel({base:PLACES[0],key:'secret'},other),{state:'on',base:PLACES[1],key:''});
assert.deepEqual(other.seen.filter(x=>x[1]).map(x=>x[0]),[PLACES[0]+'/models'],'The key goes nowhere else');
assert.deepEqual(await findModel({base:PLACES[0]},at(PLACES[0],()=>new Response('{}',{status:401}))),{state:'key',base:PLACES[0]});
assert.deepEqual(await findModel({},at(PLACES[0],()=>new Response('{"data":[]}'))),{state:'empty',base:PLACES[0]});
assert.deepEqual(await findModel({},at(PLACES[6],()=>new Response('<html>'))),{state:'off'},'Another program on that port is not taken for it');
assert.deepEqual(await findModel({},at(PLACES[6],()=>new Response('{}',{status:401}))),{state:'off'});
// Closed, opened, a question answered, closed again: with nobody touching it.
let up=false,given=false;const calls=[];
const life=async(url,init)=>{url=String(url);
 if(url.startsWith('http://127.0.0.1')){if(!up||!url.startsWith(PLACES[0]))throw new Error('refused');return url.endsWith('/models')?models():new Response(JSON.stringify({choices:[{message:{content:'{"text":"تم"}'}}]}))}
 const b=JSON.parse(init.body);calls.push(b.p_action+(b.p_data.reason?':'+b.p_data.reason:''));
 if(b.p_action==='next'){const request=given?null:{id:'q1',kind:'ask',question:'س'};given=true;return new Response(JSON.stringify({request}))}
 return new Response(JSON.stringify({name:'x'}))};
const realNow=Date.now;let clock=realNow(),n=0;Date.now=()=>clock;
try{await createStation({url:'http://x',apikey:'k',key:'0'.repeat(64),model:{}},life).loop({saved:()=>({}),rounds:14,pause:async ms=>{clock+=ms;n++;if(n===2)up=true;if(n===6)up=false}})}finally{Date.now=realNow}
assert.deepEqual(calls.slice(0,4),['waiting:off','hello','next','answer']);assert.ok(calls.slice(4).includes('waiting:off'),'Closed again, it says so');
assert.equal(calls.slice(calls.lastIndexOf('waiting:off')).includes('next'),false,'No question is taken while it is closed');
// Refused for a key: one window, once. Stopped in the app: it ends rather than trying for ever.
let windows=0;await createStation({url:'http://x',apikey:'k',key:'0'.repeat(64),model:{}},async url=>String(url).startsWith('http://127')?new Response('{}',{status:401}):new Response('{"name":"x"}')).loop({saved:()=>({}),rounds:5,pause:async()=>{},onKey:()=>windows++});
assert.equal(windows,1);
await assert.rejects(()=>createStation({url:'http://x',apikey:'k',key:'0'.repeat(64),model:{}},async()=>new Response(JSON.stringify({code:'28000'}),{status:403})).loop({saved:()=>({}),rounds:3,pause:async()=>{}}),e=>e.stopped===true);
const held=await holdPlace(47899);assert.ok(held);assert.equal(await holdPlace(47899),false,'One copy at a time');held.close();
// The one-file setup: Windows line endings, the link put in by the app, nothing asked, nothing blocked by policy.
const cmd=fs.readFileSync('public/helper/mawatheeq-assistant-setup.cmd','utf8');
assert.ok(!/[^\r]\n/.test(cmd)&&/^[\x00-\x7f]*$/.test(cmd)&&!/powershell -|powershell\.exe/i.test(cmd));
assert.equal(cmd.split('__CODE__').length,2);assert.match(cmd,/mawatheeq-assistant\.mjs" install/);
// Windows' curl refuses every site while the list of cancelled certificates cannot be reached (the owner's computer, 23
// December 2026): both setups try again without that list, then through Node.js, the certificate itself always checked.
for(const f of ['assistant','files']){const t=fs.readFileSync(`public/helper/mawatheeq-${f}-setup.cmd`,'utf8');
 assert.ok(!/[^\r]\n/.test(t)&&/^[\x00-\x7f]*$/.test(t));assert.equal(t.split('\r\n:get\r\n').length,2);assert.match(t,/call :get "%SITE%\/helper\//);
 const get=t.slice(t.indexOf('\r\n:get\r\n'));assert.match(get,/--ssl-revoke-best-effort/);assert.ok(!/--ssl-no-revoke|--insecure| -k /.test(get));
 assert.ok(t.indexOf('--ssl-no-revoke')<t.indexOf('certutil -hashfile'),'Only what the checksum decides on');
 const js=get.match(/-e "(.*?)" "%~1"/)[1],dir=fs.mkdtempSync('/tmp/mawatheeq-get-'),srv=(await import('node:http')).createServer((q,r)=>{r.statusCode=q.url==='/ok'?200:404;r.end('the station')});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));const run=u=>new Promise(r=>import('node:child_process').then(c=>c.execFile(process.execPath,['-e',js,`http://127.0.0.1:${srv.address().port}${u}`,dir+'/out'],e=>r(e?e.code:0))));
 assert.equal(await run('/ok'),0);assert.equal(fs.readFileSync(dir+'/out','utf8'),'the station');assert.equal(await run('/no'),1);srv.close();fs.rmSync(dir,{recursive:true})}
const code={url:'https://x.supabase.co',apikey:'k',key:'a'.repeat(64)};
assert.deepEqual(readCode(Buffer.from(JSON.stringify(code)).toString('base64')),code);assert.throws(()=>readCode('__CODE__'),/not valid/);
assert.match(runnerCmd(),/mawatheeq-assistant\.mjs run/);assert.match(launcherVbs(),/, 0, False/);assert.match(startupVbs(),/%LOCALAPPDATA%/);
await db.close();
console.log('Passed «المساعد»: station key, one question at a time, answer and conversation kept, context not kept, history sent, the facts sent, client and other accounts kept out, pages read, station stopped, the program\'s rules and answers, the computer connecting by itself when its model program opens and waiting when it closes.');
