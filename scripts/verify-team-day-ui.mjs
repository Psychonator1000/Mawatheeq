// «مهام اليوم والتقرير» for a team, in the look of 26 December 2026: a line a person with every sitting as a tile, pressed to
// post it, open its case or name who attends it; and what waits to be confirmed read one at a time. Run the Pages dev
// server on 127.0.0.1:4175 first. Uses an isolated in-memory database and browser; never contacts the real backend.
import {supportFilterSelects} from './filter-select-helper.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.env.PLAYWRIGHT_MODULES_PATH||process.cwd()]}));
const artifacts=(process.env.OFFICE_TEST_ARTIFACTS||'/tmp/mawatheeq-office-ui')+'/team-day';fs.mkdirSync(artifacts,{recursive:true});
const db=new PGlite({extensions:{pgcrypto}});
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated,service_role;grant select,insert,update,delete on storage.objects to anon,authenticated;`);
for(const file of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));
const PASS='Synthetic-password-123',PEOPLE=[['ui_owner','المدير التجريبي'],['ui_lead','مسؤولة الفريق'],['ui_one','محام الأول'],['ui_two','محام الثاني'],['ui_three','محام الثالث'],['ui_four','محام الرابع'],['ui_five','محام الخامس'],['ui_six','محام السادس']];
for(const [u,n] of PEOPLE)await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password,display_name) values ($1,extensions.crypt($2,extensions.gen_salt('bf',4)),false,$3)",[u,PASS,n]);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,case when username='ui_owner' then 'owner' else 'editor' end from mawatheeq_private.accounts;set role anon");
const rpc=async(name,args)=>(await db.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) result`,args)).rows[0].result;
const owner=await rpc('mawatheeq_local_login',['ui_owner',PASS]),ask=(who,name,action,data)=>rpc('mawatheeq_'+name+'_request',[who.token,action,JSON.stringify(data)]);
const day=n=>{const d=new Date(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait'}).format(new Date())+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)},today=day(0);
// ── The day: twenty-six sittings among six people and four nobody has, some posted, some late ──
const CASES=[];const add=(who,n,o={})=>{for(let i=0;i<n;i++)CASES.push({who,code:String(3001+CASES.length*37),...o})};
add('محام الأول',4);add('محام الثاني',5);add('محام الثالث',3);add('محام الرابع',5);add('محام الرابع',2,{late:1});add('محام الخامس',2,{done:1});add('محام الخامس',16,{late:0,more:1});add('',4);
let seq=0;for(const c of CASES){c.id='t-'+c.code;const past={id:'p'+(++seq),date:day(-9),kind:'جلسة',venue:'المحكمة',court:'المحكمة الكلية - تجاري / '+(1+seq%12),decision:'تأجيل للإعلان',text:'تأجيل للإعلان',followup:c.late?day(-3):today,recordedBy:'ui_owner'};
 await ask(owner,'local','save_case',{case:{id:c.id,code:c.code,autoNumber:String(270000000+seq),client:'شركة تجريبية '+seq,clientGroup:'شركة تجريبية '+seq,opponent:'خصم تجريبي '+seq,type:'حكم أول درجة',outcome:'',ruling:'',appealConfirmation:'',revision:0,lawyer:c.who,court:past.court,
  procedures:[past,...(c.done?[{id:'d'+seq,date:today,kind:'جلسة',venue:'المحكمة',court:past.court,decision:'حجز للحكم',text:'حجز للحكم',followup:day(20),recordedBy:'ui_five'}]:[])]}})}
const ids=(await ask(owner,'office','context',{})).members,idOf=u=>ids.find(m=>m.username===u).id,TEAM=['ui_one','ui_two','ui_three','ui_four','ui_five','ui_six'];
for(const u of ['ui_lead',...TEAM])await ask(owner,'office','set_member_access',{id:idOf(u),revision:0,permissions:{sections:['daily','cases','work'],caseScope:'all',caseIds:[],canEdit:true,canExport:false}});
for(const u of TEAM)await ask(owner,'daily','set_manager',{userId:idOf(u),managerId:idOf('ui_lead')});
await ask(owner,'daily','set_confirmer',{userId:idOf('ui_lead'),on:true});
const task=(who,title,o={})=>ask(owner,'office','save_work',{item:{id:crypto.randomUUID(),revision:0,caseId:'',title,kind:'task',dueDate:today,dueTime:'',assigneeId:idOf(who),priority:'normal',status:'open',location:'',notes:'',completionNote:'',...o}});
await task('ui_one','مراجعة حافظة المستندات');await task('ui_four','سداد رسوم الاستئناف',{dueDate:day(-2)});for(const t of ['تسجيل دعوى','استخراج شهادة','إعلان الخصم','متابعة الخبير'])await task('ui_five',t);await task('ui_six','متابعة تقرير الخبير');
const of=(n,k=0)=>CASES.filter(c=>c.who===n)[k],session=async u=>rpc('mawatheeq_local_login',[u,PASS]);
const line=(c,result,next)=>({text:c.code,caseId:c.id,court:'تجاري / 3',result,nextDate:next});
const write=async(u,date,payload)=>ask(await session(u),'daily','save',{date,revision:0,submit:true,payload:{hearings:[],admin:[],tasks:[],external:[],other:[],pending:[],notes:'',...payload}});
await write('ui_one',today,{hearings:[0,1,2,3].map(k=>line(of('محام الأول',k),['أُجّلت لتقديم مستندات','حجز للحكم','أُجّلت للاطلاع والرد','أُجّلت للإعلان'][k],day(12+k))),admin:[{text:'قيد صحيفة استئناف',result:'تم القيد',caseRef:of('محام الأول').code,caseId:of('محام الأول').id}],pending:[{text:'كشف حساب من الموكل',result:'خلال أسبوع'}],notes:'القاعة تغيّرت'});
await write('ui_two',day(-1),{hearings:[line(of('محام الثاني'),'أُجّلت للإعلان',day(9))]});
const caseOf=async id=>(await ask(owner,'local','cases_page',{})).map(r=>({...r.payload,id:r.id})).find(c=>c.id===id),log=async c=>(await caseOf(c.id)).procedures.length;
{const c=of('محام الثالث'),full=await caseOf(c.id),r=await ask(await session('ui_three'),'local','save_case',{case:{...full,procedures:[...full.procedures,{id:'x3',date:today,kind:'جلسة',venue:'المحكمة',court:full.court,decision:'تأجيل لسماع الشهود',text:'تأجيل لسماع الشهود',followup:day(22),recordedBy:'ui_three'}]}});assert.equal(r.heldSittings.length,1)}

const browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});const errors=[];
const enter=async(user,viewport,scale=1)=>{const ctx=await browser.newContext({viewport,deviceScaleFactor:scale,reducedMotion:'reduce'});
 await ctx.route('**/app-config.json',r=>r.fulfill({json:{supabaseUrl:'https://office-fixture.supabase.co',supabasePublishableKey:'sb_publishable_synthetic'}}));
 await ctx.route('https://office-fixture.supabase.co/**',async route=>{const req=route.request(),name=new URL(req.url()).pathname.split('/').pop();if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
  const body=req.postDataJSON();if(!name.startsWith('mawatheeq_'))return route.fulfill({status:200,json:{synced:0,added:0,more:false,errors:[]}});
  try{await route.fulfill({json:await rpc(name,name==='mawatheeq_local_login'?[body.p_username,body.p_password]:[body.p_key||body.p_token,body.p_action,JSON.stringify(body.p_data||{})])})}catch(e){await route.fulfill({status:400,json:{message:e.message,code:e.code||'P0001'}})}});
 const q=await ctx.newPage();q.setDefaultTimeout(12000);q.on('pageerror',e=>errors.push(e.message));supportFilterSelects(q.locator('body'));await q.goto('http://127.0.0.1:4175/Mawatheeq/');
 await q.getByLabel('اسم المستخدم',{exact:true}).fill(user);await q.getByLabel('كلمة المرور',{exact:true}).fill(PASS);await q.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();
 // The loading screen has the red bar too: only a workspace's own bar means it is open.
 const cases=q.locator('.workspace-option[aria-label="فتح القضايا"]'),bar=q.locator('.dk-bar:not(.dk-booting .dk-bar)');await cases.or(bar).first().waitFor();if(await cases.count())await cases.click();await bar.waitFor();await q.evaluate(()=>{location.hash='daily'});
 // On a phone a lead's day opens on their own sittings; the team is one press away.
 if(viewport.width<900)await q.locator('.cd-views button',{hasText:'فريقي'}).click();
 await q.locator('.team-table .team-row').nth(2).waitFor();return q};
const fits=async(q,what)=>assert.deepEqual(await q.evaluate(()=>[document.documentElement.scrollWidth>innerWidth+1,innerWidth>900&&document.documentElement.scrollHeight>innerHeight+1]),[false,false],what+' fits the window');
try{
 const q=await enter('ui_lead',{width:1440,height:900},2),shot=n=>q.screenshot({path:artifacts+'/'+n+'.png'}),row=n=>q.locator('.team-row:not(.head)',{hasText:n}),toast=t=>q.locator('[data-sonner-toast]').getByText(t).first().waitFor(),tile=(n,c)=>row(n).locator('.team-tile',{hasText:c.code});
 // ── The table: each sitting once, under whoever has it, saying where it stands ──
 const first=of('محام الأول'),held=of('محام الثالث');
 assert.equal(await q.locator('.day-missions').count(),0,'No second list beside the team');await fits(q,'The table');await shot('table');
 assert.equal(await row('محام الأول').locator('.t-waiting').count(),4);assert.equal(await row('محام الثالث').locator('.t-waiting').count(),1);assert.equal(await row('محام الثالث').locator('.t-open').count(),2);
 assert.equal(await row('محام الرابع').locator('.t-late').count(),2);await row('محام السادس').getByText('لا جلسات').waitFor();assert.equal(await row('بلا مسؤول').locator('.team-tile').count(),4);
 assert.match(await tile('محام الأول',first).getAttribute('title'),/شركة تجريبية 1 ضد خصم تجريبي 1[^]*بانتظار الاعتماد/,'Pointing at a tile tells its parties');
 assert.deepEqual((await q.locator('.team-row:not(.head) :is(.team-name,.nobody)').allInnerTexts()).map(t=>t.trim()).filter((_,i,a)=>i<2||i===a.length-1),['أ/ محام الأول','أ/ محام الثالث','بلا مسؤول'],'What waits for her first; what nobody has at the foot');
 // A long line shows its first ones and the rest at a press; four tasks show three.
 assert.equal(await row('محام الخامس').locator('.team-tile').count(),14);await row('محام الخامس').locator('.team-tiles .team-more').click();assert.equal(await row('محام الخامس').locator('.team-tile').count(),18);assert.equal(await row('محام الخامس').locator('.t-done').count(),2);assert.equal(await row('محام الخامس').locator('.team-work>button').count(),4);
 await row('محام الخامس').getByRole('button',{name:'أقل'}).click();assert.equal(await row('محام الخامس').locator('.team-tile').count(),14,'Folded again');
 // The filters, and the sittings or tasks alone.
 await q.locator('.team-chips').getByRole('button',{name:/^متأخر عليه/}).click();assert.equal(await q.locator('.team-row:not(.head)').count(),1);await q.locator('.team-chips').getByRole('button',{name:/^الكل/}).click();
 await q.getByRole('combobox',{name:'تصفية المهام'}).selectOption('task');await row('محام الأول').getByText('لا جلسات').waitFor();await q.getByRole('combobox',{name:'تصفية المهام'}).selectOption('all');
 // ── A tile pressed opens its sitting under the line, ready to post ──
 const open=of('محام الرابع');await tile('محام الرابع',open).click();const box=row('محام الرابع').locator('.team-open');await box.getByLabel('قرار جلسة '+open.code).selectOption('شطب الدعوى');await shot('tile-open');await box.getByRole('button',{name:/حفظ في القضية/}).click();await toast('رُحّلت جلسة '+open.code);
 await row('محام الرابع').locator('.t-done',{hasText:open.code}).waitFor();assert.equal(await box.count(),0,'Posted: its panel closes');await tile('محام الرابع',open).click();await box.locator('.mission-result').waitFor();await box.getByRole('button',{name:'فتح القضية'}).click();await q.locator('.dk-pane').getByText('خصم تجريبي').first().waitFor();await q.locator('.dk-pane').getByRole('button',{name:'رجوع',exact:true}).click();await box.locator('.mission-result').waitFor();await q.keyboard.press('Escape');assert.equal(await box.count(),0,'Escape closes it');
 // A task closed from its line, and a new one.
 await row('محام السادس').locator('.team-work button').first().click();await row('محام السادس').getByRole('textbox',{name:/^نتيجة/}).fill('ورد التقرير');await row('محام السادس').getByRole('button',{name:'إتمام'}).click();await toast('أُغلقت المهمة');await row('محام السادس').locator('.w-done').waitFor();
 await q.getByRole('button',{name:'إضافة مهمة',exact:true}).click();await q.getByLabel('عنوان المهمة').fill('مهمة');await q.keyboard.press('Escape');await q.getByRole('button',{name:'إضافة مهمة',exact:true}).click();await q.getByLabel('عنوان المهمة').fill('مهمة من الجدول');
 const whom=q.getByRole('combobox',{name:'المسؤول عن المهمة'});await whom.selectOption(idOf('ui_two'));await shot('new-task');await q.locator('.day-add-form').getByRole('button',{name:'إضافة',exact:true}).click();await toast('أُضيفت المهمة');await row('محام الثاني').getByText('مهمة من الجدول').waitFor();
 // «تكليف»: a sitting nobody has gets a name, and moves to that person's line.
 const lone=of('');await row('بلا مسؤول').getByRole('button',{name:'تكليف'}).click();const pick=row('بلا مسؤول').getByRole('combobox',{name:/^من يحضر جلسة/}),code=(await pick.getAttribute('aria-label')).split(' ').at(-1);assert.ok(CASES.some(c=>!c.who&&c.code===code));await shot('assign');
 await pick.selectOption(idOf('ui_six'));await toast(/كُلّف أ\/ محام السادس/);await row('محام السادس').locator('.team-tile',{hasText:code}).waitFor();assert.equal(await row('بلا مسؤول').locator('.team-tile').count(),3);assert.ok(lone);
 // One entered straight into its case is settled from its own tile as well.
 await tile('محام الثالث',held).click();await row('محام الثالث').locator('.team-open').getByText('تأجيل لسماع الشهود').waitFor();await shot('tile-held');await q.locator('.team-shut').click();assert.equal(await q.locator('.team-open').count(),0);

 // ── One at a time: the report of yesterday, today's, and the sitting; confirming brings the next ──
 await q.locator('.team-waiting',{hasText:'تقريران وجلسة واحدة بانتظار اعتمادك'}).click();const one=q.locator('.one'),sheet=one.locator('.one-sheet');await sheet.getByRole('heading',{level:2}).waitFor();await one.getByText('1 من 3').waitFor();
 await q.keyboard.press('Escape');await q.locator('.team-table').waitFor();await row('محام الأول').getByRole('button',{name:'قراءة واعتماد'}).click();await sheet.getByRole('heading',{level:2,name:'محام الأول'}).waitFor();await sheet.getByText('أُجّلت لتقديم مستندات').waitFor();
 await sheet.getByText('شركة تجريبية 1 ضد خصم تجريبي 1').waitFor();assert.equal(await sheet.locator('.one-sittings li').count(),4);assert.equal(await sheet.locator('.read-mark').count(),0);await sheet.locator('.one-going',{hasText:'4 جلسات وعمل إداري'}).waitFor();await sheet.getByText('القاعة تغيّرت').waitFor();await fits(q,'One at a time');await shot('one');
 {const b=await sheet.locator('.one-foot').boundingBox();assert.ok(b.y+b.height<=900,'The buttons sit on screen')}
 // Returned with a word, not without one.
 await sheet.getByRole('button',{name:'إعادة للتعديل'}).click();assert.ok(await sheet.getByRole('button',{name:'إعادة التقرير'}).isDisabled());await sheet.getByLabel('ما المطلوب تعديله؟').fill('راجع موعد الجلسة');await q.keyboard.press('Escape');await sheet.getByRole('button',{name:'إعادة للتعديل'}).waitFor();
 const n=await log(first),go=sheet.locator('.one-foot .btn.primary');const order=[];
 for(let k=0;k<3;k++){const name=(await sheet.getByRole('heading',{level:2}).innerText()).trim();order.push(name);if(name.includes('الثاني')){await sheet.getByRole('button',{name:'إعادة للتعديل'}).click();await sheet.getByLabel('ما المطلوب تعديله؟').fill('راجع الموعد');await shot('one-return');await sheet.getByRole('button',{name:'إعادة التقرير'}).click();await toast(/أُعيد التقرير إلى/)}
  else{if(name.includes('الثالث'))await shot('one-sitting');await go.waitFor();await go.click();await toast(name.includes('الثالث')?/اعتُمدت الجلسة/:/اعتُمد تقرير/)}
  if(k<2)await sheet.getByRole('heading',{level:2,name:name.replace('أ/ ','')}).waitFor({state:'detached'})}
 assert.equal(new Set(order).size,3,'Each came once: '+order);await q.locator('.team-table').waitFor();assert.equal(await q.locator('.team-waiting').count(),0,'Nothing left to confirm');
 assert.equal(await log(first),n+2,'The sitting and the office work are in the case');assert.equal(await log(held),2);assert.equal(await log(of('محام الثاني')),1,'A returned report is in no case');
 await row('محام الأول').getByText(/اعتُمد/).waitFor();assert.equal(await row('محام الأول').locator('.t-done').count(),4,'In their cases at once');assert.equal(await row('محام الثالث').locator('.t-done').count(),1);await shot('after');
 await tile('محام الأول',first).click();await row('محام الأول').locator('.team-open .mission-result').waitFor();await q.keyboard.press('Escape');
 // A confirmed report is still read, alone and without buttons.
 await row('محام الأول').getByRole('button',{name:'التقرير',exact:true}).click();await sheet.locator('.read-mark',{hasText:'في القضية'}).first().waitFor();assert.equal(await sheet.locator('.one-foot').count(),0);assert.equal(await one.locator('.one-nav').count(),0);await one.getByRole('button',{name:'عرض الفريق كله'}).click();
 // The name opens that person's own day, and back.
 await row('محام الرابع').locator('.team-name').click();await q.getByRole('region',{name:'تقرير الزميل'}).waitFor();await q.getByRole('button',{name:'رجوع إلى الفريق'}).click();await q.locator('.team-table').waitFor();
 // Other days, and print.
 await q.getByRole('button',{name:'اليوم السابق',exact:true}).click();await row('محام الثاني').getByText('أُعيد للتعديل').waitFor();await q.evaluate(()=>{window.__printed='';window.__mawatheeqPrint=h=>{window.__printed=h}});await q.getByRole('button',{name:'العودة لليوم'}).click();await row('محام الأول').getByText(/اعتُمد/).waitFor();
 await q.getByRole('button',{name:'طباعة المرسلة'}).click();await q.waitForFunction(()=>window.__printed);assert.match(await q.evaluate(()=>window.__printed),/محام الأول/);await q.context().close();

 // ── The owner, whose reports nobody else confirms: everyone, and a phone ──
 const o=await enter('ui_owner',{width:1440,height:900});assert.ok(await o.locator('.team-row:not(.head)').count()>=8);await fits(o,'The whole office');await o.screenshot({path:artifacts+'/office.png'});await o.context().close();
 const f=await enter('ui_lead',{width:390,height:844},2);await fits(f,'A phone');await f.screenshot({path:artifacts+'/phone.png'});await f.locator('.team-row:not(.head)',{hasText:'محام الرابع'}).locator('.team-tile').first().click();await f.locator('.team-open').scrollIntoViewIfNeeded();await fits(f,'A tile open on a phone');await f.screenshot({path:artifacts+'/phone-tile.png'});
 await f.locator('.team-row:not(.head)',{hasText:'محام الأول'}).getByRole('button',{name:'التقرير',exact:true}).click();await f.locator('.one-sittings li').first().waitFor();await fits(f,'A report on a phone');await f.screenshot({path:artifacts+'/phone-one.png'});await f.context().close();
 assert.deepEqual(errors,[]);console.log('Passed team day: one table with every sitting once, posting, closing, assigning, and confirming one at a time.');
}catch(e){let n=0;for(const c of browser.contexts())for(const p of c.pages())await p.screenshot({path:artifacts+'/failure'+(n++||'')+'.png'}).catch(()=>{});console.error(errors.slice(0,5));throw e}finally{await browser.close();await db.close()}
