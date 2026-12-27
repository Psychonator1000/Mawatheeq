// Synthetic end-to-end test. Run the Pages dev server on 127.0.0.1:4175 first.
// Uses an isolated in-memory database and browser; never contacts the real backend.
import {supportFilterSelects} from './filter-select-helper.mjs';
import {classicLook} from './classic-look.mjs';
// Pages opened before stay in the document, hidden, so going back is instant: «:visible» counts only the rows on screen.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.env.PLAYWRIGHT_MODULES_PATH||process.cwd()]}));
const artifacts=process.env.OFFICE_TEST_ARTIFACTS||'/tmp/mawatheeq-office-ui';fs.mkdirSync(artifacts,{recursive:true});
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
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts;set role anon");
const rpc=async(name,args)=>(await db.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) result`,args)).rows[0].result;
const login=await rpc('mawatheeq_local_login',['ui_owner','Synthetic-password-123']);
for(let i=0;i<25;i++)await rpc('mawatheeq_local_request',[login.token,'save_case',JSON.stringify({case:{id:'ui-case-'+i,code:'TEST-'+i,autoNumber:String(1000+i),client:'شركة اختبار الواجهة',clientGroup:'شركة اختبار الواجهة',opponent:'خصم تجريبي '+i,date:'2026-09-01',type:i===0?'':'حكم أول درجة',outcome:'لصالحنا',ruling:'حكم تجريبي لا يمثل بيانات حقيقية',notificationDate:'2026-09-10',appealConfirmation:'لا يوجد',lawyer:i>=20?'ا/ سالم تجريبي':'',procedures:[],revision:0}})]);
const browser=classicLook(await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})}));
const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
const page=await context.newPage();const errors=[];const calls=[];
supportFilterSelects(page.locator('body'));
async function configurePage(page){
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/app-config.json',route=>route.fulfill({json:{supabaseUrl:'https://office-fixture.supabase.co',supabasePublishableKey:'sb_publishable_synthetic'}}));
await page.route('https://office-fixture.supabase.co/**',async route=>{
 const req=route.request();const url=new URL(req.url());
 if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
 const name=url.pathname.split('/').pop();const body=req.postDataJSON();calls.push({name,action:body?.p_action});
 if(!['mawatheeq_local_login','mawatheeq_appearance_request','mawatheeq_ticket_request','mawatheeq_passkey_request','mawatheeq_local_request','mawatheeq_client_request','mawatheeq_office_request','mawatheeq_daily_request','mawatheeq_reception_request','mawatheeq_night_request'].includes(name))return route.fulfill({status:400,json:{message:'Unexpected synthetic endpoint'}});
 const args=name==='mawatheeq_local_login'?[body.p_username,body.p_password]:[body.p_token,body.p_action,JSON.stringify(body.p_data||{})];
 try{await route.fulfill({json:await rpc(name,args)})}catch(e){await route.fulfill({status:400,json:{message:e.message,code:e.code||'P0001'}})}
});
}
await configurePage(page);
const base='http://127.0.0.1:4175/Mawatheeq/';
const go=async(name)=>{await page.getByRole('button',{name:name==='سجل الأحكام'?/^سجل الأحكام/:name,exact:name!=='سجل الأحكام'}).first().click()};
// Staff accounts live on their own admin page («فريق المكتب»); the cases workspace keeps office settings.
const openSpace=async(id,hash)=>{await page.evaluate(([k,v,h])=>{sessionStorage.setItem(k,v);if(h)location.hash=h},['mawatheeq.workspace.v1',id,hash]);await page.reload()};
// The team page opens as the tree; most steps below work in «القائمة» (the table), and the tree has its own step.
const openTeam=async()=>{await openSpace('team');await page.getByRole('heading',{name:'فريق المكتب والصلاحيات'}).waitFor();await page.getByRole('tab',{name:'القائمة',exact:true}).click();await page.locator('.office-staff table').waitFor()};
// Employee setup in sections (owner, 30 November 2026): a section is opened from the editor's own side list, and a page,
// tab or field is set by clicking it until it says the setting wanted.
const nav=async name=>{await page.getByRole('dialog').locator('.pstudio-nav',{hasText:name}).click()};
const setView=async(label,mode)=>{const b=page.getByRole('dialog').getByRole('button',{name:new RegExp('^'+label+': ')});
 for(let i=0;i<4;i++){const now=await b.getAttribute('aria-label');if(now.endsWith(': '+mode)||(mode==='مخفي'&&now.endsWith(': غير ممنوح')))return;await b.click()}throw new Error(label+' never became '+mode)};
const openLegal=async(hash='overview')=>{await openSpace('legal',hash);await page.getByRole('button',{name:'الإعدادات والبيانات',exact:true}).waitFor()};
try{
 await page.goto(base);await page.getByLabel('اسم المستخدم',{exact:true}).fill('ui_owner');await page.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');await go('فتح مساحة العمل');await go('فتح القضايا');
 await page.getByRole('heading',{name:'كل قضاياك، في مكان واحد'}).waitFor();await page.getByRole('button',{name:/بيانات أحكام معتمدة بالمراجعة/}).waitFor();
 await go('التحليل والإحصائيات');await page.getByRole('button',{name:'يحتاج مراجعة 1',exact:true}).click();
 await page.getByText('من التحليل:',{exact:false}).waitFor();assert.match(page.url(),/analysisField=type/);assert.equal(await page.locator('tbody tr:visible').count(),1);
 await page.reload();await page.getByText('من التحليل:',{exact:false}).waitFor();assert.equal(await page.locator('tbody tr:visible').count(),1);
 await go('سجل الأحكام');await page.getByRole('button',{name:'الصفحة 2',exact:true}).click();assert.equal(await page.locator('tbody tr:visible').count(),5);
 // A click anywhere on a row opens the case.
 await page.screenshot({path:artifacts+'/case-list.png'});await page.locator('tbody tr.case-row:visible').first().locator('td.party').click();await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});
 // Sortable headers: numbers ascending, then descending; back to newest judgment first.
 const numbers=async()=>(await page.locator('tbody tr.case-row .number-link').allInnerTexts()).map(Number);
 await page.getByRole('button',{name:/^القضية/}).click();let ns=await numbers();assert.deepEqual(ns,[...ns].sort((a,b)=>a-b),'Ascending auto numbers');assert.equal(await page.locator('th[aria-sort=ascending]').count(),1);
 await page.getByRole('button',{name:/^القضية/}).click();ns=await numbers();assert.deepEqual(ns,[...ns].sort((a,b)=>b-a),'Descending auto numbers');
 // The code under the number is sorted on its own, both ways.
 {const codes=async()=>(await page.locator('tbody tr.case-row .case-id>small.mono:first-of-type').allInnerTexts()),by=page.getByRole('button',{name:/^الكود/});
  await by.click();let ks=await codes();assert.ok(ks.length>4);assert.deepEqual(ks,[...ks].sort(),'Codes ascending');assert.equal(await page.locator('th[aria-sort=ascending]').count(),1);await page.screenshot({path:artifacts+'/case-list-by-code.png'});
  await by.click();ks=await codes();assert.deepEqual(ks,[...ks].sort().reverse(),'Codes descending');assert.equal(await page.locator('th[aria-sort=descending]').count(),1);}
 await page.getByRole('button',{name:/^الحكم/}).click();
 // «رول الأحكام»: pick two cases, preview, group, print only those without the site address.
 const firstTwo=(await page.locator('tbody tr.case-row .number-link').allInnerTexts()).slice(0,2);
 for(const i of [0,1])await page.locator('tbody tr.case-row:visible').nth(i).getByRole('checkbox').check();
 await page.locator('.pick-bar').getByText('تم تحديد 2 قضية').waitFor();await page.locator('.pick-bar').getByRole('button',{name:/رول الأحكام للمحدد/}).click();
 const roll=page.getByRole('dialog');await roll.getByRole('radio',{name:/القضايا المحددة/}).isChecked().then(v=>assert.equal(v,true,'Selected cases are the default scope'));
 await roll.getByLabel('التجميع').selectOption('outcome');await page.frameLocator('.roll-preview').getByRole('heading',{name:/لصالحنا|غير محدد|غير صالحنا/}).first().waitFor();
 await page.screenshot({path:artifacts+'/judgment-roll.png'});
 await page.evaluate(()=>{window.__printed='';window.__mawatheeqPrint=h=>{window.__printed+=h}});await roll.getByRole('button',{name:/طباعة الرول/}).click();
 {const printed=await page.evaluate(()=>window.__printed);assert.ok(firstTwo.every(n=>printed.includes('>'+n+'<')),'Both selected cases are printed');assert.ok(printed.includes('2 قضية')&&printed.includes('landscape;margin:0'),'Only the selection, landscape, no browser header');assert.ok(printed.includes('المحكمة / الدائرة / الدور')&&printed.includes('الجلسة القادمة')&&printed.includes('آخر إجراء'),'The roll carries the full story');}
 await roll.getByRole('radio',{name:/القضايا المعروضة/}).check();await page.frameLocator('.roll-preview').getByText(/25 قضية/).waitFor();
 // Filters narrow the roll (a month with no judgments prints nothing), and columns can be dropped.
 await roll.getByRole('button',{name:/^التصفية/}).click();await roll.locator('.roll-filter-grid').getByLabel('شهر الحكم',{exact:true}).selectOption('01');await roll.locator('.roll-count').getByText('0',{exact:true}).waitFor();assert.equal(await roll.getByRole('button',{name:/طباعة الرول/}).isDisabled(),true);
 await roll.getByRole('button',{name:'مسح التصفية'}).click();await roll.locator('.roll-count').getByText('25',{exact:true}).waitFor();
 await roll.getByRole('button',{name:/الأعمدة/}).click();await roll.getByRole('checkbox',{name:'الكود',exact:true}).uncheck();
 await page.evaluate(()=>{window.__printed=''});await roll.getByRole('button',{name:/طباعة الرول/}).click();assert.ok(!(await page.evaluate(()=>window.__printed)).includes('<th>الكود</th>'),'An unticked column is not printed');
 await roll.getByRole('button',{name:'الأعمدة المعتادة'}).click();
 await roll.getByRole('button',{name:'إغلاق',exact:true}).first().click();await page.locator('.pick-bar').getByRole('button',{name:'إلغاء التحديد'}).click();
 await page.setViewportSize({width:390,height:844});await page.locator('tbody tr.case-row:visible').first().scrollIntoViewIfNeeded();await page.screenshot({path:artifacts+'/case-list-mobile.png'});await page.setViewportSize({width:1440,height:1000});
 await go('إضافة قضية');const sheet=page.getByRole('dialog');await sheet.getByRole('button',{name:'تعديل الكود',exact:true}).click();await sheet.getByLabel('ترقيم 1 (كود المكتب)',{exact:true}).fill('NEW-FORM');await sheet.getByLabel('الرقم الآلي',{exact:true}).fill('9000');
 // The existing client selector is a native select.
 await sheet.getByLabel('الموكل / الجهة',{exact:true}).selectOption({index:1});
 await sheet.getByLabel('الخصم',{exact:true}).fill('طرف جديد دون مرفق');await sheet.getByLabel('منطوق الحكم',{exact:true}).fill('إدخال يدوي تجريبي');
 await sheet.getByRole('button',{name:'حفظ التغييرات',exact:true}).click();await page.getByText('تم حفظ السجل وتحديث القوائم',{exact:true}).waitFor();
 await page.keyboard.press('Escape');await go('التحقق من القضايا');await page.getByLabel('البحث عن سجل للمراجعة',{exact:true}).fill('TEST-1');await page.getByRole('button',{name:'فتح التحقق',exact:true}).first().click();
 const verify=page.getByRole('dialog');await verify.getByLabel('قرار المراجعة',{exact:true}).selectOption('verified');assert.equal(await verify.getByLabel(/مصدر التحقق|مرجع المصدر/).count(),0,'No source is asked for');await page.screenshot({path:artifacts+'/case-verification.png'});await verify.getByLabel('ملاحظات المطابقة أو سبب طلب المراجعة',{exact:true}).fill('تمت مطابقة الأطراف والنتيجة والتاريخ مع السجل التجريبي');
 await verify.getByRole('checkbox',{name:/راجعت المصدر وطابقت/}).check();await verify.getByRole('button',{name:'حفظ الاعتماد',exact:true}).click();await page.getByText('حُفظ الاعتماد ومراجعه',{exact:true}).waitFor();
 await verify.getByText('اعتمدت بالمراجعة',{exact:true}).waitFor();assert.equal(calls.filter(c=>c.action==='file_upload').length,0,'No PDF is required for case entry or review');
 await verify.getByRole('tab',{name:'بيانات القضية',exact:true}).click();await verify.getByLabel('ملاحظات',{exact:true}).fill('تعديل بعد الاعتماد');await verify.getByRole('button',{name:'حفظ التغييرات',exact:true}).click();await verify.getByRole('tab',{name:'التحقق والمصادر',exact:true}).click();await verify.getByText('تغيّر بعد الاعتماد',{exact:true}).waitFor();
 await verify.getByText('سجل التغييرات',{exact:true}).waitFor();await page.keyboard.press('Escape');
 await page.evaluate(()=>{location.hash='work'});await go('إضافة مهمة');const work=page.getByRole('dialog');await work.getByLabel('عنوان العمل',{exact:true}).fill('متابعة تجريبية');await work.getByRole('button',{name:'حفظ العمل',exact:true}).click();await page.getByText('متابعة تجريبية',{exact:true}).waitFor();
 await go('فتح العمل');await page.getByLabel('حالة العمل',{exact:true}).selectOption('done');assert.equal(await page.getByRole('button',{name:'حفظ العمل',exact:true}).isDisabled(),true);await page.getByLabel('نتيجة المهمة / قرار الجلسة',{exact:true}).fill('تمت المتابعة التجريبية');await go('حفظ العمل');await page.getByRole('button',{name:'مغلقة 1',exact:true}).click();await page.getByText('متابعة تجريبية',{exact:true}).waitFor();
 await go('إضافة جلسة');await page.getByLabel('عنوان العمل',{exact:true}).fill('جلسة تجريبية');assert.equal(await page.getByRole('button',{name:'حفظ العمل',exact:true}).isDisabled(),true);await page.getByLabel('القضية المرتبطة',{exact:true}).selectOption('ui-case-2');await go('حفظ العمل');await page.getByRole('group',{name:'المواعيد'}).getByRole('button',{name:/^المفتوحة/}).click();await page.getByText('جلسة تجريبية',{exact:true}).waitFor();
 await go('فحص الأطراف');await page.getByLabel('اسم الطرف أو الجهة المراد فحصها',{exact:true}).fill('خصم تجريبي 2');await page.getByText('خصم',{exact:true}).first().waitFor();
 assert.equal(await page.getByRole('heading',{name:'فريق المكتب والصلاحيات'}).count(),0,'Staff accounts are not part of the cases settings');
 await openTeam();await go('إضافة موظف');await page.getByLabel('اسم المستخدم الجديد',{exact:true}).fill('ui_staff');await page.getByLabel('كلمة المرور',{exact:true}).fill('Temporary-synthetic-123');await page.getByRole('checkbox',{name:'اطلب من الموظف تغييرها عند الدخول التالي',exact:true}).check();
 // A role fills in the settings; «مخصص» opens them for a hand-picked account.
 await nav('الدور الوظيفي');
 await page.getByRole('checkbox',{name:/^محاسب/}).click();await page.locator('.role-summary').getByText('المحاسبة',{exact:true}).waitFor();await page.locator('.role-summary').getByText('قراءة وتعديل · تصدير وطباعة',{exact:true}).waitFor();
 // Several jobs combine their pages; removing one leaves the other's.
 await page.getByRole('checkbox',{name:'محامٍ',exact:true}).click();await page.locator('.role-summary').getByText('القضايا (الصفحة الرئيسية)، المحاسبة',{exact:true}).waitFor();await page.getByText('الأساسي',{exact:true}).waitFor();
 await page.getByRole('checkbox',{name:/^محاسب/}).click();await page.locator('.role-summary').getByText('قضاياه فقط (0)',{exact:true}).waitFor();await page.screenshot({path:artifacts+'/role-picker.png'});
 await page.getByRole('checkbox',{name:/^مخصص/}).click();
 // The cases workspace's side list as he will see it: pages hidden and shown where they sit.
 await nav('صفحات القضايا');for(const s of ['نظرة عامة','الموكلون','ملخص الموكلين','المواعيد والمتابعة','فحص الأطراف'])await setView(s,'مخفي');
 await nav('العمليات والإدارة');await page.getByRole('checkbox',{name:'السماح بالتعديل في الأقسام المتاحة',exact:true}).uncheck();
 await nav('صفحات القضايا');for(const s of ['سجل الأحكام','التحليل والإحصائيات','التحقق من القضايا','المهام والجلسات'])await setView(s,'ظاهر');
 await nav('القضايا التي يراها');await page.getByRole('radio',{name:/قضايا تختارها/}).click();
 await page.getByLabel('البحث لاختيار القضايا',{exact:true}).fill('TEST-2');await page.getByRole('checkbox',{name:'إتاحة القضية TEST-2',exact:true}).check();
 await nav('العمليات والإدارة');assert.equal(await page.getByRole('checkbox',{name:'السماح بالتعديل في الأقسام المتاحة',exact:true}).isChecked(),false);
 await nav('مساحات العمل');await page.getByRole('dialog').getByText('مساحة واحدة: تُفتح له مباشرة',{exact:false}).waitFor();
 await page.screenshot({path:artifacts+'/permission-editor-desktop.png',fullPage:true});
 // The live preview of what the account sees: one click turns the finance tab read-only, and the label says so.
 {await nav('نافذة القضية');const ve=page.locator('.ve-window');await ve.getByRole('button',{name:'المالية: ظاهر',exact:true}).click();
  await ve.getByRole('button',{name:'المالية: اطلاع فقط',exact:true}).waitFor();await page.screenshot({path:artifacts+'/view-editor.png'});}
 await go('حفظ الحساب');await page.getByText('Temporary-synthetic-123',{exact:true}).waitFor();await go('تم');await page.getByRole('cell',{name:'ui_staff',exact:true}).waitFor();
 // Changing only the job role keeps the pages; the new title shows in the staff list.
 {const row=page.getByRole('row').filter({has:page.getByRole('cell',{name:'ui_staff',exact:true})});await row.getByRole('button',{name:'الدور الوظيفي',exact:true}).click();
  const dlg=page.getByRole('dialog');await dlg.getByRole('checkbox',{name:'مستشار',exact:true}).click();await dlg.getByText('تتغير المسميات فقط',{exact:false}).waitFor();
  await dlg.getByRole('checkbox',{name:'كول سنتر',exact:true}).click();await dlg.getByRole('button',{name:'حفظ الدور الوظيفي',exact:true}).click();await dlg.waitFor({state:'detached'});
  await row.locator('.role-chip').getByText('مستشار · كول سنتر',{exact:true}).waitFor();}
 await openLegal('analytics');await page.screenshot({path:artifacts+'/office-analytics-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});await page.reload();await page.getByRole('heading',{name:'التحليل والإحصائيات',exact:true}).waitFor();await page.screenshot({path:artifacts+'/office-analytics-mobile.png',fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),true,'No horizontal viewport overflow on mobile');
 // Independent staff browser keeps its session active while the admin changes grants.
 const staffContext=await browser.newContext({viewport:{width:1360,height:900},reducedMotion:'reduce'});
 const staff=await staffContext.newPage();await configurePage(staff);const staffSheet=staff.getByRole('dialog');
 const staffGo=async name=>staff.getByRole('button',{name:name==='سجل الأحكام'?/^سجل الأحكام/:name,exact:name!=='سجل الأحكام'}).first().click();
 await staff.goto(base+'#cases');await staff.getByLabel('اسم المستخدم',{exact:true}).fill('ui_staff');await staff.getByLabel('كلمة المرور',{exact:true}).fill('Temporary-synthetic-123');await staffGo('فتح مساحة العمل');
 await staff.getByLabel('كلمة المرور الحالية',{exact:true}).fill('Temporary-synthetic-123');await staff.getByLabel('كلمة المرور الجديدة',{exact:true}).fill('Staff-synthetic-123');await staff.getByLabel('تأكيد كلمة المرور الجديدة',{exact:true}).fill('Staff-synthetic-123');await staffGo('حفظ كلمة المرور');
 await staff.getByRole('heading',{name:'سجل الأحكام',exact:true}).waitFor();await staff.getByRole('button',{name:'فتح القضية TEST-2',exact:true}).waitFor();
 assert.equal(await staff.locator('tbody tr:visible').count(),1);assert.equal(await staff.getByRole('button',{name:'الإعدادات والبيانات',exact:true}).count(),0);assert.equal(await staff.getByRole('button',{name:'إعداد المستندات',exact:true}).count(),0);
 assert.equal(await staff.getByRole('button',{name:'إضافة قضية',exact:true}).count(),0);assert.equal(await staff.getByRole('button',{name:'تصدير',exact:true}).count(),0);
 await staffGo('فتح القضية TEST-2');assert.equal(await staffSheet.getByLabel('الخصم',{exact:true}).isDisabled(),true);assert.equal(await staff.getByRole('button',{name:'حفظ التغييرات',exact:true}).count(),0);
 await staff.getByRole('tab',{name:'التحقق والمصادر',exact:true}).click();await staff.getByText('سجل التغييرات',{exact:true}).waitFor();assert.equal(await staff.getByRole('button',{name:'حفظ طلب المراجعة',exact:true}).count(),0);await staff.keyboard.press('Escape');
 // A page the account cannot open is never an error page: its first page opens instead.
 await staff.evaluate(()=>{location.hash='settings'});await staff.waitForFunction(()=>location.hash!=='#settings');assert.equal(await staff.getByRole('heading',{name:'هذا القسم غير متاح لحسابك',exact:true}).count(),0);assert.equal(await staff.getByRole('button',{name:'إضافة موظف',exact:true}).count(),0);
 await staffGo('التحليل والإحصائيات');await staff.getByText('تُحسب الأعداد من 1 سجل حكم نشط',{exact:false}).waitFor();await staff.screenshot({path:artifacts+'/restricted-analytics-desktop.png',fullPage:true});
 await staff.setViewportSize({width:390,height:844});await staff.screenshot({path:artifacts+'/restricted-analytics-mobile.png',fullPage:true});assert.equal(await staff.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),true);await staff.setViewportSize({width:1360,height:900});
 await page.setViewportSize({width:1440,height:1000});await openTeam();await page.getByRole('row').filter({has:page.getByRole('cell',{name:'ui_staff',exact:true})}).getByRole('button',{name:'تعديل الصلاحيات',exact:true}).click();
 // The live preview grants a page by a click, shows it alone in its section, and takes the section away again once all its pages are hidden.
 const pv=name=>page.getByRole('dialog').getByRole('button',{name,exact:true});await nav('صفحات القضايا');
 await pv('الموكلون: غير ممنوح').click();await pv('الموكلون: ظاهر').waitFor();await pv('ملخص الموكلين: مخفي').waitFor();
 await pv('الموكلون: ظاهر').click();await pv('الموكلون: اطلاع فقط').click();await pv('الموكلون: غير ممنوح').waitFor();await pv('ملخص الموكلين: غير ممنوح').waitFor();
 // The cards the employee will see on signing in, as a preview (owner, 23 November 2026).
 // Every workspace is shown, his own highlighted; a click gives or takes one («let me see the rest so I can choose»).
 {await nav('مساحات العمل');const cards=page.getByRole('dialog').getByRole('region',{name:'ما يراه الموظف عند الدخول'}),card=n=>cards.getByRole('button',{name:n,exact:true});
  assert.equal(await card('إزالة القضايا').getAttribute('aria-pressed'),'true','His workspace is highlighted');
  assert.equal(await cards.locator('.workspace-option').count(),8,'Every workspace is shown, not only his');
  await card('إضافة التحصيل').click();assert.equal(await card('إزالة التحصيل').getAttribute('aria-pressed'),'true','A click gives the workspace');
  await cards.scrollIntoViewIfNeeded();await cards.screenshot({path:artifacts+'/employee-workspaces.png'});
  await card('إزالة التحصيل').click();await card('إضافة التحصيل').waitFor();}
 await nav('القضايا التي يراها');await page.getByLabel('البحث لاختيار القضايا',{exact:true}).fill('TEST-2');assert.equal(await page.getByRole('checkbox',{name:'إتاحة القضية TEST-2',exact:true}).isChecked(),true);await page.getByRole('checkbox',{name:'إتاحة القضية TEST-2',exact:true}).uncheck();
 await page.getByLabel('البحث لاختيار القضايا',{exact:true}).fill('TEST-3');await page.getByRole('checkbox',{name:'إتاحة القضية TEST-3',exact:true}).check();await nav('العمليات والإدارة');await page.getByRole('checkbox',{name:'السماح بالتعديل في الأقسام المتاحة',exact:true}).check();await go('حفظ الصلاحيات وإنهاء الجلسات');
 await page.getByRole('dialog').waitFor({state:'hidden'});await staff.evaluate(()=>window.dispatchEvent(new Event('focus')));await staff.getByRole('heading',{name:'تسجيل الدخول',exact:true}).waitFor();
 await staff.getByLabel('اسم المستخدم',{exact:true}).fill('ui_staff');await staff.getByLabel('كلمة المرور',{exact:true}).fill('Staff-synthetic-123');await staffGo('فتح مساحة العمل');await staff.getByRole('heading',{name:'التحليل والإحصائيات',exact:true}).waitFor();await staffGo('سجل الأحكام');
 await staff.getByRole('button',{name:'فتح القضية TEST-3',exact:true}).waitFor();assert.equal(await staff.getByRole('button',{name:'فتح القضية TEST-2',exact:true}).count(),0);await staffGo('فتح القضية TEST-3');
 assert.equal(await staffSheet.getByLabel('الخصم',{exact:true}).isDisabled(),false);assert.equal(await staffSheet.getByLabel('الموكل / الجهة',{exact:true}).isDisabled(),true);await staffSheet.getByLabel('ملاحظات',{exact:true}).fill('Allowed restricted staff edit');await staffGo('حفظ التغييرات');await staff.getByText('تم حفظ السجل وتحديث القوائم',{exact:true}).waitFor();
 // Owner renames the staff account and sets a permanent password; the staff member signs in with the new name directly.
 const staffRow=()=>page.getByRole('row').filter({has:page.getByRole('cell',{name:/^ui_staff/})});
 // The Arabic name shown to colleagues is changed in the same dialog (owner, 14 November 2026).
 await staffRow().getByRole('button',{name:'تغيير الاسم',exact:true}).click();await page.getByLabel('اسم الموظف بالعربية',{exact:true}).fill('موظف تجريبي');await page.getByLabel('اسم المستخدم (للدخول)',{exact:true}).fill('ui_clerk');await page.screenshot({path:artifacts+'/rename-dialog.png'});await go('حفظ الاسم');await page.getByRole('cell',{name:/^ui_clerk/}).waitFor();
 await page.getByRole('row').filter({has:page.getByRole('cell',{name:/^ui_clerk/})}).getByText('موظف تجريبي').first().waitFor();
 await page.getByRole('row').filter({has:page.getByRole('cell',{name:/^ui_clerk/})}).getByRole('button',{name:'كلمة المرور',exact:true}).click();await page.getByRole('button',{name:'توليد',exact:true}).click();assert.match(await page.getByLabel('كلمة المرور',{exact:true}).inputValue(),/^(?=.*[A-Z])(?=.*[a-z])(?=.*\d)(?=.*[!@#$%&*?+=-])[A-Za-z\d!@#$%&*?+=-]{16}$/);await page.getByLabel('كلمة المرور',{exact:true}).fill('Permanent-synthetic-123');await go('حفظ الحساب');await page.locator('.issued-password code').getByText('Permanent-synthetic-123',{exact:true}).waitFor();await go('تم');await page.getByRole('dialog').waitFor({state:'hidden'});
 await staff.reload();await staff.getByRole('heading',{name:'تسجيل الدخول',exact:true}).waitFor();
 await staff.getByLabel('اسم المستخدم',{exact:true}).fill('ui_clerk');await staff.getByLabel('كلمة المرور',{exact:true}).fill('Permanent-synthetic-123');await staffGo('فتح مساحة العمل');await staff.getByRole('button',{name:/^سجل الأحكام/}).first().waitFor();assert.equal(await staff.locator('.workspace-chooser').count(),0,'a single workspace opens directly');
 assert.equal(await staff.getByLabel('كلمة المرور الجديدة',{exact:true}).count(),0,'a permanent password is not forced to change');
 await page.getByRole('row').filter({has:page.getByRole('cell',{name:'ui_owner',exact:true})}).getByRole('button',{name:'تغيير كلمة مروري',exact:true}).waitFor();
 // Lawyer accounts from case lawyer names, then owner-only switching into the account and back.
 await go('حسابات المحامين');await page.getByLabel('اسم الدخول سالم تجريبي',{exact:true}).waitFor();await page.getByLabel('اسم الدخول سالم تجريبي',{exact:true}).fill('salem.ui');await go('إنشاء 1 حساب');
 await page.getByRole('row').filter({has:page.getByText('salem.ui',{exact:true})}).getByText('سالم تجريبي',{exact:true}).waitFor();
 page.once('dialog',d=>void d.accept());await page.getByRole('row').filter({has:page.getByText('salem.ui',{exact:true})}).getByRole('button',{name:'الدخول بحسابه',exact:true}).click();
 await page.locator('.switch-banner').getByText('salem.ui',{exact:true}).waitFor();
 // The account opens on its own first page, not on the owner's team page left in the address.
 await page.locator('main h1').first().waitFor();assert.notEqual(await page.evaluate(()=>location.hash),'#settings');assert.equal(await page.getByRole('heading',{name:'هذا القسم غير متاح لحسابك',exact:true}).count(),0);
 await page.evaluate(()=>{location.hash='cases'});await page.getByRole('heading',{name:'سجل الأحكام',exact:true}).waitFor();
 assert.equal(await page.locator('.case-table tbody tr:visible').count(),5,'the lawyer sees only the cases under their name');assert.equal(await page.locator('[data-sidebar="sidebar"]').getByRole('button',{name:'مهام اليوم والتقرير',exact:true}).count(),1,'the day page is there before it is hidden');assert.equal(await page.getByRole('button',{name:'الإعدادات والبيانات',exact:true}).count(),0);
 await page.screenshot({path:artifacts+'/switched-user-desktop.png'});
 const ownerKeys=async()=>page.evaluate(()=>new Promise(res=>{const r=indexedDB.open('mawatheeq-cache',1);r.onsuccess=()=>{const q=r.result.transaction('snapshots').objectStore('snapshots').getAllKeys();q.onsuccess=()=>res(q.result.map(String))}}));
 const before=(await ownerKeys()).filter(k=>k.endsWith(':case-rows'));
 await page.locator('.switch-banner').getByRole('button',{name:'العودة إلى حسابي',exact:true}).click();await page.locator('.switch-banner').waitFor({state:'detached'});
 // Coming back opens from the owner's saved copy at once: it survived the visit, and the staff account's copy is gone.
 {let keys=[];for(let i=0;i<40;i++){keys=await ownerKeys();if(keys.filter(k=>k.endsWith(':case-rows')).length===1)break;await page.waitForTimeout(100)}
  assert.ok(before.length>=1,'both copies existed while switched');assert.equal(keys.filter(k=>k.endsWith(':case-rows')).length,1,'only one account copy left');
  const owner=await page.evaluate(()=>JSON.parse(localStorage.getItem('mawatheeq.boot.v1')).user.id);assert.ok(keys.some(k=>k===owner+':case-rows'),'the owner\'s copy is kept');}
 // «العودة إلى حسابي» comes back to where the owner was: the team page.
 await page.getByRole('heading',{name:'فريق المكتب والصلاحيات'}).waitFor();
 await openTeam();
 // The live preview: press on one page and drag over another, and both take the first one's new setting.
 {await page.getByRole('row').filter({has:page.getByText('salem.ui',{exact:true})}).getByRole('button',{name:'تعديل الصلاحيات',exact:true}).click();
  await nav('صفحات القضايا');const dlg=page.getByRole('dialog'),a=dlg.locator('[data-ve="page:overview"]'),b=dlg.locator('[data-ve="page:clients"]');await a.waitFor();await a.evaluate(e=>e.scrollIntoView({block:'start'}));
  const ba=await a.boundingBox(),bb=await b.boundingBox();await page.mouse.move(ba.x+ba.width/2,ba.y+ba.height/2);await page.mouse.down();
  await page.mouse.move(bb.x+bb.width/2,bb.y+bb.height/2,{steps:8});await page.mouse.up();
  const state=async l=>(await l.getAttribute('aria-label')).split(': ')[1];assert.equal(await state(a),await state(b),'Dragging gives every page passed over the same setting');
  await dlg.screenshot({path:artifacts+'/permissions-preview.png'});
  await page.keyboard.press('Escape');await dlg.waitFor({state:'hidden'}).catch(()=>{});}
 // «تطبيق على عدة حسابات»: mail switched off for every account but the one unticked.
 {await page.getByRole('button',{name:'تطبيق على عدة حسابات',exact:true}).click();const dlg=page.getByRole('dialog');
  await dlg.getByRole('radiogroup',{name:'البريد'}).getByRole('radio',{name:'مخفي'}).click();
  // And saving the office's files taken away (owner, 23 December 2026).
  await dlg.getByRole('radiogroup',{name:'تنزيل ملفات المكتب'}).getByRole('radio',{name:'غير مسموح'}).click();
  await dlg.locator('.bulk-list label',{hasText:'salem.ui'}).locator('input').uncheck();
  page.once('dialog',d=>void d.accept());await dlg.getByRole('button',{name:/^تطبيق على الحسابات المحددة/}).click();await dlg.waitFor({state:'hidden'});
  await db.exec('reset role');  const mail=async u=>(await db.query("select ma.permissions->'view'->>'ws:mail' v from mawatheeq_private.member_access ma join mawatheeq_private.accounts a on a.id=ma.user_id where a.username=$1",[u])).rows[0]?.v||null;
  assert.equal(await mail('ui_clerk'),'hide','Mail switched off for the ticked accounts');assert.equal(await mail('salem.ui'),null,'The unticked account keeps mail');
  const saves=async u=>(await db.query("select ma.permissions->'view'->>'ws:downloads' v from mawatheeq_private.member_access ma join mawatheeq_private.accounts a on a.id=ma.user_id where a.username=$1",[u])).rows[0]?.v||null;
  assert.equal(await saves('ui_clerk'),'hide','Downloads taken away');assert.equal(await saves('salem.ui'),null);await db.exec('set role anon');}
 // The team page as a tree: drag salem.ui's box onto ui_clerk's and salem.ui reports to him (saved, and drawn under him);
 // ui_clerk can no longer be put under salem.ui; a click on a box opens what can be changed for that person.
 {await page.getByRole('tab',{name:'الهيكل',exact:true}).click();const tree=page.locator('.org-tree-wrap');await tree.waitFor();
  // «a» drawn under «b» on the board (a block of people under a head, or a box under it).
  const under=async(a,b)=>{for(let i=0;i<40;i++){const A=await tree.locator(`[data-node="${a}"]`).boundingBox().catch(()=>null),B=await tree.locator(`[data-node="${b}"]`).boundingBox().catch(()=>null);if(A&&B&&A.y>B.y+B.height-2)return;await page.waitForTimeout(100)}throw new Error(a+' is not drawn under '+b)};
  const nodeOf=async u=>{await db.exec('reset role');const id=(await db.query('select id from mawatheeq_private.accounts where username=$1',[u])).rows[0].id;await db.exec('set role anon');return 'u:'+id};
  const box=u=>tree.locator(`.org-box[data-person="${u}"]`);
  assert.equal(await box('ui_owner').count(),0,'The program\'s owner account is not a person in the tree');
  // A board like a network map: salem.ui dragged from the tray to an empty spot stays there (saved, on the grid), and
  // nobody reports to anybody; only the middle of a box puts one under the other.
  {const t=await page.locator('.org-tree').boundingBox(),b=await box('salem.ui').boundingBox();
   await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(t.x+t.width-260,t.y+t.height-160,{steps:8});await page.mouse.up();
   await page.locator('.org-canvas [data-person="salem.ui"]').waitFor();
   await db.exec('reset role');let rows=[];for(let i=0;i<40;i++){rows=(await db.query('select x,y from mawatheeq_private.team_layout')).rows;if(rows.length)break;await page.waitForTimeout(100)}
   assert.equal(rows.length,1,'Its place is kept');assert.ok(rows[0].x%20===0&&rows[0].y%20===0,'On the grid');
   assert.equal((await db.query('select count(*)::int n from mawatheeq_private.team_lines')).rows[0].n,0,'Nobody under anybody');await db.exec('set role anon');}
  // The board fits the screen: the page itself does not scroll past it, and the board stays inside the page's card.
  {const m=await page.evaluate(()=>{const b=document.querySelector('.org-tree').getBoundingClientRect(),c=document.querySelector('.office-staff').getBoundingClientRect();return {page:document.scrollingElement.scrollHeight-innerHeight,inside:b.bottom<=c.bottom+1}});
   assert.ok(m.page<=2,'No page scroll past the board ('+m.page+')');assert.ok(m.inside,'Inside the card');await page.screenshot({path:artifacts+'/team-board-fits.png'});}
  // Online: salem.ui's app said it is open a moment ago, so his box has a green dot and his panel says «متصل الآن».
  await db.exec('reset role');await db.query("insert into mawatheeq_private.presence(user_id,last_seen) select id,now() from mawatheeq_private.accounts where username='salem.ui' on conflict (user_id) do update set last_seen=now()");await db.exec('set role anon');
  // A branch: an empty holder box named at will («فرع جديد», renamed «فرع الكويت»), removed again.
  await page.getByRole('button',{name:'إضافة فرع',exact:true}).click();{const bd=page.getByRole('dialog');assert.equal(await bd.getByLabel('اسم الفرع').inputValue(),'فرع جديد');
   await bd.getByLabel('اسم الفرع').fill('فرع الكويت');await bd.getByRole('button',{name:'إضافة الفرع',exact:true}).click();await bd.waitFor({state:'hidden'});}
  await page.locator('.org-branch[data-area="فرع الكويت"]').waitFor();
  // Everything in a branch sits inside one box drawn around it: salem.ui dropped into the branch is inside that box.
  await page.locator('.org-canvas [data-person="salem.ui"]').dragTo(page.locator('.org-branch[data-area="فرع الكويت"]'));await page.getByText(/تحت فرع|تحت قسم «فرع الكويت»/).first().waitFor();
  {let z=null,p=null;for(let i=0;i<30;i++){z=await page.locator('.org-zones rect').first().boundingBox().catch(()=>null);p=await page.locator('.org-canvas [data-person="salem.ui"]').boundingBox();if(z&&p&&p.y+p.height<=z.y+z.height)break;await page.waitForTimeout(100)}
   assert.ok(z&&p.x>=z.x&&p.x+p.width<=z.x+z.width&&p.y>=z.y&&p.y+p.height<=z.y+z.height,'Inside the branch\'s box');await page.locator('.org-zoom').getByRole('button',{name:'ملاءمة الهيكل للشاشة'}).click();await page.waitForTimeout(500);await page.screenshot({path:artifacts+'/team-branch-zone.png'});await page.locator('.org-zoom-value').click();}
  // Kept after a reload: the page reads back where every box was put.
  await page.reload();await page.getByRole('heading',{name:'فريق المكتب والصلاحيات'}).waitFor();await page.locator('.org-tree-wrap').waitFor();
  await page.locator('.org-canvas [data-person="salem.ui"]').waitFor({timeout:8000});
  await page.locator('.org-canvas [data-person="salem.ui"] .org-online').waitFor();await page.locator('.org-branch[data-area="فرع الكويت"]').waitFor();
  await page.locator('.org-canvas [data-person="salem.ui"]').click();await page.locator('.org-panel').getByText('متصل الآن').waitFor();await page.locator('.org-panel').getByRole('button',{name:'إغلاق'}).click();
  await page.screenshot({path:artifacts+'/team-online-branch.png'});
  await page.locator('.org-branch[data-area="فرع الكويت"]').click();page.once('dialog',d=>void d.accept());await page.getByRole('dialog').getByRole('button',{name:'حذف الفرع'}).click();await page.locator('.org-branch').waitFor({state:'detached'});
  // The tree as a map: the wheel zooms (around the pointer), the buttons too, and dragging an empty spot moves it.
  {const zv=page.locator('.org-zoom-value');await page.locator('.org-zoom').getByRole('button',{name:'تصغير'}).click();assert.notEqual(await zv.innerText(),'100٪');
   const view=page.locator('.org-tree'),t=await view.boundingBox();await page.mouse.move(t.x+t.width/2,t.y+120);await page.mouse.wheel(0,-300);
   await page.waitForTimeout(150);const z1=await zv.innerText();await page.mouse.wheel(0,600);await page.waitForTimeout(150);assert.notEqual(await zv.innerText(),z1,'The wheel zooms');
   await zv.click();assert.equal(await zv.innerText(),'100٪');
   await page.locator('.org-zoom').getByRole('button',{name:'تكبير'}).click();await page.locator('.org-zoom').getByRole('button',{name:'تكبير'}).click();
   const before=await view.evaluate(e=>[e.scrollLeft,e.scrollTop]);const y0=Math.min(t.y+t.height,page.viewportSize().height)-30;await page.mouse.move(t.x+t.width/2,y0);await page.mouse.down();await page.mouse.move(t.x+t.width/2-200,y0-150,{steps:6});await page.mouse.up();
   assert.notDeepEqual(await view.evaluate(e=>[e.scrollLeft,e.scrollTop]),before,'Dragging an empty spot moves the tree');
   await zv.click();}
  await box('salem.ui').dragTo(box('ui_clerk'));await page.getByText(/يتبع الآن/).waitFor();
  await under(await nodeOf('salem.ui'),await nodeOf('ui_clerk'));
  // A block of people is dragged by its frame as a whole: its place is kept (as an offset from its head), its people with it.
  {const clerk=await nodeOf('ui_clerk'),frame=tree.locator(`[data-group="${clerk}"]`);await frame.evaluate(e=>e.scrollIntoView({block:'center',inline:'center'}));await page.waitForTimeout(200);
   const f=await frame.boundingBox(),before=await box('salem.ui').boundingBox();
   await page.mouse.move(f.x+4,f.y+4);await page.mouse.down();await page.mouse.move(f.x+184,f.y+124,{steps:8});await page.mouse.up();
   await db.exec('reset role');let rows=[];for(let i=0;i<40;i++){rows=(await db.query("select node from mawatheeq_private.team_layout where node like 'g:%'")).rows;if(rows.length)break;await page.waitForTimeout(100)}await db.exec('set role anon');
   assert.deepEqual(rows,[{node:'g:'+clerk}],'The block keeps its place');
   let after=before;for(let i=0;i<30;i++){after=await box('salem.ui').boundingBox();if(Math.abs(after.x-before.x)>100)break;await page.waitForTimeout(100)}
   assert.ok(Math.abs(after.x-before.x)>100&&Math.abs(after.y-before.y)>60,'Its people moved with it');
   await page.screenshot({path:artifacts+'/team-board-block.png'});}
  // Let go on the edge of another box (not its middle): never one inside the other, the nearest free spot instead;
  // «إعادته لمكانه التلقائي» puts him back in his block.
  {const c=await box('ui_clerk').boundingBox(),s0=await box('salem.ui').boundingBox();await page.mouse.move(s0.x+s0.width/2,s0.y+s0.height/2);await page.mouse.down();
   await page.mouse.move(c.x+c.width*0.92,c.y+c.height*0.5,{steps:10});await page.mouse.up();await page.waitForTimeout(600);
   const S=await box('salem.ui').boundingBox(),C=await box('ui_clerk').boundingBox();
   assert.ok(S.x>=C.x+C.width-1||S.x+S.width<=C.x+1||S.y>=C.y+C.height-1||S.y+S.height<=C.y+1,'Not on top of each other');
   await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from mawatheeq_private.team_lines t join mawatheeq_private.accounts a on a.id=t.user_id where a.username=$1 and t.manager_id is not null',['salem.ui'])).rows[0].n,1,'Still under ui_clerk');await db.exec('set role anon');
   // His head gathers his people back into one frame (salem.ui was put on his own spot).
   await box('ui_clerk').click();await page.locator('.org-panel').getByRole('button',{name:'جمع فريقه في إطار واحد (1)'}).click();
   await page.locator('.org-panel').getByRole('button',{name:/جمع فريقه/}).waitFor({state:'detached'});await under(await nodeOf('salem.ui'),await nodeOf('ui_clerk'));
   assert.ok(await tree.locator(`[data-group="${await nodeOf('ui_clerk')}"]`).count(),'Back in the frame');
   await page.locator('.org-panel').getByRole('button',{name:'إغلاق'}).click();}
  assert.match(await box('ui_clerk').innerText(),/مسؤول عن شخص واحد/);
  await db.exec('reset role');const line=(await db.query("select a.username u,m.username boss from mawatheeq_private.team_lines t join mawatheeq_private.accounts a on a.id=t.user_id join mawatheeq_private.accounts m on m.id=t.manager_id")).rows;await db.exec('set role anon');
  assert.deepEqual(line,[{u:'salem.ui',boss:'ui_clerk'}],'Saved');
  await page.screenshot({path:artifacts+'/team-tree.png'});
  await box('ui_clerk').click();const card=page.locator('.org-panel');await card.getByText(/مسؤول عن شخص واحد/).waitFor();
  for(const b of ['تعديل الصلاحيات','كلمة المرور','الدور الوظيفي'])await card.getByRole('button',{name:b,exact:true}).waitFor();
  await page.waitForTimeout(400);await page.screenshot({path:artifacts+'/team-person-card.png'});
  // Whether his team's daily reports wait for him before they reach the cases (owner, 26 December 2026): only someone with people under him has it.
  {const confirms=card.getByRole('checkbox',{name:/يعتمد تقارير فريقه قبل تسجيلها في القضايا/});assert.equal(await confirms.isChecked(),false);await confirms.click();await page.locator('[data-sonner-toast]').getByText(/تنتظر اعتماده الآن/).waitFor();
   await card.getByText(/ويعتمد تقاريرهم/).waitFor();assert.equal(await confirms.isChecked(),true);await page.screenshot({path:artifacts+'/team-person-confirms.png'});
   await confirms.click();await page.locator('[data-sonner-toast]').getByText(/عند إرسالها/).waitFor();assert.equal(await confirms.isChecked(),false);}
  const up=card.getByRole('combobox').first();await up.click();await up.fill('salem');
  assert.equal(await page.getByRole('option',{name:/salem\.ui/}).count(),0,'Nobody reports to someone under them');
  await page.keyboard.press('Escape');await page.keyboard.press('Escape');await card.waitFor({state:'hidden'}).catch(()=>{});
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:artifacts+'/team-tree-mobile.png'});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),true,'No page-wide sideways scroll');await page.setViewportSize({width:1440,height:1000});
  // «الأقسام»: a section «المحامون» picked as lawyers' work, under ui_clerk; salem.ui dragged into it; ui_clerk still
  // oversees him through it; removing the section puts salem.ui back under ui_clerk.
  await page.getByRole('button',{name:'إضافة قسم',exact:true}).click();const ad=page.getByRole('dialog');
  await ad.getByRole('radio',{name:'محامٍ',exact:true}).click();assert.equal(await ad.getByLabel('اسم القسم').inputValue(),'المحامون','Named after the work');
  const where=ad.getByRole('combobox',{name:'مكان القسم'});await where.click();await where.fill('ui_clerk');await page.getByRole('option',{name:/ui_clerk/}).click();
  await page.waitForTimeout(300);await page.screenshot({path:artifacts+'/team-area-dialog.png'});
  await ad.getByRole('button',{name:'إضافة القسم',exact:true}).click();await ad.waitFor({state:'hidden'});
  const area=tree.locator('.org-area[data-area="المحامون"]');await area.waitFor();
  // He already has a place (under ui_clerk): dropped on a section, he is asked to move there or be added to it too.
  await box('salem.ui').dragTo(area);await page.getByRole('dialog').getByRole('button',{name:/إضافته إلى قسم «المحامون» أيضاً/}).waitFor();
  await page.getByRole('dialog').getByRole('button',{name:/نقله إلى قسم «المحامون»/}).click();await page.getByText(/تحت قسم «المحامون» الآن/).waitFor();
  await under(await nodeOf('salem.ui'),await tree.locator('.org-area[data-area="المحامون"]').getAttribute('data-node'));
  assert.match(await box('ui_clerk').innerText(),/مسؤول عن شخص واحد/,'Oversees him through the section');
  await page.screenshot({path:artifacts+'/team-tree-area.png'});
  await db.exec('reset role');const inArea=(await db.query("select a.username u,t.manager_id,ar.name from mawatheeq_private.team_lines t join mawatheeq_private.accounts a on a.id=t.user_id join mawatheeq_private.team_areas ar on ar.id=t.area_id")).rows;await db.exec('set role anon');
  assert.deepEqual(inArea,[{u:'salem.ui',manager_id:null,name:'المحامون'}]);
  await area.click();page.once('dialog',d=>void d.accept());await page.getByRole('dialog').getByRole('button',{name:'حذف القسم',exact:true}).click();await page.getByText('حُذف القسم.').waitFor();
  await under(await nodeOf('salem.ui'),await nodeOf('ui_clerk'));
  // Sections for the workspaces: in «السكرتارية» salem.ui opens the secretary workspace alone (saved through the
  // permission save, his sessions ended); moved into «القضايا» he opens the cases workspace again.
  const pagesOf=async u=>{await db.exec('reset role');const r=(await db.query("select ma.permissions->'sections' s from mawatheeq_private.member_access ma join mawatheeq_private.accounts a on a.id=ma.user_id where a.username=$1",[u])).rows[0].s;await db.exec('set role anon');return r};
  // Workspace changes ask nothing (the owner asked): any browser question from here to the end of this step fails the test.
  const noAsk=d=>{throw new Error('Unexpected question: '+d.message())};page.on('dialog',noAsk);
  const ws=n=>tree.locator(`.org-area[data-area="${n}"]`);await ws('السكرتارية').waitFor();
  await box('salem.ui').dragTo(ws('السكرتارية'));await page.getByRole('dialog').getByRole('button',{name:/نقله إلى قسم «السكرتارية»/}).click();await page.getByText(/السكرتارية فقط/).first().waitFor();
  assert.deepEqual((await pagesOf('salem.ui')).filter(x=>x!=='daily'),['secretary'],'Only the secretary workspace');
  await page.screenshot({path:artifacts+'/team-tree-workspaces.png'});
  await box('salem.ui').dragTo(ws('القضايا'));await page.getByRole('dialog').getByRole('button',{name:/نقله إلى قسم «القضايا»/}).click();await page.getByText(/حُدّثت صفحاته/).last().waitFor();
  await page.waitForFunction(()=>true);let legal=[];for(let i=0;i<30;i++){legal=await pagesOf('salem.ui');if(legal.includes('cases'))break;await page.waitForTimeout(100)}
  assert.ok(legal.includes('cases')&&!legal.includes('secretary'),'Back to the cases workspace alone');
  // More than one workspace: ui_clerk goes into «المحاسبة», then is added to «السكرتارية» and «الموارد البشرية» as well
  // (the drop asks: move there, or add there too); his pages are the three; lines run from him to the extra sections,
  // and stand out when he is selected; taking one away removes its workspace.
  const waitPages=async(u,ok)=>{let v=[];for(let i=0;i<50;i++){v=await pagesOf(u);if(ok(v))return v;await page.waitForTimeout(100)}return v};
  await box('ui_clerk').dragTo(ws('المحاسبة'));
  assert.deepEqual((await waitPages('ui_clerk',v=>v.includes('accounting'))).filter(x=>x!=='daily'),['accounting']);
  for(const n of ['السكرتارية','الموارد البشرية']){await box('ui_clerk').dragTo(ws(n));const ch=page.getByRole('dialog');await ch.getByRole('button',{name:new RegExp('إضافته إلى قسم «'+n+'» أيضاً')}).waitFor();
   if(n==='السكرتارية'){await page.waitForTimeout(300);await page.screenshot({path:artifacts+'/team-extra-choice.png'})}
   await ch.getByRole('button',{name:new RegExp('إضافته إلى قسم «'+n+'» أيضاً')}).click();await page.getByText(new RegExp(`في قسم «${n}» أيضاً الآن`)).waitFor()}
  assert.deepEqual((await waitPages('ui_clerk',v=>v.includes('hr'))).filter(x=>x!=='daily').sort(),['accounting','hr','secretary'],'Three workspaces');
  assert.equal(await tree.locator('.org-links > path.area').count(),2,'A line to each extra section');
  await box('ui_clerk').click();await page.locator('.org-panel').waitFor();assert.equal(await tree.locator('.org-links > path.area.on').count(),2,'His lines stand out');
  await page.waitForTimeout(300);await page.screenshot({path:artifacts+'/team-extra-lines.png'});
  {const m=await page.evaluate(()=>{const p=document.querySelector('.org-panel').getBoundingClientRect(),c=document.querySelector('.office-staff').getBoundingClientRect();return {inside:p.bottom<=c.bottom+1,page:document.scrollingElement.scrollHeight-innerHeight}});
   assert.ok(m.inside,'The panel stays inside the card');assert.ok(m.page<=2,'No page scroll with the panel open ('+m.page+')');}
  await page.locator('.org-panel').getByRole('button',{name:'إغلاق'}).click();await page.waitForTimeout(200);await page.screenshot({path:artifacts+'/team-extra-lines-quiet.png'});await box('ui_clerk').click();await page.locator('.org-panel').waitFor();
  await page.locator('.org-panel').getByRole('button',{name:'إخراجه من قسم «السكرتارية»'}).click();
  assert.deepEqual((await waitPages('ui_clerk',v=>!v.includes('secretary'))).filter(x=>x!=='daily').sort(),['accounting','hr']);
  await page.keyboard.press('Escape');await page.locator('.org-panel').waitFor({state:'detached'});
  // A second boss: salem.ui (in «القضايا») dropped on ui_clerk answers to him as well: a dotted line ending in a circle.
  await box('salem.ui').dragTo(box('ui_clerk'));await page.getByRole('dialog').getByRole('button',{name:/يتبع (?:ui_clerk|موظف تجريبي) أيضاً/}).click();
  await page.getByText(/يتبع (?:ui_clerk|موظف تجريبي) أيضاً الآن/).waitFor();await tree.locator('.org-links > path.boss').waitFor();
  // Still there after a reload: the second boss's line and the extra section's line.
  await page.reload();await page.locator('.org-tree-wrap').waitFor();await tree.locator('.org-links > path.boss').waitFor({timeout:8000});await tree.locator('.org-links > path.area').first().waitFor();
  // Which way a branch grows: «القضايا» to the right.
  await tree.locator('.org-area[data-area="القضايا"]').click();const ae=page.getByRole('dialog');await ae.getByRole('radio',{name:'→ يمين'}).click();
  await db.exec('reset role');let flow=[];for(let i=0;i<40;i++){flow=(await db.query('select dir from mawatheeq_private.team_flow')).rows;if(flow.length)break;await page.waitForTimeout(100)}await db.exec('set role anon');
  assert.deepEqual(flow,[{dir:'right'}]);await page.keyboard.press('Escape');await ae.waitFor({state:'hidden'}).catch(()=>{});
  {const s=await tree.locator('.org-area[data-area="القضايا"]').boundingBox(),p=await box('salem.ui').boundingBox();assert.ok(p.x>s.x+s.width,'His team grows to the right');}
  await box('ui_clerk').click();await page.locator('.org-panel').waitFor();await page.waitForTimeout(400);await page.screenshot({path:artifacts+'/team-board.png'});
  await page.locator('.org-panel').getByRole('button',{name:'إغلاق'}).click();await page.locator('.org-zoom').getByRole('button',{name:'ملاءمة الهيكل للشاشة'}).click();await page.waitForTimeout(400);await page.screenshot({path:artifacts+'/team-board-fit.png'});await page.locator('.org-zoom-value').click();
  page.off('dialog',noAsk);
  await page.getByRole('tab',{name:'القائمة',exact:true}).click();}
 // Every page in the side list can be hidden, the day's page and «ملفاتي الورقية» too: gone from that account's menu.
 {await page.getByRole('button',{name:'تطبيق على عدة حسابات',exact:true}).click();const dlg=page.getByRole('dialog');
  for(const name of ['مهام اليوم والتقرير','ملفاتي الورقية'])await dlg.getByRole('radiogroup',{name}).getByRole('radio',{name:'مخفي'}).click();
  await dlg.getByRole('button',{name:'إلغاء الكل',exact:true}).click();await dlg.locator('.bulk-list label',{hasText:'salem.ui'}).locator('input').check();
  page.once('dialog',d=>void d.accept());await dlg.getByRole('button',{name:/^تطبيق على الحسابات المحددة/}).click();await dlg.waitFor({state:'hidden'});
  page.once('dialog',d=>void d.accept());await page.getByRole('row').filter({has:page.getByText('salem.ui',{exact:true})}).getByRole('button',{name:'الدخول بحسابه',exact:true}).first().click();
  await page.locator('.switch-banner').getByText('salem.ui',{exact:true}).waitFor();const side=page.locator('[data-sidebar="sidebar"]');await side.getByRole('button',{name:/^سجل الأحكام/}).waitFor();
  assert.equal(await side.getByRole('button',{name:'مهام اليوم والتقرير',exact:true}).count(),0,'The day page is hidden');assert.equal(await side.getByRole('button',{name:'ملفاتي الورقية',exact:true}).count(),0,'Paper files are hidden');
  assert.equal(await page.locator('.paper-slot button').count(),0,'No paper files icon either');
  await page.locator('.switch-banner').getByRole('button',{name:'العودة إلى حسابي',exact:true}).click();await page.locator('.switch-banner').waitFor({state:'detached'});await page.getByRole('heading',{name:'فريق المكتب والصلاحيات'}).waitFor();}
 // The lawyer's account follows his name on the cases: «قضاياه فقط» is selected and new cases are included.
 await page.getByRole('row').filter({has:page.getByText('salem.ui',{exact:true})}).getByText(/قضاياه فقط: 5 قضية/).waitFor();
 await page.getByLabel('بحث في فريق المكتب').fill('سالم');assert.equal(await page.locator('.office-staff tbody tr:visible').count(),1,'Staff search finds the lawyer by name');await page.getByLabel('بحث في فريق المكتب').fill('');
 await page.getByRole('row').filter({has:page.getByText('salem.ui',{exact:true})}).getByRole('button',{name:'تعديل الصلاحيات',exact:true}).click();
 await page.getByRole('checkbox',{name:'محامٍ',exact:true,checked:true}).waitFor();await nav('القضايا التي يراها');
 assert.equal(await page.getByRole('radio',{name:/قضاياه فقط/}).isChecked(),true,'Bulk lawyer accounts see their own cases by name');
 assert.equal(await page.getByRole('checkbox',{name:'قضايا سالم تجريبي'}).isChecked(),true);
 await page.getByText(/يرى 5 قضية الآن/).waitFor();await page.screenshot({path:artifacts+'/lawyer-scope.png'});
 // A fixed filter made with the register's own filters (owner, 30 November 2026): the count follows the choice, and the
 // server keeps it with the matching cases.
 {const dlg=page.getByRole('dialog');await dlg.getByRole('radio',{name:/تصفية ثابتة/}).click();await dlg.getByText('اختر عاملاً واحداً على الأقل',{exact:false}).waitFor();
  await dlg.getByLabel('نوع الحكم',{exact:true}).selectOption('حكم أول درجة');const shown=dlg.locator('.fixed-filter-bar').getByText(/يرى \d+ قضية من \d+ الآن/);await shown.waitFor();const count=Number((await shown.innerText()).match(/يرى (\d+)/)[1]);assert.ok(count>0);
  assert.equal(await dlg.getByLabel('الجلسات',{exact:true}).count(),0,'The next session changes by the day: not a fixed filter');
  await page.screenshot({path:artifacts+'/fixed-filter.png'});await go('حفظ الصلاحيات وإنهاء الجلسات');await dlg.waitFor({state:'hidden'});
  await db.exec('reset role');const fixed=(await db.query("select ma.permissions p from mawatheeq_private.member_access ma join mawatheeq_private.accounts a on a.id=ma.user_id where a.username='salem.ui'")).rows[0].p;await db.exec('set role anon');
  assert.deepEqual(fixed.caseFilters,{judgmentType:'حكم أول درجة'});assert.equal(fixed.caseIds.length,count,'The server gives it the cases the editor counted');assert.equal(fixed.lawyerNames,undefined);}
 // Delegated admin: «مدير» ticks every power that can be given; the full backup is not among them (the owner's alone).
 await go('إضافة موظف');await page.getByLabel('اسم المستخدم الجديد',{exact:true}).fill('ui_deputy');await page.getByLabel('كلمة المرور',{exact:true}).fill('Deputy-synthetic-123');
 await nav('الدور الوظيفي');await page.getByRole('checkbox',{name:/^مدير/}).click();await nav('العمليات والإدارة');
 for(const p of ['إدارة الموظفين والصلاحيات','الاعتماد وتصحيح الدرجات','إعدادات المكتب والاستيراد','مراجعة المحادثات والتعليقات'])assert.equal(await page.getByRole('checkbox',{name:new RegExp('^'+p)}).isChecked(),true,'Manager gets '+p);
 assert.equal(await page.getByRole('checkbox',{name:/^النسخة الكاملة للبيانات/}).count(),0,'The full backup cannot be given to a staff account');await page.screenshot({path:artifacts+'/admin-powers.png'});
 await go('حفظ الحساب');await go('تم');await page.getByRole('row').filter({has:page.getByText('ui_deputy',{exact:true})}).getByText(/مسؤول: .*إدارة الموظفين والصلاحيات/).waitFor();
 {const ctx2=await browser.newContext({viewport:{width:1360,height:900},reducedMotion:'reduce'});const dep=await ctx2.newPage();await configurePage(dep);
  await dep.goto(base);await dep.getByLabel('اسم المستخدم',{exact:true}).fill('ui_deputy');await dep.getByLabel('كلمة المرور',{exact:true}).fill('Deputy-synthetic-123');await dep.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();
  await dep.getByRole('button',{name:'فتح فريق المكتب'}).click();await dep.getByRole('heading',{name:'فريق المكتب والصلاحيات'}).waitFor();
  await dep.locator('.org-tree').waitFor();await dep.getByRole('tab',{name:'القائمة',exact:true}).click();
  const ownerRow=dep.getByRole('row').filter({has:dep.getByText('ui_owner',{exact:true})});assert.equal(await ownerRow.getByRole('button').count(),0,'The owner account cannot be managed by an admin');
  await dep.getByRole('row').filter({has:dep.getByText('ui_deputy',{exact:true})}).getByText(/حسابك/).waitFor();
  await dep.getByRole('row').filter({has:dep.getByText('ui_clerk',{exact:true})}).getByRole('button',{name:'تعديل الصلاحيات',exact:true}).click();
  assert.equal(await dep.getByRole('checkbox',{name:/^النسخة الكاملة للبيانات/}).count(),0,'No admin can grant the full backup');
  await dep.screenshot({path:artifacts+'/admin-deputy.png'});await dep.keyboard.press('Escape');
  // Office settings stay in the cases workspace, without backups for an admin lacking that power.
  await dep.evaluate(()=>{sessionStorage.setItem('mawatheeq.workspace.v1','legal');location.hash='settings'});await dep.reload();await dep.getByRole('heading',{name:'مدد احتساب المواعيد'}).waitFor();
  assert.equal(await dep.getByRole('heading',{name:'نسخة كاملة للبيانات'}).count(),0,'The full backup is the owner\'s alone');assert.equal(await dep.getByRole('heading',{name:'فريق المكتب والصلاحيات'}).count(),0);await ctx2.close();}
 // «استيراد القضايا من Excel» from a newer workbook: preview first, then new judgments, filled blanks and a review list.
 {const X=require(require.resolve('xlsx',{paths:[process.cwd()]}));const w=X.utils.book_new();
  X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([['معرف السجل الداخلي','الكود','إدخال الرقم الآلي','الموكل','الخصم','نوع الحكم','حالة الحكم','تاريخ الحكم','تاريخ استلام الصيغة التنفيذية','تاريخ إعلان الصيغة'],
   ['R0004','TEST-3','1003','شركة اختبار الواجهة','خصم تجريبي 3','حكم استئناف','لصالحنا','1/9/2026','5/9/2026',''],
   ['R0005','TEST-4','1004','شركة اختبار الواجهة','خصم تجريبي 4','حكم أول درجة','لصالحنا','1/9/2026','','1/9/20256'],
   ['','UI-NEW','7777','موكل جديد تجريبي','خصم جديد','حكم أول درجة','لصالحنا','1/10/2026','',''],
   [],['الكود','الرقم الآلي','تاريخ الحكم','الموكل'],['X','8888','2026-01-01','صف مساعد لا يُستورد']]),'الأحكام');
  await openLegal('settings');await page.locator('input.upload-input').setInputFiles({name:'synthetic-cases.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(X.write(w,{type:'array',bookType:'xlsx'}))});
  const dlg=page.getByRole('dialog');await dlg.getByText('حكم جديد يُضاف').waitFor();
  const stat=async label=>dlg.locator('.import-summary>div').filter({hasText:label}).locator('b').innerText();
  assert.equal(await stat('حكم جديد يُضاف'),'1');assert.equal(await stat('صف فيه تاريخ غير صالح'),'1');assert.equal(await stat('قيمة مختلفة للمراجعة'),'2','The judgment type and the bad date are listed, not applied');
  await dlg.getByText('UI-NEW').waitFor();await page.screenshot({path:artifacts+'/workbook-import.png'});
  await dlg.getByRole('button',{name:'تطبيق الاستيراد'}).click();await dlg.waitFor({state:'detached'});await page.getByText(/أُضيف 1 حكم/).first().waitFor();
  await db.exec('reset role');const got=(await db.query("select payload from public.mawatheeq_cases where id='ui-case-3'")).rows[0].payload;
  const added=(await db.query("select count(*)::int n from public.mawatheeq_cases where payload->>'code'='UI-NEW'")).rows[0].n,helper=(await db.query("select count(*)::int n from public.mawatheeq_cases where payload->>'autoNumber'='8888'")).rows[0].n;await db.exec('set role anon');
  assert.equal(got.copyDate,'2026-09-05','Empty field filled');assert.equal(got.type,'حكم أول درجة','Website value kept');assert.match(got.importReview,/حكم استئناف/);
  assert.equal(added,1,'New judgment added');assert.equal(helper,0,'Helper table rows are not imported');}
 assert.deepEqual(errors,[]);console.log('Passed office UI: workbook import preview/apply (new rows, filled blanks, review list, bad dates, helper tables skipped), lawyer accounts following their name on the cases, owner switch-to-user and return, generated passwords, account rename and permanent staff password, form-only case entry, PDF-free source approval, stale approval, audit history, analytics links/refresh, pagination, task completion, linked hearings, party search, admin grants on creation/edit, selected-case isolation, hidden sections/direct hash denial, read-only forms, restricted edits, revoked active sessions, mobile layout, and no runtime errors.');
}catch(e){await page.screenshot({path:artifacts+'/office-ui-failure.png',fullPage:true});console.error(await page.locator('body').innerText());throw e}
finally{await browser.close();await db.close()}
