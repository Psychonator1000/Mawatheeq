// The cases and files pages in the look of 26 December 2026 (one red bar, the list beside what is open): that it keeps one
// shape while moving about, and that its own buttons do what they say. What both looks share is checked by the others. Run the Pages dev server on 127.0.0.1:4175 first.
// Uses an isolated in-memory database and browser; never contacts the real backend.
import {supportFilterSelects} from './filter-select-helper.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {VIEW_TEMPLATES} from '../lib/view-map.ts';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.env.PLAYWRIGHT_MODULES_PATH||process.cwd()]}));
const artifacts=(process.env.OFFICE_TEST_ARTIFACTS||'/tmp/mawatheeq-office-ui')+'/desk';fs.mkdirSync(artifacts,{recursive:true});
const db=new PGlite({extensions:{pgcrypto}});
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated,service_role;grant select,insert,update,delete on storage.objects to anon,authenticated;`);
for(const file of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values ('ui_owner',extensions.crypt($1,extensions.gen_salt('bf',4)),false)",['Synthetic-password-123']);
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values ('ui_reporter',extensions.crypt($1,extensions.gen_salt('bf',4)),false)",['Synthetic-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,case when username='ui_owner' then 'owner' else 'editor' end from mawatheeq_private.accounts;set role anon");
const rpc=async(name,args)=>(await db.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) result`,args)).rows[0].result;
const login=await rpc('mawatheeq_local_login',['ui_owner','Synthetic-password-123']);
const day=n=>{const d=new Date(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait'}).format(new Date())+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const save=c=>rpc('mawatheeq_local_request',[login.token,'save_case',JSON.stringify({case:{autoNumber:'',client:'شركة اختبار',clientGroup:'شركة اختبار',opponent:'خصم تجريبي',type:'',outcome:'',ruling:'',appealConfirmation:'',revision:0,...c}})]);
for(let i=1;i<=46;i++)await save({id:'d-'+i,code:'D-'+i,...(i===40?{code2:'1040',code2Letter:'و'}:{}),autoNumber:String(260000000+i),client:'موكل تجريبي '+i,clientGroup:'موكل تجريبي '+i,opponent:'خصم رقم '+i,type:i%2?'حكم أول درجة':'حكم استئناف',date:day(-i),outcome:i%3?'':'لصالحنا',procedures:i===1?[{id:'s1',kind:'جلسة',date:day(-9),court:'المحكمة الكلية',venue:'المحكمة',decision:'تأجيل للإعلان',text:'تأجيل للإعلان',followup:day(3)}]:[]});
const caseOf=async id=>(await rpc('mawatheeq_local_request',[login.token,'cases_page',JSON.stringify({})])).map(r=>({...r.payload,id:r.id})).find(c=>c.id===id);
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});const errors=[];
const wire=async context=>{await context.route('**/app-config.json',r=>r.fulfill({json:{supabaseUrl:'https://office-fixture.supabase.co',supabasePublishableKey:'sb_publishable_synthetic'}}));
await context.route('https://office-fixture.supabase.co/**',async route=>{const req=route.request(),url=new URL(req.url());
 if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
 const name=url.pathname.split('/').pop(),body=req.postDataJSON();if(!name.startsWith('mawatheeq_'))return route.fulfill({status:200,json:{synced:0,added:0,more:false,errors:[]}});
 const args=name==='mawatheeq_local_login'?[body.p_username,body.p_password]:[body.p_key||body.p_token,body.p_action,JSON.stringify(body.p_data||{})];
 try{await route.fulfill({json:await rpc(name,args)})}catch(e){await route.fulfill({status:400,json:{message:e.message,code:e.code||'P0001'}})}});};
await wire(context);
const makeRoots=async()=>{if(!navigator.storage||window!==top)return;const root=await navigator.storage.getDirectory(),roots={};window.__mawatheeqFileRoots=roots;for(const k of ['inbox','daily','cases','orders'])roots[k]=await root.getDirectoryHandle(k,{create:true});return roots};
const page=await context.newPage();await page.addInitScript(`(${makeRoots})()`);page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));supportFilterSelects(page.locator('body'));
const shot=n=>page.screenshot({path:artifacts+'/'+n+'.png'}),pane=page.locator('.dk-pane'),row=n=>page.getByRole('button',{name:'فتح القضية D-'+n,exact:true}),box=async l=>{const b=await l.boundingBox();return b&&[b.x,b.y,b.width].map(Math.round)};
const heading=async(name,scope=page)=>scope.getByRole('heading',{level:1,name,exact:true}).waitFor();
const fits=async what=>assert.deepEqual(await page.evaluate(()=>[document.documentElement.scrollWidth>innerWidth,document.documentElement.scrollHeight>innerHeight+1]),[false,false],what+' fits the window');
const bar=page.locator('.dk-bar'),quiet=page.locator('.dk-top'),section=name=>bar.locator('.dk-secs .dk-go',{hasText:name}),away=()=>page.mouse.move(420,880);
try{
 await page.goto('http://127.0.0.1:4175/Mawatheeq/');await page.getByLabel('اسم المستخدم',{exact:true}).fill('ui_owner');await page.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');await page.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();
 await page.getByRole('button',{name:'فتح القضايا',exact:true}).click();await section('القضايا').click();await away();await heading('القضايا');await page.locator('.dk-table tbody tr').first().waitFor();

 // ── The bar: pointing at it only makes it wider; every icon stays where it is, and what is unfolded stays unfolded ──
 const icons=()=>page.evaluate(()=>[...document.querySelectorAll('.dk-secs .dk-go>svg')].map(e=>Math.round(e.getBoundingClientRect().x)));
 const still=await icons(),table=await box(page.locator('.dk-table'));assert.equal((await bar.boundingBox()).width,84);
 await bar.hover();await page.waitForFunction(()=>document.querySelector('.dk-in').offsetWidth===248);assert.deepEqual(await icons(),still,'The icons do not move sideways when the bar widens');assert.deepEqual(await box(page.locator('.dk-table')),table,'The page beside it does not move');
 const today=bar.locator('.dk-sec',{hasText:'اليوم'}).first(),fold=today.locator('.dk-arr');if(await fold.getAttribute('aria-expanded')==='true')await fold.click();
 await fold.click();await today.getByRole('button',{name:'مهام اليوم والتقرير'}).waitFor();await shot('bar-wide');await away();await page.waitForFunction(()=>document.querySelector('.dk-in').offsetWidth===84);
 assert.equal(await today.evaluate(e=>e.classList.contains('open')),true,'An unfolded section stays unfolded after the mouse leaves');await page.reload();await heading('القضايا');assert.equal(await today.evaluate(e=>e.classList.contains('open')),true,'and on the next visit');

 // ── The table, its search, sections and filters ──
 assert.equal(await page.locator('.dk-table tbody tr').count(),20);await page.locator('.dk-lh header b',{hasText:'46'}).waitFor();await fits('The table');await shot('table');
 // By code, up then down, and by the automatic number beside it; then the newest judgment first again.
 {const first=page.locator('.dk-table tbody tr .dk-num button').first(),by=n=>page.locator('.dk-table th').getByRole('button',{name:n,exact:true});
  await by('الكود').click();await first.getByText('D-1',{exact:true}).waitFor();assert.equal(await page.locator('.dk-table th[aria-sort=ascending]').count(),1);await shot('table-by-code');
  await by('الكود').click();await first.getByText('D-9',{exact:true}).waitFor();assert.equal(await page.locator('.dk-table th[aria-sort=descending]').count(),1);
  await by('الرقم الآلي').click();await first.getByText('D-1',{exact:true}).waitFor();await by('الحكم').click();await first.getByText('D-1',{exact:true}).waitFor();}
 const search=page.getByLabel('بحث في الأحكام');await search.fill('D-17');await page.locator('.dk-lh header b',{hasText:/^1$/}).waitFor();await row(17).waitFor();await search.press('Escape');await page.locator('.dk-lh header b',{hasText:'46'}).waitFor();
 await page.locator('.dk-lh').getByRole('button',{name:'تصفية',exact:true}).click();await page.locator('.dk-find .sheet').getByLabel('كل النتائج',{exact:true}).selectOption('لصالحنا');await page.keyboard.press('Escape');await page.locator('.dk-lh header b',{hasText:'15'}).waitFor();
 await page.locator('.dk-lh').getByRole('button',{name:'تصفية',exact:true}).click();await page.locator('.dk-find .sheet').getByRole('button',{name:'مسح الكل'}).click();await page.keyboard.press('Escape');await page.locator('.dk-lh header b',{hasText:'46'}).waitFor();
 await page.getByRole('button',{name:'الصفحة 2',exact:true}).click();await row(21).waitFor();await page.getByRole('button',{name:'الصفحة 1',exact:true}).click();await row(1).waitFor();
 await page.getByLabel('تحديد القضية D-2',{exact:true}).check();await page.getByText('محدد 1').waitFor();await page.getByRole('button',{name:'إلغاء التحديد'}).click();

 // ── What these pages open over themselves wears the same dress, and the shade behind it (owner, 26 December 2026: «make sure to redesign all these to follow our new design») ──
 const over=page.locator('[data-slot=dialog-content],[data-slot=sheet-content],[data-slot=alert-dialog-content],[data-slot=popover-content]').last(),shut=async()=>{await page.keyboard.press('Escape');await over.waitFor({state:'detached'});await away()};
 const windows=[['rolls',()=>page.getByRole('button',{name:'رول الأحكام',exact:true}).click()],['statements',()=>page.getByRole('button',{name:'كشوف القضايا',exact:true}).click()],['handover',()=>quiet.locator('button[title*="تسليم العمل"],button[aria-label*="تسليم العمل"]').first().click()],['requests',()=>quiet.locator('button[title*="الطلبات"],button[aria-label*="الطلبات"]').first().click()]];
 for(const [name,open] of windows){await open();await over.waitFor();assert.equal(await over.evaluate(e=>e.classList.contains('dk-win')),true,'«'+name+'» opens in the dress of the page');await page.waitForTimeout(250);const b=await over.boundingBox();assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=1440&&b.y+b.height<=900,name+' lies within the screen '+JSON.stringify(b));await shot('window-'+name);await shut()}

 // The sessions roll: a line for each sitting unless the longer shape is asked for, and what is shown is what prints (owner, 28 December 2026: «by default, make it compact»).
 {await page.getByRole('button',{name:'رول الجلسات',exact:true}).click();const roll=page.frameLocator('.roll-preview');await roll.locator('.cr tbody tr').first().waitFor();const heads=await roll.locator('.cr thead th').allInnerTexts();assert.ok(heads.indexOf('الدور')>0&&heads.indexOf('المكتب')===heads.indexOf('الدور')+1&&!heads.includes('الغرفة'),heads.join(' | '));
  await roll.locator('.cr tbody tr',{hasText:'موكل تجريبي 1'}).getByText('المحكمة الكلية').waitFor();await page.waitForTimeout(300);await shot('roll-short');
  await over.getByRole('button',{name:/^طباعة الرول/}).waitFor();await over.getByLabel('شكل الرول',{exact:true}).selectOption('full');await roll.locator('.rc').first().waitFor();const facts=await roll.locator('.rc').first().locator('dt').allInnerTexts();assert.equal(new Set(facts).size,facts.length,'Each detail once: '+facts.join(' | '));assert.ok(facts.includes('المكتب')&&!facts.includes('الغرفة'));await shut()}

 // ── A case beside the list: the head of the page and of the case stay put whatever tab is shown ──
 const head=await box(page.locator('.dk-lh h1'));await row(1).click();await pane.waitFor();await heading('موكل تجريبي 1',pane);assert.deepEqual(await box(page.locator('.dk-lh h1')),head,'The page keeps its head where it was');
 const frame=async()=>[await box(pane.locator('h1')),await box(pane.locator('.dk-tabs')),await box(page.locator('.dk-list'))],first=await frame();
 for(const name of ['الجلسات','المستندات','الطعن والتنفيذ','الأعمال الإدارية','المالية','النقاش','السير الزمني']){await pane.getByRole('tab',{name:new RegExp('^'+name)}).click();await pane.getByRole('tabpanel').first().waitFor();assert.deepEqual(await frame(),first,'«'+name+'» keeps the shape of the case');}
 await pane.locator('.dk-tabs').getByRole('button',{name:'المزيد',exact:true}).click();await pane.getByRole('button',{name:'درجات التقاضي'}).click();assert.deepEqual(await frame(),first,'and so does what is under «المزيد»');
 await pane.locator('.dk-tabs').getByRole('button',{name:'تحضير الأوراق',exact:true}).click();await pane.getByRole('button',{name:'مذكرة',exact:true}).click();assert.deepEqual(await frame(),first,'and the papers');await fits('An open case');
 await pane.getByRole('tab',{name:/^الجلسات/}).click();await shot('sittings');assert.equal(await pane.locator('.session-form').isVisible(),false,'The sitting form waits until asked for');
 await pane.getByRole('button',{name:'تسجيل جلسة',exact:true}).first().click();await pane.locator('.session-form').waitFor();await pane.locator('.session-form').getByRole('button',{name:'إلغاء',exact:true}).click();await pane.locator('.session-form').waitFor({state:'hidden'});

 // ── Changes: saved from the foot, and never lost by moving on ──
 await pane.getByRole('tab',{name:'البيانات'}).click();const number=pane.getByLabel('رقم القضية / السنة',{exact:true});assert.equal(await page.locator('.dk-save').count(),0);
 await number.fill('11/2026');await pane.getByRole('button',{name:'حفظ التغييرات'}).click();await page.locator('.dk-save').waitFor({state:'detached'});assert.equal(Object.values(await caseOf('d-1')).includes('11/2026'),true,'The change is on the server');await pane.waitFor();
 // A long text is read whole in its field, and grows with what is typed.
 const ruling=pane.locator('.field',{hasText:'منطوق الحكم'}).locator('textarea'),low=(await ruling.boundingBox()).height;await ruling.fill(Array(6).fill('حكمت المحكمة بإلزام المدعى عليه بأن يؤدي للمدعي المبلغ المطالب به والمصروفات').join('\n'));
 assert.deepEqual(await ruling.evaluate(e=>[e.scrollHeight<=e.clientHeight+1,e.clientHeight>90]),[true,true],'The whole judgment shows in its field');await pane.getByRole('button',{name:'تراجع'}).click();assert.equal((await ruling.boundingBox()).height,low);
 await number.fill('99/2026');await page.locator('.dk-list li').nth(4).locator('button').click();const ask=page.getByRole('alertdialog');assert.equal(await ask.evaluate(e=>e.classList.contains('dk-win')),true,'The question wears the dress of the page');await ask.getByRole('button',{name:'متابعة التعديل'}).click();await heading('موكل تجريبي 1',pane);assert.equal(await number.inputValue(),'99/2026');
 await pane.getByRole('button',{name:'تراجع'}).click();assert.equal(await number.inputValue(),'11/2026');
 await number.fill('98/2026');await page.locator('.dk-list li').nth(4).locator('button').click();await ask.getByRole('button',{name:'المتابعة دون حفظ'}).click();await heading('موكل تجريبي 5',pane);assert.equal(Object.values(await caseOf('d-1')).includes('98/2026'),false);
 await page.keyboard.press('Alt+ArrowLeft');await heading('موكل تجريبي 6',pane);assert.equal(await page.locator('.dk-list li.on').count(),1);
 await pane.locator('.dk-acts').getByRole('button',{name:'التفاصيل',exact:true}).click();await pane.getByRole('complementary',{name:'تفاصيل القضية'}).waitFor();await pane.locator('.dk-acts').getByRole('button',{name:'التفاصيل',exact:true}).click();
 await pane.locator('.dk-acts').getByRole('button',{name:'المزيد',exact:true}).click();await pane.getByRole('button',{name:'توسيع القضية'}).click();await page.locator('.dk-cases.wide').waitFor();await pane.getByRole('button',{name:'إظهار القائمة'}).click();
 await page.keyboard.press('Escape');await pane.waitFor({state:'detached'});await page.locator('.dk-table').waitFor();
 await page.getByRole('button',{name:'إضافة قضية',exact:true}).click();await heading('قضية جديدة',pane);await pane.getByRole('button',{name:'حفظ القضية'}).waitFor();await shot('new-case');await page.keyboard.press('Escape');await pane.waitFor({state:'detached'});

 // ── One page turns into the next, and Back goes back inside the app (owner, 28 December 2026: «make a seamless transition
 // from this to this», «the entire app should be this way», «going back from this page should take me to that page») ──
 {const p=await context.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push('moving: '+e.message));
  // This browser has no graphics card, where the pages change at once: the movement is asked for by name.
  await p.addInitScript(()=>{window.__mawatheeqGlide=true;window.__moves=0;const start=document.startViewTransition.bind(document);document.startViewTransition=f=>{window.__moves++;const t=start(()=>{f();window.__last={way:[...t.types].join(),parts:[...document.querySelectorAll('[style*=view-transition-name]')].map(e=>e.style.viewTransitionName)}});return t}});
  const of=p.locator('.dk-pane'),table=p.locator('.dk-table:not(.kept)'),at=(name,scope=p)=>scope.getByRole('heading',{level:1,name,exact:true}).waitFor(),line=n=>p.locator('.dk-list li').nth(n).locator('button'),to=name=>p.locator('.dk-secs .dk-go',{hasText:name}).click();
  const rest=async what=>{await p.waitForFunction(()=>!document.querySelector('[style*=view-transition]'));assert.equal(await p.evaluate(()=>document.getAnimations().some(a=>a.effect?.pseudoElement?.startsWith('::view-transition'))),false,what+': nothing goes on moving')};
  const moves=async(what,run)=>{const was=await p.evaluate(()=>window.__moves);await run();assert.equal(await p.evaluate(()=>window.__moves),was+1,what+' is one movement');await rest(what)};
  await p.goto('http://127.0.0.1:4175/Mawatheeq/');await p.getByRole('button',{name:'فتح القضايا',exact:true}).click();await to('القضايا');await table.locator('tbody tr').nth(2).waitFor();await rest('The table');
  await moves('Opening a case',async()=>{await table.locator('tbody tr').nth(2).locator('td').nth(5).click();await at('موكل تجريبي 3',of)});
  await moves('Back',async()=>{await p.goBack();await of.waitFor({state:'detached'});await table.waitFor()});assert.equal(await table.locator('tbody tr').count(),20,'Back from a case is the whole table');
  await p.goForward();await at('موكل تجريبي 3',of);await line(4).click();await at('موكل تجريبي 5',of);await rest('Another case');await p.goBack();await of.waitFor({state:'detached'});await table.waitFor();await rest('One step back, however many cases were looked at');
  // What is new comes from the side that was pressed (owner: «I expected more» of pages that only faded): lower on the bar from below, higher from above; and the bar stays wide under the mouse meanwhile.
  const last=()=>p.evaluate(()=>window.__last),lines=()=>p.evaluate(()=>document.getAnimations().filter(a=>!a.effect?.pseudoElement&&a.effect?.target?.matches?.('tbody tr')).length);
  await moves('A page lower on the bar',()=>to('الموكلون'));assert.equal((await last()).way,'down');
  await p.evaluate(()=>{window.__wide=[];const start=performance.now(),look=()=>{window.__wide.push(document.querySelector('.dk-in').offsetWidth);if(performance.now()-start<600)requestAnimationFrame(look)};look()});
  await moves('A page higher on the bar',()=>to('القضايا'));assert.equal((await last()).way,'up');await table.locator('tbody tr').nth(2).waitFor();await p.waitForTimeout(650);assert.ok(Math.min(...await p.evaluate(()=>window.__wide))>=240,'The bar does not close under the mouse while the page moves');
  // Sorted, every line goes to its new place.
  await p.mouse.move(600,500);await p.waitForTimeout(300);await table.locator('th').getByRole('button',{name:/^الكود/}).click();await p.waitForFunction(()=>document.querySelectorAll('.dk-table:not(.kept) tbody tr')[1]?.textContent.includes('D-10'));assert.ok(await lines()>3,'The lines move when the list is sorted');
  const second=()=>table.locator('tbody tr').nth(1).innerText();for(let i=0;i<3&&!(await second()).includes('260000002');i++){await table.locator('th').getByRole('button',{name:/^الحكم/}).click();await p.waitForTimeout(500)}
  await moves('Opening a case again',async()=>{await table.locator('tbody tr').nth(2).locator('td').nth(5).click();await at('موكل تجريبي 3',of)});
  // Another tab: only what is under the tabs moves. A window grows out of what was pressed.
  await moves('Another tab',()=>of.getByRole('tab',{name:/^الجلسات/}).click());assert.deepEqual([(await last()).way,(await last()).parts.sort().join()],['next','dk-bar,dk-inside,dk-top']);
  await moves('The first tab',()=>of.getByRole('tab').first().click());assert.equal((await last()).way,'prev');
  await of.locator('.dk-acts').getByRole('button',{name:'المزيد',exact:true}).click();const del=of.getByRole('button',{name:/حذف القضية/}),b=await del.boundingBox();await del.click();await p.locator('.dk-win[data-grow=press]').waitFor();{const off=await p.locator('.dk-win').evaluate(e=>[innerWidth/2+parseFloat(e.style.getPropertyValue('--dx')),innerHeight/2+parseFloat(e.style.getPropertyValue('--dy'))]);assert.ok(Math.abs(off[0]-b.x-b.width/2)<60&&Math.abs(off[1]-b.y-b.height/2)<60,'The window grows out of the button pressed, not the line the case was opened from '+JSON.stringify([off,b]))}await p.keyboard.press('Escape');await p.locator('.dk-win').waitFor({state:'detached'});
  await p.keyboard.press('Escape');await of.waitFor({state:'detached'});await table.waitFor();await rest('Closed by its key');
  // Closed by its own key: the step is taken back, so the next Back is the page before the cases.
  await table.locator('tbody tr').nth(0).locator('td').nth(5).click();await at('موكل تجريبي 1',of);await p.keyboard.press('Escape');await of.waitFor({state:'detached'});await p.waitForFunction(()=>!history.state.at.case);
  // Another page while a case is open; Back is the case again, then the table.
  await line(2).or(table.locator('tbody tr').nth(2).locator('td').nth(5)).filter({visible:true}).click();await at('موكل تجريبي 3',of);await to('الموكلون');await at('الموكلون');await rest('Another page');
  await p.goBack();await at('موكل تجريبي 3',of);await rest('The case again');
  // Unsaved edits are asked about first, and the case stays open until answered.
  const n=of.getByLabel('رقم القضية / السنة',{exact:true}),was=await n.inputValue(),sure=p.getByRole('alertdialog');await n.fill('77/2026');await p.goBack();await sure.getByRole('button',{name:'متابعة التعديل'}).click();await sure.waitFor({state:'detached'});assert.equal(await n.inputValue(),'77/2026');
  await p.goBack();await sure.getByRole('button',{name:'إغلاق دون حفظ'}).click();await of.waitFor({state:'detached'});await table.waitFor();assert.notEqual(was,'77/2026');await rest('Closed without saving');
  // A press while the page still moves is not lost.
  await table.locator('tbody tr').nth(1).locator('td').nth(5).click();await at('موكل تجريبي 2',of);await rest('Open');const spot=await line(6).boundingBox(),tab=await of.getByRole('tab',{name:/^الجلسات/}).boundingBox();
  await p.mouse.click(spot.x+40,spot.y+15);await at('موكل تجريبي 7',of);await p.mouse.click(tab.x+tab.width/2,tab.y+tab.height/2);await p.waitForFunction(()=>[...document.querySelectorAll('.dk-pane [role=tab][aria-selected=true]')].some(e=>e.textContent.startsWith('الجلسات')));
  // From a workspace, Back is choosing one.
  await p.goBack();await of.waitFor({state:'detached'});for(let i=0;i<8&&!await p.locator('.dk-choose').count();i++){await p.goBack();await p.waitForTimeout(500)}await p.locator('.dk-choose').waitFor();
  await p.getByRole('button',{name:'فتح المحاسبة',exact:true}).click();const secs=p.locator('.dk-secs .dk-go');await secs.nth(1).waitFor();await p.waitForTimeout(800);const here=()=>p.evaluate(()=>history.state.at.page),first=await here();
  for(const i of [2,3]){const was=await here();await secs.nth(i).click();await p.waitForFunction(w=>history.state.at.page!==w,was)}
  // The pages of a department say which way too, and the tabs and dates of any page move with nothing written for them on that page.
  await p.goBack();await p.waitForTimeout(500);await p.goBack();await p.waitForFunction(f=>history.state.at.page===f,first);await secs.nth(2).click();await p.waitForFunction(f=>history.state.at.page!==f,first);await rest('A page of the books');await moves('Higher in the books',()=>secs.nth(1).click());assert.equal((await last()).way,'up');
  await p.mouse.move(600,600);const period=p.locator('.dk-page .department-tabs button').filter({visible:true});await moves('Another period',()=>period.last().click());assert.equal((await last()).way,'next');assert.equal(await period.last().getAttribute('aria-pressed'),'true');
  await moves('The period before',()=>p.locator('.dk-page').getByRole('button',{name:'الفترة السابقة'}).filter({visible:true}).click());assert.equal((await last()).way,'prev');assert.equal(await p.locator('.dk-ground,.dk-sliding').count(),0,'Nothing of the movement stays on the page');const left=await here();
  // Choosing another workspace, then Back: the page it was left on. After a reload what the app remembers opens, not an old entry.
  await p.locator('.dk-bar button').first().click();await p.locator('.dk-choose').waitFor();await p.goBack();await p.waitForFunction(l=>history.state.at.space==='accounting'&&history.state.at.page===l,left);
  await p.evaluate(()=>{sessionStorage.removeItem('mawatheeq.workspace.v1');localStorage.removeItem('mawatheeq.books-page.v1')});await p.reload();await p.locator('.dk-choose').waitFor();await p.waitForFunction(()=>history.state.at.space==='choose');await p.close();
  await page.bringToFront();}
 // Deleting asks in words that can be read, before and after the box is ticked.
 await row(1).click();await heading('موكل تجريبي 1',pane);await pane.locator('.dk-acts').getByRole('button',{name:'المزيد',exact:true}).click();await pane.getByRole('button',{name:/حذف القضية/}).click();await over.waitFor();
 {const seen=()=>over.locator('.danger-solid').first().evaluate(b=>{const c=getComputedStyle(b);return c.color!==c.backgroundColor&&c.backgroundColor!=='rgba(0, 0, 0, 0)'});assert.equal(await seen(),true,'The delete button is read while it waits');await shot('window-delete');}await shut();await page.keyboard.press('Escape');await pane.waitFor({state:'detached'});
 // Opened from another page, the case covers that page and goes back to it.
 await page.evaluate(()=>{location.hash='verification'});await heading('التحقق من القضايا');await page.getByRole('button',{name:'فتح التحقق'}).first().click();await page.locator('.dk-over .dk-pane').waitFor();await shot('over-another-page');await pane.getByRole('button',{name:'رجوع',exact:true}).click();await heading('التحقق من القضايا');

 // The mail is a page of its own over the whole window, the bar included.
 assert.equal(await section('البريد').count(),0,'The mail is with the icons at the top, not on the bar');await quiet.getByRole('button',{name:/^البريد/}).click();const mail=page.getByRole('region',{name:'صفحة البريد'});await mail.waitFor();await page.waitForTimeout(450);assert.equal(await page.evaluate(()=>!!document.elementFromPoint(innerWidth-20,300)?.closest('.mailroom')),true,'The bar does not lie over the mail');await shot('mail');await mail.getByRole('button',{name:'إغلاق البريد',exact:true}).click();await mail.waitFor({state:'detached'});
 // ── No theme animations here, neither shown nor offered (owner, 28 December 2026: «since the new design doesn't benifit from theme animations, remove them from the options and rendering») ──
 {const seen=()=>page.evaluate(()=>{const d=document.documentElement.dataset;return [d.backdrop,d.pattern,d.follower,d.cursor,d.motion==='full',document.querySelectorAll('.motion-layer,canvas').length]});assert.deepEqual(await seen(),['none','none','off','system',false,0]);
  await page.getByRole('button',{name:/^حساب /}).click();await page.getByRole('button',{name:'المظهر',exact:true}).click();await over.waitFor();assert.deepEqual(await over.locator('legend').allInnerTexts(),['شكل البرنامج','لون الواجهة','فاتح أو داكن','نوع الخط','حجم الخط','كثافة العرض']);await shot('look-options');await shut();
  // With the largest text a menu still opens at its button, inside the screen.
  await page.evaluate(()=>{document.documentElement.dataset.text='xlarge'});await page.getByRole('button',{name:/^حساب /}).click();await over.waitFor();await page.waitForTimeout(300);const b=await over.boundingBox();assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=1440&&b.y+b.height<=900,'The account menu in the largest text '+JSON.stringify(b));await shot('menu-largest-text');await shut();await page.evaluate(()=>{delete document.documentElement.dataset.text});}

 // ── The look before it is whole, one choice away ──
 const look=async name=>{await page.getByRole('button',{name:/^حساب /}).click();await page.getByRole('button',{name:/^المظهر/}).click();await page.getByRole('radio',{name:new RegExp('^'+name)}).first().click({force:true});await page.getByRole('radio',{name:new RegExp('^'+name),checked:true}).first().waitFor();await shot('look-choice');await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'})};
 await page.evaluate(()=>{location.hash='cases'});await heading('القضايا');await look('السابق');await page.locator('[data-sidebar=sidebar] .nav-button').first().waitFor();assert.equal(await page.locator('.dk').count(),0);await shot('look-before');
 await page.locator('button[title*="تسليم العمل"]:visible,button[aria-label*="تسليم العمل"]:visible').first().click();await over.waitFor();await page.waitForTimeout(250);assert.equal(await page.locator('.dk-win,.dk-shade,.dk-body').count(),0,'The look before keeps its own windows');await shot('look-before-window');await shut();
 // The largest text on an ordinary screen: the case's sections in one row over their page, nothing off the edge.
 {await page.locator('.nav-button',{hasText:'سجل الأحكام'}).first().click();await page.locator('.case-table tbody tr').first().waitFor();await page.evaluate(()=>{document.documentElement.dataset.text='xlarge'});await page.locator('.case-table tbody tr').first().click();const w=page.locator('.case-window');await w.getByRole('tab').first().waitFor();await page.waitForTimeout(300);
  const m=await w.evaluate(e=>{const b=e.getBoundingClientRect(),r=e.querySelector('.case-rail').getBoundingClientRect(),t=[...e.querySelectorAll('.case-rail [role=tab]')].map(x=>x.getBoundingClientRect());return {left:b.left,right:b.right,rail:r.height,wide:document.documentElement.scrollWidth-innerWidth,apart:t.every((x,i)=>!i||t[i-1].left>=x.right-1)}});
  assert.ok(m.left>=0&&m.right<=1440&&m.rail<90&&m.wide<=0&&m.apart,'The largest text in the look before '+JSON.stringify(m));await shot('look-before-largest-text');await page.evaluate(()=>{delete document.documentElement.dataset.text});await page.keyboard.press('Escape');await w.waitFor({state:'detached'});}
 await page.locator('.nav-button',{hasText:'سجل الأحكام'}).first().click();await page.locator('.case-table tbody tr').first().waitFor();await look('الجديد');await page.locator('.dk-table tbody tr').first().waitFor();assert.equal(await page.locator('[data-sidebar=sidebar]').count(),0);

 // ── A phone: the bar at the foot, the list or the case ──
 await page.setViewportSize({width:390,height:844});await page.locator('.dk-list li').first().waitFor();await fits('The list on a phone');await shot('phone-list');
 // No column heads on a phone: the order is chosen in «تصفية».
 {const top=page.locator('.dk-list li .dk-when b').first(),order=page.getByLabel('ترتيب القضايا',{exact:true});await page.getByRole('button',{name:'تصفية',exact:true}).click();await order.selectOption('code:-1');await top.getByText('D-9',{exact:true}).waitFor();await shot('phone-order');await order.selectOption('date:-1');await top.getByText('D-1',{exact:true}).waitFor();await page.keyboard.press('Escape');await order.waitFor({state:'hidden'});}await page.locator('.dk-list li').nth(1).locator('button').click();await heading('موكل تجريبي 2',pane);await fits('A case on a phone');await shot('phone-case');
 assert.equal(await page.locator('.dk-list').isVisible(),false);await pane.getByRole('button',{name:'رجوع إلى القائمة'}).click();await page.locator('.dk-list li').first().waitFor();
 await page.locator('.dk-strip').getByRole('button',{name:'القائمة'}).click();await bar.getByRole('button',{name:'سجل الجلسات'}).click();await heading('سجل الجلسات');await page.setViewportSize({width:1440,height:900});

 // ── The register's icons stand beside the code, never over the number; a dot touches nothing ──
 {await page.locator('td.case-id .portal-pair').first().waitFor({state:'attached'});
  assert.deepEqual(await page.evaluate(()=>{const over=[];for(const c of document.querySelectorAll('td.case-id')){const pair=c.querySelector('.portal-pair')?.getBoundingClientRect();if(!pair||!pair.width)continue;for(const t of c.querySelectorAll('.number-link,small')){const b=t.getBoundingClientRect();if(Math.min(b.right,pair.right)-Math.max(b.left,pair.left)>1&&Math.min(b.bottom,pair.bottom)-Math.max(b.top,pair.top)>1)over.push(t.textContent)}}return over}),[],'The icons of a line cover its number');}

 // ── «ملخص الموكلين» shows its clients (its tables were hidden with the empty count boxes until 28 December 2026) ──
 {await section('التقارير').click();await heading('ملخص الموكلين');const sum=page.locator('.client-summary');await sum.getByRole('button',{name:'كل الموكلين'}).click();
  const lines=sum.locator('article.sum-group tbody tr');await lines.first().waitFor();assert.ok(await lines.count()>5,'The clients summary lists its clients');await sum.locator('article h3',{hasText:'كل الموكلين'}).waitFor();await fits('The clients summary');await shot('client-summary');
  const mid=await sum.locator('table.sum-table').evaluate(t=>{const c=e=>{const r=e.getBoundingClientRect();return r.x+r.width/2},h=[...t.querySelectorAll('thead th.sub,thead th.total')],d=[...t.querySelectorAll('tbody tr:first-child td.num')];return h.length&&d.length?Math.abs(c(t.querySelector('thead th.total'))-c(t.querySelector('tbody td.total'))):0});assert.ok(mid<2,'A heading stands over its numbers');
  await section('الجلسات').click();await heading('سجل الجلسات');}

 // ── «الملفات» in the same shape ──
 await page.evaluate(async src=>{const make=eval(src),root=await navigator.storage.getDirectory();for await(const [n] of root.entries())await root.removeEntry(n,{recursive:true});const roots=await make();
  const put=async(dir,name)=>{const w=await (await dir.getFileHandle(name,{create:true})).createWritable();await w.write(new Blob(['%PDF-1.4 '+name],{type:'application/pdf'}));await w.close()};
  await put(roots.inbox,'scan-1.pdf');await put(roots.inbox,'scan-2.pdf');for(const c of ['D-1','D-2','D-40']){const d=await roots.cases.getDirectoryHandle(c,{create:true});await put(d,'صحيفة '+c+'.pdf');if(c!=='D-40')await put(d,'بلا كود.pdf')}
  let w=roots.inbox;for(const n of ['اسكان بالاكواد متدوال','أكواد متداول الوافي'])w=await w.getDirectoryHandle(n,{create:true});await put(w,'م نوتة حضور كود 1040.pdf');
  const o=await roots.orders.getDirectoryHandle('شركة اختبار',{create:true});await put(o,'order-1.pdf');const d=await roots.daily.getDirectoryHandle('20-12-2026',{create:true});await put(d,'DOC001.pdf')},`(${makeRoots})`);
 await page.getByRole('button',{name:/^حساب /}).click();await page.getByRole('button',{name:'تغيير مساحة العمل',exact:true}).click();await page.getByRole('button',{name:'فتح الملفات',exact:true}).click();await section('الوارد').click();await away();await heading('الوارد');
 const files=page.locator('.dk-files'),lists=await box(page.locator('.dk-lh'));
 for(const name of ['المسح اليومي','ملفات القضايا','أوامر الأداء','استكشاف','الوارد']){await section(name).click();await away();await heading(name);
  // The list is drawn anew when the day's scans have just been put in order: measured once it stands.
  for(let i=0;i<30&&JSON.stringify(await box(page.locator('.dk-lh')))!==JSON.stringify(lists);i++)await page.waitForTimeout(100);assert.deepEqual(await box(page.locator('.dk-lh')),lists,'«'+name+'» keeps the shape of the page')}
 await page.getByRole('list',{name:'ملفات الوارد'}).getByRole('button',{name:/scan-2/}).click();await page.locator('iframe.file-preview').waitFor();await page.getByLabel('اسم المستند',{exact:true}).fill('حكم أول درجة');await page.getByLabel('كود القضية',{exact:true}).selectOption('D-3');await shot('files-inbox');
 await page.getByRole('button',{name:'حفظ في ملف القضية'}).click();await page.getByText('حُفظ في ملف القضية D-3.').waitFor();await page.getByRole('list',{name:'ملفات الوارد'}).getByRole('button',{name:/scan-2/}).waitFor({state:'detached'});
 await section('ملفات القضايا').click();await away();await page.getByLabel('بحث في ملفات القضايا').fill('حكم أول');await page.getByRole('button',{name:'مجلد D-3',exact:true}).click();await page.getByRole('list',{name:'ملفات D-3'}).getByText('حكم أول درجة D-3.pdf').waitFor();
 await page.getByLabel('بحث في ملفات القضايا').fill('');await page.getByRole('button',{name:'مجلد D-1',exact:true}).click();const own=page.getByRole('list',{name:'ملفات D-1'});await own.getByText('الاسم لا ينتهي بالكود').waitFor();await page.getByRole('button',{name:'إصلاح الأسماء (1)'}).click();await own.getByText('بلا كود D-1.pdf').waitFor();
 await own.getByRole('button',{name:/^صحيفة D-1/}).click();await page.locator('iframe.file-preview').waitFor();await fits('A case folder and its paper');await shot('files-case');
 await page.locator('.dk-view').getByRole('button',{name:'إعادة تسمية'}).click();await page.getByLabel('الاسم الجديد لـ صحيفة D-1.pdf').fill('صحيفة الدعوى D-1');await page.getByRole('button',{name:'حفظ الاسم'}).click();await own.getByText('صحيفة الدعوى D-1.pdf').waitFor();await page.locator('.dk-view header',{hasText:'صحيفة الدعوى D-1.pdf'}).waitFor();
 await files.getByRole('button',{name:'الملخص',exact:true}).click();await page.getByRole('group',{name:'ملخص ملفات القضايا'}).waitFor();
 await section('المسح اليومي').click();await away();await page.getByRole('list',{name:'الأيام'}).getByRole('button',{name:/20\/12\/2026/}).click();await page.getByRole('list',{name:'ملفات 20/12/2026'}).getByRole('button',{name:/DOC001/}).click();
 await page.getByLabel('ما هو المستند',{exact:true}).fill('حافظة مستندات');await page.getByLabel('الكود',{exact:true}).fill('D-2');await page.getByText('✓ ',{exact:false}).first().waitFor();await shot('files-day');await page.getByRole('button',{name:'حفظ والتالي'}).click();await page.getByRole('list',{name:'ملفات 20/12/2026'}).getByText(/مواثيق:.*حافظة مستندات.*D-2/).waitFor();
 await section('أوامر الأداء').click();await away();await page.getByRole('button',{name:'ملفات شركة اختبار'}).click();await page.getByRole('list',{name:'ملفات شركة اختبار'}).getByRole('button',{name:/^order-1/}).click();await page.locator('iframe.file-preview').waitFor();await page.getByRole('button',{name:'الحافظة والصحيفة'}).click();await page.getByRole('region',{name:'طباعة شركة اختبار'}).getByText(/لا ملف تحصيل/).first().waitFor();await shot('files-orders');
 // Which of the two folders a paper lies in is a coloured tag, not grey words among the rest (owner, 29 December 2026: «highlight wafi and jasim»).
 {const tags=scope=>scope.locator('.file-place').evaluateAll(l=>l.map(e=>[e.textContent,getComputedStyle(e).backgroundColor])),told=t=>{const by=Object.fromEntries(t);assert.deepEqual(Object.keys(by).sort(),['الجاسم','وافي']);assert.ok(by['وافي']!==by['الجاسم']&&!Object.values(by).includes('rgba(0, 0, 0, 0)'),'Each place has its own colour '+JSON.stringify(t))};
  await section('ملفات القضايا').click();await away();await page.getByRole('button',{name:'مجلد D-40',exact:true}).click();await page.getByRole('list',{name:'ملفات D-40'}).locator('.file-place').nth(1).waitFor();told(await tags(page.locator('.dk-files')));
  await page.getByRole('button',{name:'فتح القضية',exact:true}).click();await heading('موكل تجريبي 40',pane);await pane.getByRole('tab',{name:/^المستندات/}).click();await pane.locator('.file-place').nth(1).waitFor();told(await tags(pane));await shot('places');
  // One step back from a case opened in its folder is that folder, and one more the list of folders, also after coming back to a folder left open.
  const summary=page.getByRole('group',{name:'ملخص ملفات القضايا'}),folder=page.getByRole('list',{name:'ملفات D-40'});await page.goBack();await folder.waitFor();await page.goBack();await summary.waitFor();
  await page.getByRole('button',{name:'مجلد D-40',exact:true}).click();await folder.waitFor();await section('أوامر الأداء').click();await away();await section('ملفات القضايا').click();await away();await folder.waitFor();await page.goBack();await summary.waitFor();
  // The logo leaves a case with unsaved edits only after asking.
  await page.getByRole('button',{name:'مجلد D-40',exact:true}).click();await page.getByRole('button',{name:'فتح القضية',exact:true}).click();const n=pane.getByLabel('رقم القضية / السنة',{exact:true}),sure=page.getByRole('alertdialog');await n.fill('77/2026');
  await bar.locator('button').first().click();await sure.getByRole('button',{name:'متابعة التعديل'}).click();await sure.waitFor({state:'detached'});assert.equal(await n.inputValue(),'77/2026');
  await bar.locator('button').first().click();await sure.getByRole('button',{name:'المغادرة دون حفظ'}).click();await page.getByRole('button',{name:'فتح الملفات',exact:true}).click();await section('الوارد').waitFor()}
 await section('استكشاف').click();await away();await page.getByRole('list',{name:'المجلدات'}).getByRole('button',{name:/ملفات القضايا/}).click();await page.getByRole('list',{name:'مجلدات ملفات القضايا'}).getByRole('button',{name:'D-2',exact:true}).click();await page.getByRole('list',{name:'محتوى D-2'}).getByRole('button',{name:/^صحيفة D-2/}).waitFor();
 await section('المجلدات').click();await away();await heading('المجلدات');await page.getByRole('button',{name:'السماح بالوصول من الفروع'}).waitFor();await fits('The folders\' places');
 // From another branch: what the office computer holds, how it is reached told at the list's foot; then with that computer off.
 await page.getByRole('button',{name:'السماح بالوصول من الفروع'}).click();await page.getByText(/^متصل: يمكن لزملاء الفروع/).waitFor({timeout:30000});
 const elsewhere=async()=>{const far=await context.newPage();far.setDefaultTimeout(15000);far.on('pageerror',e=>errors.push('far: '+e.message));supportFilterSelects(far.locator('body'));await far.addInitScript(`delete window.showDirectoryPicker;delete Window.prototype.showDirectoryPicker;window.__mawatheeqFilesHelper='http://127.0.0.1:9';`);
  await far.goto('http://127.0.0.1:4175/Mawatheeq/');await far.getByRole('button',{name:'فتح الملفات',exact:true}).click();return far};
 {const far=await elsewhere();await far.locator('.dk-reach',{hasText:'متصل بـ جهاز مكتب الكويت'}).waitFor();assert.equal(await far.locator('.dk-secs .dk-go',{hasText:'المجلدات'}).count(),0,'The folders are set on the office computer only');
  await far.locator('.dk-secs .dk-go',{hasText:'ملفات القضايا'}).click();await far.getByRole('button',{name:'مجلد D-1',exact:true}).click();await far.getByRole('list',{name:'ملفات D-1'}).getByRole('button',{name:/^صحيفة الدعوى D-1/}).click();await far.locator('iframe.file-preview').waitFor();
  await far.locator('button.dk-reach').click();await far.getByRole('link',{name:'تنزيل برنامج الملفات'}).waitFor();await far.screenshot({path:artifacts+'/files-elsewhere.png'});await far.close();}
 await page.getByRole('button',{name:'إيقاف الوصول'}).click();await page.getByText('أُوقف الوصول من الفروع.').first().waitFor();
 // Back from an open folder is the list of folders; then from a case's papers to the case itself.
 await section('ملفات القضايا').click();await away();await page.getByRole('button',{name:'مجلد D-1',exact:true}).click();await page.getByRole('list',{name:'ملفات D-1'}).waitFor();await page.goBack();await page.getByRole('group',{name:'ملخص ملفات القضايا'}).waitFor();
 await section('ملفات القضايا').click();await away();await page.getByRole('button',{name:'مجلد D-1',exact:true}).click();await page.getByRole('button',{name:'فتح القضية',exact:true}).click();await heading('موكل تجريبي 1',pane);

 // ── A case's papers in windows of their own over it (owner, 26 December 2026: «did you handle the popup window for files the same? remember that we need all features») ──
 {await pane.getByRole('tab',{name:/^المستندات/}).click();const paper=name=>page.getByRole('dialog',{name:'ملف عائم: '+name}),float=name=>pane.getByRole('button',{name:'فتح في نافذة عائمة: '+name}),A='صحيفة الدعوى D-1.pdf',B='بلا كود D-1.pdf',a=paper(A),b=paper(B),floats=page.locator('.dk-float .float-file'),z=l=>l.evaluate(e=>Number(e.style.zIndex)),at=l=>l.boundingBox();
  const near=(x,y,what)=>assert.ok(Math.abs(x-y)<3,what+': '+x+' for '+y);
  await float(A).click();await float(B).click();await a.locator('iframe').waitFor();await b.locator('iframe').waitFor();assert.equal(await floats.count(),2);
  const tabs=await at(pane.locator('.dk-tabs')),first=await at(a),next=await at(b);assert.ok(first.y>=tabs.y+tabs.height&&next.y>first.y,'They open under the case\'s tabs, a step apart');assert.ok(first.y+first.height<=900&&next.y+next.height<=900);
  await float(A).evaluate(e=>e.click());assert.equal(await floats.count(),2,'The same paper is not opened twice');assert.ok(await z(a)>await z(b),'only brought forward');await shot('papers-floating');
  for(const l of [a,b]){assert.equal(await l.getByRole('link',{name:'فتح في نافذة جديدة'}).count(),1);assert.equal(await l.getByRole('button',{name:/^تنزيل/}).count(),1)}
  const drag=async(from,dx,dy)=>{await page.mouse.move(...from);await page.mouse.down();await page.mouse.move(from[0]+dx,from[1]+dy,{steps:6});await page.mouse.up()};
  await drag([first.x+first.width-60,first.y+18],300,40);const moved=await at(a);near(moved.x-first.x,300,'Dragged across');near(moved.y-first.y,40,'Dragged down');
  await drag([moved.x+5,moved.y+moved.height-5],-80,-60);const sized=await at(a);near(sized.width-moved.width,80,'Wider');near(sized.height-moved.height,-60,'Shorter');near(sized.x+sized.width,moved.x+moved.width,'The other edge stays');
  await a.getByRole('button',{name:'طيّ الملف العائم'}).click();assert.ok((await at(a)).height<70);await a.getByRole('button',{name:'توسيع الملف العائم'}).click();assert.ok((await at(a)).height>150);
  // They stay over the other sections, which can be filled meanwhile.
  await pane.getByRole('tab',{name:/^الجلسات/}).click();assert.equal(await floats.count(),2,'They stay over the sittings');await a.getByRole('button',{name:'طيّ الملف العائم'}).click();await b.getByRole('button',{name:'طيّ الملف العائم'}).click();
  await pane.getByRole('button',{name:'تسجيل جلسة',exact:true}).first().click();await pane.locator('.session-form').getByLabel('تفاصيل القرار (اختياري)',{exact:true}).fill('للاطلاع');assert.equal(await floats.count(),2);await shot('papers-over-sittings');await pane.locator('.session-form').getByRole('button',{name:'إلغاء',exact:true}).click();
  await b.getByRole('button',{name:'إغلاق العرض'}).click();await b.waitFor({state:'detached'});
  // Under the largest text a window follows the pointer all the same.
  await page.evaluate(()=>{document.documentElement.dataset.text='xlarge'});await a.getByRole('button',{name:'توسيع الملف العائم'}).click();const big=await at(a);await drag([big.x+big.width-90,big.y+20],-120,30);const pulled=await at(a);near(pulled.x-big.x,-120,'Dragged under large text');near(pulled.y-big.y,30,'and down');await page.evaluate(()=>{delete document.documentElement.dataset.text});
  await a.focus();await page.keyboard.press('Escape');await a.waitFor({state:'detached'});assert.equal(await pane.isVisible(),true,'Escape closes the paper in hand, not the case');
  // On a phone, above the bar at the foot; and they go with the case.
  await page.setViewportSize({width:390,height:844});await pane.getByRole('tab',{name:/^المستندات/}).click();await float(A).click();await a.waitFor();await page.waitForTimeout(200);const small=await at(a),strip=await at(page.locator('.dk-strip'));assert.ok(small.x>=0&&small.x+small.width<=390&&small.y+small.height<=strip.y+1,'Within a phone, above its bar '+JSON.stringify([small,strip]));await shot('phone-paper');
  await page.setViewportSize({width:1440,height:900});await pane.getByRole('button',{name:'رجوع',exact:true}).click();await pane.waitFor({state:'detached'});assert.equal(await floats.count(),0,'They go with the case');}
 // ── Every other workspace in the same shape (owner, 26 December 2026: «continue the overhaul throughout the entire app») ──
 // The logo at the top of the bar goes back to choosing a workspace (owner, 28 December 2026: «this should take me back to choosing workspace»).
 {const chooser=async()=>{await bar.getByRole('button',{name:'اختيار مساحة العمل',exact:true}).click();await page.getByRole('heading',{name:'اختر مساحة عملك'}).waitFor()};
  await chooser();const names=(await page.locator('.workspace-option h2').allInnerTexts()).map(x=>x.trim()).filter(x=>!['القضايا','الملفات'].includes(x));assert.ok(names.length>=7,'Every workspace is offered: '+names.join('، '));
  const title=page.locator('.dk-work :is(h1,h2)').filter({visible:true}).first();
  // The icons stand in the same place, in the same order, in every workspace, and nothing of the page lies under them
  // (owner, 28 December 2026: «make sure all workspaces have the same icon placements we just adjusted»).
  const five=['البريد','المساعد','تحضير الملفات','تسليم العمل','الطلبات','المحادثات'];let spots='';
  const placed=async name=>{const r=await quiet.evaluate(t=>{const a=t.getBoundingClientRect(),shown=[...t.querySelectorAll('button')].filter(b=>b.checkVisibility()),hit=[];
    for(const e of document.querySelectorAll('.dk-page *')){if(!e.checkVisibility()||!e.matches('button,input,select,h1,h2,p,.field'))continue;const g=document.createRange();g.selectNodeContents(e);const b=(e.matches('h1,h2,p')?g:e).getBoundingClientRect();if(b.width&&b.right>a.left&&b.left<a.right&&b.bottom>a.top&&b.top<a.bottom)hit.push(e.tagName+' '+(e.textContent||'').trim().slice(0,30))}
    return {top:Math.round(a.top),left:Math.round(a.left),names:shown.slice(-6).map(b=>b.getAttribute('aria-label')||b.title||''),x:shown.slice(-6).map(b=>Math.round(b.getBoundingClientRect().x)),hit}});
   assert.deepEqual(r.hit,[],name+': nothing lies under the icons');assert.equal(r.names.length,6);r.names.forEach((n,i)=>assert.ok(n.includes(five[i]),name+': «'+five[i]+'» in its place, not «'+n+'»'));
   const now=JSON.stringify([r.top,r.left,r.x]);spots||=now;assert.equal(now,spots,name+' has the icons where the others have them')};
  await placed('اختيار مساحة العمل');await shot('chooser');for(const ws of ['القضايا','الملفات']){await page.getByRole('button',{name:'فتح '+ws,exact:true}).click();await bar.locator('.dk-secs .dk-go').first().waitFor();await away();await page.waitForTimeout(500);await placed(ws);await chooser()}
  // A page pressed on the bar the moment it shows, the workspace still loading, is not lost: it opens as soon as it can.
  for(const [ws,at] of [['الاستقبال','التقرير'],['الأرشيف','التسليم']]){await page.evaluate(at=>{new MutationObserver((_,seen)=>{const b=[...document.querySelectorAll('.dk-secs .dk-go')].find(e=>e.textContent.includes(at));if(b){seen.disconnect();b.click()}}).observe(document.body,{childList:true,subtree:true})},at);
   await page.getByRole('button',{name:'فتح '+ws,exact:true}).click();await page.locator('.dk-secs .dk-go[aria-current=page]',{hasText:at}).waitFor();await title.waitFor();await page.waitForTimeout(600);assert.equal(await page.locator('.dk-secs .dk-go[aria-current=page]',{hasText:at}).count(),1,ws+' › '+at+' stays open');await chooser()}
  for(const ws of names){await page.getByRole('button',{name:'فتح '+ws,exact:true}).click();await bar.locator('.dk-secs .dk-go').first().waitFor();await away();
   // Accounting's own sections take the place of the general ones once its books have loaded.
   if(ws==='المحاسبة'){await section('المبيعات').waitFor();assert.ok(await page.locator('.dk-secs .dk-sec').count()>=10,'All of accounting is in the bar')}
   const edge=await box(bar),n=await page.locator('.dk-secs .dk-sec').count();assert.ok(n>=2,ws+' has its pages in the bar');
   for(let i=0;i<n;i++){const go=page.locator('.dk-secs .dk-sec').nth(i).locator('.dk-main .dk-go'),name=ws+' › '+(await go.innerText()).trim();await go.click();await away();await title.waitFor();
    await page.locator('.dk-secs .dk-sec').nth(i).locator('.dk-main .dk-go[aria-current=page]').waitFor({timeout:5000}).catch(()=>assert.fail(name+' is marked in the bar'));assert.deepEqual(await box(bar),edge,name+' leaves the bar where it was');await fits(name);await placed(name)}
   await shot('work-'+names.indexOf(ws));
   await page.setViewportSize({width:390,height:844});await page.locator('.dk-strip').waitFor();await page.waitForTimeout(250);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,ws+' fits a phone');
   assert.equal(await page.locator('.dk-strip .on').count(),1,ws+': one button is lit at the foot of a phone');await page.setViewportSize({width:1440,height:900});await bar.waitFor();await chooser()}
  // A department's window and a date's small calendar wear the dress too.
  await page.getByRole('button',{name:'فتح التحصيل',exact:true}).click();await section('الملفات').click();await away();await page.getByRole('button',{name:'ملف تحصيل جديد',exact:true}).click();await over.waitFor();assert.equal(await over.evaluate(e=>e.classList.contains('dk-win')),true,'A collection file opens in the dress');
  await over.locator('.date-picker-button').first().click();await page.locator('.date-popover.dk-win').waitFor();await page.keyboard.press('Escape');await page.locator('.date-popover').waitFor({state:'detached'});await shot('work-window');
  await over.getByRole('button',{name:'إغلاق الملف',exact:true}).click();await over.waitFor({state:'detached'}).catch(async()=>{await page.getByRole('alertdialog').getByRole('button').last().click()});
  // Its own look before is whole as well, and the choice is one for the whole app.
  await look('السابق');await page.locator('.dk-bar').waitFor({state:'detached'});await page.getByRole('heading',{level:2,name:'التحصيل',exact:true}).waitFor();await look('الجديد');await bar.waitFor()}

 // ── Read only: everything is there to read, nothing to change ──
 const readerId=(await rpc('mawatheeq_office_request',[login.token,'context','{}'])).members.find(m=>m.username==='ui_reporter').id;
 await rpc('mawatheeq_office_request',[login.token,'set_member_access',JSON.stringify({id:readerId,revision:0,permissions:{sections:['cases','files'],caseScope:'all',caseIds:[],canEdit:false,canExport:false}})]);
 {const own=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});await wire(own);const r=await own.newPage();r.setDefaultTimeout(15000);r.on('pageerror',e=>errors.push('reader: '+e.message));
  await r.goto('http://127.0.0.1:4175/Mawatheeq/');await r.getByLabel('اسم المستخدم',{exact:true}).fill('ui_reporter');await r.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');await r.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();
  await r.getByRole('button',{name:'فتح القضايا',exact:true}).click();await r.locator('.dk-table tbody tr').first().waitFor();assert.equal(await r.getByRole('button',{name:'إضافة قضية',exact:true}).count(),0);
  await r.getByRole('button',{name:'فتح القضية D-1',exact:true}).click();await r.locator('.dk-pane').getByRole('tab',{name:/^الجلسات/}).click();await r.locator('.dk-pane').getByText('تأجيل للإعلان').first().waitFor();assert.equal(await r.getByRole('button',{name:'تسجيل جلسة',exact:true}).count(),0);await r.screenshot({path:artifacts+'/reader-case.png'});
  await r.getByRole('button',{name:/^حساب /}).click();await r.getByRole('button',{name:'تغيير مساحة العمل',exact:true}).click();await r.getByRole('button',{name:'فتح الملفات',exact:true}).click();await r.getByText('حسابك للقراءة فقط في هذه المساحة.').waitFor();await r.screenshot({path:artifacts+'/reader-files.png'});await own.close();}
 // ── «مراجعة واعتماد»: the advisor's one click, its mark in the list and the filter, and what it says once the case changes ──
 await rpc('mawatheeq_office_request',[login.token,'set_member_access',JSON.stringify({id:readerId,revision:1,permissions:{sections:['cases','verification'],caseScope:'all',caseIds:[],canEdit:true,canExport:false,accountKind:'counsel'}})]);
 {const own=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});await wire(own);const a=await own.newPage();a.setDefaultTimeout(15000);a.on('pageerror',e=>errors.push('advisor: '+e.message));supportFilterSelects(a.locator('body'));
  await a.goto('http://127.0.0.1:4175/Mawatheeq/');await a.getByLabel('اسم المستخدم',{exact:true}).fill('ui_reporter');await a.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');await a.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();
  const at=a.locator('.dk-pane'),press=at.getByRole('button',{name:'مراجعة واعتماد',exact:true}),open=n=>a.getByRole('button',{name:'فتح القضية D-'+n,exact:true}).filter({visible:true}).click(),marks=a.getByRole('img',{name:/^مراجعة الملف: ui_reporter/}).filter({visible:true});
  await open(2);await press.waitFor();assert.equal(await marks.count(),0);assert.equal(await at.locator('.dk-who h1').evaluate(e=>e.scrollWidth<=e.clientWidth),true,'The name keeps its room beside the button');
  await at.getByLabel('رقم القضية / السنة',{exact:true}).fill('12/2026');assert.equal(await press.isDisabled(),true,'Only the saved case is approved');await at.getByRole('button',{name:'تراجع',exact:true}).click();
  await press.click();await at.getByText('تمت المراجعة').waitFor();assert.equal(await press.count(),0);await marks.first().waitFor();await a.screenshot({path:artifacts+'/advisor-reviewed.png'});
  await at.getByRole('button',{name:'إلغاء المراجعة',exact:true}).click();await press.waitFor();assert.equal(await marks.count(),0,'Taken back');await press.click();await at.getByText('تمت المراجعة').waitFor();await a.keyboard.press('Escape');await at.waitFor({state:'detached'});
  await a.getByRole('button',{name:'تصفية',exact:true}).click();await a.getByLabel('مراجعة المستشار',{exact:true}).selectOption('done');await a.waitForFunction(()=>document.querySelectorAll('.dk-table tbody tr').length===1);
  await a.getByLabel('مراجعة المستشار',{exact:true}).selectOption('none');await a.locator('.dk-lh header b',{hasText:/^4\d$/}).waitFor();
  // Another person changes the case: the button is back and says so.
  await save({...await caseOf('d-2'),subject:'تعديل من موظف آخر'});await a.reload();await open(2);await at.getByText(/تغيّرت بعد مراجعة/).waitFor();await press.waitFor();await a.screenshot({path:artifacts+'/advisor-changed.png'});
  await a.setViewportSize({width:390,height:844});await a.waitForTimeout(300);{const b=await press.boundingBox();assert.ok(b.width>300&&b.x>=0&&b.x+b.width<=390,'On a phone the button has its own line '+JSON.stringify(b))}await a.screenshot({path:artifacts+'/advisor-phone.png'});
  // The look before has it too, at the foot of the case.
  await a.setViewportSize({width:1440,height:900});await a.addInitScript(()=>{window.__mawatheeqLook='classic'});await a.reload();await open(3);const old=a.getByRole('dialog');await old.getByRole('button',{name:'مراجعة واعتماد',exact:true}).click();await old.getByText('تمت المراجعة').waitFor();await a.screenshot({path:artifacts+'/advisor-classic.png'});await own.close();}
 // ── A client's account: its own cases to read, and none of the office's buttons, not even for a moment on its first sign-in ──
 {await db.exec('reset role');const clientId=(await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values ('ui_client',extensions.crypt($1,extensions.gen_salt('bf',4)),false) returning id",['Synthetic-password-123'])).rows[0].id;await db.query("insert into public.mawatheeq_members(user_id,role) values($1,'editor') on conflict do nothing",[clientId]);await db.exec('set role anon');
  const entity=(await caseOf('d-1')).clientEntityId;assert.ok(entity,'the case has its client file');
  await rpc('mawatheeq_office_request',[login.token,'set_member_access',JSON.stringify({id:clientId,revision:0,permissions:{sections:['overview','cases'],caseScope:'selected',caseIds:[],canEdit:false,canExport:false,accountKind:'client',clientEntityIds:[entity],view:VIEW_TEMPLATES.find(v=>v.id==='client').view}})]);
  const own=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});await wire(own);const asked=[];
  await own.route('https://office-fixture.supabase.co/**',async route=>{const name=new URL(route.request().url()).pathname.split('/').pop(),body=route.request().postData()||'';if(/paper|chat|mail|assistant|department/.test(name))asked.push(name);if(body.includes('"access"'))await new Promise(done=>setTimeout(done,900));await route.fallback()});
  await own.addInitScript(()=>{window.__office=[];new MutationObserver(()=>{for(const b of document.querySelectorAll('.chat-trigger,.prep-trigger,.handover-trigger,.paper-trigger,.assistant-btn,.mail-trigger'))if(!window.__office.includes(b.title||b.className))window.__office.push(b.title||b.className)}).observe(document,{childList:true,subtree:true})});
  const c=await own.newPage();c.setDefaultTimeout(15000);c.on('pageerror',e=>errors.push('client: '+e.message));
  await c.goto('http://127.0.0.1:4175/Mawatheeq/');await c.getByLabel('اسم المستخدم',{exact:true}).fill('ui_client');await c.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');await c.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();
  const cases=c.getByRole('button',{name:'فتح القضايا',exact:true}),row=c.getByRole('button',{name:'فتح القضية D-1',exact:true});await cases.or(row).first().waitFor();if(await cases.count())await cases.click();
  await row.click();await c.locator('.dk-pane').getByRole('tab',{name:/^الجلسات/}).waitFor();await c.waitForTimeout(1500);await c.screenshot({path:artifacts+'/client-case.png'});
  assert.deepEqual(await c.evaluate(()=>window.__office),[],'No button of the office for a client');assert.equal(await c.locator('.dk-pane').getByRole('tab',{name:/تحضير|المستندات|النقاش/}).count(),0);assert.deepEqual(asked,[],'Nothing of the office is asked for either');await own.close();}
 // ── A long list keeps its pages in every workspace, the «…» between them included, and nothing on a page is out of sight ──
 await db.exec(`reset role;insert into public.mawatheeq_cases(id,payload,revision,archived) select 'long-'||i,jsonb_build_object('code','L-'||i,'autoNumber',(270000000+i)::text,'client','موكل قائمة طويلة '||i,'opponent','خصم '||i,'type','حكم أول درجة','date','2026-01-01','procedures','[]'::jsonb,'revision',0),1,false from generate_series(1,460) i;set role anon`);
 await page.reload();await page.getByRole('button',{name:/^حساب /}).click();await page.getByRole('button',{name:'تغيير مساحة العمل',exact:true}).click();await page.getByRole('button',{name:'فتح القضايا',exact:true}).click();
 // The office sees who reviewed a file, and has no such button itself.
 await page.evaluate(()=>{location.hash='cases'});await page.getByRole('img',{name:/^مراجعة الملف: ui_reporter/}).filter({visible:true}).first().waitFor();await row(3).click();await pane.waitFor();await pane.getByRole('img',{name:/^مراجعة الملف: ui_reporter/}).waitFor();assert.equal(await pane.getByRole('button',{name:'مراجعة واعتماد',exact:true}).count(),0);await page.keyboard.press('Escape');await pane.waitFor({state:'detached'});
 // ── The change log: only the sitting that changed, in Arabic; a save that only added empty fields says so ──
 {const sitting={id:'log-1',kind:'جلسة',date:'2025-11-19',text:'أول جلسة',decision:'للاطلاع',followup:'2025-12-24'},stage={id:'log-s',level:'ابتدائي',date:'2026-07-15',type:'حكم أول درجة',procedures:[sitting,{id:'log-2',kind:'جلسة',date:'2025-12-24',decision:'للحكم'}]};
  const put=async stages=>save({...await caseOf('d-3'),stages});await put([stage]);await put([{...stage,closedAt:null,closedBy:null}]);await put([{...stage,closedAt:null,closedBy:null,procedures:[{...sitting,followup:'2025-12-31'},stage.procedures[1]]}]);
  await page.reload();await row(3).click();await pane.waitFor();await pane.locator('.dk-tabs').getByRole('button',{name:'المزيد',exact:true}).click();await pane.getByRole('button',{name:'التحقق والمصادر'}).click();const log=page.locator('.office-history',{has:page.getByRole('heading',{name:'سجل التغييرات',exact:true})});
  await log.getByText('حفظ دون تغيير').waitFor();const line=log.locator('details',{hasText:'ابتدائي · جلسة 19/11/2025 · الموعد التالي'});await line.locator('summary').click();
  assert.deepEqual(await line.locator('tbody tr').evaluateAll(l=>l.map(r=>[...r.children].map(c=>c.textContent))),[['ابتدائي · جلسة 19/11/2025 · الموعد التالي','24/12/2025','31/12/2025']]);
  assert.equal(await log.getByText(/stages|followup|closedAt/).count(),0,'No field is left in English');await line.scrollIntoViewIfNeeded();await shot('change-log');await page.keyboard.press('Escape');await pane.waitFor({state:'detached'});}
 // ── A judgment that stands only in the log: its deadline is counted and said, and one press enters it (owner, 27 December 2026: «make sure the app never make the same mistake again») ──
 {const J=(id,at,text)=>({id,kind:'حكم / إجراء',date:day(at),text,source:'رول الأحكام'}),note=pane.locator('.logged-judgment'),find=async n=>{await page.getByLabel('بحث في الأحكام').fill('D-'+n);await row(n).waitFor()},picker=name=>pane.locator('label.field').filter({hasText:new RegExp('^'+name)}).getByRole('combobox');
  await save({...await caseOf('d-5'),date:'',procedures:[J('j-5',-27,'حكم ابتدائي: رفض الدعوى')]});await save({...await caseOf('d-7'),date:day(-200),appealRecorded:'تم الاستئناف',procedures:[J('j-7',-40,'حكم استئناف: رفض وتأييد')]});await save({...await caseOf('d-9'),appealRecorded:'تم الطعن'});
  await page.reload();const only=page.locator('.dk-counts').getByRole('button',{name:/لم يُثبت/});await only.click();await page.locator('.dk-lh header b',{hasText:/^2$/}).waitFor();
  const line=page.locator('.dk-table tbody tr',{has:row(5)});await line.getByText('باقي 3 أيام').waitFor();await line.getByText(/لم يُثبت في القضية/).waitFor();await page.locator('.dk-table tbody tr',{has:row(7)}).getByText('باقي 20 يوماً').waitFor();await shot('logged-list');
  await row(5).click();await pane.waitFor();await note.getByText('باقي 3 أيام',{exact:false}).waitFor();await shot('logged-case');await note.getByRole('button',{name:'إثبات الحكم'}).click();await note.waitFor({state:'detached'});
  assert.equal(await pane.getByLabel('منطوق الحكم').inputValue(),'رفض الدعوى');await picker('نتيجة الحكم').selectOption('غير صالحنا');await shot('logged-entered');await pane.getByRole('button',{name:'حفظ التغييرات'}).click();await page.getByText('تم حفظ السجل').waitFor();
  {const c=await caseOf('d-5');assert.deepEqual([c.date,c.ruling,c.outcome],[day(-27),'رفض الدعوى','غير صالحنا'])}await page.keyboard.press('Escape');await pane.waitFor({state:'detached'});
  // An appeal court's judgment on a case still at the first degree: moved there first, and its judgment goes with it.
  await row(7).click();await pane.waitFor();await note.getByText('حكم استئناف',{exact:false}).waitFor();await shot('logged-above');await note.getByRole('button',{name:'نقل إلى الاستئناف'}).click();await page.getByLabel('من طعن في الحكم؟').selectOption('الخصم');await page.locator('.move-stage-dialog').getByRole('button',{name:'نقل إلى الاستئناف'}).click();
  await note.getByRole('button',{name:'إثبات الحكم'}).waitFor();{const c=await caseOf('d-7');assert.deepEqual([c.type,c.date,c.appealRecorded,c.procedures.map(p=>p.id),c.stages[0].procedures.length],['حكم استئناف','','',['j-7'],0],'The appeal judgment goes with the case to its degree')}
  await pane.getByText('(لم يُثبت)',{exact:false}).waitFor();await shot('logged-moved');await page.keyboard.press('Escape');await pane.waitFor({state:'detached'});
  // Another judgment entered over the old one does not keep its «تم الطعن»; the old one put back has it again.
  await only.click();await find(9);await row(9).click();await pane.waitFor();
  const aside=pane.getByText('أُفرغت بيانات الطعن الخاصة بالحكم السابق',{exact:false});await picker('نوع الحكم').selectOption('حكم استئناف');await aside.waitFor();await shot('marks-aside');await picker('نوع الحكم').selectOption('حكم أول درجة');await aside.waitFor({state:'detached'});assert.equal(await pane.locator('.dk-save').count(),0,'Back as it was: nothing to save');
  await page.keyboard.press('Escape');await pane.waitFor({state:'detached'});await page.getByLabel('بحث في الأحكام').fill('');}
 await page.evaluate(()=>{location.hash='verification'});await heading('التحقق من القضايا');const pager=page.locator('.dk-work .pagination').filter({visible:true});await pager.locator('.page-gap').waitFor();
 await pager.getByRole('button',{name:'الصفحة 3',exact:true}).click();await pager.locator('.page-number[aria-current=page]',{hasText:'3'}).waitFor();await pager.getByLabel('رقم الصفحة').fill('5');await pager.getByRole('button',{name:'انتقل',exact:true}).click();
 await pager.locator('.page-number[aria-current=page]',{hasText:'5'}).waitFor();
 const foot=async what=>{await pager.locator('.page-gap').waitFor();const b=await pager.boundingBox();assert.ok(b.y+b.height<=901,what+': the pages stand at the foot of the window, '+JSON.stringify(b))};await foot('The verification list');
 {const sec=bar.locator('.dk-sec',{hasText:'القضايا بدون عقود'}),fold=sec.locator('.dk-arr');await bar.hover();if(await fold.getAttribute('aria-expanded')==='false')await fold.click();await sec.getByRole('button',{name:'القضايا بدون عقود'}).click();await away();await heading('القضايا بدون عقود');await foot('The cases without contracts')}await shot('long-list');
 // ── In the windows too: whatever can be pressed or filled can be seen, on every tab, and a list opens under its box ──
 {await db.exec(`reset role;insert into mawatheeq_private.department_records(id,workspace,kind,payload,created_by,updated_by) select '11111111-1111-4111-8111-111111111111','collections','file',jsonb_build_object('company','شركة اختبار','defendant','خصم للتحصيل','amount','100','phone','99990000','fileStatus','تحصيل ودي','arrivalDate','2026-01-01','evidence','[]'::jsonb),id,id from mawatheeq_private.accounts where username='ui_owner';set role anon`);
  // A window grows as it opens: its small buttons are measured once it has settled, and must be there within two seconds.
  const unseen=()=>over.evaluate(w=>[...w.querySelectorAll('button,a[href],input:not([type=hidden],[type=file]),select,textarea')].filter(e=>!e.closest('[hidden],[role=tabpanel][data-state=inactive],details:not([open])')&&!(e.checkVisibility()&&e.getBoundingClientRect().width>8)).map(e=>e.getAttribute('aria-label')||e.placeholder||e.textContent.trim()));
  const seen=async what=>{let left=await unseen();for(let i=0;i<20&&left.length;i++){await page.waitForTimeout(100);left=await unseen()}assert.deepEqual(left,[],what+': nothing out of sight')};
  const into=async ws=>{await page.getByRole('button',{name:/^حساب /}).click();await page.getByRole('button',{name:'تغيير مساحة العمل',exact:true}).click();await page.getByRole('button',{name:'فتح '+ws,exact:true}).click();await bar.locator('.dk-secs .dk-go').first().waitFor();await away()};
  await into('التحصيل');await section('الملفات').click();await away();await page.locator('.row-open').filter({visible:true}).first().click();await over.waitFor();
  const tabs=over.getByRole('tab');for(let i=0;i<await tabs.count();i++){await tabs.nth(i).click();await page.waitForTimeout(250);await seen('A collection file, tab '+(i+1));if(await over.locator('.phone-row').count()){const w=(await over.locator('.phone-row input').last().boundingBox()).width;assert.ok(w>=80,'The number called can be read, '+w);await shot('work-statements')}}
  await shut();await over.waitFor({state:'detached'});
  await into('السكرتارية');await page.getByRole('button',{name:'إضافة مهمة',exact:true}).filter({visible:true}).first().click();await over.waitFor();await seen('A new task');
  {const steps=await over.locator('.work-extra').first().boundingBox(),add=await over.locator('.work-check-add .btn').boundingBox(),form=await over.locator('.form-grid').first().boundingBox();assert.ok(steps.width>form.width-4&&add.x>=steps.x,'The steps of a task have the whole line '+JSON.stringify([steps,add,form]))}
  await shut();await over.waitFor({state:'detached'});
  // The office's tree: the board's dots, the sections in their own colour, and what a person does whole beside the device he is on (owner, 28 December 2026).
  {await db.exec('reset role');const who=(await db.query("select id from mawatheeq_private.accounts where username='ui_reporter'")).rows[0].id;
   await db.query("update mawatheeq_private.accounts set display_name='د. مستشار تجريبي باسم طويل جداً' where id=$1",[who]);await db.query("insert into mawatheeq_private.team_areas(name,role) values('قسم تجريبي','lawyer')");await db.exec('set role anon');
   const from='https://office-fixture.supabase.co/**',device=route=>route.request().postDataJSON()?.p_action==='presence'?route.fulfill({json:{[who]:{mobile:false,label:'Windows · Chrome',main:true,office:'مكتب الكويت',lastSeen:new Date().toISOString()}}}):route.fallback();
   await page.route(from,device);await into('فريق المكتب');await section('الهيكل').click();await away();await page.locator('.org-tray .org-where').waitFor();await page.locator('.org-canvas .org-area').first().waitFor();
   const r=await page.evaluate(()=>{const q=s=>document.querySelector(s),box=q('.org-tray .org-box:has(.org-where)'),b=box.getBoundingClientRect();return {dots:getComputedStyle(q('.org-canvas')).backgroundImage,area:getComputedStyle(q('.org-canvas .org-area')).backgroundColor,page:getComputedStyle(q('.org-tray .org-box')).getPropertyValue('--dk-page').trim(),out:[...box.children].filter(c=>{const x=c.getBoundingClientRect();return x.left<b.left-1||x.right>b.right+1||c.scrollWidth>c.clientWidth+1&&getComputedStyle(c).display!=='inline'}).map(c=>c.textContent)}});
   assert.ok(r.dots.includes('radial-gradient'),'The board has its dots');assert.ok(!/^rgb\(255, 255, 255\)$|rgba\(0, 0, 0, 0\)/.test(r.area),'A section has its colour: '+r.area);assert.deepEqual(r.out,[],'Nothing of a person is cut in the list');await shot('team-tree');await page.unroute(from,device)}
  await page.emulateMedia({reducedMotion:'no-preference'});await into('المحاسبة');await section('الدفاتر').click();await section('الدفعات').click();await away();await page.getByRole('button',{name:'عقد موكل',exact:true}).filter({visible:true}).first().click();await over.waitFor();await page.waitForTimeout(1200);
  {const list=await over.getByRole('listbox').boundingBox(),kind=await over.getByLabel('نوع العقد',{exact:true}).boundingBox();assert.ok(Math.abs(list.x+list.width-kind.x-kind.width)<4&&Math.abs(list.y-kind.y-kind.height)<16,'The list of the first box opens under it, though the window was still growing '+JSON.stringify([list,kind]))}
  await seen('A new contract');await shot('work-contract');await page.emulateMedia({reducedMotion:'reduce'})}
 assert.deepEqual(errors,[]);console.log('The new look of the whole app verified.');
}catch(e){let n=0;for(const c of browser.contexts())for(const p of c.pages())await p.screenshot({path:artifacts+'/failure'+(n++||'')+'.png'}).catch(()=>{});console.error(errors.slice(0,5));throw e}finally{await browser.close();await db.close()}
