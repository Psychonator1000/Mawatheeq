// UI sweep: opens every workspace and every page tab (synthetic data only) at desktop and phone width, and reports
// sideways overflow, elements sticking out of the screen, controls without a name or label, clipped button text,
// duplicate ids and runtime errors. Screenshots go to OFFICE_TEST_ARTIFACTS/audit. Run the Pages dev server on 127.0.0.1:4175.
import {supportFilterSelects} from './filter-select-helper.mjs';
import {classicLook} from './classic-look.mjs';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.env.PLAYWRIGHT_MODULES_PATH||process.cwd()]}));
const out=(process.env.OFFICE_TEST_ARTIFACTS||'/tmp/mawatheeq-office-ui')+'/audit';fs.mkdirSync(out,{recursive:true});
const db=new PGlite({extensions:{pgcrypto}});
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
grant usage on schema storage to anon,authenticated,service_role;grant select,insert,update,delete on storage.objects to anon,authenticated;`);
for(const file of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password,display_name) values ('ui_owner',extensions.crypt($1,extensions.gen_salt('bf',4)),false,'المسؤول')",['Synthetic-password-123']);
// A few hours of work for «وقت العمل».
await db.exec("insert into mawatheeq_private.work_spells(user_id,day,started_at,ended_at,seconds) select a.id,d.day,(d.day+time '08:20') at time zone 'Asia/Kuwait',(d.day+time '11:05') at time zone 'Asia/Kuwait',9300 from mawatheeq_private.accounts a,(select (clock_timestamp() at time zone 'Asia/Kuwait')::date-n as day from generate_series(0,9) n) d");
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts;set role anon");
const rpc=async(name,args)=>(await db.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) result`,args)).rows[0].result;
const login=await rpc('mawatheeq_local_login',['ui_owner','Synthetic-password-123']);
for(let i=0;i<30;i++)await rpc('mawatheeq_local_request',[login.token,'save_case',JSON.stringify({case:{id:'ui-case-'+i,code:'TEST-'+i,autoNumber:String(1000+i),client:'شركة اختبار الواجهة ذات الاسم الطويل جداً للتجربة',clientGroup:'شركة اختبار الواجهة',opponent:'خصم تجريبي رقم '+i,date:'2026-09-01',type:'حكم أول درجة',outcome:i%2?'لصالحنا':'ضدنا',ruling:'حكم تجريبي لا يمثل بيانات حقيقية',notificationDate:'2026-09-10',appealConfirmation:'لا يوجد',court:'محكمة تجريبية',procedures:[],revision:0}})]);
for(let i=0;i<8;i++)await rpc('mawatheeq_office_request',[login.token,'save_work',JSON.stringify({item:{id:crypto.randomUUID(),revision:0,caseId:i%2?'ui-case-'+i:'',title:'عمل تجريبي بعنوان طويل نسبياً رقم '+i,kind:i%3?'task':'hearing',dueDate:new Date(Date.now()+(i-3)*86400000).toISOString().slice(0,10),dueTime:'09:'+String(10+i),assigneeId:login.user.id,priority:i%4?'normal':'urgent',status:'open',location:'محكمة تجريبية',notes:'',completionNote:''}})]).catch(()=>{});
// A day of sittings for «توزيع الرول»: courts, floors and offices, and one before the experts.
{const on=new Date(Date.now()+5*864e5).toISOString().slice(0,10);for(const [i,location,title,dueTime] of [[1,'الأحمدى · ت جزئى / 7 · قاعة 8 · الدور 1','جلسة · أول درجة',''],[3,'الأحمدى · ت م جزئى / 12 · قاعة 12 · الدور 2','جلسة · أول درجة',''],[5,'الرقعى · ت كلى / 26 · قاعة 51 · الدور 12','جلسة · أول درجة',''],[7,'إدارة الخبراء · خبراء الرقعى · قاعة 510 · الدور 3','جلسة خبراء · أول درجة','09:30']])
 await rpc('mawatheeq_office_request',[login.token,'save_work',JSON.stringify({item:{id:crypto.randomUUID(),revision:0,caseId:'ui-case-'+i,title,kind:'hearing',dueDate:on,dueTime,assigneeId:'',priority:'normal',status:'open',location,notes:'الغرض: للاطلاع',completionNote:''}})]);}

const browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
const classic=process.env.AUDIT_LOOK==='classic';if(classic)classicLook(browser);
const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});
await context.route('**/app-config.json',route=>route.fulfill({json:{supabaseUrl:'https://office-fixture.supabase.co',supabasePublishableKey:'sb_publishable_synthetic'}}));
await context.route('https://office-fixture.supabase.co/**',async route=>{
 const req=route.request(),url=new URL(req.url());
 if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
 const name=url.pathname.split('/').pop(),body=req.postDataJSON();
 if(!name.startsWith('mawatheeq_'))return route.fulfill({status:200,json:{synced:0,added:0,more:false,errors:[]}});
 const args=name==='mawatheeq_local_login'?[body.p_username,body.p_password]:[body.p_token,body.p_action,JSON.stringify(body.p_data||{})];
 try{await route.fulfill({json:await rpc(name,args)})}catch(e){await route.fulfill({status:400,json:{message:e.message,code:e.code||'P0001'}})}
});
const page=await context.newPage();supportFilterSelects(page.locator('body'));
const runtime=[];page.on('pageerror',e=>runtime.push({where:current,msg:e.message}));page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource|ERR_|404/.test(m.text()))runtime.push({where:current,msg:m.text().slice(0,300)})});
let current='login';const report=[];const settle=()=>page.waitForTimeout(700);

async function audit(name){
 current=name;
 for(const [w,h] of [[1440,900],[390,844]]){
  await page.setViewportSize({width:w,height:h});await page.waitForTimeout(350);
  const r=await page.evaluate(()=>{
   const vis=e=>{const s=getComputedStyle(e),b=e.getBoundingClientRect();return s.display!=='none'&&s.visibility!=='hidden'&&b.width>0&&b.height>0&&e.checkVisibility()};
   const path=e=>{const p=[];for(let x=e;x&&x!==document.body&&p.length<4;x=x.parentElement)p.unshift(x.tagName.toLowerCase()+(x.classList.length?'.'+[...x.classList].slice(0,2).join('.'):''));return p.join('>')};
   const clipped=e=>{for(let x=e.parentElement;x&&x!==document.body;x=x.parentElement){const o=getComputedStyle(x).overflowX;if(o!=='visible')return true}return false};
   const name=e=>(e.getAttribute('aria-label')||e.getAttribute('title')||e.innerText||e.getAttribute('aria-labelledby')&&document.getElementById(e.getAttribute('aria-labelledby'))?.innerText||e.querySelector('img[alt]')?.alt||e.closest('label')?.innerText||'').trim();
   const all=[...document.querySelectorAll('body *')].filter(vis);
   const sticking=all.filter(e=>{const b=e.getBoundingClientRect();return (b.right>innerWidth+2||b.left<-2)&&!clipped(e)&&!e.closest('[data-sonner-toaster],[role=dialog] [data-radix-scroll-area-viewport]')}).slice(0,6).map(e=>path(e)+' «'+(e.innerText||'').slice(0,30).replace(/\s+/g,' ')+'» '+Math.round(e.getBoundingClientRect().left)+'→'+Math.round(e.getBoundingClientRect().right));
   const unnamed=all.filter(e=>e.matches('button,[role=button],a[href]')&&!e.closest('details:not([open])>:not(summary)')&&!name(e)).slice(0,6).map(path);
   const unlabeled=all.filter(e=>e.matches('input:not([type=hidden]):not([type=file]),select,textarea')&&!(e.getAttribute('aria-label')||e.getAttribute('aria-labelledby')||e.closest('label')||(e.id&&document.querySelector(`label[for="${CSS.escape(e.id)}"]`))||e.getAttribute('title'))).slice(0,6).map(e=>path(e)+' '+(e.getAttribute('placeholder')||e.type));
   // Clipped text: what the element holds (its text and icons) is wider than its box. Measured on the content itself, so a
   // decorative layer kept off to the side (the primary buttons' shine, waiting for the pointer) does not count.
   const contentWidth=e=>{const r=document.createRange();r.selectNodeContents(e);return r.getBoundingClientRect().width};
   const cut=all.filter(e=>e.matches('button,.btn,.tag,th')&&e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).overflow!=='visible'&&contentWidth(e)>e.clientWidth+2).slice(0,6).map(e=>path(e)+' «'+e.innerText.slice(0,30)+'»');
   // What lies under the box of icons at the top (the new look).
   const box=document.querySelector('.dk-top')?.getBoundingClientRect(),under=!box||document.querySelector('[role=dialog]')?[]:all.filter(e=>e.closest('.dk-page')&&e.matches('button,input,select,h1,h2,p,.field')).filter(e=>{const g=document.createRange();g.selectNodeContents(e);const b=(e.matches('h1,h2,p')?g:e).getBoundingClientRect();return b.width&&b.right>box.left&&b.left<box.right&&b.bottom>box.top&&b.top<box.bottom}).slice(0,4).map(path);
   const ids={};for(const e of document.querySelectorAll('[id]'))ids[e.id]=(ids[e.id]||0)+1;
   const dup=Object.entries(ids).filter(([,n])=>n>1).map(([k])=>k).slice(0,5);
   const imgs=[...document.querySelectorAll('img')].filter(i=>vis(i)&&!i.hasAttribute('alt')).length;
   return {overflowX:document.documentElement.scrollWidth-innerWidth,sticking,unnamed,unlabeled,cut,under,dup,imgs,height:document.documentElement.scrollHeight,inner:[...document.querySelectorAll('.workspace,.department-content')].reduce((n,e)=>Math.max(n,e.scrollHeight-e.clientHeight),0),
    // A desk page must still fit when a notice appears above its list (a scope note, a read-only notice).
    pushed:(()=>{const host=document.querySelector('.desk-page')||(document.querySelector('.workspace .list-desk,.workspace .overview-desk,.workspace .work-desk-grid')&&document.querySelector('.workspace>.fade-in'));
     if(!host||innerWidth<1001)return 0;const n=document.createElement('p');n.className='notice';n.style.cssText='height:60px;margin:0';host.prepend(n);
     const over=document.documentElement.scrollHeight-innerHeight;n.remove();return over>2?over:0})()};
  });
  const file=name.replace(/[^\w؀-ۿ-]+/g,'_')+'-'+w+'.png';
  await page.screenshot({path:out+'/'+file,fullPage:w>400?false:true}).catch(()=>{});
  if(w>400&&r.height>902)await page.screenshot({path:out+'/'+file.replace('.png','-full.png'),fullPage:true}).catch(()=>{});
  const issues=Object.entries(r).filter(([k,v])=>k!=='height'&&k!=='inner'&&(Array.isArray(v)?v.length:k==='overflowX'?v>2:v));
  report.push({page:name,width:w,height:r.height,inner:r.inner,file,issues:Object.fromEntries(issues)});
 }
 await page.setViewportSize({width:1440,height:900});
}
const click=async(n)=>page.getByRole('button',{name:n,exact:true}).first().click();
// Clicks every tab in tab groups (two levels deep), auditing each page once.
async function tabs(prefix,depth=0,seen=new Set()){
 const groups=page.locator('main [role=group]:visible');const labels=[];
 for(let g=0;g<await groups.count();g++){const grp=groups.nth(g);const gl=await grp.getAttribute('aria-label')||'';if(/طريقة العرض|المواعيد|المجلد|صفحات المساحة/.test(gl))continue;
  for(const b of await grp.locator(':scope > button').all()){const t=(await b.innerText()).trim().replace(/\s+\d+$/,'');if(t&&!seen.has(gl+'/'+t))labels.push([gl,t])}}
 for(const [gl,t] of labels){if(seen.has(gl+'/'+t))continue;seen.add(gl+'/'+t);
  const b=page.locator('main [role=group]:visible').filter({has:page.getByRole('button',{name:t})}).getByRole('button',{name:t}).first();
  if(!await b.count())continue;await b.click().catch(()=>{});await settle();await audit(prefix+' › '+t);
  if(depth<2)await tabs(prefix+' › '+t,depth+1,seen);}
}
async function toChooser(){await page.getByRole('button',{name:/^حساب /}).click();await click('تغيير مساحة العمل');await page.getByRole('heading',{name:'اختر مساحة عملك'}).waitFor()}
try{
 await page.goto('http://127.0.0.1:4175/Mawatheeq/');await audit('تسجيل الدخول');
 await page.getByLabel('اسم المستخدم',{exact:true}).fill('ui_owner');await page.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');await click('فتح مساحة العمل');
 await page.getByRole('heading',{name:'اختر مساحة عملك'}).waitFor();await audit('اختيار المساحة');
 const options=await page.locator('.workspace-option h2').allInnerTexts();
 for(const ws of options){
  await click('فتح '+ws);await settle();await settle();
  // The red bar of the look of 26 December 2026, in every workspace: each of its sections, and the pages kept inside them.
  if(!classic&&await page.locator('.dk-secs .dk-sec').count()){
   const secs=page.locator('.dk-secs .dk-sec');for(let i=0;i<await secs.count();i++){const sec=secs.nth(i);const name=(await sec.locator('.dk-nm').innerText()).trim();await sec.locator('.dk-go').click();await settle();await audit(ws+' › '+name);
    if(await page.locator('.mailroom').count()){await page.getByRole('button',{name:'إغلاق البريد',exact:true}).click();await settle()}
    if(await sec.locator('.dk-arr[aria-expanded=false]').count()){await page.locator('.dk-bar').hover();await sec.locator('.dk-arr').click()}
    const subs=sec.locator('.dk-subs button');for(let k=0;k<await subs.count();k++){const t=(await subs.nth(k).getAttribute('aria-label')||await subs.nth(k).innerText()).trim();await subs.nth(k).click();await settle();await audit(ws+' › '+name+' › '+t);
     if(await page.locator('.mailroom').count()){await page.getByRole('button',{name:'إغلاق البريد',exact:true}).click();await settle()}}}
   if(ws==='القضايا'){await page.evaluate(()=>{location.hash='cases'});await page.mouse.move(400,880);await page.locator('.dk-table').getByRole('button',{name:/^فتح القضية/}).first().click();await settle();await audit('القضايا › قضية مفتوحة');
    await page.keyboard.press('Escape');await page.locator('.dk-pane').waitFor({state:'detached'});await page.evaluate(()=>{location.hash='distribute'});await page.locator('.dist-desk .dist-code').first().waitFor();await settle();await audit('القضايا › توزيع الرول');await page.evaluate(()=>{location.hash='check'});await page.locator('.chk-desk .chk').waitFor();await settle();await audit('القضايا › مطابقة الجلسات')
    // The requests window, a page like the mail: the list, a new one, and one open.
    await page.getByRole('button',{name:/^الطلبات/}).first().click();await page.getByRole('button',{name:/^كل الطلبات/}).click();const room=page.locator('.ticket-room');await room.waitFor();await room.getByRole('button',{name:'طلب جديد'}).click();await room.getByLabel('ماذا تحتاج؟').fill('الطابعة في الدور الثاني لا تطبع الحوافظ منذ الصباح. تظهر رسالة خطأ ثم يتوقف الطلب.');await settle();await audit('الطلبات › طلب جديد');
    await room.getByRole('button',{name:'إرسال'}).click();await room.locator('.ticket-write').waitFor();await settle();await audit('الطلبات › طلب مفتوح');await room.getByRole('button',{name:'إغلاق الطلب',exact:true}).click();await settle();await audit('الطلبات');await room.getByRole('button',{name:'إغلاق الطلبات',exact:true}).click();await room.waitFor({state:'detached'})}
  }else if(ws==='القضايا'){
   const navs=await page.locator('[data-sidebar=sidebar] .nav-button').allInnerTexts();
   for(const n of navs.map(x=>x.replace(/\s*\d+$/,'').trim()).filter(Boolean)){await page.locator('[data-sidebar=sidebar] .nav-button').filter({hasText:n}).first().click().catch(()=>{});await settle();await audit('القضايا › '+n);
    // The mail opens over the page and covers the list of pages: it is closed before the next one.
    if(await page.locator('.mailroom').count()){await page.getByRole('button',{name:'إغلاق البريد',exact:true}).click();await settle()}}
  }else{await audit(ws);await tabs(ws);
   for(const t of ['جاهزة للطباعة']){const b=page.getByRole('group',{name:'صفحات المساحة'}).getByRole('button',{name:new RegExp('^'+t)});if(await b.count()){await b.first().click();await settle();await audit(ws+' › '+t)}}}
  await toChooser();
 }
}catch(e){runtime.push({where:current,msg:'AUDIT STOPPED: '+e.message.slice(0,300)})}
fs.writeFileSync(out+'/report.json',JSON.stringify({report,runtime},null,1));
const bad=report.filter(r=>Object.keys(r.issues).length);
console.log(`Audited ${new Set(report.map(r=>r.page)).size} pages × 2 widths; ${bad.length} with findings; ${runtime.length} runtime errors.`);
for(const r of bad)console.log('-',r.page,r.width,JSON.stringify(r.issues).slice(0,600));
for(const e of runtime)console.log('! ',e.where,e.msg);
// Desktop pages taller than the window (the page itself scrolls).
const tall=report.filter(r=>r.width>400&&(r.height>902||r.inner>2));if(tall.length)console.log('Taller than the window at 1440×900: '+tall.map(r=>r.page+' ('+r.height+(r.inner>2?', +'+r.inner+' inside':'')+')').join('، '));
await browser.close();
