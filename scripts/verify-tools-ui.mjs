// Synthetic end-to-end test for notifications, quick search, personal work, calendar and printing.
// Run the Pages dev server on 127.0.0.1:4175 first. Uses an isolated in-memory database; never contacts the real backend.
import {supportFilterSelects} from './filter-select-helper.mjs';
import {classicLook} from './classic-look.mjs';
// Pages opened before stay in the document, hidden, so going back is instant: «:visible» counts only the rows on screen.
import {handle as passkeyHandle} from '../supabase/functions/passkey/core.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createFilesServer} from '../public/helper/mawatheeq-files.mjs';
import {WAFI_DIR} from '../lib/file-room.ts';
import {createRequire} from 'node:module';
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.env.PLAYWRIGHT_MODULES_PATH||process.cwd()]}));
const artifacts=(process.env.OFFICE_TEST_ARTIFACTS||'/tmp/mawatheeq-office-ui')+'/tools';fs.mkdirSync(artifacts,{recursive:true});
const db=new PGlite({extensions:{pgcrypto}});
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated,service_role;grant select,insert,update,delete on storage.objects to anon,authenticated;`);
for(const file of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values ('tools_owner',extensions.crypt($1,extensions.gen_salt('bf',4)),false)",['Synthetic-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts;set role anon");
const rpc=async(name,args)=>(await db.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) result`,args)).rows[0].result;
const login=await rpc('mawatheeq_local_login',['tools_owner','Synthetic-password-123']);
const local=(action,data)=>rpc('mawatheeq_local_request',[login.token,action,JSON.stringify(data)]);
const office=(action,data={})=>rpc('mawatheeq_office_request',[login.token,action,JSON.stringify(data)]);
const iso=d=>new Date(Date.now()+d*864e5).toLocaleDateString('en-CA',{timeZone:'Asia/Kuwait'});
const today=iso(0);
for(let i=0;i<3;i++)await local('save_case',{case:{id:'tools-case-'+i,code:'TOOL-'+i,...(i===1?{code2:'1015',code2Letter:'و'}:{}),autoNumber:String(7000+i),caseNumber:'2026/'+(300+i),client:'شركة أدوات تجريبية',clientGroup:'شركة أدوات تجريبية',opponent:'خصم الأدوات '+i,date:i===0?iso(-27):'2026-01-05',type:'حكم أول درجة',outcome:'لصالحنا',ruling:'<b>منطوق تجريبي</b>',procedures:[],revision:0}});
const me=(await office('context')).user.id;
const work=(id,extra)=>office('save_work',{item:{id,revision:0,caseId:'tools-case-1',title:'عمل '+id,kind:'task',dueDate:today,dueTime:'',assigneeId:me,priority:'normal',status:'open',location:'',notes:'',completionNote:'',...extra}});
await work('11111111-1111-4111-8111-111111111111',{title:'مهمة متأخرة تجريبية',dueDate:iso(-2)});
await work('22222222-2222-4222-8222-222222222222',{title:'جلسة اليوم التجريبية',kind:'hearing',dueTime:'09:30',location:'المحكمة الكلية'});
await work('33333333-3333-4333-8333-333333333333',{title:'مهمة الأسبوع القادم',dueDate:iso(3)});
await rpc('mawatheeq_client_request',[login.token,'save',JSON.stringify({client:{id:'44444444-4444-4444-8444-444444444444',name:'شركة اتصال تجريبية',kind:'organization',sector:'other',contacts:[{id:'55555555-5555-4555-8555-555555555555',name:'منسق تجريبي',role:'متابعة',phone:'٩٩٩٩ ١٢٣٤',notes:''}],aliases:[],notes:'',needsReview:false,revision:0}})]);
const dept=(workspace,record)=>rpc('mawatheeq_department_request',[login.token,'save_record',JSON.stringify({workspace,record:{revision:0,caseId:'',subjectId:'',...record}})]);
await dept('accounting',{id:'66666666-6666-4666-8666-666666666661',workspace:'accounting',kind:'entry',payload:{type:'fee',date:iso(-3),currency:'KWD',amount:'10',reference:'FEE-1',party:'موكل تجريبي',notes:''}});
await dept('accounting',{id:'66666666-6666-4666-8666-666666666662',workspace:'accounting',kind:'entry',payload:{type:'receipt',date:iso(-1),currency:'KWD',amount:'2.5',reference:'RC-1',party:'موكل تجريبي',notes:'دفعة أولى'}});
await dept('hr',{id:'77777777-7777-4777-8777-777777777771',workspace:'hr',kind:'employee',payload:{employeeNumber:'E-1',name:'موظف تجريبي',title:'محامٍ',department:'القضايا',phone:'',startDate:'2025-01-01',status:'active',notes:''}});
await office('create_member',{username:'tools_clerk',password:'Temporary-password-123',permissions:{sections:['cases','work'],caseScope:'selected',caseIds:['tools-case-0'],canEdit:true,canExport:false}});
const clerkSession=await rpc('mawatheeq_local_login',['tools_clerk','Temporary-password-123']);
await rpc('mawatheeq_local_request',[clerkSession.token,'password',JSON.stringify({currentPassword:'Temporary-password-123',newPassword:'Fixture-password-123'})]);
await rpc('mawatheeq_comment_request',[clerkSession.token,'post',JSON.stringify({targetType:'case',targetId:'tools-case-0',body:'هل استلمنا صيغة الحكم؟',mentions:[me]})]);
const leaveYear=today.slice(0,4),leaveStart=leaveYear+'-02-10',leaveEnd=leaveYear+'-02-12';
await dept('hr',{id:'77777777-7777-4777-8777-777777777772',workspace:'hr',kind:'leave',subjectId:'77777777-7777-4777-8777-777777777771',payload:{type:'سنوية',fromDate:leaveStart,toDate:leaveEnd,status:'approved',notes:'',decisionNote:'معتمدة'}});

const browser=classicLook(await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})}));
const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce',timezoneId:'Asia/Kuwait'});
// The test machine has few cores; pin full effects so automatic light mode does not hide what is being tested.
await context.addInitScript(()=>{try{const k='mawatheeq.appearance.v1',a=JSON.parse(localStorage.getItem(k)||'{}');if(!a.performance){a.performance='full';localStorage.setItem(k,JSON.stringify(a))}}catch{/* test setup */}});
const page=await context.newPage();const errors=[];
supportFilterSelects(page.locator('body'));
page.on('pageerror',e=>errors.push(e.message));
let slowServer=0;const uploads=[],caseUploads=[],caseRemoved=[];
// The synthetic backend for every page in a context: database calls, the files function and chat storage uploads.
async function wireFixture(ctx){
 await ctx.route('**/app-config.json',route=>route.fulfill({json:{supabaseUrl:'https://office-fixture.supabase.co',supabasePublishableKey:'sb_publishable_synthetic'}}));
 await ctx.route('https://office-fixture.supabase.co/**',async route=>{
  const req=route.request();if(slowServer)await new Promise(r=>setTimeout(r,slowServer));const url=new URL(req.url());
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
  if(url.pathname.includes('/storage/v1/object/upload/sign/mawatheeq-chat/')){uploads.push(url.pathname);return route.fulfill({json:{Key:url.pathname}})}
  if(url.pathname.includes('/storage/v1/object/sign/mawatheeq-chat/'))return route.fulfill({contentType:'application/pdf',body:'%PDF-1.4 synthetic'});
  // Case documents: a signed upload stores the object (the database checks it exists before saving the record).
  if(url.pathname.includes('/storage/v1/object/upload/sign/mawatheeq-case-files/')){const path=decodeURIComponent(url.pathname.split('/mawatheeq-case-files/')[1]);caseUploads.push(path);
   if(/^cases\/[0-9a-f]{32}\/[0-9a-f-]{36}$/.test(path))await db.exec(`reset role;insert into storage.objects(bucket_id,name) values('mawatheeq-case-files','${path}');set role anon`);return route.fulfill({json:{Key:'mawatheeq-case-files/'+path}})}
  if(url.pathname.includes('/storage/v1/object/sign/mawatheeq-case-files/'))return route.fulfill({contentType:'application/pdf',headers:{'access-control-allow-origin':'*'},body:'%PDF-1.4 synthetic'});
  const name=url.pathname.split('/').pop();const body=req.postDataJSON();
  // The «passkey» edge function: its own checks (supabase/functions/passkey/core.ts) on this database, for the address
  // the page was opened at (a passkey belongs to a site name, so the passkey run opens the app at «localhost»).
  if(name==='passkey'){const origin=req.headers().origin||'';const out=await passkeyHandle({rpId:new URL(origin||'http://localhost').hostname,origins:[origin],rpc:async(action,data)=>{
    try{return await db.transaction(async tx=>{await tx.exec('set local role service_role');return (await tx.query('select public.mawatheeq_passkey_service($1,$2) r',[action,JSON.stringify(data)])).rows[0].r||{}})}
    catch(e){throw Object.assign(new Error(e.message),{code:e.code,db:true})}}},body);return route.fulfill({status:out.status,json:out.data})}
  if(name==='local-files'&&/^case_/.test(body.action)){const action=body.action.slice(5);
   try{const r=await rpc('mawatheeq_case_file_request',[body.sessionToken,action,JSON.stringify(action==='upload'?{caseId:body.caseId,size:body.size,mime:body.mime}:{id:body.id})]);
    if(action==='delete')caseRemoved.push(r.path);
    return route.fulfill({json:action==='upload'?{path:r.path,token:'synthetic'}:action==='download'?{path:r.path,url:'https://office-fixture.supabase.co/storage/v1/object/sign/mawatheeq-case-files/'+r.path+'?token=synthetic'}:{path:r.path}})}
   catch(e){return route.fulfill({json:{error:e.message}})}}
  if(name==='local-files'){const upload=body.action==='chat_upload';
   try{const r=await rpc('mawatheeq_chat_request',[body.sessionToken,upload?'file_upload':'file_download',JSON.stringify(upload?{conversationId:body.conversationId,name:body.name,size:body.size,mime:body.mime}:{path:body.path})]);
    return route.fulfill({json:upload?{path:r.path,token:'synthetic'}:{path:r.path,url:'https://office-fixture.supabase.co/storage/v1/object/sign/mawatheeq-chat/'+r.path+'?token=synthetic'}})}
   catch(e){return route.fulfill({json:{error:e.message}})}}
  if(!['mawatheeq_local_login','mawatheeq_appearance_request','mawatheeq_ticket_request','mawatheeq_passkey_request','mawatheeq_local_request','mawatheeq_client_request','mawatheeq_office_request','mawatheeq_paper_request','mawatheeq_department_request','mawatheeq_finance_request','mawatheeq_comment_request','mawatheeq_chat_request','mawatheeq_case_file_request','mawatheeq_announcement_request','mawatheeq_case_delete_request','mawatheeq_contract_request','mawatheeq_assistant_request','mawatheeq_night_request','mawatheeq_files_request'].includes(name))return route.fulfill({status:400,json:{message:'Unexpected synthetic endpoint'}});
  const args=name==='mawatheeq_local_login'?[body.p_username,body.p_password]:[body.p_token,body.p_action,JSON.stringify(body.p_data||{})];
  try{await route.fulfill({json:await rpc(name,args)})}catch(e){await route.fulfill({status:400,json:{message:e.message,code:e.code||'P0001'}})}
 });
}
await wireFixture(context);
const base='http://127.0.0.1:4175/Mawatheeq/';
await page.goto(base);
await page.getByLabel('اسم المستخدم',{exact:true}).fill('tools_owner');await page.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');
await page.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();
await page.getByRole('button',{name:'فتح القضايا'}).click();

// The overview is statistics only: personal work lives on «المهام والجلسات» and in the notifications.
const latest=page.locator('.ov-col .panel').filter({has:page.getByRole('heading',{name:'أحدث الأحكام'})});
await latest.getByText('TOOL-0').first().waitFor();
assert.equal(await page.getByRole('region',{name:'عملي'}).count(),0,'No personal work list on the overview');

// A refresh opens instantly from the last visit even when the server is slow, then the server's copy takes over.
await page.waitForFunction(()=>!!localStorage.getItem('mawatheeq.boot.v1'));await page.waitForTimeout(300);
// Each server answer takes 8 s, so anything shown sooner came from the last visit, not the server.
slowServer=8000;const reloadStart=Date.now();await page.reload();
await latest.getByText('TOOL-0').first().waitFor({timeout:7000});
assert.ok(Date.now()-reloadStart<7500,'Workspace and work appear before the slow server answers');
assert.equal(await page.getByText('جارٍ تحميل سجلاتك',{exact:false}).count(),0,'No loading placeholder on a refresh');
await page.screenshot({path:artifacts+'/instant-reload.png'});
slowServer=0;await page.waitForTimeout(8500);

// Notifications: my overdue and today work plus the approaching deadline, most urgent first.
const bell=page.getByRole('button',{name:/^التنبيهات/});
await page.waitForFunction(()=>/التنبيهات: [3-9]/.test(document.querySelector('.notice-trigger')?.getAttribute('aria-label')||''));
await bell.click();
const panel=page.locator('.notice-panel');
await panel.getByText('مهمة متأخرة: مهمة متأخرة تجريبية').waitFor();
assert.ok(await panel.getByText('جلسة اليوم: جلسة اليوم التجريبية').isVisible());
assert.ok(await panel.getByText('مهلة الطعن تقترب: TOOL-0').isVisible(),'Approaching appeal deadline');
assert.ok(await panel.getByText(/قضية انتهت مهلة الطعن فيها/).isVisible(),'Expired deadlines are summarized');
assert.equal(await panel.locator('.notice-item').first().innerText().then(t=>t.includes('متأخرة')),true,'Overdue work is listed first');
await page.screenshot({path:artifacts+'/notifications.png'});
await panel.getByText('مهمة متأخرة: مهمة متأخرة تجريبية').click();
const editor=page.getByRole('dialog');
await editor.getByRole('heading',{name:'مهمة متأخرة تجريبية'}).waitFor();
assert.equal(await editor.getByLabel('عنوان العمل',{exact:true}).inputValue(),'مهمة متأخرة تجريبية','Notification opens that task');
// Task windows follow the case window: pinned facts, previous/next with Alt+arrows.
assert.ok(await editor.locator('.case-pin .case-facts').getByText('المسؤول',{exact:true}).isVisible(),'Task essentials are pinned');
assert.ok(await editor.locator('.case-nav').isVisible(),'Task window can step through the list');
await page.keyboard.press('Alt+ArrowLeft');
await page.waitForFunction(()=>document.querySelector('[data-record-window] input')?.value!=='مهمة متأخرة تجريبية');
assert.equal(await page.locator('[data-record-window]').getAttribute('data-enter'),'next','Next task slides in');
await page.screenshot({path:artifacts+'/task-window.png'});
await page.keyboard.press('Escape');await page.locator('[data-record-window]').waitFor({state:'hidden'});

// Month calendar.
await page.getByRole('button',{name:'تقويم شهري'}).click();
const calendar=page.getByRole('grid');
await calendar.getByRole('button',{name:/جلسة اليوم التجريبية/}).waitFor();
assert.ok(await page.locator('.calendar-day.today').count()===1,'Today is highlighted');
await page.screenshot({path:artifacts+'/calendar.png'});
await calendar.getByRole('button',{name:/جلسة اليوم التجريبية/}).click();
assert.equal(await page.getByRole('dialog').getByLabel('عنوان العمل',{exact:true}).inputValue(),'جلسة اليوم التجريبية');
await page.keyboard.press('Escape');
await page.getByRole('button',{name:'الشهر التالي'}).click();
// Its own days only: on the last days of a month, the next month's grid also shows those days (marked «outside»).
assert.equal(await calendar.locator('.calendar-day:not(.outside)').getByRole('button',{name:/جلسة اليوم التجريبية/}).count(),0,'Next month does not repeat this month\'s work');
await page.getByRole('button',{name:'هذا الشهر'}).click();

// Quick search with the keyboard shortcut.
await page.keyboard.press('Control+k');
const search=page.getByRole('dialog',{name:'بحث سريع'});
await search.getByRole('combobox').fill('7002');
await search.getByText('TOOL-2 · شركة أدوات تجريبية').waitFor();
await page.keyboard.press('Enter');
await page.locator('.case-pin').getByText('خصم الأدوات 2').waitFor();
// The case file keeps company, opponent, case number and progress pinned while the rest scrolls.
{const pin=page.locator('.case-pin');assert.ok(await pin.getByText('2026/302').isVisible(),'case number in the pinned header');await pin.locator('.progress-steps .step').first().waitFor();assert.equal(await pin.locator('.progress-steps .step').count(),4);
 await page.waitForTimeout(700);const before=await pin.boundingBox();
 await page.locator('.case-main').evaluate(e=>e.scrollTo(0,e.scrollHeight));await page.waitForTimeout(200);
 const box=await pin.boundingBox();assert.ok(before&&box&&Math.abs(box.y-before.y)<2,'the case essentials stay in place while the fields scroll');assert.ok(await pin.getByText('شركة أدوات تجريبية').isVisible());
 await page.locator('.case-main').evaluate(e=>e.scrollTo(0,0));}

// Printable case sheet uses escaped case text.
await page.evaluate(()=>{window.__printed='';window.__mawatheeqPrint=h=>{window.__printed+=h}});
await page.getByRole('button',{name:'طباعة الملف'}).click();
const printed=await page.evaluate(()=>window.__printed);
assert.ok(printed.includes('TOOL-2')&&printed.includes('&lt;b&gt;منطوق تجريبي&lt;/b&gt;')&&!printed.includes('<b>منطوق'),'Case sheet is printed with escaped text');
assert.ok(!printed.includes('مهمة متأخرة تجريبية'),'Work linked to another case is not printed');
await page.keyboard.press('Escape');

// A mention opens the case discussion; replies can mention colleagues and authors can delete their own comments.
await bell.click();
await panel.getByText('أشار إليك tools_clerk').click();
const discussion=page.getByRole('region',{name:'النقاش الداخلي'});
await discussion.getByText('هل استلمنا صيغة الحكم؟').waitFor();
// Typing «@» offers colleagues who can see the case; the chosen one is notified.
const newComment=discussion.getByLabel('تعليق جديد');
await newComment.fill('نعم، استلمناها اليوم ');await newComment.pressSequentially('@tools_c');
await discussion.getByRole('option').filter({hasText:'@tools_clerk'}).click();
await discussion.getByRole('button',{name:'إرسال التعليق'}).click();
await discussion.getByText('نعم، استلمناها اليوم').waitFor();
await discussion.getByRole('list').getByRole('button',{name:'@tools_clerk'}).waitFor(); // The mention shows as a name chip
assert.equal((await rpc('mawatheeq_comment_request',[clerkSession.token,'mentions','{}'])).items.length,1,'The mentioned colleague receives the comment');
// Replies nest under the comment they answer, notify its author, and can cite a case by office code with «#».
const question=discussion.locator('.comment-list>li').filter({hasText:'هل استلمنا صيغة الحكم؟'});
await question.getByRole('button',{name:'رد'}).first().click();
const replyBox=question.getByLabel(/الرد على/);await replyBox.fill('راجع ');await replyBox.pressSequentially('#TOOL');
await question.getByRole('option').filter({hasText:'كود TOOL-0'}).first().click();await replyBox.pressSequentially('أيضاً');
assert.match(await replyBox.inputValue(),/^راجع كود TOOL-0 أيضاً$/,'«#» inserts the office code in a reply');
await question.getByRole('button',{name:'إرسال الرد'}).click();
const answer=question.locator('.comment-replies>li').filter({hasText:'أيضاً'});
await answer.waitFor({timeout:15000}).catch(async e=>{console.log('Discussion when the reply did not appear:\n'+await discussion.innerText());throw e});
await answer.getByRole('button',{name:'كود TOOL-0'}).waitFor();
assert.equal((await rpc('mawatheeq_comment_request',[clerkSession.token,'mentions','{}'])).items.length,2,'The answered author is notified of the reply');
// Mentioning someone offers «المشار إليهم فقط»: the comment is then private to them, the author and the office owner.
await newComment.fill('ملاحظة خاصة ');await newComment.pressSequentially('@tools_c');
await discussion.getByRole('option').filter({hasText:'@tools_clerk'}).click();
await discussion.getByLabel(/المشار إليهم فقط/).check();await discussion.getByRole('button',{name:'إرسال التعليق'}).click();
const secret=discussion.locator('.comment-list>li').filter({hasText:'ملاحظة خاصة'});await secret.locator('.comment-private').getByText(/خاص/).waitFor();
assert.equal((await rpc('mawatheeq_comment_request',[clerkSession.token,'list',JSON.stringify({targetType:'case',targetId:'tools-case-0'})])).find(c=>c.body.startsWith('ملاحظة خاصة')).private,true,'The comment is stored as private');
await page.screenshot({path:artifacts+'/discussion.png'});
await secret.getByRole('button',{name:'حذف التعليق'}).click();await secret.waitFor({state:'detached'}).catch(()=>{});
await question.getByRole('button',{name:'إخفاء الردود'}).click();await answer.waitFor({state:'detached'});await question.getByRole('button',{name:/عرض الرد/}).click();await answer.waitFor();
// A colleague's name opens a one-to-one chat with them.
await question.getByRole('button',{name:'tools_clerk'}).first().click();
const withClerk=page.getByRole('dialog',{name:'المحادثات'});await withClerk.locator('.chat-title').getByText('tools_clerk').waitFor();
await withClerk.getByLabel('نص الرسالة').fill('بخصوص النقاش');await withClerk.getByRole('button',{name:'إرسال'}).click();await withClerk.locator('.chat-main').getByText('بخصوص النقاش').waitFor();
await withClerk.getByRole('button',{name:'إغلاق المحادثات'}).click();await withClerk.waitFor({state:'detached'});
await answer.getByRole('button',{name:'حذف التعليق'}).click();await question.locator('.comment-replies>li.deleted').waitFor();
await discussion.getByRole('listitem').filter({hasText:'نعم، استلمناها اليوم'}).getByRole('button',{name:'حذف التعليق'}).click();
await page.waitForFunction(()=>document.querySelectorAll('.comment-thread li.deleted').length===3);
assert.equal(await question.locator(':scope>.comment-meta').getByRole('button',{name:'حذف التعليق'}).count(),1,'The office owner can moderate colleagues\' comments');
await page.keyboard.press('Escape');
await bell.click();
await page.waitForFunction(()=>document.querySelector('.notice-panel')&&![...document.querySelectorAll('.notice-item')].some(e=>e.textContent.includes('أشار إليك')),null,{timeout:5000});
await page.keyboard.press('Escape');
assert.equal((await rpc('mawatheeq_comment_request',[clerkSession.token,'mentions','{}'])).items.length,0,'A deleted reply leaves the colleague\'s mentions');

// Search finds sections too, and the header fits a phone.
await page.keyboard.press('Control+k');
await page.getByRole('dialog',{name:'بحث سريع'}).getByRole('combobox').fill('الإعدادات');
await page.keyboard.press('Enter');
await page.getByRole('heading',{name:'الإعدادات والبيانات',level:1}).waitFor();
await page.setViewportSize({width:390,height:844});
await page.goto(base+'#overview');await page.reload();await latest.getByText('TOOL-0').first().waitFor();
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),true,'No horizontal viewport overflow on mobile');
await page.screenshot({path:artifacts+'/mobile-overview.png',fullPage:true});
assert.equal(await page.locator('.account-bar,.legal-workspace-switch').count(),0,'No floating account controls over page content');
await page.setViewportSize({width:1440,height:1000});

// The guide page and duplicate shortcut cards are gone; guidance sits on each page and follows the settings.
assert.equal(await page.locator('.quick-card').count(),0);
assert.equal(await page.getByText('دليل الاستخدام').count(),0);
await page.goto(base+'#deadlines');await page.reload();
// The page help box is removed from every page (owner, 8 December 2026).
assert.equal(await page.getByText('كيف يعمل هذا القسم؟').count(),0);

// Client contacts can be called or messaged from the profile.
await page.goto(base+'#clients');await page.reload();
await page.getByRole('button',{name:/شركة اتصال تجريبية/}).click();
const call=page.locator('.case-main').getByRole('link',{name:'اتصال بـ منسق تجريبي'});
assert.equal(await call.getAttribute('href'),'tel:+96599991234','Arabic-digit local number becomes an international call link');
assert.equal(await page.locator('.case-main').getByRole('link',{name:'واتساب منسق تجريبي'}).getAttribute('href'),'https://wa.me/96599991234');
assert.equal(await page.locator('.case-pin').getByRole('link',{name:'اتصال بـ منسق تجريبي'}).getAttribute('href'),'tel:+96599991234','The follow-up contact can be called from the pinned summary');
await page.keyboard.press('Escape');

// Appearance choices apply instantly and persist on this device.
await page.getByRole('button',{name:'حساب tools_owner'}).click();
await page.getByRole('button',{name:'المظهر والحركة'}).click();
await page.getByRole('radio',{name:'كحلي'}).check();
await page.getByRole('radio',{name:/شبكة وضوء/}).check();
assert.deepEqual(await page.evaluate(()=>[document.documentElement.dataset.theme,document.documentElement.dataset.backdrop]),['navy','spotlight']);
await page.getByRole('button',{name:'تم'}).click();
await page.reload();await page.getByRole('heading',{name:'الموكلون',level:1}).waitFor();
assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'navy','Theme survives a reload');
assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.btn.primary')).backgroundColor),'rgb(31, 61, 99)','Primary actions follow the theme');
await page.getByRole('button',{name:'حساب tools_owner'}).click();await page.getByRole('button',{name:'المظهر والحركة'}).click();
await page.getByRole('radio',{name:'أصفر مشمس'}).check();assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--brand').trim()),'#a57400','Yellow theme applies');
assert.equal(await page.getByRole('radio',{name:/أبيض وذهبي|أسود وذهبي/}).count(),0,'one gold theme, not two');
await page.getByRole('radio',{name:'ساكورا',exact:true}).check();assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'rose');await page.locator('.ambient-canvas').waitFor({state:'attached'});assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.ambient-canvas')).display),'block','Sakura draws falling petals');
await page.getByRole('radio',{name:'ذهبي',exact:true}).check();assert.equal(await page.evaluate(()=>getComputedStyle(document.body).backgroundColor),'rgb(11, 10, 8)','Gold is black and gold by default');
await page.getByRole('radio',{name:'فاتح',exact:true}).check();assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'ivory','Gold in light mode is white and gold');await page.getByRole('radio',{name:/^حسب السمة/}).check();
await page.getByRole('radio',{name:'أزرق سماوي'}).check();await page.getByRole('radio',{name:/يراعات مضيئة/}).check();
assert.deepEqual(await page.evaluate(()=>[document.documentElement.dataset.theme,document.documentElement.dataset.backdrop]),['sky','fireflies']);
await page.getByRole('button',{name:'استعادة الافتراضي'}).click();await page.getByRole('button',{name:'تم'}).click();
assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'burgundy');
assert.equal(await page.evaluate(()=>document.documentElement.dataset.backdrop),'calligraphy','The office\'s calligraphy is the default backdrop');
assert.equal(await page.evaluate(()=>document.documentElement.dataset.pattern),'calligraphy','and the coloured panels\' pattern');
// Still pictures in the theme's colour, no drawing loop under them.
assert.equal(await page.locator('.ambient-calli.far').isVisible(),true);assert.equal(await page.locator('.ambient-canvas').isVisible(),false,'No canvas under the calligraphy');
// One backdrop at a time (owner, 23 November 2026: «background effects overlap instead of only one active»).
assert.equal(await page.locator('.ambient-wave.w1').isVisible(),false,'No wave bands under the calligraphy');
// Client profiles open in the same window as cases: pinned summary, quick actions, previous/next.
{const cards=page.locator('.client-card');if(await cards.count()>1){const first=(await cards.first().locator('h3').innerText()).trim();await cards.first().click();
 const win=page.locator('[data-record-window]');await win.locator('.case-facts').getByText('القضايا النشطة',{exact:true}).waitFor();
 assert.equal((await win.getByRole('heading').first().innerText()).trim(),first,'Client window shows the client');
 assert.ok(await win.locator('.case-quick').getByRole('button',{name:/إضافة شخص/}).isVisible(),'Quick actions are pinned');
 await page.screenshot({path:artifacts+'/client-window.png'});
 await page.keyboard.press('Alt+ArrowLeft');await page.waitForFunction(f=>document.querySelector('[data-record-window] h2')?.textContent?.trim()!==f,first);
 await page.keyboard.press('Escape');await win.waitFor({state:'hidden'})}}

// The trial themes are gone: their old secret words change nothing, and the theme list does not offer them.
const theme=()=>page.evaluate(()=>document.documentElement.dataset.theme);
await page.locator('body').click({position:{x:5,y:5}});await page.keyboard.type('persona');await page.keyboard.type('nier');
assert.equal(await theme(),'burgundy','The old secret words do nothing');
await page.getByRole('button',{name:'حساب tools_owner'}).click();await page.getByRole('button',{name:'المظهر والحركة'}).click();
assert.equal(await page.getByRole('radio',{name:/لصوص القلوب|يورها/}).count(),0,'Neither trial theme is listed');
await page.getByRole('radio',{name:'عنابي مواثيق'}).check();
await page.getByRole('radio',{name:/^بدون إخفاء الشكل/}).check();assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.cursor-halo')).display),'none','the cursor follower can be hidden');
await page.getByRole('radio',{name:'نقطة',exact:true}).check();assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.cursor-halo')).width),'8px');
await page.getByRole('radio',{name:'حلقة صغيرة',exact:true}).check();
await page.getByRole('button',{name:'تم'}).click();assert.equal(await theme(),'burgundy');

// Keyboard shortcuts.
await page.locator('body').press('Shift+Slash');
await page.getByRole('heading',{name:'اختصارات لوحة المفاتيح'}).waitFor();
await page.keyboard.press('Escape');
await page.locator('body').press('Alt+Digit2');
await page.getByRole('heading',{name:'سجل الأحكام',level:1}).waitFor();

// Closing an edited case asks first; recently opened cases appear in quick search.
await page.keyboard.press('Control+k');
const recentGroup=page.getByRole('dialog',{name:'بحث سريع'}).getByRole('group',{name:'فُتحت مؤخراً'});
await recentGroup.getByText(/TOOL-0/).waitFor();
assert.ok(await recentGroup.getByText(/TOOL-2/).isVisible(),'Both recently opened cases are offered');
await recentGroup.getByText(/TOOL-0/).click();
const sheet=page.getByRole('dialog').filter({has:page.locator('.case-pin').getByText('TOOL-0',{exact:true})});
await sheet.getByLabel('الخصم',{exact:true}).fill('خصم معدل دون حفظ');
await page.keyboard.press('Escape');
await page.getByRole('alertdialog').getByText('تغييرات غير محفوظة').waitFor();
await page.getByRole('button',{name:'متابعة التعديل'}).click();
assert.equal(await sheet.getByLabel('الخصم',{exact:true}).inputValue(),'خصم معدل دون حفظ','Edits are kept when continuing');
await page.keyboard.press('Escape');
await page.getByRole('button',{name:'إغلاق دون حفظ'}).click();
await sheet.waitFor({state:'hidden'});
assert.equal((await rpc('mawatheeq_local_request',[login.token,'cases_page','{"offset":0}'])).find(c=>c.id==='tools-case-0').payload.opponent,'خصم الأدوات 0','Discarded edits are not saved');

// Court levels: moving to appeal closes the first-instance file as a read-only record and starts a fresh one.
await page.keyboard.press('Control+k');await page.getByRole('dialog',{name:'بحث سريع'}).getByRole('group',{name:'فُتحت مؤخراً'}).getByText(/TOOL-2/).click();
const lv=page.locator('[data-record-window]');await lv.locator('.case-pin').getByText('TOOL-2',{exact:true}).waitFor();
await lv.locator('.case-quick').getByRole('button',{name:'نقل إلى الاستئناف'}).click();
const mv=page.getByRole('dialog',{name:/نقل القضية إلى الاستئناف/});
assert.equal(await mv.getByRole('button',{name:/^نقل إلى الاستئناف$/}).isDisabled(),true,'Who appealed is required');
await mv.getByLabel('من طعن في الحكم؟',{exact:true}).selectOption('الخصم');await mv.getByLabel('رقم القضية في الاستئناف',{exact:true}).fill('2026/77 مدني استئناف');await mv.getByLabel('المحكمة / الدائرة',{exact:true}).fill('محكمة الاستئناف · الدائرة 3');
await mv.getByRole('button',{name:/^نقل إلى الاستئناف$/}).click();await mv.waitFor({state:'hidden'});
const closedLevel=lv.locator('.stage-card.closed');await closedLevel.getByText('2026/302').waitFor();
assert.ok(await closedLevel.getByText('الخصم',{exact:true}).isVisible(),'The closed level records who appealed');
assert.ok(await closedLevel.getByText('tools_owner',{exact:true}).isVisible(),'The server records who closed the level');
assert.ok(await lv.locator('.case-pin').getByText('2026/77 مدني استئناف').isVisible(),'The new level\'s case number is pinned');
assert.ok(await lv.locator('.case-pin').getByText('أول درجة: 2026/302').isVisible(),'Earlier case numbers stay visible');
assert.ok(await lv.locator('.progress-steps .step.current').getByText('بانتظار الحكم').isVisible(),'The appeal is waiting for its judgment');
await page.screenshot({path:artifacts+'/case-levels.png'});
const saved=(await rpc('mawatheeq_local_request',[login.token,'cases_page','{"offset":0}'])).find(c=>c.id==='tools-case-2').payload;
assert.equal(saved.stage,'استئناف');assert.equal(saved.stages.length,1);assert.equal(saved.stages[0].caseNumber,'2026/302');assert.equal(saved.date,'');
await lv.getByRole('tab',{name:/بيانات القضية/}).click();await lv.locator('.progress-steps .step.done').getByRole('button').click();
assert.equal(await lv.getByRole('tab',{name:/درجات التقاضي/}).getAttribute('aria-selected'),'true','A finished level opens its record');
await page.keyboard.press('Escape');await lv.waitFor({state:'hidden'});
// «نقل إلى التنفيذ» in the look before: beside the move to the next degree, and execution is the fourth step.
{await page.keyboard.press('Control+k');await page.getByRole('dialog',{name:'بحث سريع'}).getByRole('group',{name:'فُتحت مؤخراً'}).getByText(/TOOL-2/).click();const w=page.locator('[data-record-window]');await w.locator('.case-pin').getByText('TOOL-2',{exact:true}).waitFor();
 await w.locator('.case-quick').getByRole('button',{name:'نقل إلى التنفيذ'}).click();const d=page.getByRole('dialog',{name:'نقل القضية إلى التنفيذ'});await d.getByText('لم يُسجل حكم في هذه الدرجة بعد.').waitFor();await d.getByRole('button',{name:'نقل إلى التنفيذ'}).click();await d.waitFor({state:'hidden'});
 await w.locator('.progress-steps .step.done',{hasText:'التنفيذ'}).waitFor();assert.equal(await w.locator('.progress-steps .step').count(),4);assert.equal(await w.locator('.case-quick').getByRole('button',{name:'نقل إلى التنفيذ'}).count(),0);await page.screenshot({path:artifacts+'/case-execution.png'});
 await page.keyboard.press('Escape');await w.waitFor({state:'hidden'});}
// Sessions: an adjournment is logged in the case's level, closes today's hearing, schedules the next one (pinned and in the timeline), and the day's roll prints it.
{await page.keyboard.press('Control+k');const qs=page.getByRole('dialog',{name:'بحث سريع'});await qs.getByRole('combobox').fill('TOOL-1');await qs.getByRole('option',{name:/TOOL-1/}).first().click();
 const sw=page.locator('[data-record-window]');await sw.locator('.case-pin').getByText('TOOL-1',{exact:true}).waitFor();
 // Who made the case, on its own panel (owner, 19 November 2026: «tell who created the files and who made each change»).
 await sw.locator('.case-authors').getByText(/^أنشأها /).waitFor({timeout:15000});assert.match(await sw.locator('.case-authors').innerText(),/أنشأها\s+\S+/);
 await sw.locator('.case-quick').getByRole('button',{name:/تسجيل جلسة/}).click();
 // The circuit is picked from a list of kinds, with its number beside it.
 await sw.getByRole('combobox',{name:'نوع الدائرة'}).click();await page.getByRole('option',{name:'تجاري كلي',exact:true}).click();await sw.getByLabel('رقم الدائرة',{exact:true}).fill('5');await sw.getByLabel('رقم القاعة',{exact:true}).fill('30');await sw.getByLabel('الدور',{exact:true}).fill('3');
 await sw.getByRole('combobox',{name:'قرار الجلسة'}).click();await page.getByRole('option',{name:'تأجيل للإعلان',exact:true}).click();
 assert.equal(await sw.getByRole('button',{name:'تسجيل الجلسة'}).isDisabled(),true,'An adjournment needs the next session date');
 await sw.getByRole('button',{name:/^موعد الجلسة التالية/}).click();await page.locator('.date-popover').getByRole('button',{name:'اليوم',exact:true}).click();
 await sw.getByLabel('الوقت (اختياري)',{exact:true}).fill('10:30');await sw.getByRole('button',{name:'تسجيل الجلسة'}).click();
 await sw.locator('.session-table').getByText('تأجيل للإعلان').waitFor();await sw.locator('.case-authors').getByText(/^آخر تعديل: /).waitFor({timeout:15000});await sw.locator('.next-hearing').getByText(/10:30/).waitFor({timeout:8000});
 const saved=(await rpc('mawatheeq_local_request',[login.token,'cases_page','{"offset":0}'])).find(c=>c.id==='tools-case-1').payload;
 const logged=saved.procedures.find(p=>p.kind==='جلسة');assert.equal(logged.decision,'تأجيل للإعلان');assert.equal(logged.court,'تجاري كلي / 5 · قاعة 30 · الدور 3','The circuit is saved as kind, number, hall and floor');
 // The hall and floor typed for the session are the case's own too (owner, 19 November 2026: «floor and court numbers do not save»).
 assert.equal(saved.court,'تجاري كلي / 5 · قاعة 30 · الدور 3','The case keeps them');assert.equal(logged.followup,today);assert.equal(logged.recordedBy,'tools_owner');
 await page.screenshot({path:artifacts+'/sessions.png'});
 await sw.getByRole('tab',{name:'السير الزمني'}).click();await sw.locator('.tl-item.session').getByText('جلسة: تأجيل للإعلان').waitFor();
 assert.ok(await sw.locator('.tl-item.hearing').filter({hasText:'جلسة · أول درجة'}).count()>=1,'The scheduled session is on the timeline');
 await page.screenshot({path:artifacts+'/timeline.png'});
 assert.equal(await sw.getByRole('tab',{name:'المالية'}).count(),1,'Accounting users see the case finances');await sw.getByRole('tab',{name:'المالية'}).click();await sw.getByText(/لا توجد حركات مالية مسجلة لهذه القضية/).waitFor();
 // صفة الموكل is a list with «أخرى…» for anything else (looked at, not changed, so nothing is left unsaved).
 await sw.getByRole('tab',{name:/^بيانات القضية/}).click();await sw.getByRole('combobox',{name:'صفة الموكل'}).click();
 for(const o of ['مدعي','مدعى عليه','أخرى…'])await page.getByRole('option',{name:o,exact:true}).waitFor();await page.keyboard.press('Escape');await page.getByRole('listbox').waitFor({state:'hidden'});
 assert.equal(await sw.locator('input[aria-autocomplete=list]').count()>0,true,'Court and opponent fields offer typing suggestions');
 await page.keyboard.press('Escape');await sw.waitFor({state:'hidden'});
 await page.evaluate(()=>{location.hash='work'});await page.getByRole('heading',{name:'المهام والجلسات',level:2}).waitFor();
 await page.evaluate(()=>{window.__printed='';window.__mawatheeqPrint=h=>{window.__printed+=h}});
 await page.getByRole('button',{name:/^يوم رول الجلسات/}).click();await page.locator('.date-popover').getByRole('button',{name:'اليوم',exact:true}).click();
 await page.locator('.work-desk-filters').screenshot({path:artifacts+'/work-filters.png'});await page.getByRole('button',{name:/طباعة رول الجلسات/}).click();const roll=await page.evaluate(()=>window.__printed);
 assert.ok(roll.includes('رول الجلسات')&&roll.includes('TOOL-1')&&roll.includes('10:30'),'The roll lists the day\'s hearings');}
// The first sitting's note and bundle make themselves (owner, 23 December 2026), the bundle from the claim's refused order.
{const was=(await rpc('mawatheeq_local_request',[login.token,'cases_page','{"offset":0}'])).find(c=>c.id==='tools-case-0'),asWas={...was.payload,id:was.id};
 await db.exec('reset role');await db.query("insert into mawatheeq_private.department_records(id,workspace,kind,payload,created_by,updated_by) select gen_random_uuid(),'collections','file',$1,id,id from mawatheeq_private.accounts where username='tools_owner'",
  [JSON.stringify({company:'شركة أدوات تجريبية',account:'7654321',defendant:'خصم الأدوات 0',amount:'708.440',phone:'99990000',orderNumber:'500111/2026',demandDate:'2026-03-31',statementDate:'',rejectedDate:'2026-12-01',evidence:[]})]);await db.exec('set role anon');
 await rpc('mawatheeq_local_request',[login.token,'save_case',JSON.stringify({case:{...asWas,revision:was.revision,subject:'مطالبه بمبلغ708.440د.ك7654321',procedures:[]}})]);
 await page.reload();await page.waitForTimeout(1500);
 await page.keyboard.press('Control+k');const qs=page.getByRole('dialog',{name:'بحث سريع'});await qs.getByRole('combobox').fill('TOOL-0');await qs.getByRole('option',{name:/TOOL-0/}).first().click();
 const fw=page.locator('[data-record-window]');await fw.locator('.case-pin').getByText('TOOL-0',{exact:true}).waitFor();await fw.locator('.case-quick').getByRole('button',{name:/تسجيل جلسة/}).click();
 await fw.getByRole('combobox',{name:'قرار الجلسة'}).click();await page.getByRole('option',{name:'أول جلسة',exact:true}).click();
 await fw.getByRole('button',{name:/^موعد الجلسة التالية/}).click();await page.locator('.date-popover').getByRole('button',{name:'اليوم',exact:true}).click();await fw.getByRole('button',{name:'تسجيل الجلسة'}).click();
 await page.getByText('أُنشئت نوتة الجلسة الأولى وحافظتها من أمر الأداء. أكمل: تاريخ كشف الحساب.').waitFor();await page.screenshot({path:artifacts+'/first-sitting.png'});
 await fw.getByRole('tab',{name:/حافظة مستندات/}).click();await fw.getByLabel('موضوع المستند 4',{exact:true}).waitFor();
 assert.match(await fw.getByLabel('موضوع المستند 4',{exact:true}).inputValue(),/500111 \/2026\) والذي قضي فيه بالرفض/);assert.match(await fw.getByLabel('موضوع المستند 2',{exact:true}).inputValue(),/440\/708 د\.ك/);
 await page.screenshot({path:artifacts+'/first-bundle.png'});await page.keyboard.press('Escape');await fw.waitFor({state:'hidden'});
 // Put back as it was, for what follows.
 await db.exec('reset role');await db.exec("delete from mawatheeq_private.case_papers where case_id='tools-case-0';delete from mawatheeq_private.work_changes where work_id in (select id from mawatheeq_private.work_items where payload->>'caseId'='tools-case-0' and payload->>'kind'='hearing' and created_at>now()-interval '3 minutes');delete from mawatheeq_private.department_records where payload->>'account'='7654321';delete from mawatheeq_private.work_items where payload->>'caseId'='tools-case-0' and payload->>'kind'='hearing' and created_at>now()-interval '3 minutes'");await db.exec('set role anon');
 const now=(await rpc('mawatheeq_local_request',[login.token,'cases_page','{"offset":0}'])).find(c=>c.id==='tools-case-0');await rpc('mawatheeq_local_request',[login.token,'save_case',JSON.stringify({case:{...asWas,revision:now.revision}})]);
 await page.reload();await page.waitForTimeout(1500);}
// An admin can correct a recorded session (its next hearing follows) or delete it (cancelling the hearing it scheduled).
{await page.keyboard.press('Control+k');const qs=page.getByRole('dialog',{name:'بحث سريع'});await qs.getByRole('combobox').fill('TOOL-1');await qs.getByRole('option',{name:/TOOL-1/}).first().click();
 const sw=page.locator('[data-record-window]');await sw.locator('.case-pin').getByText('TOOL-1',{exact:true}).waitFor();
 // Who made the case, on its own panel (owner, 19 November 2026: «tell who created the files and who made each change»).
 await sw.locator('.case-authors').getByText(/^أنشأها /).waitFor({timeout:15000});assert.match(await sw.locator('.case-authors').innerText(),/أنشأها\s+\S+/);
 await sw.locator('.case-quick').getByRole('button',{name:/تسجيل جلسة/}).click();
 await sw.locator('.session-table').getByRole('button',{name:/^تعديل جلسة/}).click();await sw.getByRole('heading',{name:/تعديل جلسة/}).waitFor();
 assert.equal(await sw.getByLabel('رقم الدائرة',{exact:true}).inputValue(),'5','Editing loads the recorded session');
 assert.equal(await sw.getByLabel('رقم القاعة',{exact:true}).inputValue(),'30','The hall is kept apart from the circuit number');
 await sw.getByLabel('الدور',{exact:true}).fill('2');await sw.getByLabel('تفاصيل القرار (اختياري)',{exact:true}).fill('تصحيح تجريبي');await sw.getByLabel('الوقت (اختياري)',{exact:true}).fill('11:15');
 await sw.getByRole('button',{name:'حفظ التعديل'}).click();await sw.locator('.session-table').getByText('تصحيح تجريبي').waitFor();
 await sw.locator('.next-hearing').getByText(/11:15/).waitFor({timeout:8000});
 let sessions=(await rpc('mawatheeq_local_request',[login.token,'cases_page','{"offset":0}'])).find(c=>c.id==='tools-case-1').payload.procedures.filter(p=>p.kind==='جلسة');
 assert.deepEqual(sessions.map(p=>[p.court,p.text,p.nextTime,p.recordedBy]),[['تجاري كلي / 5 · قاعة 30 · الدور 2','تأجيل للإعلان — تصحيح تجريبي','11:15','tools_owner']],'The session is changed in place');
 await sw.locator('.session-table').getByRole('button',{name:/^حذف جلسة/}).click();const confirm=page.getByRole('alertdialog');
 await confirm.getByRole('checkbox',{name:/ألغِ الجلسة التالية/}).waitFor();assert.equal(await confirm.getByRole('checkbox',{name:/ألغِ الجلسة التالية/}).isChecked(),true);
 await confirm.getByRole('button',{name:'حذف الجلسة'}).click();await sw.getByText('لا توجد جلسات مسجلة في هذه الدرجة بعد.').waitFor();
 sessions=(await rpc('mawatheeq_local_request',[login.token,'cases_page','{"offset":0}'])).find(c=>c.id==='tools-case-1').payload.procedures.filter(p=>p.kind==='جلسة');
 assert.equal(sessions.length,0,'The session is deleted');await sw.locator('.next-hearing').waitFor({state:'detached',timeout:8000});
 await page.keyboard.press('Escape');await sw.waitFor({state:'hidden'});
 await page.evaluate(()=>{location.hash='cases'});const row=page.locator('.case-row').filter({hasText:'TOOL-1'}).first();await row.waitFor();
 assert.equal(await row.locator('.hearing-chip').count(),0,'A cancelled hearing no longer shows as the next session in the case list');}
// Case documents on the office's share (owner, 7 December 2026: the old database upload area replaced by the case's
// folder in «ملفات القضايا», every paper shown beside the list): here the share is the browser's own storage. A paper
// opens beside the list, new ones are saved into the folder under «name code», and a paper still kept in the database
// is moved into the folder and taken out of the database.
{const token=login.token;const up=await rpc('mawatheeq_case_file_request',[token,'upload',JSON.stringify({caseId:'tools-case-1',size:18,mime:'application/pdf'})]);
 await db.exec(`reset role;insert into storage.objects(bucket_id,name) values('mawatheeq-case-files','${up.path}');set role anon`);
 await rpc('mawatheeq_case_file_request',[token,'add',JSON.stringify({caseId:'tools-case-1',path:up.path,name:'old.pdf',size:18,mime:'application/pdf',title:'مذكرة قديمة',category:'مذكرات',docDate:'2026-10-01'})]);
 await page.evaluate(async()=>{const root=await navigator.storage.getDirectory();for await(const [n] of root.entries())await root.removeEntry(n,{recursive:true});
  const roots={};for(const k of ['inbox','daily','cases','orders'])roots[k]=await root.getDirectoryHandle(k,{create:true});window.__mawatheeqFileRoots=roots;
  const put=async(dir,name,text)=>{const f=await dir.getFileHandle(name,{create:true});const w=await f.createWritable();await w.write(new Blob([text],{type:'application/pdf'}));await w.close()};
  const c=await roots.cases.getDirectoryHandle('TOOL-1',{create:true});await put(c,'صحيفة الدعوى TOOL-1.pdf','%PDF-1.4 claim');await put(c,'حكم أول درجة TOOL-1.pdf','%PDF-1.4 judgment');
  // Its papers in Wafi's folder (Wafi 1015), one in its folder there and one loose; and another case's, never shown.
  let wafi=roots.inbox;for(const n of ['اسكان بالاكواد متدوال','أكواد متداول الوافي'])wafi=await wafi.getDirectoryHandle(n,{create:true});
  await put(await wafi.getDirectoryHandle('1015',{create:true}),'م حافظة منا كود 1015.pdf','%PDF-1.4 w');await put(wafi,'م نوتة حضور كود 1015.pdf','%PDF-1.4 l');await put(wafi,'م نوتة حضور كود 1016.pdf','%PDF-1.4 o')});
 await page.keyboard.press('Control+k');const qs=page.getByRole('dialog',{name:'بحث سريع'});await qs.getByRole('combobox').fill('TOOL-1');await qs.getByRole('option',{name:/TOOL-1/}).first().click();
 const sw=page.locator('[data-record-window]');await sw.locator('.case-pin').getByText('TOOL-1',{exact:true}).waitFor();
 // Who made the case, on its own panel (owner, 19 November 2026: «tell who created the files and who made each change»).
 await sw.locator('.case-authors').getByText(/^أنشأها /).waitFor({timeout:15000});assert.match(await sw.locator('.case-authors').innerText(),/أنشأها\s+\S+/);
 await sw.getByRole('tab',{name:/^المستندات/}).click();const docs=sw.locator('.case-docs');
 await docs.getByText('صحيفة الدعوى TOOL-1.pdf').waitFor();assert.equal(await sw.locator('.case-files-drop').count(),0,'The old database upload area is gone');
 await docs.getByText('اختر ملفاً من القائمة لعرضه هنا.').waitFor();
 // Both of the office's case folders in one list, each paper saying where it lies (owner, 23 December 2026).
 await docs.getByText('م نوتة حضور كود 1015.pdf').waitFor();await docs.getByText('م حافظة منا كود 1015.pdf').waitFor();
 assert.equal(await docs.locator('.share-folder-list li').count(),4,'Al Jasim\'s two papers and Wafi\'s two, not another case\'s');
 assert.equal(await docs.locator('.file-place.wafi').count(),2);await docs.getByText(/2 من الجاسم، 2 من الوافي/).waitFor();
 if(process.env.OFFICE_TEST_ARTIFACTS)await page.screenshot({path:process.env.OFFICE_TEST_ARTIFACTS+'/case-both-folders.png'});
 await docs.getByRole('button',{name:'عرض حكم أول درجة TOOL-1.pdf'}).click();const frame=docs.locator('.share-folder-view iframe');await frame.waitFor();
 assert.match(await frame.getAttribute('src'),/^blob:/,'A PDF from the share opens beside the list');
 // Downloads taken from the account (owner, 23 December 2026): the papers still open, drawn page by page with no button to
 // save them and none of the browser's own; given back, all as before.
 {const saving=on=>page.evaluate(on=>{const k='mawatheeq.boot.v1',b=JSON.parse(localStorage.getItem(k));b.access={...(b.access||{}),view:on?{}:{'ws:downloads':'hide'}};localStorage.setItem(k,JSON.stringify(b))},on);
  assert.equal(await docs.getByRole('button',{name:/^تنزيل/}).count(),5,'One a paper and the open one\'s');
  await page.evaluate(async()=>{const c=await window.__mawatheeqFileRoots.cases.getDirectoryHandle('TOOL-1'),f=await c.getFileHandle('صحيفة الدعوى TOOL-1.pdf'),w=await f.createWritable();
   await w.write(new Blob(['%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 5 0 R>>endobj\n4 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\n5 0 obj<</Length 24>>stream\n1 0 0 rg 0 0 595 842 re f\nendstream endobj\ntrailer<</Root 1 0 R>>'],{type:'application/pdf'}));await w.close()});
  await saving(false);await docs.getByRole('button',{name:'إعادة البحث في مجلدات المكتب'}).click();await docs.locator('.share-folder-list li').nth(3).waitFor();
  await docs.getByRole('button',{name:'عرض صحيفة الدعوى TOOL-1.pdf'}).click();const pages=docs.locator('.pdf-pages-list canvas');await pages.nth(1).waitFor();
  for(let i=0;i<50&&!await pages.first().evaluate(c=>c.width&&c.getContext('2d').getImageData(c.width/2|0,c.height/2|0,1,1).data[0]>200&&c.getContext('2d').getImageData(c.width/2|0,c.height/2|0,1,1).data[1]<50);i++){assert.ok(i<49,'The page is drawn');await page.waitForTimeout(200)}
  assert.equal(await pages.first().evaluate(c=>getComputedStyle(c).direction),'ltr','Typed Arabic keeps its letters joined');
  await page.screenshot({path:artifacts+'/case-files-reading-only.png'});
  assert.equal(await docs.getByRole('button',{name:/^تنزيل/}).count(),0,'Nothing to save with');assert.equal(await docs.locator('iframe').count(),0,'Nor the browser\'s own viewer');assert.equal(await docs.getByRole('link',{name:'فتح في نافذة جديدة'}).count(),0);
  await saving(true);await docs.getByRole('button',{name:'إعادة البحث في مجلدات المكتب'}).click();await docs.locator('.share-folder-list li').nth(3).waitFor();await docs.getByRole('button',{name:'عرض حكم أول درجة TOOL-1.pdf'}).click();await frame.waitFor();}
 await docs.getByRole('tab',{name:/^أحكام/}).click();assert.equal(await docs.locator('.share-folder-list li').count(),1,'Kinds read from the names filter the list');
 await docs.getByRole('tab',{name:/^الكل/}).click();const paperSearch=docs.getByLabel('بحث في مستندات القضية');
 // A slow computer can still be settling the window when the words are typed: type again, and say what was on screen.
 for(let i=0;;i++){await paperSearch.fill('صحيفه');try{await docs.locator('.share-folder-list li').nth(1).waitFor({state:'detached',timeout:8000});break}catch(e){console.log('the paper search did not filter; the box holds «'+await paperSearch.inputValue()+'»');if(i>1)throw e}}
 assert.equal(await docs.locator('.share-folder-list li').count(),1,'The search reads the names');
 await docs.getByLabel('بحث في مستندات القضية').fill('');
 await docs.getByLabel('اختيار ملفات للقضية').setInputFiles([{name:'مذكرة دفاع.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 memo')}]);
 await docs.getByText('مذكرة دفاع TOOL-1.pdf').waitFor();
 // The paper kept in the database before: moved into the folder, then gone from the database.
 await docs.getByText('1 مستند قديم محفوظ في قاعدة البيانات').waitFor();await page.screenshot({path:artifacts+'/case-files.png'});
 // Files in floating windows, several at once, kept while another section of the case is filled (owner, 24 December 2026).
 {await docs.getByRole('button',{name:'فتح في نافذة عائمة: صحيفة الدعوى TOOL-1.pdf'}).click();await docs.getByRole('button',{name:'فتح في نافذة عائمة: حكم أول درجة TOOL-1.pdf'}).click();
  const floats=page.locator('.float-file'),first=page.getByRole('dialog',{name:'ملف عائم: صحيفة الدعوى TOOL-1.pdf'}),second=page.getByRole('dialog',{name:'ملف عائم: حكم أول درجة TOOL-1.pdf'});
  await first.locator('iframe').waitFor();await second.locator('iframe').waitFor();assert.equal(await floats.count(),2);
  await docs.getByRole('button',{name:'فتح في نافذة عائمة: صحيفة الدعوى TOOL-1.pdf'}).evaluate(b=>b.click());assert.equal(await floats.count(),2,'The same file is not opened twice, only brought forward');
  const z=l=>l.evaluate(e=>Number(e.style.zIndex)),box=l=>l.boundingBox();assert.ok(await z(first)>await z(second));
  await page.screenshot({path:artifacts+'/floating-opened.png'});await sw.getByRole('tab',{name:/^الجلسات/}).click();await sw.getByLabel('تفاصيل القرار (اختياري)',{exact:true}).waitFor();assert.equal(await floats.count(),2,'They stay over the sessions');
  // Dragged by the title bar, made larger by a corner, folded and unfolded.
  const a=await box(first);await page.mouse.move(a.x+a.width-60,a.y+20);await page.mouse.down();await page.mouse.move(a.x+a.width+240,a.y+60,{steps:6});await page.mouse.up();
  const b=await box(first);assert.ok(Math.abs(b.x-a.x-300)<3&&Math.abs(b.y-a.y-40)<3,'Dragged '+JSON.stringify([a,b]));
  await page.mouse.move(b.x+5,b.y+b.height-5);await page.mouse.down();await page.mouse.move(b.x-75,b.y+b.height-65,{steps:6});await page.mouse.up();
  const c=await box(first);assert.ok(Math.abs(c.width-b.width-80)<3&&Math.abs(c.height-b.height+60)<3&&Math.abs(c.x+c.width-b.x-b.width)<3,'Sized '+JSON.stringify([b,c]));
  await page.screenshot({path:artifacts+'/floating-files.png'});
  await first.getByRole('button',{name:'طيّ الملف العائم'}).click();assert.ok((await box(first)).height<70);await first.getByRole('button',{name:'توسيع الملف العائم'}).click();assert.ok((await box(first)).height>150);
  await first.getByRole('button',{name:'إغلاق العرض'}).click();await first.waitFor({state:'detached'});
  // Escape closes the floating file in hand, not the case under it.
  await second.focus();await page.keyboard.press('Escape');await second.waitFor({state:'detached'});assert.equal(await sw.isVisible(),true,'The case stays open');
  // What the assistant wrote by itself about the case: its story, the cases like it, the articles (owner, 24 December 2026).
  await db.exec('reset role');await db.query("insert into mawatheeq_private.night_notes(kind,ref,source,facts,body,data,words) select 'story',c.id,c.revision::text,'x',case when c.id='tools-case-1' then E'نزاع عن عقد مقاولة.\\nصدر الحكم في 2026-10-01.' else 'قصة أخرى' end,'{\"topic\":\"مستحقات عقد مقاولة\"}',array['مستحقات','عقد','مقاوله'] from public.mawatheeq_cases c where c.id in ('tools-case-1','tools-case-0')");await db.exec('set role anon');
  await sw.getByRole('tab',{name:'ملخص القضية'}).click();await sw.getByText('صدر الحكم في 01/10/2026.').waitFor();
  await sw.locator('.night-list button').filter({hasText:'TOOL-0'}).waitFor();assert.equal(await sw.locator('.night-list li').count(),1,'Not the case itself');
  await page.screenshot({path:artifacts+'/case-summary.png'});
  await sw.getByRole('tab',{name:/^المستندات/}).click();await docs.getByText('مذكرة دفاع TOOL-1.pdf').waitFor();}
 await docs.getByRole('button',{name:'نقلها إلى مجلد القضية'}).click();await docs.getByText('مذكرة قديمة TOOL-1.pdf').waitFor();
 await docs.locator('.share-folder-old').waitFor({state:'detached'});assert.equal(caseRemoved.length,1,'The moved paper is taken out of the database');
 const kept=await rpc('mawatheeq_case_file_request',[token,'list',JSON.stringify({caseId:'tools-case-1'})]);assert.equal(kept.files.length,0);
 const names=await page.evaluate(async()=>{const d=await (await (await navigator.storage.getDirectory()).getDirectoryHandle('cases')).getDirectoryHandle('TOOL-1');const o=[];for await(const [n] of d.entries())o.push(n);return o.sort()});
 assert.deepEqual(names,['حكم أول درجة TOOL-1.pdf','صحيفة الدعوى TOOL-1.pdf','مذكرة دفاع TOOL-1.pdf','مذكرة قديمة TOOL-1.pdf'].sort());
 await page.keyboard.press('Escape');await sw.waitFor({state:'hidden'});}
// Court roll import: a synthetic roll with one case already in the register (TOOL-2, automatic number 7002) and one new.
{const X=createRequire(import.meta.url)('xlsx');const row=cells=>{const r=Array(81).fill('');for(const [k,v] of Object.entries(cells))r[k]=v;return r};
 const dmy=d=>d.split('-').reverse().join('/'),soon=iso(6),before=iso(-3);
 const block=(seq,auto,client,opp,date,outcome,next)=>[row({0:'5'+seq,8:'للاعلان',21:dmy(iso(-30)),26:'الرقعى',30:'إبتدائى',39:'12',41:'51',55:auto,64:'26',69:'ت كلى',76:'محكمة',80:seq}),
  row({0:'ا/ محامٍ تجريبي',8:'للاطلاع',21:dmy(date),29:'91'+seq,43:'مطالبة من الرول',61:'مدعى',68:client}),row({0:'6',8:outcome,21:next?dmy(next):'',31:'متداول',46:'تجارى',59:'2026/9'+seq,68:opp})];
 const sheet=[row({34:'رول الجلســـات'}),...block('1','7002','شركة أدوات تجريبية','خصم الأدوات 2',before,'للحكم',soon),...block('2','880000001','موكل من الرول','خصم من الرول',soon,'','')];
 const w=X.utils.book_new();X.utils.book_append_sheet(w,X.utils.aoa_to_sheet(sheet),'Sheet');fs.writeFileSync(artifacts+'/roll.xls',X.write(w,{type:'buffer',bookType:'xls'}));
 await page.evaluate(()=>{location.hash='cases'});
 // Import and export fold under «استيراد وتصدير», so the register's actions stay on one line.
 await page.getByRole('button',{name:'استيراد وتصدير',exact:true}).click();await page.getByRole('button',{name:'استيراد القضايا من Excel',exact:true}).waitFor();
 await page.getByRole('button',{name:'استيراد الجلسات من Excel'}).waitFor();const dlg=page.getByRole('dialog',{name:'استيراد الجلسات من Excel'});
 // The button opens the file picker straight away; the preview window opens once a file is chosen.
 await page.getByLabel('ملف رول الجلسات').setInputFiles(artifacts+'/roll.xls');await dlg.getByText(/2 جلسة لـ 2 قضية/).waitFor();
 const stat=async t=>Number(await dlg.locator('.roll-stats div').filter({hasText:t}).locator('dd').textContent());
 assert.deepEqual([await stat('قضايا موجودة'),await stat('قضايا جديدة'),await stat('جلسات منعقدة'),await stat('جلسات قادمة')],[1,1,1,2],'The preview counts what the roll adds');
 assert.equal((await rpc('mawatheeq_local_request',[login.token,'cases_page','{"offset":0}'])).length,3,'The preview writes nothing');
 await page.screenshot({path:artifacts+'/roll-import.png'});
 await dlg.getByRole('button',{name:'تطبيق الاستيراد'}).click();await dlg.getByRole('button',{name:'تم'}).waitFor();await dlg.getByRole('button',{name:'تم'}).click();
 await page.evaluate(()=>{location.hash='work'});await page.getByRole('heading',{name:'المهام والجلسات',level:2}).waitFor();
 const after=await rpc('mawatheeq_local_request',[login.token,'cases_page','{"offset":0}']);const added=after.find(c=>c.payload.autoNumber==='880000001').payload;
 assert.deepEqual([added.code,added.client,added.opponent,added.caseNumber,added.lawyer],['912','موكل من الرول','خصم من الرول','2026/92','محامٍ تجريبي'],'A new ongoing case is added from the roll');
 const tool2=after.find(c=>c.id==='tools-case-2').payload;assert.ok(tool2.procedures.some(p=>p.date===before&&p.decision==='حجز للحكم'&&p.followup===soon),'The held session is in the case\'s session log');
 await page.locator('.work-lines').getByText('النطق بالحكم · أول درجة · 7002').first().waitFor();
 // The same roll again adds nothing.
 await page.evaluate(()=>{location.hash='cases'});await page.getByRole('button',{name:'استيراد وتصدير',exact:true}).click();
 {const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('button',{name:'استيراد الجلسات من Excel'}).click()]);await chooser.setFiles(artifacts+'/roll.xls')}
 await dlg.getByText(/موجود من قبل ولن يتكرر/).waitFor();
 assert.equal(await dlg.getByRole('button',{name:'تطبيق الاستيراد'}).isDisabled(),true,'Nothing new to apply');await page.keyboard.press('Escape');}
// The lawyer is picked from the office's lawyers, or typed when new; the case list offers it afterwards.
await page.keyboard.press('Control+k');await page.getByRole('dialog',{name:'بحث سريع'}).getByRole('group',{name:'فُتحت مؤخراً'}).getByText(/TOOL-0/).click();
const lw=page.locator('[data-record-window]');await lw.locator('.case-pin').getByText('TOOL-0',{exact:true}).waitFor();
await lw.getByRole('combobox',{name:'المحامي'}).click();await page.getByRole('option',{name:'اسم آخر…'}).click();
await lw.getByLabel('اسم المحامي',{exact:true}).fill('ا/ محامٍ تجريبي');await page.keyboard.press('Control+s'); // typed with its title; saved plain (owner, 11 November 2026)
await page.waitForFunction(async()=>true);await lw.locator('.case-facts').getByText('محامٍ تجريبي').waitFor();
await page.waitForTimeout(800);assert.equal((await rpc('mawatheeq_local_request',[login.token,'cases_page','{"offset":0}'])).find(c=>c.id==='tools-case-0').payload.lawyer,'محامٍ تجريبي','A new lawyer name is saved');
await page.keyboard.press('Escape');await lw.waitFor({state:'hidden'});
await page.keyboard.press('Control+k');await page.getByRole('dialog',{name:'بحث سريع'}).getByRole('group',{name:'فُتحت مؤخراً'}).getByText(/TOOL-2/).click();
await lw.locator('.case-pin').getByText('TOOL-2',{exact:true}).waitFor();await lw.getByRole('combobox',{name:'المحامي'}).click();await page.getByRole('option',{name:'محامٍ تجريبي'}).click();
assert.equal(await lw.getByLabel('اسم المحامي',{exact:true}).count(),0,'A listed lawyer needs no typing');
await page.keyboard.press('Control+s');await page.waitForTimeout(800);
assert.equal((await rpc('mawatheeq_local_request',[login.token,'cases_page','{"offset":0}'])).find(c=>c.id==='tools-case-2').payload.lawyer,'محامٍ تجريبي','The listed lawyer is saved');
await page.screenshot({path:artifacts+'/lawyer-picker.png'});await page.keyboard.press('Escape');await lw.waitFor({state:'hidden'});
await page.keyboard.press('Control+k');await page.getByRole('dialog',{name:'بحث سريع'}).getByRole('combobox').fill('2026/302');
await page.getByRole('dialog',{name:'بحث سريع'}).getByText(/TOOL-2/).first().waitFor();await page.keyboard.press('Escape');

// Account actions live in the avatar menu.
const openAccount=()=>page.getByRole('button',{name:'حساب tools_owner'}).click();
await openAccount();
for(const name of ['تغيير مساحة العمل','تغيير كلمة المرور','خروج'])assert.ok(await page.getByRole('button',{name,exact:true}).isVisible(),name+' in account menu');
await page.getByRole('button',{name:'نصائح واختصارات'}).click();await page.getByRole('heading',{name:'نصائح مواثيق'}).waitFor();
for(const keys of ['Ctrl + K','Alt + 1 … 9','Shift + T','Ctrl + B'])assert.ok(await page.getByRole('dialog').getByText(keys,{exact:true}).isVisible(),keys+' listed in tips');
await page.getByRole('button',{name:'فهمت'}).click();await openAccount();
await page.getByRole('button',{name:'الوضع الداكن',exact:true}).click();assert.equal(await page.evaluate(()=>document.documentElement.dataset.mode),'dark','light themes switch to their dark version');
assert.match(await page.evaluate(()=>getComputedStyle(document.body).cursor),/^url\("data:image\/svg\+xml/,'the mouse pointer is drawn in the theme colours');
await openAccount();await page.getByRole('button',{name:'الوضع الفاتح',exact:true}).click();assert.equal(await page.evaluate(()=>document.documentElement.dataset.mode),undefined);await openAccount();
await page.getByRole('button',{name:'تغيير مساحة العمل',exact:true}).click();

// Accounting prints a statement and a receipt voucher.
const stubPrint=()=>page.evaluate(()=>{window.__printed='';window.__mawatheeqPrint=h=>{window.__printed+=h}});
await page.getByRole('button',{name:'فتح المحاسبة'}).click();
await page.getByText('RC-1').waitFor();await stubPrint();
await page.getByRole('button',{name:'طباعة كشف حساب'}).click();
await page.waitForFunction(()=>window.__printed.includes('كشف حساب'));
let finance=await page.evaluate(()=>window.__printed);
assert.ok(finance.includes('10.000 KWD')&&finance.includes('2.500 KWD')&&finance.includes('7.500 KWD'),'Statement totals and outstanding fees');
await page.locator('.ledger-lines .story-row',{hasText:'RC-1'}).getByRole('button',{name:'فتح القيد'}).click();
await stubPrint();await page.getByRole('button',{name:'طباعة السند'}).click();
finance=await page.evaluate(()=>window.__printed);
assert.ok(finance.includes('<h1>سند قبض</h1>')&&finance.includes('ديناران كويتيان وخمسمائة فلس'),'Receipt voucher with amount in words');
await page.keyboard.press('Escape');

// HR shows approved leave used this year and request lengths.
await page.getByRole('button',{name:'حساب tools_owner'}).click();await page.getByRole('button',{name:'تغيير مساحة العمل',exact:true}).click();
await page.getByRole('button',{name:'فتح الموارد البشرية'}).click();
await page.locator('.people-lines .story-head').filter({hasText:`إجازات ${leaveYear}`}).waitFor();await page.locator('.people-lines .story-row').getByText('3 أيام',{exact:true}).waitFor();
await page.getByRole('button',{name:/^الإجازات/}).click();
await page.locator('.leave-lines').getByText(/3 أيام/).first().waitFor();
await page.screenshot({path:artifacts+'/hr.png'});
// «الطلبات» (owner, 17 November 2026): a request asked from the header, carried with the page it came from, then
// worked from the queue; the one who asked sees its status.
{await page.getByRole('button',{name:/^الطلبات/}).first().click();
 const panel=page.getByRole('dialog',{name:'الطلبات'});
 await panel.getByRole('radio',{name:'الأجهزة والشبكة'}).click();
 assert.ok(await panel.getByRole('button',{name:'إرسال'}).isDisabled(),'Nothing to send yet');
 await panel.getByLabel('ماذا تحتاج؟').fill('الطابعة في الطابق الثاني لا تطبع');
 await panel.getByRole('button',{name:'إرسال'}).click();
 await page.getByText(/أُرسل طلبك رقم \d+/).waitFor();
 await panel.locator('.ticket-mine').getByText('الطابعة في الطابق الثاني لا تطبع').waitFor();
 await panel.getByRole('button',{name:/^كل الطلبات/}).click();
 const win=page.locator('.ticket-room');await win.getByText('اختر طلباً لقراءته').waitFor();
 await win.locator('.mail-row').filter({hasText:'الطابعة في الطابق الثاني'}).click();
 await win.getByText(/^من (صفحة|مساحة)/).waitFor();
 const acts=win.getByRole('group',{name:'إجراءات الطلب'}),state=win.locator('.mail-message .asst-eyebrow');
 await acts.getByRole('button',{name:'قيد العمل'}).click();await state.filter({hasText:'قيد العمل'}).waitFor();
 await win.getByLabel('الرد').fill('سأرسل الفني');await acts.getByRole('button',{name:'تم'}).click();
 await win.locator('.ticket-thread').getByText('سأرسل الفني').waitFor();await state.filter({hasText:'تم'}).waitFor();
 await acts.getByRole('button',{name:'إعادة فتح'}).click();await state.filter({hasText:'قيد العمل'}).waitFor();await acts.getByRole('button',{name:'تم'}).click();await state.filter({hasText:'تم'}).waitFor();
 await page.screenshot({path:artifacts+'/tickets.png'});
 await page.keyboard.press('Escape');await win.waitFor({state:'detached'});
 const mine=await rpc('mawatheeq_ticket_request',[login.token,'list',JSON.stringify({status:'closed'})]);
 assert.equal(mine.tickets[0].status,'done');assert.equal(mine.tickets[0].kind,'it');}
// With full motion, effects never block work: ripples, view transitions, tabs and workspace switches stay interactive.
const lively=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'no-preference',timezoneId:'Asia/Kuwait'});
await lively.addInitScript(()=>{try{const k='mawatheeq.appearance.v1',a=JSON.parse(localStorage.getItem(k)||'{}');if(!a.performance){a.performance='full';localStorage.setItem(k,JSON.stringify(a))}}catch{/* test setup */}});
const motion=await lively.newPage();motion.on('pageerror',e=>errors.push('motion: '+e.message));
await motion.route('**/app-config.json',route=>route.fulfill({json:{supabaseUrl:'https://office-fixture.supabase.co',supabasePublishableKey:'sb_publishable_synthetic'}}));
await motion.route('https://office-fixture.supabase.co/**',async route=>{const req=route.request();if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
 const name=new URL(req.url()).pathname.split('/').pop(),body=req.postDataJSON(),args=name==='mawatheeq_local_login'?[body.p_username,body.p_password]:[body.p_token,body.p_action,JSON.stringify(body.p_data||{})];
 try{await route.fulfill({json:await rpc(name,args)})}catch(e){await route.fulfill({status:400,json:{message:e.message,code:e.code||'P0001'}})}});
await motion.goto(base);
await motion.getByLabel('اسم المستخدم',{exact:true}).fill('tools_owner');await motion.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');
await motion.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();
// A fresh browser takes the look kept with the account (owner, 17 November 2026): the follower hidden in the first one.
{const kept=(await rpc('mawatheeq_appearance_request',[login.token,'get','{}'])).appearance;
 assert.ok(kept.theme&&kept.follower,'The first browser\'s look was kept with the account');
 await motion.waitForFunction(k=>document.documentElement.dataset.follower===k.follower&&document.documentElement.dataset.backdrop===k.backdrop,kept,{timeout:15000});
 assert.equal(await motion.evaluate(()=>JSON.parse(localStorage.getItem('mawatheeq.appearance.v1')).performance),'full','The performance choice stays this computer\'s own');}
// Then its own choices again for what follows here.
await motion.evaluate(()=>{const k='mawatheeq.appearance.v1',a=JSON.parse(localStorage.getItem(k)||'{}');localStorage.setItem(k,JSON.stringify({...a,follower:'ring'}));document.documentElement.dataset.follower='ring'});
for(let round=1;round<=2;round++){
 await motion.getByRole('button',{name:'فتح القضايا'}).click();
 await motion.getByRole('heading',{name:'كل قضاياك، في مكان واحد'}).waitFor();
 await motion.getByRole('button',{name:'حساب tools_owner'}).click();await motion.getByRole('button',{name:'تغيير مساحة العمل',exact:true}).click();
 await motion.getByRole('button',{name:'فتح المحاسبة'}).click();await motion.getByRole('heading',{name:/^(الدفاتر اليومية|الدفعات والعقود السنوية)$/}).first().waitFor();
 await motion.getByRole('button',{name:'حساب tools_owner'}).click();await motion.getByRole('button',{name:'تغيير مساحة العمل',exact:true}).click();
}
await motion.getByRole('button',{name:'فتح القضايا'}).click();
await motion.getByRole('heading',{name:'كل قضاياك، في مكان واحد'}).waitFor();
await motion.goto(base+'#cases');await motion.getByRole('button',{name:/فتح القضية/}).first().click();
await motion.getByRole('tab',{name:'الطعن والتنفيذ'}).click();
await motion.getByRole('tabpanel').waitFor();
{const code=async()=>(await motion.locator('.case-ids').innerText()).match(/TOOL-\d/)?.[0];const first=await code();
 await motion.keyboard.press('Alt+ArrowLeft');await motion.waitForTimeout(500);const second=await code();assert.ok(first&&second&&first!==second,'Alt+← moves to the next case without closing');
 await motion.keyboard.press('Alt+ArrowRight');await motion.waitForTimeout(500);assert.equal(await code(),first,'Alt+→ returns to the previous case');}
await motion.waitForTimeout(1300);
assert.equal(await motion.locator('.ripple-host').count(),0,'Press ripples remove themselves');
await motion.locator('canvas.burst-canvas').waitFor({state:'attached'});assert.equal(await motion.locator('canvas.burst-canvas').count(),1);{const bd=await motion.evaluate(()=>document.documentElement.dataset.backdrop);
 assert.equal(await motion.locator(bd==='calligraphy'?'.ambient-calli.far':'.ambient-canvas').isVisible(),true,'The backdrop is drawn: '+bd);}
// Rows scrolled into view rise in as one piece, then drop the effect class.
await motion.keyboard.press('Escape');await motion.setViewportSize({width:1280,height:620});await motion.goto(base+'#cases');await motion.reload();await motion.getByRole('button',{name:/فتح القضية/}).first().waitFor({state:'attached'});
// A short list box, so some of the fixture's few (compact) rows start out of view, as in a real register; the list is
// shown again so its rows first appear under it.
await motion.evaluate(()=>{const st=document.createElement('style');st.id='short-list';st.textContent='.list-desk-panel .table-wrap{max-height:150px!important;min-height:0!important}';document.head.append(st)});
await motion.locator('.nav-button',{hasText:'نظرة عامة'}).first().click();await motion.waitForTimeout(400);
await motion.locator('.nav-button',{hasText:'سجل الأحكام'}).first().click();await motion.getByRole('button',{name:/فتح القضية/}).first().waitFor({state:'attached'});
await motion.evaluate(()=>{scrollTo(0,0);window.__flips=new Set();document.addEventListener('animationstart',e=>{if(e.animationName.startsWith('row-rise'))window.__flips.add(e.target.parentElement)})});await motion.waitForTimeout(600);
{const b=await motion.locator('.list-desk-panel .table-wrap').boundingBox();await motion.mouse.move(b.x+b.width/2,b.y+Math.min(60,b.height/2))}for(let i=0;i<8;i++){await motion.mouse.wheel(0,120);await motion.waitForTimeout(90)}
await motion.waitForTimeout(250);assert.ok(await motion.evaluate(()=>window.__flips.size)>0,'Rows entering while scrolling rise in');
await motion.waitForTimeout(2200);assert.equal(await motion.locator('tr.row-reveal:visible').count(),0,'The reveal class is removed after the animation');
await motion.evaluate(()=>document.getElementById('short-list')?.remove());
await motion.setViewportSize({width:1280,height:900});
await motion.mouse.wheel(0,600);await motion.waitForTimeout(1500);
assert.equal(await motion.evaluate(()=>!!document.querySelector('[data-scrolling]')||['--ax','--cx','--scroll-v','--scroll-progress'].some(n=>document.documentElement.style.getPropertyValue(n))),false,'The scroll marks settle, and mouse and scroll never write on the whole page');
assert.equal(await motion.evaluate(()=>document.documentElement.dataset.motion),'full');
// Light mode turns the heavy effects off while the app keeps working.
await motion.evaluate(()=>{const k='mawatheeq.appearance.v1',a=JSON.parse(localStorage.getItem(k)||'{}');localStorage.setItem(k,JSON.stringify({...a,performance:'lite'}))});await motion.reload();await motion.waitForTimeout(800);
assert.equal(await motion.evaluate(()=>document.documentElement.dataset.perf),'lite');
// Read in one step: the layer can be drawn again right after the reload, replacing the element between two calls.
await motion.waitForFunction(()=>{const c=document.querySelector('.ambient-canvas');return !!c&&getComputedStyle(c).display==='none'},null,{timeout:8000}).catch(()=>{});
assert.equal(await motion.evaluate(()=>{const c=document.querySelector('.ambient-canvas');return c?getComputedStyle(c).display:'missing'}),'none','light mode stops the animated backdrop');
await motion.locator('.topbar').first().waitFor({state:'attached'});
assert.equal(await motion.evaluate(()=>{const t=document.querySelector('.topbar');return t?getComputedStyle(t).backdropFilter:'missing'}),'none','light mode drops glass blur');
await lively.close();
// Staff chat: the owner writes to a colleague with a case reference; the colleague sees the unread badge, opens the
// case from the reference, and replies with a file; the owner downloads it and starts a group.
{const bubble=page.getByRole('button',{name:/^المحادثات/});await page.goto(base+'#overview');await bubble.click();
 // The header button shows the latest conversations, like the mail; «فتح المحادثات» opens the chat window.
 await page.locator('.chat-latest').getByRole('button',{name:'فتح المحادثات'}).click();
 const panel=page.getByRole('dialog',{name:'المحادثات'});
 await panel.getByRole('button',{name:'محادثة جديدة'}).click();await panel.locator('.chat-main').getByRole('button',{name:/tools_clerk/}).click();
 const box=panel.getByLabel('نص الرسالة');await box.click();await box.pressSequentially('مرحبا، راجع #TOOL-0');
 await panel.getByRole('option',{name:/كود TOOL-0/}).waitFor();await box.press('Enter');await box.pressSequentially('و !7001');
 await panel.getByRole('option',{name:/الرقم الآلي 7001/}).waitFor();await box.press('Enter');await box.pressSequentially('اليوم');
 assert.equal(await box.inputValue(),'مرحبا، راجع كود TOOL-0 و الرقم الآلي 7001 اليوم','«#» inserts the office code and «!» the automatic number');await box.press('Enter');
 await panel.locator('.chat-msg.mine .chat-ref').getByText('كود TOOL-0').waitFor();await panel.locator('.chat-msg.mine .chat-ref').getByText('الرقم الآلي 7001').waitFor();
 await page.screenshot({path:artifacts+'/chat-owner.png'});
 const clerkCtx=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce',timezoneId:'Asia/Kuwait'});await wireFixture(clerkCtx);
 const cp=await clerkCtx.newPage();cp.on('pageerror',e=>errors.push('clerk: '+e.message));await cp.goto(base);
 await cp.getByLabel('اسم المستخدم',{exact:true}).fill('tools_clerk');await cp.getByLabel('كلمة المرور',{exact:true}).fill('Fixture-password-123');await cp.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();
 // Two unread: the note sent from the discussion and this message.
 const cb=cp.getByRole('button',{name:'المحادثات، 2 غير مقروءة'});await cb.waitFor({timeout:15000});await cb.click();
 await cp.locator('.chat-latest-item.unread',{hasText:'tools_owner'}).click(); // A conversation in the popover opens the window on it
 const cpanel=cp.getByRole('dialog',{name:'المحادثات'});
 await cpanel.locator('.chat-ref').getByText('كود TOOL-0').click();
 await cp.locator('[data-record-window] .case-pin').getByText('TOOL-0',{exact:true}).waitFor();assert.equal(await cpanel.count(),0,'Opening a reference shows the case');
 await cp.keyboard.press('Escape');await cp.locator('[data-record-window]').waitFor({state:'hidden'});
 await cp.getByRole('button',{name:/^المحادثات/}).click();await cp.locator('.chat-latest').getByRole('button',{name:'فتح المحادثات'}).click();await cpanel.getByLabel('نص الرسالة').waitFor(); // Reopening returns to the same conversation
 await cpanel.locator('input[type=file]').setInputFiles({name:'memo.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 synthetic')});
 await cpanel.getByLabel('نص الرسالة').fill('المذكرة مرفقة');await cpanel.getByRole('button',{name:'إرسال'}).click();
 await cpanel.locator('.chat-msg.mine .chat-file').getByText('memo.pdf').waitFor();assert.equal(uploads.length,1,'The file went to chat storage');
 // Pasting a screenshot attaches it like a chosen file.
 await cpanel.getByLabel('نص الرسالة').evaluate(el=>{const dt=new DataTransfer();dt.items.add(new File([new Uint8Array([137,80,78,71])],'image.png',{type:'image/png'}));el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}))});
 await cpanel.locator('.chat-editing').getByText(/لقطة شاشة .*\.png/).waitFor();await cpanel.locator('.chat-editing').getByRole('button',{name:'إزالة'}).click();
 await panel.locator('.chat-msg:not(.mine) .chat-file').getByText('memo.pdf').waitFor({timeout:15000});
 // Images and PDFs open centred inside the app, not in a new tab; Esc closes the viewer and leaves the chat open.
 let popups=0;page.on('popup',()=>popups++);await panel.locator('.chat-file').getByText('memo.pdf').click();
 const viewer=page.getByRole('dialog',{name:'memo.pdf'});await viewer.locator('iframe.chat-viewer-pdf').waitFor();
 const vb=await viewer.boundingBox(),vp=page.viewportSize();assert.ok(vb&&Math.abs(vb.x+vb.width/2-vp.width/2)<4,'The viewer is centred on the screen');assert.equal(popups,0,'No new tab opens');
 await page.keyboard.press('Escape');await viewer.waitFor({state:'detached'});assert.ok(await panel.isVisible(),'Esc closes only the viewer');
 // Edit within 15 minutes; groups with a system note.
 await panel.locator('.chat-msg.mine').first().hover();await panel.getByRole('button',{name:'تعديل الرسالة'}).first().click();
 await panel.getByLabel('نص الرسالة').fill('مرحبا، راجع #TOOL-0 اليوم من فضلك');await panel.getByRole('button',{name:'حفظ التعديل'}).click();
 await panel.getByText('عُدّلت',{exact:false}).first().waitFor();
 await panel.getByRole('button',{name:'رجوع إلى المحادثات'}).click();await panel.getByRole('button',{name:'مجموعة جديدة'}).click();
 await panel.getByLabel('اسم المجموعة').fill('فريق الأدوات');await panel.getByRole('checkbox').first().check();await panel.getByRole('button',{name:/إنشاء المجموعة/}).click();
 await panel.locator('.chat-main').getByText(/أنشأ tools_owner المجموعة مع/).waitFor();await page.screenshot({path:artifacts+'/chat-group.png'});
 // Closing a conversation removes it from the list but keeps it; starting a chat with that person brings it back with its history.
 await panel.getByRole('button',{name:'رجوع إلى المحادثات'}).click();const rows=panel.locator('.chat-row-wrap'),before=await rows.count();
 const direct=rows.filter({hasText:'tools_clerk'}).filter({hasNotText:'فريق'}).first();await direct.hover();await direct.getByRole('button',{name:/^إغلاق /}).click();
 await page.waitForTimeout(300);assert.equal(await rows.count(),before-1,'A closed conversation leaves the list');
 await panel.getByRole('button',{name:'محادثة جديدة'}).click();await panel.locator('.chat-main button',{hasText:'tools_clerk'}).first().click();
 await panel.locator('.chat-msg').first().waitFor();await panel.getByRole('button',{name:'رجوع إلى المحادثات'}).click();assert.equal(await rows.count(),before,'Messaging the person again reopens it with its history');
 // A closed conversation comes back when the other person writes, even when this computer's clock runs ahead of the server.
 await page.evaluate(()=>{const real=Date.now;window.__realNow=real;Date.now=()=>real()+30*60e3});
 const again=rows.filter({hasText:'tools_clerk'}).filter({hasNotText:'فريق'}).first();await again.hover();await again.getByRole('button',{name:/^إغلاق /}).click();
 await page.evaluate(()=>{Date.now=window.__realNow});await page.waitForTimeout(300);assert.equal(await rows.count(),before-1);
 const clerkChats=await rpc('mawatheeq_chat_request',[clerkSession.token,'summary','{}']);const withOwner=clerkChats.conversations.find(c=>c.kind==='direct'&&c.members.some(m=>m.id===me));
 await rpc('mawatheeq_chat_request',[clerkSession.token,'send',JSON.stringify({conversationId:withOwner.id,clientId:crypto.randomUUID(),body:'رسالة بعد الإغلاق'})]);
 await rows.filter({hasText:'رسالة بعد الإغلاق'}).waitFor({timeout:15000});assert.equal(await rows.count(),before,'A new message brings a closed conversation back');
 await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});
 // Its papers open with the case (owner, 23 December 2026: «Open documents by case»): this account has no «الملفات» and no
 // folders on its computer; the office computer answers for this case's papers alone, to read only.
 {const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mawatheeq-case-')),dirs={};for(const k of ['inbox','daily','cases','orders'])fs.mkdirSync(dirs[k]=path.join(tmp,k));
  const wafi=path.join(dirs.inbox,...WAFI_DIR);for(const [d,f] of [[path.join(dirs.cases,'9100'),'حكم كود 9100.pdf'],[path.join(wafi,'1030'),'م حافظة كود 1030.pdf'],[path.join(dirs.cases,'9101'),'حكم كود 9101.pdf']]){fs.mkdirSync(d,{recursive:true});fs.writeFileSync(path.join(d,f),'%PDF-1.4 '+f)}
  const inDb=async sql=>{await db.exec('reset role');try{return (await db.query(sql)).rows}finally{await db.exec('set role anon')}};
  const before=(await inDb("select payload from public.mawatheeq_cases where id='tools-case-0'"))[0].payload,at=async()=>(await inDb("select revision from public.mawatheeq_cases where id='tools-case-0'"))[0].revision;
  await local('save_case',{case:{...before,id:'tools-case-0',code:'9100',code2:'1030',code2Letter:'و',revision:await at()}});
  const openCase=async()=>{await cp.reload();await cp.locator('.cmdk-trigger, .topbar').first().waitFor().catch(()=>{});await cp.keyboard.press('Control+k');const q=cp.getByRole('dialog',{name:'بحث سريع'});await q.getByRole('combobox').fill('9100');await q.getByRole('option',{name:/9100/}).first().click({timeout:20000});
   await cp.locator('[data-record-window]').getByRole('tab',{name:/^المستندات/}).click();return cp.locator('[data-record-window] .case-docs')};
  // No office computer answers: said as it is, and never as something to set up on this computer.
  let docs=await openCase();await docs.getByText('جهاز المكتب غير متصل الآن').waitFor({timeout:20000});assert.equal(await docs.getByText(/شغّل «برنامج الملفات»/).count(),0);
  const toServer=async(_u,init)=>{const b=JSON.parse(init.body);try{return {ok:true,status:200,text:async()=>JSON.stringify(await rpc('mawatheeq_files_bridge',[b.p_key,b.p_action,JSON.stringify(b.p_data)]))}}catch(e){return {ok:false,status:400,text:async()=>JSON.stringify({message:e.message,code:e.code})}}};
  const helper=createFilesServer({configPath:path.join(tmp,'mawatheeq-files.json'),port:0,fetchImpl:toServer,bridgeLoop:false}),port=await helper.listen();let on=true,loop;
  try{const setup=(url,body)=>import('node:http').then(({default:http})=>new Promise((ok,no)=>{const r=http.request({host:'127.0.0.1',port,method:'PUT',path:url,headers:{Host:`127.0.0.1:${port}`,Origin:'https://app.mawatheeq.net','Content-Type':'application/json'}},x=>{x.resume();x.on('end',()=>ok(x.statusCode))});r.on('error',no);r.end(JSON.stringify(body))}));
   assert.equal(await setup('/roots',dirs),200);const made=await rpc('mawatheeq_files_request',[login.token,'create_bridge',JSON.stringify({name:'جهاز المكتب'})]);
   assert.equal(await setup('/bridge',{url:'https://synthetic.supabase.co',apikey:'sb_publishable_x',key:made.key,id:made.id}),200);
   await helper.tick();loop=(async()=>{while(on){await helper.tick().catch(()=>{});await new Promise(r=>setTimeout(r,150))}})();
   docs=await openCase();await docs.getByText('م حافظة كود 1030.pdf').waitFor({timeout:30000});await docs.getByText('حكم كود 9100.pdf').waitFor({timeout:30000});
   assert.equal(await docs.locator('.share-folder-list li').count(),2,'The case\'s two papers and no other');
   assert.equal(await docs.getByLabel('اختيار ملفات للقضية').count(),0,'Nothing is added from here');
   await docs.getByText('حكم كود 9100.pdf').click();await docs.locator('iframe').first().waitFor({timeout:30000});await cp.screenshot({path:artifacts+'/case-papers-by-case.png'});
   // Gone quiet later: the case says since when (owner, 29 December 2026).
   on=false;await loop;await inDb("update mawatheeq_private.file_bridges set last_seen=now()-interval '3 days' where revoked_at is null");docs=await openCase();await docs.getByText(/^جهاز المكتب غير متصل منذ \d+\/\d+\/\d+ \d+:\d\d [صم]$/).waitFor({timeout:30000});await cp.screenshot({path:artifacts+'/case-papers-away.png'});
  }finally{on=false;await loop;helper.stop();helper.server.close();fs.rmSync(tmp,{recursive:true,force:true})}
  await local('save_case',{case:{...before,id:'tools-case-0',revision:await at()}});}
 await clerkCtx.close();}
// Automatic light mode on a strong PC: the old permanent "slow" flag is ignored; a fresh one explains itself and can be cleared.
{const strong=await context.newPage();
 await strong.addInitScript(()=>{Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>16});Object.defineProperty(navigator,'deviceMemory',{get:()=>16});
  const real=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...r){if(t==='webgl')return {getExtension:n=>n==='WEBGL_debug_renderer_info'?{UNMASKED_RENDERER_WEBGL:1}:null,getParameter:()=>'ANGLE (NVIDIA GeForce RTX)',RENDERER:2};return real.call(this,t,...r)};
  try{const k='mawatheeq.appearance.v1',a=JSON.parse(localStorage.getItem(k)||'{}');localStorage.setItem(k,JSON.stringify({...a,performance:'auto'}))}catch{/* test setup */}});
 await strong.goto(base);await strong.evaluate(()=>localStorage.setItem('mawatheeq.slow-device','1'));await strong.reload();await strong.waitForTimeout(600);
 assert.notEqual(await strong.evaluate(()=>document.documentElement.dataset.perf),'lite','The old permanent slow flag no longer forces light mode');
 await strong.evaluate(()=>localStorage.setItem('mawatheeq.slow-device',JSON.stringify({at:Date.now(),reason:'graphics'})));await strong.reload();await strong.waitForTimeout(600);
 assert.equal(await strong.evaluate(()=>document.documentElement.dataset.perf),'lite','A fresh measurement applies light mode');
 await strong.getByRole('button',{name:'حساب tools_owner'}).click();await strong.getByRole('button',{name:'المظهر والحركة'}).click();
 await strong.getByText(/تكررت إعادة تشغيل الرسوميات/).waitFor();await strong.screenshot({path:artifacts+'/perf-reason.png'});
 await strong.getByRole('button',{name:'إعادة تفعيل المؤثرات وقياس الجهاز من جديد'}).click();
 assert.notEqual(await strong.evaluate(()=>document.documentElement.dataset.perf),'lite','Re-enabling brings the effects back');
 assert.equal(await strong.evaluate(()=>localStorage.getItem('mawatheeq.slow-device')),null);
 await strong.evaluate(()=>{const k='mawatheeq.appearance.v1',a=JSON.parse(localStorage.getItem(k)||'{}');localStorage.setItem(k,JSON.stringify({...a,performance:'full'}))});await strong.close();}
// Passkeys (owner, 23 November 2026: «so that we don't have to enter password each time»): Chrome's virtual
// authenticator stands in for Windows Hello. After the password, the app offers a passkey once; it is added, listed
// under «مفاتيح الدخول», and the next sign-in needs no password at all.
{const pctx=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce',timezoneId:'Asia/Kuwait'});await wireFixture(pctx);
 // What the device can do, as Chrome on Windows tells it: a passkey of its own (Windows Hello), no phone by Bluetooth.
 const caps=c=>`PublicKeyCredential.getClientCapabilities=async()=>(${JSON.stringify(c)});PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable=async()=>${c.userVerifyingPlatformAuthenticator}`;
 await pctx.addInitScript(caps({passkeyPlatformAuthenticator:true,userVerifyingPlatformAuthenticator:true,hybridTransport:false}));
 const pp=await pctx.newPage();pp.on('pageerror',e=>errors.push('passkey: '+e.message));
 const cdp=await pctx.newCDPSession(pp);await cdp.send('WebAuthn.enable');
 await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
 const local=base.replace('127.0.0.1','localhost');await pp.goto(local);
 await pp.getByLabel('اسم المستخدم',{exact:true}).fill('tools_owner');await pp.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');
 await pp.getByRole('button',{name:'الدخول بمفتاح المرور'}).waitFor();
 // No passkey added from this device yet and no phone to reach: a word first, not Windows asking for a USB security key
 // (owner, 24 November 2026); whoever has one here goes on from it.
 await pp.getByRole('button',{name:'الدخول بمفتاح المرور'}).click();await pp.getByText('لم يُضف مفتاح مرور من هذا الجهاز بعد.',{exact:false}).waitFor();
 assert.ok(await pp.getByRole('button',{name:'لدي مفتاح على هذا الجهاز'}).isVisible());
 await pp.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();await pp.getByRole('button',{name:'فتح القضايا',exact:true}).click();
 await pp.getByText('ادخل في المرة القادمة دون كلمة المرور').waitFor({timeout:20000});await pp.getByRole('button',{name:'إضافة مفتاح'}).click();
 await pp.getByText('أُضيف مفتاح المرور.').waitFor({timeout:20000});
 await pp.getByRole('button',{name:'حساب tools_owner'}).click();await pp.getByRole('button',{name:'مفاتيح الدخول',exact:true}).click();
 const dlg=pp.getByRole('dialog',{name:'مفاتيح الدخول'});await dlg.getByRole('list',{name:'مفاتيح الدخول'}).getByRole('listitem').first().waitFor();
 assert.equal(await dlg.getByRole('list',{name:'مفاتيح الدخول'}).getByRole('listitem').count(),1);assert.match(await dlg.textContent(),/آخر دخول: لم يُستعمل بعد/);
 await pp.waitForTimeout(1200);await pp.screenshot({path:artifacts+'/passkeys.png'});
 // The same device again: the browser refuses a second passkey for the account, and the app says so plainly.
 await dlg.getByRole('button',{name:'إضافة مفتاح مرور'}).click();await dlg.getByText('مفتاح مرور لحسابك موجود بالفعل على هذا الجهاز.').waitFor();
 await pp.keyboard.press('Escape');await dlg.waitFor({state:'detached'});
 assert.equal(await pp.evaluate(()=>!!localStorage.getItem('mawatheeq.passkey-offer.v1')),true,'The offer is made once on this device');
 await pp.getByRole('button',{name:'حساب tools_owner'}).click();await pp.getByRole('button',{name:/^خروج/}).click();
 await pp.getByRole('button',{name:'الدخول بمفتاح المرور'}).click();
 await pp.getByRole('button',{name:'حساب tools_owner'}).waitFor({timeout:30000});
 assert.equal(await pp.getByText('ادخل في المرة القادمة دون كلمة المرور').count(),0,'No offer after a passkey sign-in');
 await pp.getByRole('button',{name:'حساب tools_owner'}).click();await pp.getByRole('button',{name:'مفاتيح الدخول',exact:true}).click();
 await pp.waitForFunction(()=>{const l=document.querySelector('.passkeys-list');return !!l&&!/لم يُستعمل بعد/.test(l.textContent||'')});
 // Removed, it opens nothing more: the sign-in with it is refused with the reason.
 pp.once('dialog',d=>d.accept());await dlg.getByRole('button',{name:/^إزالة /}).click();await dlg.getByText('لا مفاتيح بعد.',{exact:false}).waitFor();
 await pp.keyboard.press('Escape');await pp.getByRole('button',{name:'حساب tools_owner'}).click();await pp.getByRole('button',{name:/^خروج/}).click();
 await pp.getByRole('button',{name:'الدخول بمفتاح المرور'}).click();await pp.getByRole('alert').getByText(/غير مسجل في مواثيق/).waitFor();
 // A device with no Windows Hello and no Bluetooth: no passkey button at all.
 {const bare=await pctx.newPage();await bare.addInitScript(caps({passkeyPlatformAuthenticator:false,userVerifyingPlatformAuthenticator:false,hybridTransport:false}));
  await bare.goto(local);await bare.getByRole('button',{name:'فتح مساحة العمل',exact:true}).waitFor();await bare.waitForTimeout(800);
  assert.equal(await bare.getByRole('button',{name:'الدخول بمفتاح المرور'}).count(),0,'Nothing that could only ask for a USB security key');await bare.close();}
 await pctx.close();}
// Announcements (owner, 16 December 2026: «in a strip line»): a line across the top of the page; «اطلعت» records that
// this person saw it and it stays until its poster removes it; the whole list opens from the account menu.
{const ann=(action,data)=>rpc('mawatheeq_announcement_request',[login.token,action,JSON.stringify(data)]);
 await ann('save',{level:'notice',body:'تحديث النظام مساء اليوم'});
 await page.evaluate(()=>dispatchEvent(new Event('focus')));
 const strip=page.locator('.ann-strip');await strip.getByText('تحديث النظام مساء اليوم').waitFor();
 const fit=await page.evaluate(()=>({h:getComputedStyle(document.documentElement).getPropertyValue('--ann-h'),top:document.querySelector('.ann-strip').getBoundingClientRect().top,side:document.querySelector('[data-slot=sidebar-container]')?.getBoundingClientRect().top??null}));
 assert.ok(parseFloat(fit.h)>=30,'The pages give the strip its height: '+fit.h);assert.equal(fit.top,0,'At the top of the page');
 if(fit.side!=null)assert.ok(fit.side>=parseFloat(fit.h)-1,'The side menu starts below the strip');
 await page.screenshot({path:artifacts+'/announcement-strip.png'});
 await strip.getByRole('button',{name:'اطلعت'}).click();await strip.locator('.ann-done').waitFor();
 assert.ok(await strip.getByText('تحديث النظام مساء اليوم').isVisible(),'Seen, and still on the strip until its poster removes it');
 await ann('save',{level:'urgent',body:'اجتماع عاجل الساعة الواحدة'});await ann('save',{level:'warning',body:'المكتب مغلق يوم الخميس'});
 await page.evaluate(()=>dispatchEvent(new Event('focus')));
 await strip.getByText('اجتماع عاجل الساعة الواحدة').waitFor();assert.equal(await strip.locator('.ann-more').innerText(),'+2','Two more, the read one too');
 await strip.getByRole('button',{name:'اطلعت'}).click();await strip.getByText('المكتب مغلق يوم الخميس').waitFor();
 assert.equal(await strip.locator('.ann-more').innerText(),'+2','The next not read comes first; the read ones stay');
 await page.getByRole('button',{name:'حساب tools_owner'}).click();await page.locator('.account-menu-item').filter({hasText:'الإعلانات'}).click();
 const dlg=page.getByRole('dialog',{name:'الإعلانات'});await dlg.getByText('المكتب مغلق يوم الخميس').waitFor();
 assert.equal(await dlg.locator('.ann-list li').count(),3,'Read ones are listed too');
 await dlg.getByRole('button',{name:'إعلان جديد'}).click();await dlg.getByLabel('نص الإعلان').fill('إعلان من النافذة');await dlg.getByRole('button',{name:'نشر للجميع'}).click();
 await dlg.getByText('إعلان من النافذة').waitFor();
 const fresh=dlg.locator('.ann-list li').filter({hasText:'إعلان من النافذة'});assert.match(await fresh.locator('.ann-count').innerText(),/^اطلع 0 من \d+$/,'The count on each');
 await dlg.locator('.ann-list > li').filter({hasText:'اجتماع عاجل الساعة الواحدة'}).getByRole('button',{name:'من قرأه'}).click();await dlg.locator('.ann-read-list li').filter({hasText:'tools_owner'}).waitFor();
 await fresh.getByRole('button',{name:'من قرأه'}).click();await dlg.getByText(/لم يطلع بعد/).waitFor();
 await page.screenshot({path:artifacts+'/announcements-dialog.png'});
 // For chosen people only: the form lists everyone, the row says who it is for, and it is not on this admin's own strip.
 await dlg.getByRole('button',{name:'إعلان جديد'}).click();await dlg.getByLabel('نص الإعلان').fill('للموظف وحده');
 await dlg.getByRole('radio',{name:/أشخاص محددون/}).click();await dlg.getByRole('checkbox',{name:'tools_clerk'}).check();
 await dlg.getByRole('button',{name:'نشر لمن اخترتهم'}).click();
 const only=dlg.locator('.ann-list > li').filter({hasText:'للموظف وحده'});await only.getByText(/إلى: tools_clerk/).waitFor();
 assert.match(await only.locator('.ann-count').innerText(),/^اطلع 0 من 1$/,'Counted out of the one chosen');
 await page.screenshot({path:artifacts+'/announcement-people.png'});
 assert.equal(await page.locator('.ann-strip').getByText('للموظف وحده').count(),0,'Not on the strip of someone it was not sent to');
 await page.keyboard.press('Escape');await dlg.waitFor({state:'detached'});
 for(const x of (await ann('active',{})).items)await ann('remove',{id:x.id});
 await page.evaluate(()=>dispatchEvent(new Event('focus')));await strip.waitFor({state:'detached'});}
// The assistant's computer set up with one download that carries its link; the page says what that computer waits for and
// turns to available by itself (owner, 23 December 2026: «plug and play»).
{await page.getByRole('button',{name:'المساعد',exact:true}).click();const box=page.getByRole('dialog',{name:'المساعد'});await box.getByText('غير متاح الآن',{exact:true}).waitFor();
 // Escape leaves the page, from the question box too.
 await box.locator('textarea').click();await page.keyboard.press('Escape');await box.waitFor({state:'detached'});await page.getByRole('button',{name:'المساعد',exact:true}).click();await box.getByText('غير متاح الآن',{exact:true}).waitFor();
 {const typed=box.getByLabel('سؤالك'),way=()=>typed.evaluate(e=>getComputedStyle(e).direction+' '+getComputedStyle(e).textAlign);
  assert.match(await way(),/^rtl/);await typed.fill('okay');assert.match(await way(),/^ltr (start|left)/,'English runs from the left');await page.screenshot({path:artifacts+'/assistant-english.png'});await typed.fill('مرحبا');assert.match(await way(),/^rtl (start|right)/);await typed.fill('')}
 await box.getByText('جهاز المساعد',{exact:true}).click();
 // A computer linked before is replaced, once agreed to.
 await db.query("insert into mawatheeq_private.assistant_stations(name,key_hash,created_by) select 'جهاز قديم','\\x00',id from mawatheeq_private.accounts limit 1").catch(async()=>{await db.exec('reset role');await db.query("insert into mawatheeq_private.assistant_stations(name,key_hash,created_by) select 'جهاز قديم','\\x00',id from mawatheeq_private.accounts limit 1");await db.exec('set role anon')});
 await box.getByText('جهاز قديم').waitFor({timeout:20000});let asked='';page.once('dialog',d=>{asked=d.message();void d.accept().catch(()=>{})});
 const [file]=await Promise.all([page.waitForEvent('download'),box.getByRole('button',{name:'تنزيل الإعداد (مرة واحدة)'}).click()]);
 await box.getByText('جهاز قديم').waitFor({state:'detached'});assert.match(asked,/«جهاز قديم»/);
 assert.equal(file.suggestedFilename(),'mawatheeq-assistant-setup.cmd');
 const text=(await import('node:fs')).readFileSync(await file.path(),'utf8');assert.ok(!text.includes('__CODE__')&&!/[^\r]\n/.test(text),'The link in it, Windows line endings kept');
 const {readCode}=await import('../public/helper/mawatheeq-assistant.mjs'),link=readCode(text.match(/MAWATHEEQ_CODE=([^"]+)"/)[1]);
 const as=async(action,data={})=>(await db.query('select public.mawatheeq_assistant_station($1,$2,$3) r',[link.key,action,JSON.stringify(data)])).rows[0].r;
 await box.getByText(/^لم يتصل الجهاز بعد/).waitFor({timeout:20000});
 await as('waiting',{reason:'off'});await box.getByText('الجهاز جاهز. افتح برنامجك عليه ويتصل وحده.').waitFor({timeout:20000});await page.screenshot({path:artifacts+'/assistant-setup.png'});
 await as('hello',{version:'1.1.0'});await box.getByText('متاح',{exact:true}).waitFor({timeout:20000});await page.screenshot({path:artifacts+'/assistant-connected.png'});
 // The cases asked for are listed by the app and open from there; the answer's «I find none» beside them is not shown.
 {const reply=async text=>{for(let i=0;i<60;i++){const r=(await as('next')).request;if(r){await as('answer',{id:r.id,answer:{text}});return r}await page.waitForTimeout(250)}throw Error('No question reached the station')};
  await box.getByLabel('سؤالك').fill('latest 5 added cases');await page.keyboard.press('Enter');const r=await reply('لا أجد في المعطيات قائمة بذلك.');
  assert.match(r.question,/must be written in English/);assert.equal(r.context.facts['دليل التطبيق'],undefined,'The app guide goes only when it is asked for');
  const listed=box.locator('.asst-list');await listed.getByText('Latest cases added').waitFor();await page.waitForFunction(()=>!document.querySelector('.asst-answer.waiting'));
  assert.equal(await box.getByText('لا أجد في المعطيات').count(),0);assert.ok(await listed.locator('li').count()>0);await page.screenshot({path:artifacts+'/assistant-list.png'});
  await box.getByLabel('سؤالك').fill('sittings this week');await page.keyboard.press('Enter');await reply('Here is the week.');await box.getByText('Here is the week.').waitFor();await page.screenshot({path:artifacts+'/assistant-week.png'});
  await box.getByLabel('سؤالك').fill('latest cases');await page.keyboard.press('Enter');await reply('Five cases.');await box.getByText('Five cases.').waitFor();
  // A case's story: that case alone, in the language asked for.
  await box.getByLabel('سؤالك').fill('give me a summary story in arabic of what happened in case code 912');await page.keyboard.press('Enter');
  {const r=await reply('بدأت القضية بين الطرفين.\n\nثم صدر الحكم.');assert.match(r.question,/بالعربية الفصحى/);assert.match(r.question,/احكِ ما جرى/);assert.ok(!/in English/.test(r.question));assert.deepEqual(r.history,[]);assert.equal(r.context.facts['قضايا تطابق «912»'].total,1)}
  await box.getByText('ثم صدر الحكم.').waitFor();assert.equal(await listed.locator('li').count(),1);await page.screenshot({path:artifacts+'/assistant-story.png'});
  // Any other question: what to look up first, not kept in the conversation, then the result counted and shown by the app.
  {const next=async()=>{for(let i=0;i<60;i++){const r=(await as('next')).request;if(r)return r;await page.waitForTimeout(250)}throw Error('No question reached the station')};
   await box.getByLabel('سؤالك').fill('how many cases does each client have');await page.keyboard.press('Enter');
   const p=await next();assert.equal(p.kind,'plan');assert.match(p.question,/Do not answer the question/);assert.ok(p.context.lookup.records.cases.fields.outcome);
   await as('answer',{id:p.id,answer:{text:'',open:{page:'lookup',filters:{about:'cases',where:[],groupBy:'client'}}}});
   const r=await next();assert.equal(r.kind,'ask');assert.ok(r.context.facts['نتيجة البحث'].total>0);assert.ok(r.context.facts['نتيجة البحث'].groups.length>0);
   await box.getByRole('heading',{name:/^Cases, by client/}).waitFor();await as('answer',{id:r.id,answer:{text:'One client has most of them.'}});await box.getByText('One client has most of them.').waitFor();
   assert.ok(await box.locator('.asst-groups li').count()>0);await page.screenshot({path:artifacts+'/assistant-lookup.png'})}
  // What speaks of the case before it: its own record, the laws at once, and «try again» asks the same.
  {const next=async()=>{for(let i=0;i<60;i++){const r=(await as('next')).request;if(r)return r;await page.waitForTimeout(250)}throw Error('No question reached the station')};
   const say=async q=>{await box.getByLabel('سؤالك').fill(q);await page.keyboard.press('Enter')},done=async(r,text)=>{await as('answer',{id:r.id,answer:{text}});await box.getByText(text).waitFor();await page.waitForFunction(()=>!document.querySelector('.asst-answer.waiting'))};
   await say('summarize case code 912');let r=await next();assert.equal(r.kind,'ask','A case named by its number needs no lookup');await done(r,'The case in short.');
   await say('alright say that again in arabic');r=await next();assert.equal(r.kind,'ask');assert.equal(r.context.facts['الإجابة السابقة'],'The case in short.');assert.equal(r.context.facts['قضايا تطابق «912»'].total,1);assert.match(r.question,/بالعربية الفصحى/);await done(r,'القضية باختصار.');
   await say('and what laws would justify the outcome');r=await next();assert.equal(r.kind,'ask');assert.equal(r.question.split('\n')[0],'and what laws would justify the outcome');assert.equal(r.context.facts['قضايا تطابق «912»'].total,1);
   assert.ok(r.context.facts['نصوص القوانين'].length>0);assert.ok(await box.locator('.law-card,.asst-law').count()>0,'The articles are there before the answer');await box.locator('.typed-wait').filter({hasText:/Reading the record of case 912/}).waitFor();await page.screenshot({path:artifacts+'/assistant-laws-before.png'});await done(r,'Those articles fit it.');await page.screenshot({path:artifacts+'/assistant-laws-after.png'});
   await say('try again');r=await next();assert.equal(r.question.split('\n')[0],'and what laws would justify the outcome');assert.ok(r.context.facts['نصوص القوانين'].length>0);await page.emulateMedia({reducedMotion:'no-preference'});await as('answer',{id:r.id,answer:{text:'Said once more. '+'The words come one after another. '.repeat(14)}});await box.locator('.typed.on .typed-rest').first().waitFor({state:'attached'});await page.waitForTimeout(700);await page.screenshot({path:artifacts+'/assistant-typing.png'});await box.locator('.typed.on').click();await box.locator('.typed.on').waitFor({state:'detached'});assert.equal(await box.locator('.typed-rest').count(),0,'A click shows it whole');await page.emulateMedia({reducedMotion:'reduce'});
   await say('hi');r=await next();assert.equal(r.kind,'ask');assert.deepEqual(r.history,[]);assert.deepEqual(r.context.facts,{});await done(r,'Hello, how can I help?')}
  // Asked in one's own words: put in the law's terms first, and the articles those lead to are shown and sent, also after a reload.
  {await db.exec("reset role;update mawatheeq_private.assistant_requests set created_at=created_at-interval '2 minutes' where status='done';set role anon");
   const next=async()=>{for(let i=0;i<60;i++){const r=(await as('next')).request;if(r)return r;await page.waitForTimeout(250)}throw Error('No question reached the station')},Q='what would happen if my neighbour took me to court over a wall';
   await box.getByLabel('سؤالك').fill(Q);await page.keyboard.press('Enter');const p=await next();assert.equal(p.kind,'plan');assert.ok(p.context.lookup.records.laws);
   await as('answer',{id:p.id,answer:{text:'',open:{page:'lookup',filters:{about:'laws',where:[['text','has','الحائط الفاصل بين ملكين'],['text','has','مضار الجوار غير المألوفة'],['law','is','القانون المدني']]}}}});
   const r=await next();assert.equal(r.kind,'ask');assert.ok(r.context.facts['نصوص القوانين'].some(x=>x.المادة.includes('القانون المدني')));await as('answer',{id:r.id,answer:{text:'The civil code speaks of it.'}});await box.getByText('The civil code speaks of it.').waitFor();
   const chips=box.locator('.law-found');await chips.getByText('Searched for:').waitFor();await chips.getByText('مضار الجوار غير المألوفة',{exact:true}).waitFor();await page.screenshot({path:artifacts+'/assistant-law-terms.png'});
   const cards=()=>box.locator('.law-card h3').allInnerTexts(),was=await cards();await page.reload();await page.getByRole('button',{name:'المساعد',exact:true}).click();await box.locator('.law-card').first().waitFor();assert.deepEqual(await cards(),was,'The same articles after a reload')}
  // An article's number that many laws have is shown at once and not written about.
  await box.getByLabel('سؤالك').fill('what about the law 31');await page.keyboard.press('Enter');await box.getByText(/^More than one law has this number/).waitFor();await page.waitForTimeout(600);assert.equal((await as('next')).request,null,'Nothing is sent');await page.screenshot({path:artifacts+'/assistant-many-laws.png'});
  // An answer about the law is asked for in brief, and a long one is opened when wanted.
  await box.getByLabel('سؤالك').fill('article 31 of the constitution');await page.keyboard.press('Enter');assert.match((await reply('No one may be arrested unlawfully. '.repeat(60))).question,/three short sentences/);
  const more=box.getByRole('button',{name:'Show the whole answer'});await more.waitFor();await page.screenshot({path:artifacts+'/assistant-brief.png'});await more.click();await more.waitFor({state:'detached'});
  // More questions than anyone types in a minute: the ones before are put further back.
  await db.exec("reset role;update mawatheeq_private.assistant_requests set created_at=created_at-interval '2 minutes' where status='done';set role anon");
  await box.getByLabel('سؤالك').fill('latest 3 cases');await page.keyboard.press('Enter');await reply('Three cases.');await box.getByText('Three cases.').waitFor();
  await listed.locator('li button').first().click();await box.waitFor({state:'detached'});await page.locator('.case-dialog,[role=dialog]').first().waitFor();await page.waitForTimeout(800);await page.screenshot({path:artifacts+'/assistant-opened.png'});
  await page.keyboard.press('Escape');await page.locator('[role=dialog]').first().waitFor({state:'detached'});await page.getByRole('button',{name:'المساعد',exact:true}).click();await box.waitFor();
  // «Open سجل الأحكام» under an answer: the page is shown, not left under the assistant (owner, 24 December 2026).
  await db.exec("reset role;update mawatheeq_private.assistant_requests set created_at=created_at-interval '2 minutes' where status='done';set role anon");
  await box.getByLabel('سؤالك').fill('where is the judgments register');await page.keyboard.press('Enter');
  {let r=null;for(let i=0;i<40&&!r;i++){r=(await as('next')).request;if(!r)await page.waitForTimeout(250)}await as('answer',{id:r.id,answer:{text:'It is in the cases workspace.',open:{page:'cases',filters:{}}}})}
  await box.getByText('It is in the cases workspace.').waitFor();await box.locator('.asst-open').filter({hasText:'Open سجل الأحكام'}).first().click();
  await box.waitFor({state:'detached'});await page.locator('table:visible').first().waitFor();assert.match(await page.evaluate(()=>location.hash),/^#cases/);await page.screenshot({path:artifacts+'/assistant-open-page.png'});
  await page.getByRole('button',{name:'المساعد',exact:true}).click();await box.waitFor()}
 await box.getByRole('button',{name:'إغلاق'}).click();}
// Signing out deletes the stored account and every stored copy of its records from this browser.
await page.getByRole('button',{name:'حساب tools_owner'}).click();await page.getByRole('menuitem',{name:/خروج/}).or(page.getByRole('button',{name:/^خروج/})).first().click();
await page.getByRole('button',{name:'فتح مساحة العمل',exact:true}).waitFor();await page.waitForTimeout(300);
assert.equal(await page.evaluate(()=>localStorage.getItem('mawatheeq.boot.v1')),null,'Stored account removed on sign-out');
assert.equal(await page.evaluate(()=>new Promise(res=>{const r=indexedDB.open('mawatheeq-cache',1);r.onupgradeneeded=()=>r.result.createObjectStore('snapshots');r.onsuccess=()=>{const q=r.result.transaction('snapshots').objectStore('snapshots').count();q.onsuccess=()=>{res(q.result);r.result.close()}}})),0,'Stored records removed on sign-out');
await page.reload();await page.getByRole('button',{name:'فتح مساحة العمل',exact:true}).waitFor();
assert.deepEqual(errors,[],'No runtime errors');
await browser.close();
console.log('Passed tools UI: staff chat (references, unread badge, open case from chat, file upload/download, edit, groups), automatic light mode explains itself and expires on strong PCs, sessions (decision, next hearing scheduled and pinned, timeline, finance tab, hearings roll), lawyer picker (listed and new names), court levels (move to appeal, closed read-only record, pinned numbers, search by earlier number), instant refresh from the last visit with a slow server and full removal on sign-out, personal work panel, prioritized notifications that open tasks, month calendar navigation, Ctrl+K case/section search, escaped printable case sheet, account menu without floating bars, per-page help from settings, contact call/WhatsApp links, accounting statement and receipt printing, HR leave days, full-motion interaction smoke test, @mention discussion with replies and moderation, persistent themes and backgrounds, keyboard shortcuts, recent cases, unsaved-edit protection and no runtime errors.');
