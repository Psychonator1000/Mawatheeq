// Synthetic end-to-end test. Run the Pages dev server on 127.0.0.1:4175 first.
// Uses an isolated in-memory database and browser; never contacts the real backend.
import {supportFilterSelects} from './filter-select-helper.mjs';
import {classicLook} from './classic-look.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createFilesServer} from '../public/helper/mawatheeq-files.mjs';
import {createRequire} from 'node:module';
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.env.PLAYWRIGHT_MODULES_PATH||process.cwd()]}));
const artifacts=(process.env.OFFICE_TEST_ARTIFACTS||'/tmp/mawatheeq-office-ui')+'/workspaces';fs.mkdirSync(artifacts,{recursive:true});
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
for(let i=0;i<25;i++)await rpc('mawatheeq_local_request',[login.token,'save_case',JSON.stringify({case:{id:'ui-case-'+i,code:'TEST-'+i,...(i===3?{code2:'1015',code2Letter:'و'}:{}),autoNumber:String(1000+i),client:'شركة اختبار الواجهة',clientGroup:'شركة اختبار الواجهة',opponent:'خصم تجريبي '+i,date:'2026-09-01',type:i===0?'':'حكم أول درجة',outcome:'لصالحنا',ruling:'حكم تجريبي لا يمثل بيانات حقيقية',notificationDate:'2026-09-10',appealConfirmation:'لا يوجد',procedures:[],revision:0}})]);
// A UTF-8 locale, as on the office's computers: Chromium on Linux names Arabic downloads «download» without one.
const browser=classicLook(await chromium.launch({headless:true,args:['--no-sandbox'],env:{...process.env,LANG:'C.UTF-8',LC_ALL:'C.UTF-8'},...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})}));
const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
const page=await context.newPage();const errors=[];const calls=[];
supportFilterSelects(page.locator('body'));
// While on, the counts of the orders being read are answered as if asked for before or after the reading, never during it.
let hideCounts=false;
async function configurePage(page){
page.on('pageerror',e=>{errors.push(e.message);if(process.env.UI_DEBUG)console.log('PAGEERROR',e.stack)});
await page.route('**/app-config.json',route=>route.fulfill({json:{supabaseUrl:'https://office-fixture.supabase.co',supabasePublishableKey:'sb_publishable_synthetic'}}));
await page.route('https://office-fixture.supabase.co/**',async route=>{
 const req=route.request();const url=new URL(req.url());
 if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
 const name=url.pathname.split('/').pop();const body=req.postDataJSON();calls.push({name,action:body?.p_action});
 if(!['mawatheeq_local_login','mawatheeq_appearance_request','mawatheeq_ticket_request','mawatheeq_passkey_request','mawatheeq_local_request','mawatheeq_client_request','mawatheeq_office_request','mawatheeq_paper_request','mawatheeq_department_request','mawatheeq_books_request','mawatheeq_finance_request','mawatheeq_files_request','mawatheeq_files_bridge','mawatheeq_night_request','mawatheeq_reception_request','mawatheeq_consultation_request'].includes(name))return route.fulfill({status:400,json:{message:'Unexpected synthetic endpoint'}});
 const args=name==='mawatheeq_local_login'?[body.p_username,body.p_password]:name==='mawatheeq_files_bridge'?[body.p_key,body.p_action,JSON.stringify(body.p_data||{})]:[body.p_token,body.p_action,JSON.stringify(body.p_data||{})];
 try{await route.fulfill({json:await rpc(name,args)})}catch(e){await route.fulfill({status:400,json:{message:e.message,code:e.code||'P0001'}})}
});
await page.route('https://office-fixture.supabase.co/**',async route=>{const body=route.request().postDataJSON?.call(route.request())||null;
 if(hideCounts&&body?.p_action==='reading_state'&&!body.p_data?.delivery)return route.fulfill({json:{deliveries:[]},headers:{'access-control-allow-origin':'*'}});
 return route.fallback()});
}
await configurePage(page);
// The dev server by default; UI_BASE points the same test at a production build (vite preview).
const base=process.env.UI_BASE||'http://127.0.0.1:4175/Mawatheeq/';
const click=async name=>page.getByRole('button',{name,exact:true}).first().click();
const field=async(label,value)=>page.getByRole('dialog').getByLabel(label,{exact:true}).fill(value);
const dept=(workspace,action,data={})=>rpc('mawatheeq_department_request',[login.token,action,JSON.stringify({workspace,...data})]);
const screen=async name=>page.screenshot({path:artifacts+'/'+name+'.png',fullPage:true});
async function enter(name){await click('فتح '+name);await page.locator('.department-topbar .department-brand').waitFor();}
async function switchTo(name){await page.getByRole('button',{name:/^حساب /}).click();await click('تغيير مساحة العمل');await click('فتح '+name);}
async function pickToday(label){await page.getByRole('dialog').getByRole('button',{name:label,exact:true}).click();await page.locator('.date-popover').getByRole('button',{name:'اليوم',exact:true}).click();}
// A paper opens as it will print («معاينة Word قبل التنزيل»), named after the opposite party, then downloads clean.
async function wordXml(download){const chunks=[];for await(const chunk of await download.createReadStream())chunks.push(chunk);const PizZip=(await import('pizzip')).default;return new PizZip(Buffer.concat(chunks)).file('word/document.xml').asText()}
async function downloadWord(button,expected,name){
 await click(button);const dlg=page.getByRole('dialog',{name:'معاينة Word قبل التنزيل'});await dlg.locator('.word-edit').first().waitFor();
 assert.equal(await dlg.getByLabel('اسم ملف Word',{exact:true}).inputValue(),name,'The paper is named after the opposite party');
 const promise=page.waitForEvent('download');await dlg.getByRole('button',{name:'تنزيل Word'}).click();const download=await promise;
 assert.equal(download.suggestedFilename(),name+'.docx');const xml=await wordXml(download);
 assert.ok(xml.includes(expected),'Word contains entered party data');assert.equal(xml.includes('{{'),false,'No unresolved template placeholders');
 await dlg.getByRole('button',{name:'إغلاق'}).last().click();await dlg.waitFor({state:'detached'});
 return xml;
}
try{
 await page.goto(base);await page.getByLabel('اسم المستخدم',{exact:true}).fill('ui_owner');await page.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');await click('فتح مساحة العمل');
 await page.getByRole('heading',{name:'اختر مساحة عملك',exact:true}).waitFor();assert.equal(await page.locator('.workspace-option').count(),9,'Eight workspaces (reception included) and the owner-only «فريق المكتب» page');
 await screen('chooser-desktop');await page.setViewportSize({width:390,height:844});await screen('chooser-mobile');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);await page.setViewportSize({width:1440,height:1000});
 // «سجل الاستشارات» (owner, 24 December 2026): written with the office form's lines, answered, printed, and counted in the report.
 await enter('الاستقبال');await click('سجل الاستشارات');await page.getByText('لا استشارات مسجلة بعد').waitFor();
 await click('استشارة جديدة');await field('اسم العميل','عميل استشارة تجريبي');await field('موضوع الاستشارة','مراجعة عقد توريد تجريبي');assert.equal(await page.getByRole('dialog').getByLabel('رقم الاستشارة',{exact:true}).getAttribute('placeholder'),'450');
 await field('المكلف بالاستشارة','أ. سالم');await field('وقت الاستشارة (ساعات)','1.5');await click('حفظ');
 {const line=page.locator('.consult-lines .story-row',{hasText:'عميل استشارة تجريبي'});await line.getByText('جديدة',{exact:true}).waitFor();
  await line.getByRole('button',{name:'رد المكلف'}).click();await click('حفظ');await line.getByText('قيد المتابعة',{exact:true}).waitFor();
  await line.getByRole('button',{name:'رُد على العميل'}).click();await click('حفظ');await line.getByText('رُد في اليوم نفسه').waitFor();
  await page.evaluate(()=>{window.__mawatheeqPrint=h=>{window.__consult=h}});await line.getByRole('button',{name:'طباعة استمارة 450'}).click();
  const form=await page.evaluate(()=>window.__consult);assert.ok(['استمارة استشارة قانونية','عميل استشارة تجريبي','ساعة ونصف','450'].every(x=>form.includes(x)),'The form is filled');
  await click('تقرير الاستشارات');await page.locator('.consult-box[aria-label="المكلفون بالاستشارات"]').getByText('سالم',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+2),true,'The report fits the screen');await screen('consultations-report');await page.evaluate(()=>{delete window.__mawatheeqPrint});}
 await switchTo('السكرتارية');await click('إضافة مهمة');await field('عنوان العمل','تنسيق موعد تجريبي');await click('حفظ العمل');await page.getByText('تنسيق موعد تجريبي',{exact:true}).first().waitFor();
 await screen('secretary-desktop');
 // The secretary's desk fits one screen: the page itself does not scroll, the lists scroll inside their panels.
 assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+2),true,'Secretary desk fits the screen');
 await page.locator('.sec-agenda').getByRole('button',{name:/تنسيق موعد تجريبي/}).click();await page.getByRole('heading',{name:'تنسيق موعد تجريبي'}).first().waitFor();await page.keyboard.press('Escape');
 await page.reload();await page.getByRole('heading',{name:'أجندة اليوم',exact:true}).waitFor();
 await switchTo('القضايا');await page.evaluate(()=>{location.hash='work'});await page.getByText('تنسيق موعد تجريبي',{exact:true}).waitFor();
 await switchTo('التحصيل');
 // Payment-order PDFs are read in the background (owner, 11 November 2026): a bar sits at the foot of the page, nothing
 // covers the page, and moving between the collections pages does not stop the reading.
 {const pdf=text=>{const parts=['%PDF-1.4\n'],offsets=[];const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',null,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
   const stream=`BT /F1 12 Tf 20 100 Td (${text}) Tj ET`;objs[3]=`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
   objs.forEach((o,i)=>{offsets.push(parts.join('').length);parts.push(`${i+1} 0 obj\n${o}\nendobj\n`)});const xref=parts.join('').length;
   parts.push(`xref\n0 ${objs.length+1}\n0000000000 65535 f \n${offsets.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size ${objs.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);return Buffer.from(parts.join(''),'latin1')};
  await page.getByLabel('ملفات PDF لأوامر الأداء',{exact:true}).setInputFiles([{name:'order-one.pdf',mimeType:'application/pdf',buffer:pdf('SYNTHETIC ORDER ONE')},{name:'order-two.pdf',mimeType:'application/pdf',buffer:pdf('SYNTHETIC ORDER TWO')}]);
  const bar=page.locator('.order-reading');await bar.waitFor();
  assert.equal(await page.getByRole('dialog').count(),0,'Reading the orders does not cover the page');
  await click('التحصيلات');await bar.waitFor();await click('ملفات التحصيل');
  await bar.getByText(/اكتملت قراءة/).waitFor({timeout:240000});await screen('order-reading-bar');
  // A reload keeps the orders read (kept in this browser until saved or removed).
  await page.reload();await bar.waitFor({timeout:60000});await bar.getByText(/اكتملت قراءة/).waitFor({timeout:60000});
  await bar.getByRole('button',{name:/مراجعة وحفظ/}).click();const review=page.getByRole('dialog',{name:'ملفات تحصيل من أوامر الأداء'});await review.getByText('order-two.pdf').waitFor();
  await review.getByRole('button',{name:'إغلاق'}).last().click();await review.waitFor({state:'detached'});await bar.waitFor();
  await bar.getByRole('button',{name:'تجاهل'}).click();await bar.waitFor({state:'detached'});}
 await click('ملف تحصيل جديد');await page.getByLabel('القضية المرتبطة',{exact:true}).selectOption('ui-case-0');
 for(const [label,value] of [['المدعي (الموكل)','شركة اختبار التحصيل'],['المدعى عليه','خصم اختبار التحصيل'],['الرقم المدني للمدعى عليه','200000000001'],['الجنسية','كويتي'],['العنوان','عنوان تجريبي'],['رقم الاشتراك (الخط)','50000000'],['الرقم المدني للمدعي','SYN-1'],['السجل التجاري للمدعي','SYN-2'],['رقم العقد / الحساب','SYN-ACCOUNT'],['مبلغ المطالبة (د.ك)','125.125'],['رقم أمر الأداء','1/2026'],['محكمة أمر الأداء','محكمة تجريبية'],['رقم الدعوى','1'],['سنة الدعوى','2026'],['محكمة الجلسة','محكمة تجريبية'],['رقم الدائرة','1'],['مرجع المصدر الذي تمت مطابقته','عقد تجريبي 1']])await field(label,value);
 // «خصم» says neither «السيد» nor «السيدة»: chosen, as a person would (the papers wait for it: verify-party-gender).
 await page.getByRole('combobox',{name:'السيد أو السيدة'}).click();await page.getByRole('option',{name:'السيد',exact:true}).click();
 await page.getByLabel('الدائرة',{exact:true}).selectOption({label:'تجاري كلي'});assert.equal(await page.getByLabel('رقم الدائرة',{exact:true}).inputValue(),'1','The circuit number stays when the kind is picked after it');
 for(const label of ['تاريخ رفض أمر الأداء','تاريخ التكليف بالوفاء','تاريخ كشف الحساب','تاريخ الجلسة'])await pickToday(label);
 // The hearing day follows the hearing date (a choice, not typed).
 await page.waitForFunction(()=>/^(الأحد|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة|السبت)$/.test(document.querySelector('input[role=combobox][aria-label="يوم الجلسة"]')?.value||''));
 await page.getByRole('tab',{name:/^الحافظة والمستندات/}).click();await click('إضافة مستند للحافظة');await field('وصف المستند 1','عقد تجريبي تمت مراجعته');await click('حفظ ملف التحصيل');
 // No source review any more (owner, 11 November 2026): a saved file with its fields filled makes its papers at once.
 assert.equal(await page.getByRole('heading',{name:'مراجعة المصدر',exact:true}).count(),0);
 {const claim=await downloadWord('إنشاء صحيفة Word','شركة اختبار التحصيل','خصم اختبار التحصيل - صحيفة دعوى');
  // The hearing entered on the file is printed in full (blanks for one not known yet: verify-order-import).
  const text=claim.replace(/<[^>]+>/g,''),line=text.slice(text.indexOf('ستنعقد علناً'),text.indexOf('الساعة الثامنة'));
  assert.match(line,/في يوم \S+ الموافق \d{2}\/\d{2}\/\d{4} الدائرة \(تجاري كلي \/ 1\)/,'The hearing line: '+JSON.stringify(line));}await downloadWord('إنشاء حافظة Word','عقد تجريبي تمت مراجعته','خصم اختبار التحصيل - حافظة');
 // «السيد أو السيدة» (owner, 23 November 2026: «Mr and Mrs is a must»): a man as chosen above; chosen «السيدة» on the
 // file, the claim and the bundle word themselves for a woman.
 {const t=x=>x.replace(/<[^>]+>/g,'');let claim=t(await downloadWord('إنشاء صحيفة Word','شركة اختبار التحصيل','خصم اختبار التحصيل - صحيفة دعوى'));
  assert.ok(claim.includes('السيد/ خصم اختبار التحصيل')&&claim.includes('كويتي الجنسية، ويحمل')&&claim.includes('أعلنته بالآتي')&&!claim.includes('إليها'),'A man: السيد، ويحمل، أعلنته');
  await page.getByRole('tab',{name:/^الأطراف والمطالبة/}).click();await page.getByRole('combobox',{name:'السيد أو السيدة'}).click();await page.getByRole('option',{name:'السيدة',exact:true}).click();await click('حفظ ملف التحصيل');await page.getByRole('tab',{name:/^الحافظة والمستندات/}).click();
  claim=t(await downloadWord('إنشاء صحيفة Word','شركة اختبار التحصيل','خصم اختبار التحصيل - صحيفة دعوى'));
  for(const w of ['السيدة/ خصم اختبار التحصيل','كويتية الجنسية، وتحمل','وتعلن في: عنوان تجريبي','أعلنتها بالآتي','المعلن إليها','وسلمتها','وكلفتها','مع إلزامها'])assert.ok(claim.includes(w),'A woman: '+w);
  assert.ok(t(await downloadWord('إنشاء حافظة Word','عقد تجريبي تمت مراجعته','خصم اختبار التحصيل - حافظة')).includes('مدعى عليها'),'The bundle names her «مدعى عليها»');}
 await screen('collections-review-desktop');
 // File statements (إفادات): a call that is not done yet becomes a due follow-up.
 await page.getByRole('tab',{name:/^إفادات الملف/}).click();await page.getByRole('combobox',{name:'إجراء التحصيل أو التنفيذ'}).click();await page.getByRole('option',{name:'اتصال بالخصم',exact:true}).click();
 await field('الإجراء (نص الإفادة)','لم يرد على الاتصال');await page.getByRole('radio',{name:'غير منجز',exact:true}).click();await click('إضافة الإفادة');
 await page.locator('.statements-table').getByText('لم يرد على الاتصال').waitFor();await screen('collections-statements-desktop');
 // Financial position: a payment lowers the remaining amount.
 await page.getByRole('tab',{name:/^الوضع المالي/}).click();await field('المبلغ (د.ك)','25.125');await click('إضافة دفعة');
 await page.locator('.position-tile').filter({hasText:'إجمالي المسدد'}).getByText('25.125').waitFor();await page.locator('.position-tile').filter({hasText:'الباقي'}).getByText('100.000').waitFor();await screen('collections-money-desktop');
 // Follow-up fields: changing the file status keeps the source review.
 await page.getByRole('tab',{name:/^بيانات الملف/}).click();await page.getByRole('combobox',{name:'حالة الملف'}).click();await page.getByRole('option',{name:'تحصيل ودي',exact:true}).click();await click('حفظ ملف التحصيل');
 await click('إغلاق الملف');await page.locator('.collection-table .line-story',{hasText:'إفادة مستحقة'}).first().waitFor();await page.getByRole('button',{name:'المتابعات المستحقة (1)'}).click();await page.locator('.work-desk-body').getByText('لم يرد على الاتصال').waitFor();await click('ملفات التحصيل');
 await screen('collections-desktop');assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+2),true,'Collections desk fits the screen');
 await click('طباعة الحافظة والدعوى');await page.locator('.batch-table').getByText('جاهز',{exact:true}).waitFor();
 // A client's Excel list of payment orders (a title row, then the headings) makes files right here, chosen for printing.
 {const X=require(require.resolve('xlsx',{paths:[process.cwd()]}));const w=X.utils.book_new();
  X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([['11/7/26'],['المدعى','المدعى عليه','الرقم المدنى','رقم العقد','الرقم الالى','مبلغ المطالبة','تاريخ الحكم','العنوان'],['شركة اختبار التحصيل','SYNTHETIC ORDER','281010100009','C-9','250000009',99.5,'11/30/25','عنوان كشف تجريبي']]),'Sheet1');
  await page.getByLabel('ملف Excel للتحصيل',{exact:true}).setInputFiles({name:'orders.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(X.write(w,{type:'array',bookType:'xlsx'}))});
  const dlg=page.getByRole('dialog');await dlg.getByText('SYNTHETIC ORDER').first().waitFor();await dlg.getByRole('button',{name:'استيراد 1 ملف'}).click();await dlg.waitFor({state:'detached'});
  await page.getByRole('checkbox',{name:'تحديد SYNTHETIC ORDER'}).waitFor();assert.equal(await page.getByRole('checkbox',{name:'تحديد SYNTHETIC ORDER'}).isChecked(),true,'Files made from Excel are chosen for printing');}
 await click('الاثنان معاً');await click('تحديد كل الجاهز');
 // Every chosen paper opens as it will print; it is corrected on the page and named before it downloads.
 {const files=[];const onDownload=d=>files.push(d);await click('معاينة وطباعة (1)');
 const dlg=page.getByRole('dialog',{name:'معاينة Word قبل التنزيل'});await dlg.locator('.word-edit').first().waitFor();
 assert.deepEqual(await dlg.locator('.word-preview-list b').allInnerTexts(),['خصم اختبار التحصيل - حافظة','خصم اختبار التحصيل - صحيفة دعوى'],'Each paper is named after the opposite party, then the paper');
 await dlg.locator('.word-preview-list button').nth(1).click();await dlg.locator('[data-t]').filter({hasText:'عنوان تجريبي'}).first().waitFor();
 const spot=dlg.locator('[data-t]').filter({hasText:'عنوان تجريبي'}).first();await spot.click();await page.keyboard.press('End');await page.keyboard.type(' مصحح قبل الطباعة');
 // Enter starts a new line, written into Word as a line break.
 await page.keyboard.press('Enter');await page.keyboard.type('سطر جديد');
 await screen('word-preview-desktop');
 // Straight to the printer from the preview: only the papers print, one A4 sheet a page, with the correction made.
 await page.evaluate(()=>{window.print=()=>{window.__printed=[...document.querySelectorAll('#wd-print-root .wd-print-page')].length}});
 await dlg.getByRole('button',{name:'طباعة الكل (2)'}).click();await page.waitForFunction(()=>window.__printed>=3);
 assert.ok(await page.locator('#wd-print-root').getByText('مصحح قبل الطباعة').count()>0,'The printed claim has the correction');
 assert.equal(await page.locator('#wd-print-root [contenteditable]').count(),0,'Nothing is editable on the printed sheets');
 await page.emulateMedia({media:'print'});await page.pdf({path:artifacts+'/printed-papers.pdf',format:'A4',printBackground:true,preferCSSPageSize:true});await page.emulateMedia({media:'screen'});
 await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));await page.locator('#wd-print-root').waitFor({state:'detached'});
 // The font made larger on the text selected, there only (owner's boss, 17 November 2026: «حجم الخط ما قادر يعدله»).
 {const sized=dlg.locator('[data-t]').filter({hasText:'مصحح قبل الطباعة'}).first(),other=dlg.locator('[data-t]').filter({hasNotText:'مصحح قبل الطباعة'}).first();
  const px=async l=>l.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)),before=await px(sized),otherBefore=await px(other);
  await sized.evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);const s=getSelection();s.removeAllRanges();s.addRange(r)});
  await dlg.getByRole('button',{name:'تكبير الخط'}).click();await dlg.getByRole('button',{name:'تكبير الخط'}).click();
  const after=await px(dlg.locator('[data-t]').filter({hasText:'مصحح قبل الطباعة'}).first());
  assert.ok(Math.abs(after-before-2*4/3)<0.6,`Two points larger on screen (${before} → ${after})`);assert.equal(await px(other),otherBefore,'The rest keeps its size');}
 await dlg.getByLabel('اسم ملف Word',{exact:true}).fill('صحيفة مخصصة');
 // Several papers download as one folder (a zip): a «حافظة» folder and a «صحيفة دعوى» folder when both are printed.
 page.on('download',onDownload);await dlg.getByRole('button',{name:'تنزيل الكل (2)'}).click();
 for(let i=0;i<60&&!files.length;i++)await page.waitForTimeout(250);await page.waitForTimeout(500);page.off('download',onDownload);assert.equal(files.length,1,'one folder for the batch');
 assert.equal(files[0].suggestedFilename(),'حافظة وصحيفة.zip');
 {const chunks=[];for await(const c of await files[0].createReadStream())chunks.push(c);const PizZip=(await import('pizzip')).default,zip=new PizZip(Buffer.concat(chunks));
  assert.deepEqual(Object.keys(zip.files).filter(n=>n.endsWith('.docx')).sort(),['حافظة/خصم اختبار التحصيل - حافظة.docx','صحيفة دعوى/صحيفة مخصصة.docx'].sort());
  const claim=zip.file('صحيفة دعوى/صحيفة مخصصة.docx').asUint8Array(),xml=new PizZip(claim).file('word/document.xml').asText();
  assert.ok(xml.includes('مصحح قبل الطباعة'),'The correction made on the page is in the downloaded claim');assert.match(xml,/<w:br\/><w:t[^>]*>سطر جديد<\/w:t>/,'The new line follows a Word line break');assert.equal(xml.includes('\uE000'),false,'No preview marks left in the file');
  {const run=[...xml.matchAll(/<w:r\b[^>]*>(?:(?!<\/w:r>).)*?<\/w:r>/gs)].map(m=>m[0]).find(r=>r.includes('مصحح قبل الطباعة'))||'';
   assert.match(run,/<w:sz w:val="\d+"\/>/,'The new size is in the Word file, on that text: '+run.slice(0,300));assert.ok(run.indexOf('<w:sz ')<run.indexOf('<w:szCs '),'In the order Word expects');}}
 await page.setViewportSize({width:390,height:844});await screen('word-preview-mobile');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true,'The preview fits a phone');await page.setViewportSize({width:1440,height:1000});
 await dlg.getByRole('button',{name:'إغلاق'}).last().click();await dlg.waitFor({state:'detached'});}
 await screen('collections-batch-desktop');await click('ملفات التحصيل');
 await switchTo('المحاسبة');
 // The accountant's first page (owner, 1 December 2026): the year's contracts and payments; a client contract paid monthly, one payment
 // marked paid on the board, a residency with its expiry, the account tree, the cheques and a report.
 const nav=name=>page.locator('.books-nav').getByRole('button',{name,exact:true}).click();
 await page.getByRole('heading',{name:'الدفعات والعقود السنوية',exact:true}).waitFor();await screen('finance-overview-empty');
 await click('عقد موكل');{const cw=page.getByRole('dialog');await cw.getByLabel('الموكل',{exact:true}).fill('شركة عقد تجريبية');await cw.getByLabel('قيمة العقد (د.ك)',{exact:true}).fill('1200');
  await cw.getByRole('button',{name:'توزيع الدفعات من القيمة والدورية'}).click();await cw.getByText('12 دفعة').first().waitFor();await cw.getByRole('button',{name:'حفظ العقد',exact:true}).click();
  await page.getByText('حُفظ العقد وجدول دفعاته').first().waitFor();await screen('finance-contract');await page.getByRole('dialog').getByRole('button',{name:'إغلاق',exact:true}).last().click();await page.getByRole('dialog').waitFor({state:'detached'});}
 await page.locator('.fin-years').getByText('شركة عقد تجريبية').waitFor();await screen('finance-overview');
 await nav('مجمع الدفعات');const payRow=page.locator('.fin-line',{hasText:'شركة عقد تجريبية'}).first();await payRow.getByRole('button',{name:/سداد/}).click();
 await page.locator('.fin-line',{hasText:'تم السداد'}).first().waitFor();await screen('finance-board');
 await nav('الإقامات وأوراق الشئون');await click('إقامة');{const pw=page.getByRole('dialog');await pw.getByLabel('صاحب المستند',{exact:true}).fill('موظف واجهة تجريبي');await pw.getByLabel('تكلفة التجديد (د.ك)',{exact:true}).fill('110');
  await pw.getByRole('button',{name:'حفظ المستند',exact:true}).click();await page.getByText('حُفظ المستند').first().waitFor();await pw.getByRole('button',{name:'إغلاق',exact:true}).last().click();await pw.waitFor({state:'detached'});}
 await page.locator('.fin-lines',{hasText:'موظف واجهة تجريبي'}).waitFor();await screen('finance-papers');
 await nav('شجرة الحسابات');await page.locator('.fin-tree').getByText('البنوك',{exact:true}).waitFor();await page.locator('.fin-tree').getByText('بنك بوبيان',{exact:true}).waitFor();await screen('finance-tree');
 await nav('دفاتر الشيكات وطباعتها');await page.getByText('الشيكات الصادرة').first().waitFor();
 await nav('الموكلون (بعقود وبدون)');await page.locator('.fin-lines').getByText('شركة عقد تجريبية').first().waitFor();await screen('finance-report-clients');
 await nav('لوحة المحاسبة');await page.getByRole('heading',{name:'الدفاتر اليومية',exact:true}).waitFor();await click('دفتر الحركات');await click('قيد جديد');await page.getByLabel('القضية المرتبطة',{exact:true}).selectOption('ui-case-0');await field('المبلغ','125.125');await field('مرجع القيد / رقم الإيصال','SYN-FEE-UI');await field('الدافع / المستفيد','طرف تجريبي');await click('ترحيل القيد');await page.locator('.ledger-lines .story-row',{hasText:'SYN-FEE-UI'}).waitFor();
 await click('قيد جديد');await page.getByLabel('القضية المرتبطة',{exact:true}).selectOption('ui-case-0');await page.getByLabel('نوع القيد',{exact:true}).selectOption('receipt');await field('المبلغ','25.025');await field('مرجع القيد / رقم الإيصال','SYN-RECEIPT-UI');await field('الدافع / المستفيد','طرف تجريبي');await click('ترحيل القيد');
 await page.getByText('100.100 KWD',{exact:true}).waitFor();await screen('accounting-desktop');
 await page.locator('.ledger-lines .story-row',{hasText:'SYN-RECEIPT-UI'}).getByRole('button',{name:'فتح القيد',exact:true}).click();assert.equal(await page.getByLabel('المبلغ',{exact:true}).isDisabled(),true);await field('سبب إلغاء القيد','تصحيح تجريبي');await click('تأكيد إلغاء القيد');await page.locator('.ledger-pulse .pulse-value').getByText('125.125 KWD',{exact:true}).first().waitFor();

 // The double-entry books: a fee entry drafted, refused while unbalanced, balanced, posted with its number, then the reports.
 await click('الدفاتر المحاسبية');await page.getByRole('heading',{name:'الدفاتر اليومية',exact:true}).waitFor();await screen('books-dashboard');
 await click('قيد في MISC');const entry=page.getByRole('dialog');
 await entry.getByLabel('المرجع',{exact:true}).fill('SYN-BOOKS-1');await entry.getByLabel('القضية',{exact:true}).selectOption('ui-case-0');
 await entry.getByLabel('حساب السطر 1',{exact:true}).selectOption({label:'121000'});await entry.getByLabel('بيان السطر 1',{exact:true}).fill('أتعاب تجريبية');await entry.getByLabel('مدين السطر 1',{exact:true}).fill('250.750');
 await entry.getByLabel('حساب السطر 2',{exact:true}).selectOption({label:'401000'});await entry.getByLabel('دائن السطر 2',{exact:true}).fill('200');
 await entry.getByText(/القيد غير متوازن: الفرق 50\.750/).waitFor();assert.equal(await entry.getByRole('button',{name:'ترحيل',exact:true}).isDisabled(),true,'An unbalanced entry cannot be posted');
 await entry.getByLabel('دائن السطر 2',{exact:true}).fill('250.750');await entry.getByRole('button',{name:'ترحيل',exact:true}).click();
 await page.getByRole('dialog',{name:'MISC/'+new Date().getFullYear()+'/0001'}).waitFor();await screen('books-entry-posted');
 assert.equal(await page.getByRole('dialog').getByLabel('مدين السطر 1',{exact:true}).count(),0,'A posted entry is read-only');
 await page.getByRole('dialog').getByRole('button',{name:'إغلاق',exact:true}).last().click();
 await click('القيود اليومية');await page.locator('.move-entry-lines .story-row',{hasText:'SYN-BOOKS-1'}).waitFor();await screen('books-moves');
 await click('ميزان المراجعة');await page.locator('.books-table').getByRole('button',{name:'121000 ذمم الموكلين المدينة',exact:true}).waitFor();
 await page.locator('.books-table tfoot').getByText('250.750').first().waitFor();await screen('books-trial-balance');
 await page.locator('.books-table').getByRole('button',{name:'121000 ذمم الموكلين المدينة',exact:true}).click();await page.locator('.books-group').getByText(/121000/).waitFor();
 await click('الأرباح والخسائر');await page.locator('.books-totals .net').getByText('250.750').waitFor();
 await click('الميزانية العمومية');await page.locator('.books-totals').getByText('الميزانية متوازنة',{exact:true}).waitFor();await screen('books-balance-sheet');
 await click('دليل الحسابات');await page.getByRole('cell',{name:'أتعاب المحاماة',exact:true}).waitFor();
 await click('حساب جديد');await page.getByRole('dialog').getByLabel('اسم الحساب',{exact:true}).fill('مصروفات تدريب تجريبية');await page.getByRole('dialog').getByRole('button',{name:'حفظ الحساب',exact:true}).click();await page.getByRole('cell',{name:'مصروفات تدريب تجريبية',exact:true}).waitFor();
 await page.setViewportSize({width:390,height:844});await page.getByLabel('صفحة المحاسبة',{exact:true}).selectOption('dashboard');await screen('books-mobile');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true,'Books fit a phone');await page.setViewportSize({width:1440,height:1000});
 // Invoicing: a customer added from the invoice, a service line with quantity and discount, confirmed, then paid in part.
 await click('فواتير الموكلين');await click('فاتورة موكل جديدة');const invoice=page.getByRole('dialog');
 await invoice.getByLabel('موكل جديد',{exact:true}).fill('عميل واجهة تجريبي');await invoice.getByRole('button',{name:'إضافة',exact:true}).click();await invoice.getByLabel('الموكل',{exact:true}).and(page.locator('[data-value]:not([data-value=""])')).waitFor();
 await invoice.getByLabel('خدمة السطر 1',{exact:true}).selectOption({label:'أتعاب محاماة'});await invoice.getByLabel('سعر السطر 1',{exact:true}).fill('120');await invoice.getByLabel('كمية السطر 1',{exact:true}).fill('2');await invoice.getByLabel('خصم السطر 1',{exact:true}).fill('10');
 await invoice.locator('tfoot').getByText('216.000').waitFor();await screen('invoice-draft');
 await invoice.getByRole('button',{name:'تأكيد',exact:true}).click();await page.getByRole('dialog',{name:'INV/'+new Date().getFullYear()+'/0001'}).waitFor();
 await page.getByRole('dialog').getByRole('button',{name:'تسجيل دفعة',exact:true}).click();await page.getByRole('dialog').getByLabel('المبلغ',{exact:true}).fill('100');
 await page.getByRole('dialog').getByText(/دفعة جزئية: يبقى 116\.000/).waitFor();await page.getByRole('dialog').getByRole('button',{name:'تسجيل الدفعة',exact:true}).click();
 await page.getByRole('dialog').getByText(/مدفوعة جزئياً/).first().waitFor();await page.getByRole('dialog').locator('.books-totals').getByText('116.000').waitFor();await screen('invoice-partly-paid');
 await page.getByRole('dialog').getByRole('button',{name:'إغلاق',exact:true}).last().click();
 await page.getByRole('row').filter({hasText:'عميل واجهة تجريبي'}).getByText('مدفوعة جزئياً').waitFor();
 await click('المقبوضات');await page.getByRole('cell',{name:'PBNK1/'+new Date().getFullYear()+'/0001'}).waitFor();
 await click('فواتير الموردين');await page.getByRole('button',{name:'فاتورة مورد جديدة',exact:true}).waitFor();
 await click('شروط الدفع');await page.getByRole('cell',{name:'30 يوماً',exact:true}).waitFor();await click('الخدمات');await page.getByRole('cell',{name:'أتعاب استشارة',exact:true}).waitFor();
 // Bank: a statement imported from the bank's file; the transfer pays what is left on the invoice, the charge goes to its account.
 {const t=new Date(),dmy=`${String(t.getDate()).padStart(2,'0')}/${String(t.getMonth()+1).padStart(2,'0')}/${t.getFullYear()}`;
  fs.writeFileSync(artifacts+'/statement.csv','﻿التاريخ,البيان,سحب,إيداع,الرصيد\n'+`${dmy},تحويل INV/${t.getFullYear()}/0001,,116,616\n${dmy},عمولة بنكية,1.5,,614.5\n`);}
 await click('كشوف الحساب');await click('استيراد كشف من ملف');await page.getByLabel('ملف كشف البنك').setInputFiles(artifacts+'/statement.csv');
 await page.getByRole('dialog').getByText(/2 حركة/).waitFor();await screen('bank-import');await page.getByRole('dialog').getByRole('button',{name:'استيراد',exact:true}).click();
 const stmt=page.getByRole('dialog');await stmt.getByText(/مطابقة: تحويل INV/).waitFor();await stmt.locator('.books-suggest input:checked').waitFor();
 await stmt.getByRole('button',{name:'تأكيد المطابقة',exact:true}).click();await stmt.getByText(/مطابقة: عمولة بنكية/).waitFor();
 await stmt.getByRole('button',{name:'حساب مباشر',exact:true}).click();await stmt.getByLabel('الحساب المقابل',{exact:true}).selectOption({label:'509000'});await stmt.getByRole('button',{name:'تأكيد المطابقة',exact:true}).click();
 await stmt.getByRole('button',{name:/^فك مطابقة عمولة/}).waitFor();await screen('bank-reconciled');await stmt.getByRole('button',{name:'إغلاق',exact:true}).last().click();
 await page.locator('.books-pick').first().getByText(/حركة للمطابقة/).waitFor({state:'detached'});
 await click('فواتير الموكلين');await page.getByRole('row').filter({hasText:'عميل واجهة تجريبي'}).getByText('مدفوعة',{exact:true}).waitFor();
 // Reports: summary, partner ledger, aged balances, cash flow, a comparison with last year and an Excel export.
 await click('الملخص التنفيذي');await page.locator('.books-kpis').getByText('صافي الربح',{exact:true}).waitFor();await screen('books-summary');
 await click('دفتر الشركاء');await page.getByRole('button',{name:'عميل واجهة تجريبي',exact:true}).click();await page.locator('.books-table').getByRole('button',{name:'INV/'+new Date().getFullYear()+'/0001'}).waitFor();
 await click('أعمار ديون الموكلين');await page.getByRole('row').filter({hasText:'بلا شريك'}).getByText('250.750').first().waitFor();
 await click('التدفقات النقدية');await page.locator('.books-totals').getByText('النقد آخر الفترة',{exact:true}).waitFor();
 await click('الأرباح والخسائر');await page.getByLabel('مقارنة',{exact:true}).selectOption({label:'الفترة نفسها من العام السابق'});await page.locator('.books-statement thead').getByText('المقارنة',{exact:true}).first().waitFor();await screen('books-pl-compare');
 {const dl=page.waitForEvent('download');await click('Excel');assert.match((await dl).suggestedFilename(),/^Mawatheeq-pl\.xlsx$/);}
 // Advanced: taxes switched on and used on an invoice, a fixed asset depreciated, the tax report and the year-end checklist.
 await click('الضرائب');await page.getByRole('checkbox',{name:/تفعيل الضرائب/}).click();await page.getByText(/فُعّلت الضرائب/).first().waitFor();await page.getByText('(مفعّلة)',{exact:false}).waitFor();
 await click('فواتير الموكلين');await click('فاتورة موكل جديدة');{const v=page.getByRole('dialog');await v.getByLabel('الموكل',{exact:true}).selectOption({label:'عميل واجهة تجريبي'});
  await v.getByLabel('خدمة السطر 1',{exact:true}).selectOption({label:'أتعاب استشارة'});await v.getByLabel('سعر السطر 1',{exact:true}).fill('100');await v.getByLabel('ضريبة السطر 1',{exact:true}).selectOption({label:'ضريبة مبيعات 5٪'});
  await v.locator('tfoot').getByText('105.000').waitFor();await screen('invoice-tax');await v.getByRole('button',{name:'تأكيد',exact:true}).click();
  await page.getByRole('dialog',{name:'INV/'+new Date().getFullYear()+'/0002'}).waitFor();await page.getByRole('dialog').getByRole('button',{name:'إغلاق',exact:true}).last().click();}
 await click('الأصول الثابتة');await click('أصل جديد');{const v=page.getByRole('dialog');await v.getByLabel('الاسم',{exact:true}).fill('حاسوب تجريبي');await v.getByLabel('قيمة الشراء',{exact:true}).fill('1200');
  await v.getByLabel('عدد الأشهر',{exact:true}).fill('12');await v.getByText(/قسط شهري تقريباً/).waitFor();await v.getByRole('button',{name:'حفظ الجدول',exact:true}).click();}
 {const v=page.getByRole('dialog',{name:'حاسوب تجريبي'});await v.getByRole('button',{name:'تأكيد وبدء',exact:true}).click();await v.getByRole('button',{name:'ترحيل المستحق',exact:true}).click();await v.getByRole('button',{name:/^MISC\//}).first().waitFor();await screen('asset');
  await v.getByRole('button',{name:'إغلاق',exact:true}).last().click();}
 await click('إقفال السنة');await page.locator('.books-checklist').waitFor();
 await click('تقرير الضريبة');await page.getByRole('cell',{name:'ضريبة مبيعات 5٪',exact:true}).waitFor();await page.locator('.books-totals').getByText('ضريبة المخرجات').waitFor();
 // Money handled outside the office: a court fee for a case, posted, its original receipt moved to the archive, then billed to the client.
 await click('لوحة المحاسبة');await page.locator('.books-chart svg.books-bars').waitFor();
 await click('المعاملات الخارجية');await click('معاملة جديدة');{const v=page.getByRole('dialog');await v.getByLabel('نوع المعاملة',{exact:true}).selectOption({label:'رسوم قيد دعوى'});
  await v.getByLabel('القضية',{exact:true}).selectOption('ui-case-2');await v.getByLabel('المبلغ',{exact:true}).fill('12.500');await v.getByLabel('المستند',{exact:true}).selectOption({label:'إيصال رسوم'});
  await v.getByLabel('رقم الإيصال / المرجع',{exact:true}).fill('R-77');await v.getByLabel('أين الأصل الآن',{exact:true}).selectOption('staff');await v.getByLabel('مع من / لدى أي جهة',{exact:true}).fill('مندوب تجريبي');
  await v.getByRole('button',{name:'حفظ',exact:true}).click();}
 {const v=page.getByRole('dialog',{name:'رسوم قيد دعوى'});await v.getByRole('button',{name:'ترحيل إلى الدفاتر',exact:true}).click();await v.getByText(/^مرحّلة/).waitFor();
  await v.getByRole('button',{name:'نقل الأصل',exact:true}).click();await v.getByLabel('إلى',{exact:true}).selectOption('archive');await v.getByLabel('رقم ملف الأرشيف',{exact:true}).fill('ARC-9');await v.getByRole('button',{name:'تسجيل',exact:true}).click();
  await v.locator('.books-custody li').nth(1).waitFor();await screen('outside-transaction');await v.getByRole('button',{name:'إغلاق',exact:true}).last().click();}
 await page.locator('.books-table').getByText('ARC-9').waitFor();await page.getByLabel('تحديد رسوم قيد دعوى R-77',{exact:true}).check();await click('مطالبة الموكل (1)');
 await page.getByRole('dialog').locator('.books-invoice-lines').waitFor();await screen('outside-billed');await page.getByRole('dialog').getByRole('button',{name:'إغلاق',exact:true}).last().click();
 // Controls: approval requests, a client credit limit, the payment run, closing and reopening a month, the change log and the approval rules.
 await click('طلبات الاعتماد');await page.getByText('لا طلبات بانتظار الاعتماد').waitFor();
 await click('حدود الائتمان');await click('إضافة حد ائتمان');{const v=page.getByRole('dialog');await v.getByLabel('الموكل',{exact:true}).selectOption({label:'عميل واجهة تجريبي'});
  await v.getByLabel('الحد (د.ك)',{exact:true}).fill('50');await v.getByRole('checkbox',{name:/منع الفواتير/}).check();await v.getByRole('button',{name:'حفظ',exact:true}).click();}
 await page.getByText('حُفظ حد الائتمان').first().waitFor();await page.getByRole('row').filter({hasText:'عميل واجهة تجريبي'}).getByText('موقوف عند التجاوز').waitFor();
 await click('دفعة الموردين');await page.getByText(/لا شيء مستحق حتى هذا التاريخ|^دفع \d+ مستند/).first().waitFor();
 {const year=new Date().getFullYear();await click('الفترات الشهرية');const jan=page.getByRole('row').filter({hasText:'يناير '+year});
  await jan.getByRole('button',{name:'إقفال',exact:true}).click();await jan.getByText('مقفل',{exact:true}).waitFor();await screen('books-periods');
  await jan.getByRole('button',{name:'إعادة فتح',exact:true}).click();await jan.getByText('مفتوح',{exact:true}).waitFor();}
 await click('سجل التغييرات');await page.getByRole('row').filter({hasText:'إعادة فتح شهر'}).first().waitFor();
 await page.getByRole('row').filter({hasText:'حد ائتمان'}).getByRole('button',{name:'قبل وبعد',exact:true}).first().click();
 {const v=page.getByRole('dialog');await v.locator('th').filter({hasText:/^قبل$/}).waitFor();await screen('books-change');await v.getByRole('button',{name:'إغلاق',exact:true}).last().click();}
 await click('صلاحيات الاعتماد');await page.getByRole('checkbox',{name:/تفعيل الاعتماد/}).waitFor();await screen('books-approval-rules');
 await switchTo('الموارد البشرية');await page.getByText('@ui_owner',{exact:true}).waitFor();await click('موظف جديد');await field('الرقم الوظيفي','EMP-UI-1');await field('اسم الموظف','موظف واجهة تجريبي');await field('المسمى الوظيفي','مساعد');await field('القسم','السكرتارية');await pickToday('تاريخ الانضمام');await click('حفظ سجل الموارد البشرية');await page.locator('.people-lines').getByText('موظف واجهة تجريبي',{exact:true}).waitFor();
 await screen('hr-desktop');await click('الإجازات');await click('طلب إجازة جديد');
 const people=await dept('hr','records_page');await page.getByLabel('الموظف',{exact:true}).selectOption(people.find(r=>r.kind==='employee').id);await page.getByLabel('قرار الإجازة',{exact:true}).selectOption('approved');await field('ملاحظة القرار / السبب','موافقة تجريبية');await click('حفظ سجل الموارد البشرية');await page.locator('.leave-lines .tag').getByText('معتمدة',{exact:true}).waitFor();
 // Archive: a location, a paper file with its number, hand-out with a printed receipt, return, label, barcode lookup and stocktake.
 await switchTo('الأرشيف');await page.getByRole('heading',{name:'الأرشيف',exact:true}).waitFor();
 await page.evaluate(()=>{window.__printed='';window.__mawatheeqPrint=h=>{window.__printed+=h}});const printed=async()=>{const h=await page.evaluate(()=>window.__printed);await page.evaluate(()=>{window.__printed=''});return h};
 await page.getByRole('button',{name:/^خريطة الحفظ/}).click();await click('مكان حفظ جديد');await field('رمز المكان','a-1');await field('الغرفة','غرفة الأرشيف');await field('السعة (عدد الملفات)','40');await click('حفظ المكان');await page.getByRole('heading',{name:'غرفة الأرشيف',exact:true}).waitFor();
 await page.getByRole('button',{name:/^الملفات/}).click();await click('ملف ورقي جديد');
 assert.equal(await page.getByRole('dialog').getByLabel('رقم الأرشيف',{exact:true}).inputValue(),'ARC-00001','The next archive number is suggested');
 await page.getByLabel('القضية المرتبطة',{exact:true}).selectOption('ui-case-1');await page.getByLabel('موقع الحفظ',{exact:true}).selectOption({label:'A-1 · غرفة الأرشيف'});await page.getByRole('dialog').getByText('يحتوي على مستندات أصلية').click();
 await click('حفظ بيانات الملف');await page.getByRole('tab',{name:/^العهدة والحركة/}).click();
 await click('تسليم لموظف');await page.getByRole('dialog').getByLabel('الموظف المستلم',{exact:true}).selectOption({label:'ui_owner'});await page.getByRole('dialog').getByLabel('الغرض',{exact:true}).selectOption('حضور جلسة');await click('تسجيل الحركة');await page.locator('.custody-now.staff').waitFor();
 await page.getByRole('button',{name:/طباعة إيصال التسليم/}).click();let html=await printed();assert.ok(html.includes('إيصال تسليم ملف من الأرشيف')&&html.includes('ARC-00001')&&html.includes('حضور جلسة'),'Handover receipt prints');
 await click('إعادة للأرشيف');await page.getByRole('dialog',{name:/^استلام الملف ARC-00001/}).getByRole('button',{name:'عاد كاملاً'}).click();await page.locator('.custody-now.in').waitFor();
 await click('ملصق الملف');html=await printed();assert.ok(html.includes('<svg')&&html.includes('ARC-00001')&&html.includes('A-1'),'Label prints with a barcode and location');
 await screen('archive-file');await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'});
 await page.getByLabel('مسح الباركود أو كتابة رقم الأرشيف',{exact:true}).fill('arc-00001');await page.keyboard.press('Enter');await page.getByRole('dialog').getByText('ARC-00001').first().waitFor();await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'});
 await page.getByRole('button',{name:/^خريطة الحفظ/}).click();await page.getByRole('button',{name:/^A-1 ·/}).click();await page.getByRole('button',{name:/^جرد$/}).click();await click('تحديد الكل');await click('تسجيل الجرد (1)');await page.getByRole('dialog').waitFor({state:'detached'});
 // A whole cabinet at once, a file placed in a drawer by scanning it, and the search lighting up where it is.
 await click('خزانة جديدة بأدراجها');await field('اسم الخزانة أو رقمها','B');await field('عدد الأدراج أو الرفوف','2');await click('إضافة الخزانة (2)');await page.getByRole('dialog').waitFor({state:'detached'});
 // Cabinets are arranged by dragging their top: the last one dropped on the top half of the first goes above it.
 {const names=()=>page.locator('.map-cabinet-name').allInnerTexts();const before=await names();assert.ok(before.length>=2);
  const a=await page.locator('.map-cabinet-name').last().boundingBox(),b=await page.locator('.map-cabinet').first().boundingBox();
  await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.mouse.move(a.x+a.width/2+15,a.y+a.height/2+8,{steps:3});await page.locator('.cab-card').waitFor();
  await page.mouse.move(b.x+b.width/2,b.y+14,{steps:8});await page.locator('.map-cabinet.cab-above').waitFor();await page.mouse.up();
  await page.getByText(/رُتّبت/).first().waitFor();assert.equal((await names())[0],before.at(-1),'The dragged cabinet now comes first');}
 await page.getByRole('button',{name:/^B-2 · درج 2/}).click();await page.getByLabel('ضع ملفاً في هذا المكان',{exact:true}).fill('ARC-00001');await page.keyboard.press('Enter');await page.locator('.map-files').getByText('ARC-00001').waitFor();
 await page.getByLabel('ابحث عن مكان ملف',{exact:true}).fill('00001');await page.locator('.map-hits').getByRole('button').first().click();await page.locator('.map-found').getByText(/خزانة B ← درج 2/).waitFor();await page.locator('.map-slot.lit').waitFor();await screen('archive-map');
 await page.getByRole('button',{name:'نقل ARC-00001',exact:true}).click();await page.getByLabel('نقل ARC-00001 إلى',{exact:true}).selectOption({label:'غرفة الأرشيف · خزانة B · درج 1'});await page.getByText(/نُقل ARC-00001 إلى درج 1/).first().waitFor();
 // Dragging it back: the row leaves the list as a card that follows the pointer, and drops into the drawer under it.
 await page.getByRole('button',{name:/^B-1 · درج 1/}).click();const row=page.locator('.map-files li.grabbable',{hasText:'ARC-00001'});await row.waitFor();
 {const a=await row.boundingBox(),b=await page.getByRole('button',{name:/^B-2 · درج 2/}).boundingBox();await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();
  await page.mouse.move(a.x+a.width/2+20,a.y+a.height/2+10,{steps:3});await page.locator('.drag-card').waitFor();assert.ok(await row.evaluate(e=>e.classList.contains('dragging')),'the picked-up row should leave the list');
  await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:8});await page.locator('.drag-card.aimed').waitFor();await page.mouse.up();}
 await page.getByText(/نُقل ARC-00001 إلى درج 2/).first().waitFor();await page.locator('.drag-card').waitFor({state:'detached'});
 // A cabinet is renamed in place, and removed when replaced: its files are taken off their places to be put in the new one.
 await page.getByRole('button',{name:'تسمية خزانة B',exact:true}).click();await page.getByLabel('اسم الخزانة',{exact:true}).fill('C');await page.keyboard.press('Enter');
 await page.getByText(/سُمّيت الخزانة «C»/).first().waitFor();await page.locator('.map-cabinet-name').getByText('خزانة C',{exact:true}).waitFor();
 await page.getByRole('button',{name:'إزالة خزانة C',exact:true}).click();{const dlg=page.getByRole('dialog',{name:'إزالة خزانة C'});
  await dlg.getByLabel('تُرفع من أماكنها وأضعها في الخزانة الجديدة لاحقاً بمسحها').check();await dlg.getByRole('button',{name:'رفع الملفات وإزالة الخزانة'}).click();await dlg.waitFor({state:'detached'});}
 await page.getByText(/أُزيلت خزانة C/).first().waitFor();await page.locator('.map-cabinet-name').getByText('خزانة C',{exact:true}).waitFor({state:'detached'});
 await page.locator('.notice').getByText(/ملف بلا مكان حفظ/).waitFor();
 const archiveRows=await dept('archive','records_page');assert.deepEqual(archiveRows.filter(r=>r.kind==='movement').map(r=>r.payload.type).sort(),['audit','checkout','move','move','move','move','return']);
 await page.getByRole('button',{name:/^سجل الحركة/}).click();await page.locator('.move-lines').getByText('جرد وتأكيد الوجود',{exact:true}).first().waitFor();await screen('archive-desktop');
 // The owner clears a range of the log; what the files' custody stands on stays, and the clearing is noted for everyone.
 await click('مسح السجل');{const dlg=page.getByRole('dialog',{name:'مسح سجل الحركة'});await dlg.getByRole('button',{name:'إلى تاريخ',exact:true}).click();await page.getByRole('button',{name:'اليوم',exact:true}).click();
  await dlg.getByLabel('أفهم أن الحركات الممسوحة لا تعود',{exact:true}).check();await dlg.getByRole('button',{name:/^مسح حركات/}).click();await dlg.waitFor({state:'detached'});}
 await page.locator('.log-cleared').getByText(/مُسحت حركات/).waitFor();
 assert.ok((await dept('archive','records_page')).filter(r=>r.kind==='movement').length>=1,'The movements the files stand on remain');
 // A file moved to «حفظ» leaves the active list and is found there; taking it out brings it back.
 await page.getByLabel('مسح الباركود أو كتابة رقم الأرشيف',{exact:true}).fill('ARC-00001');await page.keyboard.press('Enter');await click('نقل إلى الحفظ (إتلاف أو انتهاء المدة)');await page.getByText(/نُقل الملف إلى «الحفظ»/).first().waitFor();
 await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'});await page.getByRole('button',{name:/^حفظ\s*1$/}).click();
 await page.locator('.archive-table').getByText('ARC-00001').click();await click('إخراج من الحفظ');await page.getByText('أُخرج الملف من الحفظ').first().waitFor();await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'});
 // The handover sheet: the file goes out, its recipient confirms receipt from the header and reports the return, and the archive confirms it is back.
 await page.getByRole('button',{name:/^كشف التسليم/}).click();await page.getByLabel('رقم الأرشيف أو كود القضية',{exact:true}).fill('arc-00001');await page.keyboard.press('Enter');
 await page.getByLabel('مستلم ARC-00001',{exact:true}).selectOption({label:'ui_owner'});await page.getByLabel('غرض ARC-00001',{exact:true}).fill('حضور جلسة');
 // By recipient: the file sits under its person, and each person can get a page of their own to sign.
 await page.getByRole('button',{name:/^حسب المستلم/}).click();await page.locator('.dispatch-group').getByText('ui_owner · 1 ملف').waitFor();
 await page.getByLabel('طريقة الطباعة',{exact:true}).selectOption({label:'صفحة لكل مستلم'});await page.getByRole('button',{name:'معاينة الكشف'}).click();
 {const sheet=await printed();assert.ok(sheet.includes('المستلم: ui_owner')&&sheet.includes('توقيع المستلم')&&sheet.includes('ARC-00001'),'Each recipient gets a sheet to sign');}
 await page.getByRole('button',{name:/^كل الملفات/}).click();
 await page.getByRole('button',{name:/^إرسال وإشعار المستلمين \(1\)/}).click();await page.getByText(/أُرسل كشف/).waitFor();
 await page.getByRole('button',{name:'طباعة الكشف للتوقيع'}).click();html=await printed();assert.ok(html.includes('كشف تسليم ملفات من الأرشيف')&&html.includes('ARC-00001')&&html.includes('توقيع المستلم'),'The handover sheet prints for signatures');
 await page.getByRole('button',{name:/^العهدة/}).click();await page.getByText('بانتظار تأكيد الاستلام').first().waitFor();
 await page.getByRole('button',{name:/^ملفاتي الورقية: 1 بانتظار تأكيد استلامك/}).click();const mine=page.getByRole('dialog',{name:'ملفاتي الورقية'});
 await mine.getByRole('button',{name:'استلمت',exact:true}).click();await mine.getByRole('button',{name:'أرجعت الملف'}).click();await mine.getByText('بانتظار تأكيد الأرشيف').waitFor();await screen('paper-files');await page.keyboard.press('Escape');
 await page.getByRole('button',{name:/^العهدة/}).click();await page.getByText('أبلغ بإرجاعه · بانتظار تأكيدك').first().waitFor();
 await page.locator('.custody-lines').getByRole('button',{name:'عاد الملف'}).click();
 // The return check: a reported return can be rejected, then the file comes back short and the gap stays on record.
 {const check=page.getByRole('dialog',{name:/^استلام الملف ARC-00001/});await check.getByRole('button',{name:'لم يصل الملف'}).click();await check.getByLabel('سبب رفض الإرجاع',{exact:true}).fill('لم يُسلَّم في المكتب');await check.getByRole('button',{name:'تأكيد الرفض'}).click();await check.waitFor({state:'detached'});}
 await page.getByRole('button',{name:/^ملفاتي الورقية/}).click();await page.getByRole('dialog',{name:'ملفاتي الورقية'}).getByRole('button',{name:'أرجعت الملف'}).click();await page.keyboard.press('Escape');
 await page.getByRole('button',{name:/^العهدة/}).click();await page.getByText('أبلغ بإرجاعه · بانتظار تأكيدك').first().waitFor();await page.locator('.custody-lines').getByRole('button',{name:'عاد الملف'}).click();
 {const check=page.getByRole('dialog',{name:/^استلام الملف ARC-00001/});await check.getByLabel('ناقص غير ما سبق',{exact:true}).fill('صورة الحكم');await check.getByRole('button',{name:'عاد ناقصاً'}).click();await check.waitFor({state:'detached'});}
 await page.getByRole('button',{name:/^الملفات/}).click();await page.getByRole('button',{name:/^نواقص مفتوحة/}).click();await page.locator('.archive-table').getByText('ناقص',{exact:true}).waitFor();await page.getByRole('button',{name:/^كل الملفات/}).click();
 await page.getByRole('button',{name:/^ملفاتي الورقية/}).waitFor({state:'detached'});
 // Every case gets its paper file by itself, numbered from its office code: nothing is left to create by hand.
 await page.getByRole('button',{name:/^الملفات/}).click();await page.locator('.archive-table').waitFor();assert.equal(await page.locator('.archive-missing').count(),0,'No case is left without a paper file');
 {const papers=(await dept('archive','records_page')).filter(r=>r.kind==='file'),cases=await rpc('mawatheeq_local_request',[login.token,'cases_page','{"offset":0}']);
  assert.ok(cases.every(c=>papers.some(r=>r.payload.number==='ARC-'+(c.payload?.code||c.code))),'One paper file per case');assert.ok(papers.some(r=>r.payload.number==='ARC-TEST-0'&&r.caseId==='ui-case-0'),'Numbered from the office code');}
 // The archive works alone (owner, 23 December 2026): a day's sittings fill the sheet, a wrong number is corrected on its line,
 // the hand-out is recorded without the recipient pressing, and the file comes back in one press. Shelves carry their month.
 {const today=await page.evaluate(()=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait'}).format(new Date());return p}),ownerId=(await dept('archive','people')).find(p=>p.username==='ui_owner').id,hearing=crypto.randomUUID();
  const saved=await rpc('mawatheeq_office_request',[login.token,'save_work',JSON.stringify({item:{id:hearing,revision:0,caseId:'ui-case-0',title:'جلسة تجريبية',kind:'hearing',dueDate:today,dueTime:'09:30',assigneeId:ownerId,priority:'normal',status:'open',location:'قاعة 5',notes:'',completionNote:''}})]);
  // A shelf for this month's sittings.
  await page.getByRole('button',{name:/^خريطة الحفظ/}).click();await click('مكان حفظ جديد');
  {const dlg=page.getByRole('dialog',{name:'مكان حفظ جديد'});await dlg.getByLabel('رمز المكان',{exact:true}).fill('S-1');await dlg.getByLabel('الغرفة',{exact:true}).fill('غرفة الأرشيف');await dlg.getByLabel('الخزانة',{exact:true}).fill('S');await dlg.getByLabel('الدرج أو الرف',{exact:true}).fill('رف 1');
   await dlg.getByRole('button',{name:'جلسات بتاريخها'}).click();await dlg.locator('.shelf-name').getByText(/^جلسات /).waitFor();await screen('shelf-new');await dlg.getByRole('button',{name:'حفظ المكان'}).click();await dlg.waitFor({state:'detached'});}
  await page.locator('.map-slot.dated .map-slot-period').getByText(/^جلسات /).waitFor();
  // Searching by the sitting's date lights the shelf and lists the file; the shelf offers it and takes it.
  await page.getByRole('button',{name:/^ابحث بتاريخ الجلسة/}).click();await page.locator('.date-popover').getByRole('button',{name:'اليوم',exact:true}).click();
  await page.locator('.map-dayfiles').getByText('ARC-TEST-0').waitFor();await page.locator('.map-slot.day').waitFor();await page.locator('.map-slot.dated').click();
  await page.getByRole('button',{name:'وضع ARC-TEST-0 هنا'}).waitFor();await screen('shelf-map');await page.getByRole('button',{name:'وضع ARC-TEST-0 هنا'}).click();await page.getByText(/وُضع ARC-TEST-0 في S-1/).first().waitFor();
  await page.locator('.map-slot.dated .map-slot-count').getByText('1',{exact:true}).waitFor();
  // The sheet: a wrong number first, corrected in place; its shelf and sitting fill in by themselves.
  await page.getByRole('button',{name:/^كشف التسليم/}).click();await page.getByLabel('رقم الأرشيف أو كود القضية',{exact:true}).fill('ARC-TEST-1');await page.keyboard.press('Enter');
  await page.getByLabel('غرض ARC-TEST-1',{exact:true}).fill('تجربة الغرض');await page.getByRole('button',{name:'تصحيح ARC-TEST-1'}).click();await page.getByLabel('الرقم الصحيح بدلاً من ARC-TEST-1').fill('TEST-0');await page.keyboard.press('Enter');
  await page.getByLabel('غرض ARC-TEST-0',{exact:true}).waitFor();assert.equal(await page.getByLabel('غرض ARC-TEST-0',{exact:true}).inputValue(),'تجربة الغرض','A corrected line keeps its purpose');
  assert.equal(await page.getByRole('group',{name:'مصدر ARC-TEST-0'}).getByRole('button',{name:'رف الجلسات'}).getAttribute('aria-pressed'),'true','The shelf it is kept on is filled in');
  await page.getByRole('button',{name:'حذف ARC-TEST-0 من الكشف'}).click();
  await page.locator('.dispatch-day').getByRole('button',{name:'إضافة ARC-TEST-0'}).click();assert.equal(await page.getByLabel('غرض ARC-TEST-0',{exact:true}).inputValue(),'حضور جلسة');
  assert.equal(await page.getByLabel('مستلم ARC-TEST-0',{exact:true}).inputValue(),ownerId,'The sitting goes to who attends it');await screen('dispatch-sittings');
  await page.getByRole('button',{name:/^سلّمتها بنفسي \(1\)/}).click();await page.getByText(/سُجّل تسليم كشف/).waitFor();
  const out=(await dept('archive','records_page')).filter(r=>r.kind==='movement'&&r.payload.sittingDate===today);assert.equal(out.length,1);
  assert.deepEqual([out[0].payload.receipt,out[0].payload.fromShelf,!!out[0].payload.receivedBy],['received','sittings',true],'Recorded as handed over, by the archive');
  await page.getByRole('button',{name:/^العهدة/}).click();await page.locator('.custody-lines').getByText(/من رف الجلسات/).waitFor();await screen('custody-alone');
  await page.locator('.custody-lines li').filter({hasText:'ARC-TEST-0'}).getByRole('button',{name:'عاد الملف'}).click();await page.getByText('ARC-TEST-0 عاد إلى الأرشيف').first().waitFor();
  // Sent the usual way, then confirmed by the archive instead of its recipient.
  await page.getByRole('button',{name:/^كشف التسليم/}).click();await page.locator('.dispatch-day').getByRole('button',{name:'إضافة ARC-TEST-0'}).click();await page.getByRole('button',{name:/^إرسال وإشعار المستلمين \(1\)/}).click();await page.getByText(/أُرسل كشف/).waitFor();
  await page.getByRole('button',{name:/^العهدة/}).click();const row=page.locator('.custody-lines li').filter({hasText:'ARC-TEST-0'});await row.getByRole('button',{name:'سلّمته'}).click();await page.getByText(/سُجّل تسليم ARC-TEST-0/).first().waitFor();await row.getByRole('button',{name:'سلّمته'}).waitFor({state:'detached'});
  await row.getByRole('button',{name:'عاد الملف'}).click();await row.waitFor({state:'detached'});
  // The month is over: the shelf takes the next one, and the file with no sitting in it leaves.
  await page.getByRole('button',{name:/^خريطة الحفظ/}).click();await page.locator('.map-slot.dated').click();await page.getByRole('button',{name:'تغيير الشهر'}).click();
  {const dlg=page.getByRole('dialog',{name:/^تسمية الرف بالتاريخ/});await dlg.getByRole('button',{name:'الشهر التالي'}).click();await dlg.locator('.shelf-leaving').getByText('ARC-TEST-0').waitFor();await screen('shelf-rotate');await dlg.getByRole('button',{name:'حفظ اسم الرف'}).click();await dlg.waitFor({state:'detached'});}
  await page.locator('.map-slot.dated .map-slot-count').getByText('0',{exact:true}).waitFor();
  // The quick buttons of the paper file's window show their whole names.
  await page.getByRole('button',{name:/^الملفات/}).click();await page.locator('.archive-table').getByText('ARC-TEST-0').click();await page.locator('.case-quick .btn').first().waitFor();
  assert.deepEqual(await page.locator('.case-quick .btn').evaluateAll(bs=>bs.filter(b=>b.scrollWidth>b.clientWidth+1||b.getBoundingClientRect().left<b.closest('.case-pin').getBoundingClientRect().left).map(b=>b.textContent)),[],'No quick button is cut');await screen('archive-window');
  await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'});
  await rpc('mawatheeq_office_request',[login.token,'save_work',JSON.stringify({item:{...saved,status:'cancelled'}})]);
 }
 // import (synthetic): files without a case, an automatic link by court number, then manual links from the file and from the case.
 await rpc('mawatheeq_local_request',[login.token,'save_case',JSON.stringify({case:{id:'ui-case-auto',code:'AUTO-1',autoNumber:'260000001',client:'شركة اختبار الواجهة',clientGroup:'شركة اختبار الواجهة',opponent:'خصم آلي',date:'2026-09-01',type:'حكم أول درجة',outcome:'لصالحنا',procedures:[],revision:0}})]);
 await db.exec('reset role');
 const uiClient=(await db.query(`insert into mawatheeq_private.client_entities(payload) values('{"name":"شركة تجريبية للاتصالات","kind":"organization","sector":"telecom","aliases":[],"contacts":[],"notes":"","needsReview":false}') returning id::text`)).rows[0].id;
 await db.exec("update mawatheeq_private.client_entities set payload=payload||jsonb_build_object('id',id::text) where payload->>'id' is null;set role anon");
 {const X=require(require.resolve('xlsx',{paths:[process.cwd()]}));const w=X.utils.book_new();
  const head=['إسم الموكل','رقم الملف','إسم الخصم','حالة الملف','سبب المديونية','قيمة المطالبة','رقم العقد','الرقم الآلى - ملف','ترقيم 1','ترقيم 4','تاريخ الورود','رقم الهوية - الخصم','عنوان المنزل - الخصم','ملاحظات 1','ملاحظات 2','الجنسية - الخصم','الوظيفة - الخصم','المنطقة','القطعة','إجمالى المدفوعات','إجمالى المصروفات'];
  X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([head,['شركة تجريبية','W-1','SYNTHETIC ONE','سوفت','50000001',120.5,'C-1','260000001','بدون','0','03/10/2026','290010100126','','فارغ','','TESTLAND','خارج البلاد','','',20,0],
   ['شركة تجريبية','W-2','SYNTHETIC TWO','تحت الرفع','50000002',75,'C-2','هولد','SA','','03/10/2026','200000000002','','','','','','','',0,0],
   ['شركة تجريبية','W-3','SYNTHETIC TWO','سكت','50000003',40,'C-3','','بدون','','03/10/2026','200000000002','','','','','','','',0,0]]),'Files');
  await switchTo('التحصيل');
  await page.getByLabel('ملف Excel للتحصيل',{exact:true}).setInputFiles({name:'collections.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(X.write(w,{type:'array',bookType:'xlsx'}))});
  const dlg=page.getByRole('dialog');const stat=async label=>dlg.locator('.import-summary>div').filter({hasText:label}).locator('b').innerText();
  await dlg.getByText('SYNTHETIC TWO').first().waitFor();assert.equal(await stat('ملف جديد'),'3');assert.equal(await stat('بالرقم الآلي لأمر الأداء'),'1');
  await screen('collection-import');await dlg.getByRole('button',{name:'استيراد 3 ملف'}).click();await dlg.waitFor({state:'detached'});
  let recs=await dept('collections','records_page');const byCode=c=>recs.find(r=>r.kind==='file'&&r.payload.code===c);
  assert.equal(byCode('W-1').caseId,'','A file is not linked to a case by number: the order\'s automatic number is not the case\'s');assert.equal(byCode('W-1').payload.fileAutoNumber,'260000001');assert.equal(byCode('W-1').payload.orderAuto||'','');assert.equal(byCode('W-2').caseId,'');assert.equal(byCode('W-2').payload.customerId,'50000002');assert.equal(byCode('W-2').payload.fileStatus,'تحت الرفع');
  assert.ok(recs.some(r=>r.kind==='payment'&&r.subjectId===byCode('W-1').id&&r.payload.amount==='20'),'Paid total carried over');
  // Data checks: civil IDs failing the check digit, debtors with several files, files without a phone.
  const cards=async()=>(await page.locator('.collection-row .collection-code').allInnerTexts()).filter(c=>c.startsWith('W-')).sort();
  if(!await page.getByLabel('تدقيق البيانات',{exact:true}).count())await page.getByRole('button',{name:/^تصفية إضافية/}).click();const check=page.getByLabel('تدقيق البيانات',{exact:true});
  await check.selectOption('badcivil');await page.waitForTimeout(150);assert.deepEqual(await cards(),['W-2','W-3'],'Civil IDs failing the check digit are flagged');
  await page.locator('.collection-row').filter({hasText:'W-2'}).getByText('رقم مدني؟').waitFor();
  await check.selectOption('shared');await page.waitForTimeout(150);assert.deepEqual(await cards(),['W-2','W-3'],'Files of the same debtor');
  await page.locator('.collection-row').filter({hasText:'W-2'}).getByText('2 ملفات للخصم').waitFor();
  await check.selectOption('nophone');await page.waitForTimeout(150);assert.ok((await cards()).includes('W-1'));
  await check.selectOption('');
  // Select every result, share the files in turn between two people and link them to the client profile.
  await page.getByRole('checkbox',{name:/^تحديد كل النتائج/}).check();
  const pickedCount=Number((await page.locator('.pick-bar b').innerText()).match(/\d+/)[0]);
  await page.getByLabel('توزيع على موظف أو أكثر (افصل بـ ،)',{exact:true}).fill('علي، منى');
  await page.getByLabel('ربط بملف الموكل',{exact:true}).selectOption({label:'شركة تجريبية للاتصالات'});
  await page.locator('.pick-bar').getByText(/بالتناوب على 2 موظفين/).waitFor();await screen('collection-distribute');
  await page.getByRole('button',{name:'تطبيق على المحدد'}).click();await page.getByText(`حُدّث ${pickedCount} ملف`).first().waitFor();
  recs=await dept('collections','records_page');const shared=recs.filter(r=>r.kind==='file'&&!r.archived);
  assert.equal(shared.filter(r=>r.payload.assignedTo==='علي').length,Math.ceil(pickedCount/2),'Round-robin first person');
  assert.equal(shared.filter(r=>r.payload.assignedTo==='منى').length,Math.floor(pickedCount/2),'Round-robin second person');
  assert.ok(shared.every(r=>r.payload.clientEntityId===uiClient),'Bulk client link');
  // In the file: the other file of the same debtor and the civil ID warning.
  await page.locator('.collection-row').filter({hasText:'W-3'}).getByRole('button',{name:'فتح الملف'}).click();
  await page.getByRole('tab',{name:/^الأطراف والمطالبة/}).click();await page.getByText('ملفات أخرى لنفس الخصم (1)').waitFor();
  await page.getByText(/لا يطابق رقم التحقق/).waitFor();assert.equal(await page.getByLabel('الموكل في سجل الموكلين',{exact:true}).inputValue(),uiClient);
  await screen('collection-debtor');
  // Several parties: a second defendant is added, saved, counted in the title and kept with the file.
  await page.getByRole('button',{name:'إضافة مدعى عليه'}).click();const extra=page.locator('.extra-party').first();
  await extra.getByLabel('الاسم 2',{exact:true}).fill('SYNTHETIC THREE');await extra.getByLabel('الرقم المدني',{exact:true}).fill('280010100002');
  await page.getByRole('button',{name:'حفظ ملف التحصيل'}).click();await page.getByText('حُفظ ملف التحصيل').first().waitFor();
  await page.locator('[data-record-window] .case-pin').getByText(/SYNTHETIC TWO وآخر/).waitFor();await screen('collection-parties');
  recs=await dept('collections','records_page');assert.deepEqual(byCode('W-3').payload.defendants.map(x=>[x.name,x.civilId]),[['SYNTHETIC THREE','280010100002']],'The second defendant is saved');
  assert.equal(await page.getByText('المدعي (الموكل)',{exact:true}).count()>0,true,'The plaintiff is not assumed to be a company');
  // «إنشاء قضية من الملف»: blocked with a reason while edits are unsaved; asks for the office code (a file number is not a case code), refuses a taken code, then opens the case and links the file.
  const makeCase=page.getByRole('button',{name:'إنشاء قضية من الملف'});await page.getByLabel('العنوان',{exact:true}).fill('عنوان مؤقت');
  assert.equal(await makeCase.isDisabled(),true);await screen('make-case-blocked');await page.locator('.make-case-needs').getByText('احفظ تعديلات الملف أولاً').waitFor();
  await page.getByLabel('العنوان',{exact:true}).fill((byCode('W-3').payload.address)||'');await page.waitForFunction(()=>!document.querySelector('.make-case')?.disabled);
  await makeCase.click();const mk=page.getByRole('dialog',{name:'إنشاء قضية من ملف التحصيل'});
  assert.equal(await mk.getByRole('button',{name:'إنشاء القضية وربط الملف'}).isDisabled(),true);await mk.getByLabel('كود المكتب للقضية',{exact:true}).fill('TEST-0');await mk.getByText('هذا الكود لقضية موجودة؛').waitFor();
  // A code (or automatic number) that belongs to a case shows that case and the files already linked to it, and offers to link to it instead.
  const existing=mk.locator('.existing-case');await existing.getByText(/كود TEST-0 · الرقم الآلي 1000/).waitFor();await existing.getByText(/ملفات التحصيل المرتبطة بها \(\d+\)/).waitFor();
  assert.ok(await existing.getByRole('button',{name:'ربط هذا الملف بهذه القضية بدلاً من إنشاء قضية'}).isVisible());await screen('make-case-existing');
  await mk.getByLabel('كود المكتب للقضية',{exact:true}).fill('');await mk.getByLabel('الرقم الآلي للقضية (بوابة العدل)',{exact:true}).fill('1000');
  await mk.getByText('هذا الرقم الآلي لقضية موجودة؛').waitFor();await existing.getByText(/^هذا الرقم الآلي لقضية موجودة/).waitFor();await mk.getByLabel('الرقم الآلي للقضية (بوابة العدل)',{exact:true}).fill('');
  await mk.getByLabel('كود المكتب للقضية',{exact:true}).fill('W-3');await mk.getByText('هذا رقم ملف التحصيل').waitFor();
  assert.equal(await mk.getByLabel('الرقم الآلي للقضية (بوابة العدل)',{exact:true}).inputValue(),'','The case automatic number is not taken from the file');
  await mk.getByLabel('كود المكتب للقضية',{exact:true}).fill('COL-W3');await screen('make-case');await mk.getByRole('button',{name:'إنشاء القضية وربط الملف'}).click();
  await page.getByText(/أُنشئت القضية COL-W3 ورُبط بها الملف/).first().waitFor();await page.locator('.case-link').getByText(/COL-W3/).waitFor();
  assert.equal(await makeCase.count(),0,'The button leaves once the file has a case');
  recs=await dept('collections','records_page');const made=(await rpc('mawatheeq_local_request',[login.token,'cases_page',JSON.stringify({offset:0})])).find(c=>c.payload?.code==='COL-W3'||c.code==='COL-W3');
  assert.ok(made,'The case is in the cases register');assert.equal(byCode('W-3').caseId,made.id,'The file is linked to the new case');
  const mp=made.payload||made;assert.equal(mp.opponent,byCode('W-3').payload.defendant+' وSYNTHETIC THREE','The case names every defendant');assert.equal(mp.clientEntityId,uiClient);assert.equal(mp.workflow||'','','A filed case, not a study');
  await page.keyboard.press('Escape');
  await dept('collections','link_case',{id:byCode('W-3').id,revision:byCode('W-3').revision,caseId:'ui-case-0'}); // the steps below move W-3 to another case from that case
  await page.locator('.collection-row').filter({hasText:'W-2'}).getByRole('button',{name:'فتح الملف'}).click();
  // The side panel's «ربط بقضية» opens the picker in «الأطراف والمطالبة».
  await page.locator('.case-quick').getByRole('button',{name:'ربط بقضية',exact:true}).click();await page.getByRole('tab',{name:/^الأطراف والمطالبة/,selected:true}).waitFor();
  await page.getByRole('dialog').getByLabel('القضية المرتبطة',{exact:true}).selectOption('ui-case-1');await page.getByRole('button',{name:'ربط الملف بالقضية',exact:true}).click();
  await page.getByText('رُبط الملف بالقضية').first().waitFor();await page.keyboard.press('Escape');
  recs=await dept('collections','records_page');assert.equal(byCode('W-2').caseId,'ui-case-1','Linked from the file');
  // From the case: the linked file shows, and another file is attached by searching.
  await switchTo('القضايا');
  // «ملفاتي الورقية»: every file the archive handed you, here the one sent, received and returned earlier.
  await page.getByRole('button',{name:'ملفاتي الورقية',exact:true}).click();await page.getByRole('button',{name:/^المكتملة/}).click();
  await page.getByRole('button',{name:/^الجارية/}).click();const trip=page.locator('.journey.short').first();for(const step of ['أرسله الأرشيف إليك','استلمتَه','رفض الأرشيف إرجاعك','أبلغتَ بإرجاعه','عاد ناقصاً: صورة الحكم'])await trip.getByText(step,{exact:true}).waitFor();await screen('paper-page');
  await page.getByRole('button',{name:/^سجل الأحكام/}).first().click();await page.getByRole('button',{name:'فتح القضية TEST-1',exact:true}).click();
  // The case's paper file: where it is, and a request the archive receives.
  await page.locator('.case-paper').getByText('ARC-00001').waitFor();await page.locator('.case-paper').getByRole('button',{name:'طلب الملف'}).first().click();
  await page.getByRole('button',{name:'إرسال الطلب'}).click();await page.locator('.case-paper').getByText(/طلبته · بانتظار التجهيز/).first().waitFor();
  assert.ok((await dept('archive','records_page')).some(r=>r.kind==='request'&&r.payload.status==='pending'&&r.payload.requester),'The request reaches the archive');
  await page.getByRole('tab',{name:/^ملفات التحصيل/}).click();await page.getByText('ملف W-2').waitFor();await page.getByRole('button',{name:'ربط ملف تحصيل'}).click();await page.getByLabel(/ابحث برقم الملف/).fill('W-3');
  // A file already linked elsewhere names that case, and moving it asks first.
  const w3=page.locator('.linked-files li').filter({hasText:'W-3'});await w3.getByText(/مرتبط بالقضية كود TEST-0 · الرقم الآلي 1000/).waitFor();
  let asked='';page.once('dialog',d=>{asked=d.message();void d.accept()});
  await w3.getByRole('button',{name:'ربط بهذه القضية'}).click();await page.getByText('ملف W-3').waitFor();await screen('case-collections');
  assert.match(asked,/مرتبط بالقضية كود TEST-0/,'Moving a file names the case it leaves');
  recs=await dept('collections','records_page');assert.equal(byCode('W-3').caseId,'ui-case-1','Linked from the case');await page.keyboard.press('Escape');
  // The client profile lists its collection files.
  await page.getByRole('button',{name:/^الموكلون/}).first().click();await page.locator('.client-card').filter({hasText:'شركة تجريبية للاتصالات'}).click();
  await page.getByText(/^ملفات التحصيل \(\d+\)$/).waitFor();await page.locator('.entity-collections').getByText('ملف W-2').waitFor();await screen('client-collections');await page.keyboard.press('Escape');
  // «مراجعة سريعة»: client files marked for review, confirmed in one click, and a likely duplicate merged into its twin.
  await db.exec('reset role');
  await db.query(`insert into mawatheeq_private.client_entities(payload) values('{"name":"مؤسسة المراجعة السريعة","kind":"unknown","sector":"other","aliases":[],"contacts":[],"notes":"","needsReview":true}'),('{"name":"شركة تجريبية للاتصالات (Test)","kind":"unknown","sector":"other","aliases":[],"contacts":[],"notes":"","needsReview":true}')`);
  await db.exec("update mawatheeq_private.client_entities set payload=payload||jsonb_build_object('id',id::text) where payload->>'id' is null;set role anon");
  await page.reload();await page.getByRole('heading',{name:'الموكلون',level:1}).waitFor();
  await page.getByRole('button',{name:/^مراجعة سريعة/}).click();const rv=page.locator('.client-review');
  const quick=rv.locator('tr',{hasText:'مؤسسة المراجعة السريعة'}),twin=rv.locator('tr',{hasText:'شركة تجريبية للاتصالات (Test)'});
  await quick.waitFor();await twin.locator('.client-dup').waitFor({timeout:5000});assert.match(await twin.locator('.client-dup').innerText(),/شركة تجريبية للاتصالات/,'The likely twin is named beside it');await screen('client-review');
  await quick.getByLabel('نوع مؤسسة المراجعة السريعة').selectOption('organization');await quick.getByRole('button',{name:'تأكيد'}).click();await quick.waitFor({state:'detached'});
  await twin.getByRole('button',{name:'دمج'}).click();await page.getByRole('alertdialog').getByRole('button',{name:/تأكيد أنهما الجهة نفسها/}).click();await twin.waitFor({state:'detached'});
  await db.exec('reset role');
  const ents=(await db.query("select payload->>'name' name,payload->>'kind' kind,(payload->>'needsReview')::boolean review,merged_into from mawatheeq_private.client_entities where payload->>'name' in ('مؤسسة المراجعة السريعة','شركة تجريبية للاتصالات (Test)')")).rows;
  await db.exec('set role anon');
  assert.deepEqual(ents.find(e=>e.name==='مؤسسة المراجعة السريعة'),{name:'مؤسسة المراجعة السريعة',kind:'organization',review:false,merged_into:null},'Confirmed with its kind');
  assert.ok(ents.find(e=>e.name==='شركة تجريبية للاتصالات (Test)').merged_into,'The duplicate is merged into its twin');
  await page.getByRole('button',{name:'عرض القائمة'}).click();}
 for(const name of ['السكرتارية','التحصيل','المحاسبة','الموارد البشرية','الأرشيف']){
  await switchTo(name);await page.setViewportSize({width:390,height:844});await page.locator('.department-hero:visible, .sec-agenda:visible, .work-desk:visible').first().waitFor();await screen('mobile-'+({'السكرتارية':'secretary','التحصيل':'collections','المحاسبة':'accounting','الموارد البشرية':'hr','الأرشيف':'archive'}[name]));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true,name+' mobile overflow');await page.setViewportSize({width:1440,height:1000});
 }
 // Department-only read-only account gets exactly its chooser cards and safe case summaries.
 await db.exec('reset role');const staffId=(await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('dept_ui_reader',extensions.crypt('Synthetic-password-123',extensions.gen_salt('bf',4)),false) returning id")).rows[0].id;
 await db.query("insert into public.mawatheeq_members(user_id,role) values($1,'editor')",[staffId]);await db.exec('set role anon');
 await rpc('mawatheeq_office_request',[login.token,'set_member_access',JSON.stringify({id:staffId,revision:0,permissions:{sections:['collections','hr'],caseScope:'selected',caseIds:['ui-case-0'],canEdit:false,canExport:false}})]);
 const sc=await browser.newContext({viewport:{width:1280,height:900}}),staff=await sc.newPage();await configurePage(staff);
 await staff.goto(base+'#settings');await staff.getByLabel('اسم المستخدم',{exact:true}).fill('dept_ui_reader');await staff.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');await staff.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();await staff.getByRole('heading',{name:'اختر مساحة عملك',exact:true}).waitFor();
 assert.equal(await staff.locator('.workspace-option').count(),2);assert.equal(await staff.getByRole('button',{name:'فتح القضايا',exact:true}).count(),0);
 const before=calls.length;await staff.getByRole('button',{name:'فتح التحصيل',exact:true}).click();await staff.getByRole('button',{name:'فتح الملف',exact:true}).waitFor();
 assert.equal(calls.slice(before).some(c=>c.name==='mawatheeq_local_request'&&c.action==='cases_page'),false);
 assert.equal(await staff.getByRole('button',{name:'ملف تحصيل جديد',exact:true}).count(),0);assert.equal(await staff.getByRole('button',{name:'تصدير القائمة',exact:true}).count(),0);
 await staff.getByRole('button',{name:'فتح الملف',exact:true}).click();await staff.getByRole('tab',{name:/^الأطراف والمطالبة/}).click();assert.equal(await staff.getByLabel('العنوان',{exact:true}).isDisabled(),true);assert.equal(await staff.getByRole('button',{name:'إضافة الإفادة'}).count(),0,'Read-only staff cannot add statements');assert.equal(await staff.getByRole('button',{name:'تسجيل مراجعة المصدر',exact:true}).count(),0);assert.equal(await staff.getByRole('button',{name:'إنشاء صحيفة Word',exact:true}).count(),0);await staff.keyboard.press('Escape');
 await staff.getByRole('button',{name:/^حساب /}).click();await staff.getByRole('button',{name:'خروج',exact:true}).click();await staff.getByLabel('اسم المستخدم',{exact:true}).fill('dept_ui_reader');await staff.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');await staff.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();await staff.getByRole('heading',{name:'اختر مساحة عملك',exact:true}).waitFor();
 await staff.evaluate(()=>sessionStorage.setItem('mawatheeq.workspace.v1','legal'));await staff.reload();await staff.getByRole('heading',{name:'اختر مساحة عملك',exact:true}).waitFor();
 // The picture of the last screen shown while the app loads (public/instant.js) is counted only once it has given way.
 await staff.locator('#instant-screen').waitFor({state:'detached'});assert.equal(await staff.locator('.workspace-option').count(),2,'Forged workspace preference cannot grant legal access');
 await staff.getByRole('button',{name:/^حساب /}).click();await staff.getByRole('button',{name:'تغيير كلمة المرور',exact:true}).click();await staff.getByLabel('كلمة المرور الحالية',{exact:true}).fill('Unsaved-password-from-previous-user');
 const otherTab=await sc.newPage();await configurePage(otherTab);await otherTab.goto(base);
 await otherTab.evaluate(token=>localStorage.setItem('mawatheeq.local-session.v1',token),login.token);
 await staff.getByRole('heading',{name:'اختر مساحة عملك',exact:true}).waitFor();assert.equal(await staff.locator('.workspace-option').count(),9);
 await staff.getByRole('button',{name:/^حساب /}).click();await staff.getByRole('button',{name:'تغيير كلمة المرور',exact:true}).click();assert.equal(await staff.getByLabel('كلمة المرور الحالية',{exact:true}).inputValue(),'','Cross-tab session replacement clears old password inputs');
 // «الملفات»: the share's folders (here made in the browser's own storage). Every scan is copied by itself into its day's
 // folder, named as the office names its own («15-11-2026»), one is
 // copied into its case's folder as «name code», and nothing ever leaves the inbox; the cases folder tells which
 // folders match the register and which names lack the code.
 {const makeRoots=async()=>{const root=await navigator.storage.getDirectory(),roots={};window.__mawatheeqFileRoots=roots;
   for(const k of ['inbox','daily','cases','orders'])roots[k]=await root.getDirectoryHandle(k,{create:true});return roots};
  await page.addInitScript(`(${makeRoots})()`);
  await page.evaluate(async src=>{const make=eval(src);const root=await navigator.storage.getDirectory();for await(const [n] of root.entries())await root.removeEntry(n,{recursive:true});const roots=await make();
   const put=async(dir,name,text)=>{const f=await dir.getFileHandle(name,{create:true});const w=await f.createWritable();await w.write(new Blob(['%PDF-1.4 '+text],{type:'application/pdf'}));await w.close()};
   await put(roots.inbox,'scan-0001.pdf','one');await put(roots.inbox,'scan-0002.pdf','second');
   const c=await roots.cases.getDirectoryHandle('TEST-1',{create:true});await put(c,'صحيفة TEST-1.pdf','x');await put(c,'مستند بلا كود.pdf','y');
   // Wafi's case folders inside the scanner's share (owner, 23 December 2026): TEST-3 is Wafi 1015, and no case has 77.
   let wafi=roots.inbox;for(const n of ['اسكان بالاكواد متدوال','أكواد متداول الوافي'])wafi=await wafi.getDirectoryHandle(n,{create:true});
   await put(await wafi.getDirectoryHandle('1015',{create:true}),'م قرار جلسة كود 1015.pdf','w');await put(wafi,'م نوتة حضور كود 1015.pdf','l');await put(wafi,'م حكم كود 77.pdf','n');
   await put(await roots.cases.getDirectoryHandle('TEST-3',{create:true}),'صحيفة TEST-3.pdf','z');
   await roots.cases.getDirectoryHandle('ZZZ-404',{create:true});const o=await roots.orders.getDirectoryHandle('شركة اختبار',{create:true});await put(o,'order-1.pdf','o')},`(${makeRoots})`);
  await switchTo('الملفات');const inbox=page.getByRole('list',{name:'ملفات الوارد'});await inbox.getByText('scan-0001.pdf').waitFor();
  await page.getByText('رُتب ملفان تلقائياً في المسح اليومي.').first().waitFor();await inbox.getByText('في المسح اليومي').first().waitFor();await screen('file-room-inbox');
  await inbox.getByText('scan-0002.pdf').click();
  await page.getByLabel('اسم المستند',{exact:true}).fill('حكم أول درجة');await page.getByLabel('كود القضية',{exact:true}).selectOption('TEST-2');
  await page.getByText('ستُحفظ نسخة باسم:').waitFor();await page.getByRole('button',{name:'حفظ في ملف القضية'}).click();await page.getByText('حُفظ في ملف القضية TEST-2.').waitFor();
  // Filed scans leave the list of what waits, not the inbox.
  await inbox.getByText('scan-0002.pdf').waitFor({state:'detached'});await page.getByRole('button',{name:/^في ملف قضية/}).click();await inbox.getByText('scan-0002.pdf').waitFor();await inbox.getByText('في القضية TEST-2').waitFor();
  const placed=await page.evaluate(async()=>{const root=await navigator.storage.getDirectory(),names=async d=>{const o=[];for await(const [n] of d.entries())o.push(n);return o.sort()};
   const [y,m,dd]=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait',year:'numeric',month:'numeric',day:'numeric'}).format(new Date()).split('-').map(Number),parts=[`${dd}-${m}-${y}`]; // the day in Kuwait, as the app files it
   let d=await root.getDirectoryHandle('daily');for(const p of parts)d=await d.getDirectoryHandle(p);
   const inbox=await root.getDirectoryHandle('inbox'),note=JSON.parse(await (await (await inbox.getFileHandle('.mawatheeq-placed.json')).getFile()).text());
   return {inbox:await names(inbox),daily:await names(d),caseFiles:await names(await (await root.getDirectoryHandle('cases')).getDirectoryHandle('TEST-2')),note:Object.fromEntries(Object.entries(note).map(([k,v])=>[k,v.to.map(t=>t.where).sort()]))}});
  assert.deepEqual(placed,{inbox:['.mawatheeq-placed.json','scan-0001.pdf','scan-0002.pdf','اسكان بالاكواد متدوال'],daily:['scan-0001.pdf','scan-0002.pdf'],caseFiles:['حكم أول درجة TEST-2.pdf'],note:{'scan-0001.pdf':['daily'],'scan-0002.pdf':['cases','daily']}},'Copies by day and into the case as «name code»; the originals stay, and the note says where each went');
  await page.getByRole('button',{name:'ملفات القضايا'}).click();const folders=page.getByRole('list',{name:'مجلدات القضايا'});
  await folders.locator('.story-row',{hasText:'ZZZ-404'}).getByText('لا قضية بهذا الكود في السجل').waitFor();
  await folders.locator('.story-row',{hasText:'TEST-1'}).getByText(/اسم واحد لا ينتهي بالكود/).waitFor();
  await folders.locator('.story-row',{hasText:'TEST-2'}).getByText('ملف واحد').waitFor();await screen('file-room-cases');
  // Al Jasim's and Wafi's papers of one case in one window, found by either code; a Wafi code with no case stays alone.
  {const search=page.getByLabel('بحث في ملفات القضايا');await search.fill('1015');const line=folders.locator('.story-row',{hasText:'TEST-3'}).first();
   await line.getByText('1 من الجاسم، 2 من الوافي').waitFor();await line.click();const all=page.getByRole('list',{name:'ملفات TEST-3'});
   assert.equal(await all.locator('.file-place.wafi').count(),2);assert.equal(await all.locator('.file-place.jasim').count(),1);
   assert.equal(await all.getByRole('button',{name:/^إعادة تسمية/}).count(),1,'Wafi papers are read only');await screen('file-room-both-codes');await line.click();
   await search.fill('77');await folders.locator('.story-row',{hasText:'و77'}).getByText('لا قضية بهذا الكود في السجل').waitFor();await search.fill('');}
  // An opened folder (owner, 15 November 2026): each file on its line, a misnamed one put right in one click, another
  // renamed by hand (the .pdf kept), all on the share itself.
  await folders.locator('.story-row',{hasText:'TEST-1'}).first().click();const opened=page.getByRole('list',{name:'ملفات TEST-1'});
  await page.getByRole('button',{name:'إصلاح الأسماء (1)'}).click();await page.getByText('صُحح اسم ملف واحد.').first().waitFor();await opened.getByText('مستند بلا كود TEST-1.pdf').waitFor();
  await opened.getByRole('button',{name:'إعادة تسمية صحيفة TEST-1.pdf'}).click();await opened.getByLabel('الاسم الجديد لـ صحيفة TEST-1.pdf').fill('صحيفة الدعوى TEST-1');
  await opened.getByRole('button',{name:'حفظ الاسم'}).click();await opened.getByText('صحيفة الدعوى TEST-1.pdf').waitFor();await screen('file-room-case-folder');
  // Opened inside the page's own viewer, not a new tab (owner, 16 November 2026: «Failed to load PDF document»).
  // A real document of the person running the test (REAL_PDF, never kept in the repository) opened the same way.
  if(process.env.REAL_PDF)await page.evaluate(async b64=>{const root=await navigator.storage.getDirectory(),d=await (await root.getDirectoryHandle('cases')).getDirectoryHandle('TEST-1'),w=await (await d.getFileHandle('صحيفة الدعوى TEST-1.pdf')).createWritable();await w.write(new Blob([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))]));await w.close()},fs.readFileSync(process.env.REAL_PDF).toString('base64'));
  await opened.getByRole('button',{name:'فتح صحيفة الدعوى TEST-1.pdf'}).click();const viewer=page.getByRole('dialog',{name:/صحيفة الدعوى TEST-1\.pdf/});
  await viewer.locator('iframe.file-preview').waitFor();assert.equal(await viewer.getByRole('button',{name:'تنزيل'}).isEnabled(),true,'The document arrived');
  if(process.env.REAL_PDF)await page.waitForTimeout(4000);
  await screen('file-room-viewer');await viewer.getByRole('button',{name:'إغلاق'}).last().click();await viewer.waitFor({state:'detached'});
  assert.deepEqual(await page.evaluate(async()=>{const root=await navigator.storage.getDirectory(),d=await (await root.getDirectoryHandle('cases')).getDirectoryHandle('TEST-1'),o=[];for await(const [n] of d.entries())o.push(n);return o.sort()}),['صحيفة الدعوى TEST-1.pdf','مستند بلا كود TEST-1.pdf'],'Renamed on the share, nothing else');
  await folders.locator('.story-row',{hasText:'TEST-1'}).first().click();
  await page.getByRole('button',{name:'أوامر الأداء'}).click();await page.getByRole('list',{name:'شركات أوامر الأداء'}).getByText('شركة اختبار').waitFor();
  // «استكشاف»: a folder at a time, its path above it, a file opened from there (owner, 23 November 2026).
  {const tabs=page.getByRole('group',{name:'أقسام الملفات'});await tabs.getByRole('button',{name:'استكشاف'}).click();
   await page.getByRole('list',{name:'المجلدات'}).getByRole('button',{name:/ملفات القضايا/}).click();
   await page.getByRole('list',{name:'محتوى ملفات القضايا'}).getByRole('button',{name:/TEST-1/}).first().click();
   const inside=page.getByRole('list',{name:'محتوى TEST-1'});await inside.getByText('صحيفة الدعوى TEST-1.pdf').waitFor();
   await page.getByRole('navigation',{name:'المسار'}).getByText('TEST-1').waitFor();await screen('file-room-explore');
   await page.getByRole('navigation',{name:'المسار'}).getByRole('button',{name:'كل المجلدات'}).click();await page.getByRole('list',{name:'المجلدات'}).waitFor();}
  await page.getByRole('group',{name:'أقسام الملفات'}).getByRole('button',{name:'المسح اليومي'}).click();await page.getByRole('list',{name:/^ملفات /}).getByText('scan-0002.pdf').waitFor();await screen('file-room-daily');
  // The scans are read for their names in the background (owner, 16 November 2026: «noticed I gotta stay on that
  // specific tab in order for it to run»): leaving the tab does not stop it. A slow share is played by slowing each read.
  {const tabs=page.getByRole('group',{name:'أقسام الملفات'});
   // One scan at a time here (a two-core computer), so the reading is still under way when the tab is shown again; on a
   // stronger computer several are read at once (lib/scan-reading.ts).
   await page.evaluate(()=>{Object.defineProperty(navigator,'hardwareConcurrency',{configurable:true,get:()=>2})});
   await page.evaluate(()=>{const g=FileSystemFileHandle.prototype.getFile;window.__getFile=g;FileSystemFileHandle.prototype.getFile=async function(){await new Promise(r=>setTimeout(r,6000));return g.call(this)}});
   await page.getByRole('button',{name:'اقتراح الأسماء تلقائياً'}).click();await page.getByRole('button',{name:/^قراءة 0 من 2/}).waitFor();
   await tabs.getByRole('button',{name:'الوارد',exact:true}).click();await tabs.getByRole('button',{name:'المسح اليومي'}).click();
   await page.getByRole('button',{name:/^قراءة \d من 2/}).waitFor({timeout:15000});
   await page.evaluate(()=>{FileSystemFileHandle.prototype.getFile=window.__getFile});
   // These synthetic scans give no name: once read, the button is back for them.
   await page.getByRole('button',{name:'اقتراح الأسماء تلقائياً'}).waitFor({timeout:60000});}
  // Names suggested before come back after the page is opened again (owner, 16 November 2026: «WEBSITE DOESN'T CACHE
  // NAMES AFTER A RELOAD??»), and one is taken from its line with ✓.
  {await page.evaluate(async()=>{const root=await navigator.storage.getDirectory(),daily=await root.getDirectoryHandle('daily'),hints={};
    for await(const d of daily.values())if(d.kind==='directory')for await(const f of d.values())if(f.kind==='file'){const size=(await f.getFile()).size;
     hints[`${d.name}/${f.name}|${size}`]=f.name==='scan-0002.pdf'?{title:'صحيفة دعوى',code:'TEST-1',at:Date.now()}:{title:'حكم',code:'TEST-1',at:Date.now()}}
    const db=await new Promise((ok,no)=>{const r=indexedDB.open('mawatheeq-file-room',1);r.onupgradeneeded=()=>r.result.createObjectStore('roots');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
    await new Promise(ok=>{const t=db.transaction('roots','readwrite');t.objectStore('roots').put(hints,'scan-hints-5');t.oncomplete=ok})});
   await page.getByRole('button',{name:'الوارد',exact:true}).click();await page.getByRole('group',{name:'أقسام الملفات'}).getByRole('button',{name:'المسح اليومي'}).click();
   const day=page.getByRole('list',{name:/^ملفات /});await day.getByText('م صحيفة دعوى كود TEST-1').waitFor();await screen('file-room-suggested');
   // Taken, it is kept under Mawatheeq's name in the day's «مواثيق» folder, the scan left as it is for the office, which
   // still names its scans by hand with its current system's codes (owner, 24 November 2026).
   await day.getByRole('button',{name:'اعتماد الاسم المقترح لـ scan-0002.pdf'}).click();await page.getByText(/^آخر ما سُمّي: م صحيفة دعوى كود TEST-1\.pdf/).waitFor();
   await day.locator('.story-row.e-green',{hasText:'scan-0002.pdf'}).getByText('مواثيق: م صحيفة دعوى كود TEST-1').waitFor();
   // Its case's folder is there: a copy goes in too, under the same name (owner: «does pressing save put a copy in the case file?»).
   const inCase=code=>page.evaluate(async c=>{const root=await navigator.storage.getDirectory(),o=[];try{for await(const [n] of (await (await root.getDirectoryHandle('cases')).getDirectoryHandle(c)).entries())o.push(n)}catch{return null}return o.sort()},code);
   assert.ok((await inCase('TEST-1')).includes('م صحيفة دعوى كود TEST-1.pdf'),'Copied into its case folder, named in the office\'s way (owner, 23 November 2026)');
   // The rest one after another: what the document is, then its code in its own field; a known code tells its case, a
   // new one says so quietly, and Enter saves.
   await page.getByRole('button',{name:'تسمية الملفات (1)'}).click();const bar=page.getByRole('complementary',{name:'تسمية الملف'});
   assert.equal(await bar.getByLabel('ما هو المستند').inputValue(),'حكم','The bar opens with the suggestion');assert.equal(await bar.getByLabel('الكود').inputValue(),'TEST-1');
   await bar.locator('.scan-code-state.ok').waitFor();
   // Its ▼ opens the whole list, in any browser (owner: «you had a dropdown menu before, where did it go?»).
   await bar.getByRole('button',{name:'عرض القائمة'}).first().click();
   assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.suggest-list [role=option]')].filter(o=>{const r=o.getBoundingClientRect(),l=o.closest('.suggest-list').getBoundingClientRect();return r.bottom<=l.bottom&&r.top>=l.top&&r.bottom<innerHeight&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('[role=option]')!==o}).map(o=>o.textContent)),[],'The list is on top: nothing below it covers a choice');await bar.getByRole('option',{name:'حافظة منا',exact:true}).click();
   assert.equal(await bar.getByLabel('ما هو المستند').inputValue(),'حافظة منا');
   await bar.getByLabel('ما هو المستند').fill('نوتة حضور جلسة 16-11-2026');await bar.getByLabel('الكود').fill('99999');await bar.getByText('كود جديد: ليس في سجل القضايا ولا في ملفات القضايا').waitFor();
   // A new code: whether to make its folder is asked beside it, not ticked until the person says so.
   const make=bar.getByRole('checkbox',{name:'إنشاء مجلد 99999 ووضع نسخة فيه؟'});assert.equal(await make.isChecked(),false,'No folder made unless asked');
   await bar.getByText('تُحفظ نسخة في «مواثيق» باسم: م نوتة حضور جلسة 16-11-2026 كود 99999',{exact:true}).waitFor();await make.check();
   await bar.getByText('تُحفظ نسخة في «مواثيق» باسم: م نوتة حضور جلسة 16-11-2026 كود 99999 · ونسخة في مجلد القضية 99999',{exact:true}).waitFor();await screen('file-room-name');
   await bar.getByLabel('ما هو المستند').press('Enter');await page.getByText('سُمّيت كل ملفات هذا اليوم.',{exact:false}).waitFor();
   assert.equal(await page.getByRole('complementary',{name:'تسمية الملف'}).count(),0,'The bar closes once every scan of the day has a name');
   const dayFolder=()=>page.evaluate(async()=>{const root=await navigator.storage.getDirectory(),daily=await root.getDirectoryHandle('daily'),o={};
    for await(const h of daily.values())if(h.kind==='directory')for await(const [n,e] of h.entries()){if(e.kind!=='directory'){o[n]=true;continue}const k=[];for await(const [m] of e.entries())k.push(m);o[n]=k.sort()}return o});
   assert.deepEqual(await dayFolder(),{'scan-0001.pdf':true,'scan-0002.pdf':true,'مواثيق':['م صحيفة دعوى كود TEST-1.pdf','م نوتة حضور جلسة 16-11-2026 كود 99999.pdf']},'The day\'s scans as they were; Mawatheeq\'s names in its «مواثيق» folder');
   assert.deepEqual(await inCase('99999'),['م نوتة حضور جلسة 16-11-2026 كود 99999.pdf'],'The new code\'s folder made, as asked, with the copy');
   // A scan the office already named by hand gets its copy too: its name kept, the code read from it in place of the
   // office's (owner, 24 November 2026: «if the files already been named then keep the name and only change the code»).
   await page.evaluate(async()=>{const root=await navigator.storage.getDirectory(),daily=await root.getDirectoryHandle('daily');let d;for await(const h of daily.values())if(h.kind==='directory')d=h;
    const f=await d.getFileHandle('مذكرة دفاع 1234.pdf',{create:true}),w=await f.createWritable();await w.write(new Blob(['%PDF-1.4 named by hand'],{type:'application/pdf'}));await w.close();
    const size=(await f.getFile()).size,db=await new Promise((ok,no)=>{const r=indexedDB.open('mawatheeq-file-room',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
    const all=await new Promise(ok=>{const q=db.transaction('roots').objectStore('roots').get('scan-hints-5');q.onsuccess=()=>ok(q.result||{})});
    all[`${d.name}/مذكرة دفاع 1234.pdf|${size}`]={title:'مذكرة',code:'TEST-2',at:Date.now()};
    await new Promise(ok=>{const t=db.transaction('roots','readwrite');t.objectStore('roots').put(all,'scan-hints-5');t.oncomplete=ok})});
   await page.getByRole('group',{name:'أقسام الملفات'}).getByRole('button',{name:'الوارد',exact:true}).click();await page.getByRole('group',{name:'أقسام الملفات'}).getByRole('button',{name:'المسح اليومي'}).click();
   await day.locator('.story-row.e-amber',{hasText:'مذكرة دفاع 1234.pdf'}).getByText('م مذكرة دفاع كود TEST-2').waitFor();
   await day.getByRole('button',{name:'اعتماد الاسم المقترح لـ مذكرة دفاع 1234.pdf'}).click();
   await day.locator('.story-row.e-green',{hasText:'مذكرة دفاع 1234.pdf'}).getByText('مواثيق: م مذكرة دفاع كود TEST-2').waitFor();
   assert.deepEqual(await dayFolder(),{'scan-0001.pdf':true,'scan-0002.pdf':true,'مذكرة دفاع 1234.pdf':true,'مواثيق':['م صحيفة دعوى كود TEST-1.pdf','م مذكرة دفاع كود TEST-2.pdf','م نوتة حضور جلسة 16-11-2026 كود 99999.pdf']},'The office\'s name left on its scan; the copy carries Mawatheeq\'s code');
   // The day's copies go to their cases' folders with one button: copied, never moved, and none twice.
   await page.evaluate(async()=>{const root=await navigator.storage.getDirectory();await (await (await root.getDirectoryHandle('cases')).getDirectoryHandle('TEST-1')).removeEntry('م صحيفة دعوى كود TEST-1.pdf')});
   await page.getByRole('button',{name:'نسخ إلى ملفات القضايا (3)'}).click();
   await page.getByText('نُسخ ملف واحد إلى ملفات القضايا، وملفان كانا فيها من قبل.').waitFor();
   assert.ok((await inCase('TEST-1')).includes('م صحيفة دعوى كود TEST-1.pdf')&&(await inCase('TEST-2')).includes('م مذكرة دفاع كود TEST-2.pdf'),'Each copy in its case\'s folder');
   assert.equal((await dayFolder())['مواثيق'].length,3,'And still in the day\'s «مواثيق» folder');
   // The inbox knows where its scans went.
   await page.getByRole('group',{name:'أقسام الملفات'}).getByRole('button',{name:'الوارد',exact:true}).click();
   await page.getByRole('button',{name:/^في ملف قضية/}).click();
   await page.getByRole('list',{name:'ملفات الوارد'}).getByText('في القضية TEST-1').first().waitFor();await page.getByRole('list',{name:'ملفات الوارد'}).getByText('في القضية 99999').first().waitFor();
   await page.getByRole('group',{name:'أقسام الملفات'}).getByRole('button',{name:'المسح اليومي'}).click();}
  // From the print page, a file that cannot print yet is read again from its payment order's PDF, found by its automatic
  // number in «أوامر الأداء» (owner, 15 November 2026: «quick access to files for easier rescan»).
  {await db.exec('reset role');const autos=(await db.query("select distinct coalesce(nullif(payload->>'fileAutoNumber',''),payload->>'orderAuto') n from mawatheeq_private.department_records where workspace='collections' and kind='file' and not archived and coalesce(nullif(payload->>'fileAutoNumber',''),payload->>'orderAuto') ~ '^[0-9]{9}$'")).rows.map(r=>r.n);await db.exec('set role anon');
   if(autos.length){
    await page.evaluate(async ns=>{const root=await navigator.storage.getDirectory(),o=await (await root.getDirectoryHandle('orders')).getDirectoryHandle('شركة اختبار');for(const n of [...ns,'أمر بلا ملف']){const f=await o.getFileHandle(n+'.pdf',{create:true});const w=await f.createWritable();await w.write(new Blob(['%PDF-1.4 again'],{type:'application/pdf'}));await w.close()}},autos);
    await switchTo('التحصيل');await click('طباعة الحافظة والدعوى');await page.getByLabel('عرض',{exact:true}).last().selectOption('missing');
    await page.getByRole('button',{name:'إعادة قراءة الناقصة (1)'}).waitFor();await page.locator('.batch-table').getByRole('button',{name:'إعادة القراءة'}).click();
    await page.getByText('بدأت إعادة قراءة أمر واحد. راجعها واحفظها من شريط القراءة.').first().waitFor({timeout:30000});await screen('batch-print-rescan');
    await page.evaluate(()=>import('/Mawatheeq/lib/order-reading.ts').then(m=>m.orderReading.remove()).catch(()=>{}));
    await switchTo('الملفات');
    // Each company folder downloads whole and prints its files' bundles and claims from its own line (owner, 19 November 2026).
    await page.getByRole('group',{name:'أقسام الملفات'}).getByRole('button',{name:'أوامر الأداء'}).click();
    const line=page.getByRole('list',{name:'شركات أوامر الأداء'}).locator('.story-row',{hasText:'شركة اختبار'}).first();
    const [zip]=await Promise.all([page.waitForEvent('download',{timeout:30000}),line.getByRole('button',{name:/^تنزيل \(\d+\)$/}).click()]);
    assert.equal(zip.suggestedFilename(),'شركة اختبار.zip');
    await line.getByRole('button',{name:'الحافظة والصحيفة'}).click();const papers=page.getByRole('region',{name:'طباعة شركة اختبار'});
    await papers.getByText(/^\d+ من ملفات المجلد لها ملف تحصيل: 0 جاهز، و\d+ ينقصه شيء/).waitFor({timeout:30000});await papers.getByText(/^ينقصها: /).waitFor();
    // Saved in the delivery's own folder too, «حافظة» and «صحيفة دعوى» inside it (owner, 24 November 2026).
    await papers.getByText('تُحفظ الأوراق أيضاً في مجلدي «حافظة» و«صحيفة دعوى» داخل هذا المجلد.').waitFor();
    assert.equal(await papers.getByRole('button',{name:/معاينة وطباعة/}).isDisabled(),true,'Nothing ready to print');await screen('file-room-orders-print');
    // An order with no collection file is read and saved from here (owner, 24 November 2026); once given to the reading it
    // is told as being read (or as not saved), never offered again (owner, 25 November 2026: «now it's recounting?»).
    // They go on the list the office's computers read together (owner, 25 November 2026: «faster to work with»), this
    // computer helping: it takes each in turn, reads it and says how it went; these synthetic PDFs give nothing to read.
    // Both read before the counts are next asked for: the panel still learns how each went (23 December 2026).
    hideCounts=true;
    await papers.getByRole('button',{name:'إضافة أمرين إلى التحصيل'}).click();await page.getByText(/^أُضيف أمران إلى القراءة/).first().waitFor({timeout:30000});
    assert.equal(await papers.getByRole('button',{name:/إلى التحصيل$/}).count(),0,'Not offered again while it is in the reading');
    {let rows=[];for(let k=0;k<120;k++){await db.exec('reset role');rows=(await db.query("select status,device from mawatheeq_private.order_readings where delivery='شركة اختبار' order by file_name")).rows;await db.exec('set role anon');if(rows.length===2&&rows.every(r=>r.status==='failed'))break;await page.waitForTimeout(500)}
     assert.deepEqual(rows.map(r=>r.status),['failed','failed'],'Taken, read and told as not read');assert.ok(rows.every(r=>r.device),'By this computer');}
    await papers.getByRole('button',{name:'إعادة المحاولة (2)'}).waitFor({timeout:30000});hideCounts=false;await papers.getByText(/^لم تُقرأ أمران: /).waitFor();await screen('file-room-orders-shared');
    await papers.getByRole('button',{name:'إغلاق'}).click();await papers.waitFor({state:'detached'});
    // A payment order renamed in its company's folder (owner, 23 November 2026).
    await line.getByRole('button',{name:'ملفات شركة اختبار'}).click();const orderFiles=page.getByRole('list',{name:'ملفات شركة اختبار'});
    await orderFiles.getByRole('button',{name:'إعادة تسمية '+autos[0]+'.pdf'}).click();await orderFiles.getByLabel('الاسم الجديد لـ '+autos[0]+'.pdf').fill('أمر '+autos[0]);
    // Chrome may refuse to rename in place on a network share (owner, 16 November 2026): the file is copied under its new
    // name and the old one removed instead.
    await page.evaluate(()=>{const m=FileSystemFileHandle.prototype.move;window.__move=m;FileSystemFileHandle.prototype.move=()=>Promise.reject(new DOMException('The request is not allowed by the user agent or the platform in the current context.','NotAllowedError'))});
    await orderFiles.getByRole('button',{name:'حفظ الاسم'}).click();await orderFiles.getByText('أمر '+autos[0]+'.pdf').waitFor();
    await page.evaluate(()=>{FileSystemFileHandle.prototype.move=window.__move});
    assert.ok((await page.evaluate(async()=>{const o=await (await (await navigator.storage.getDirectory()).getDirectoryHandle('orders')).getDirectoryHandle('شركة اختبار'),n=[];for await(const [k] of o.entries())n.push(k);return n})).includes('أمر '+autos[0]+'.pdf'),'Renamed in the folder');
    // The delivery each file came in, recorded from its folder when «أوامر الأداء» opened, shows as a section of التحصيل
    // (owner, 24 November 2026: «I want it to also show in tahseel as sections»).
    {let n=0;for(let k=0;k<60&&!n;k++){await db.exec('reset role');n=(await db.query("select count(*)::int n from mawatheeq_private.collection_deliveries where delivery='شركة اختبار'")).rows[0].n;await db.exec('set role anon');if(!n)await page.waitForTimeout(500)}
     assert.ok(n>0,'Recorded from the folder');
     await switchTo('التحصيل');
     // The page reopens on the view left before (owner, 2 December 2026); the files are one click away.
     await page.getByRole('group',{name:'أقسام التحصيل'}).getByRole('button',{name:'ملفات التحصيل',exact:true}).click();
     // The two orders not saved wait in التحصيل's reading bar for review; set aside here.
     await page.getByRole('status',{name:'قراءة أوامر الأداء'}).getByRole('button',{name:'تجاهل'}).click();await page.getByRole('status',{name:'قراءة أوامر الأداء'}).waitFor({state:'detached'});
     const sections=page.getByRole('list',{name:'التسليمات'});await sections.getByRole('button',{name:/شركة اختبار/}).click();
     await page.getByText(/^1 \/ /).or(page.locator('.collection-code').first()).first().waitFor();await screen('collections-deliveries');
     assert.equal(await sections.getByRole('button',{name:/شركة اختبار/}).getAttribute('aria-pressed'),'true','Its files alone');
     // And on the print page, where they are used most (owner, 25 November 2026: «why don't the files organization carry
     // over to the actual good use case of printing?»).
     await click('طباعة الحافظة والدعوى');await page.getByLabel('عرض',{exact:true}).last().selectOption('all');
     const printSections=page.getByRole('list',{name:'التسليمات'}).last(),allRows=await page.locator('.batch-table tbody tr').count();
     await printSections.getByRole('button',{name:/شركة اختبار/}).click();
     assert.equal(await printSections.getByRole('button',{name:/شركة اختبار/}).getAttribute('aria-pressed'),'true');
     const inIt=await page.locator('.batch-table tbody tr').count();
     assert.ok(inIt>0&&inIt<allRows,`Its files alone on the print page (${inIt} of ${allRows})`);await screen('batch-print-deliveries');
     await printSections.getByRole('button',{name:/شركة اختبار/}).click();
     await switchTo('الملفات');}
   }}
  // From another branch with nothing installed (owner, 15 November 2026: «it's chrome in kuwait, zen in egypt»): this
  // Chrome, which holds the folders, answers with one button; a Zen-like page elsewhere then sees the inbox and opens a scan.
  await page.getByRole('button',{name:'المجلدات',exact:true}).click();await page.getByRole('button',{name:'السماح بالوصول من الفروع'}).click();
  await page.getByText(/^متصل: يمكن لزملاء الفروع/).waitFor({timeout:30000});await screen('file-room-chrome-branch');
  const far=await context.newPage();await configurePage(far);supportFilterSelects(far.locator('body'));
  await far.addInitScript(`delete window.showDirectoryPicker;delete Window.prototype.showDirectoryPicker;window.__mawatheeqFilesHelper='http://127.0.0.1:9';`);
  await far.goto(base);await far.getByRole('heading',{name:'اختر مساحة عملك',exact:true}).waitFor();await far.getByRole('button',{name:'فتح الملفات',exact:true}).click();
  await far.getByText('عن بُعد: جهاز مكتب الكويت').waitFor({timeout:30000});
  // The files program can be downloaded from here too, with where it is to be installed.
  {const get=far.getByRole('link',{name:'تنزيل برنامج الملفات',exact:true});assert.match(await get.getAttribute('href'),/helper\/mawatheeq-files-setup\.cmd$/);assert.match(await get.getAttribute('title'),/«جهاز مكتب الكويت» نفسه/);
   await far.screenshot({path:artifacts+'/file-room-far-download.png'});}
  // Both scans are in a case by now: the inbox shows them under «في الوارد» (all), not among those still to place.
  await far.getByRole('button',{name:/^في الوارد/}).first().click({timeout:30000});await far.getByRole('list',{name:'ملفات الوارد'}).getByText('scan-0001.pdf').click({timeout:30000});await far.locator('iframe.file-preview').waitFor({timeout:30000});
  // A scan named from there (owner, 16 November 2026: «can't make me do it in egypt's side?»): this Chrome renames it.
  await far.getByRole('group',{name:'أقسام الملفات'}).getByRole('button',{name:'المسح اليومي'}).click();const farDay=far.getByRole('list',{name:/^ملفات /});
  await farDay.getByRole('button',{name:'تسمية scan-0002.pdf'}).click({timeout:30000});const farBar=far.getByRole('complementary',{name:'تسمية الملف'});
  assert.equal(await farBar.getByLabel('ما هو المستند').inputValue(),'صحيفة دعوى');assert.equal(await farBar.getByLabel('الكود').inputValue(),'TEST-1');
  // A session note of a case in the register: its decision, typed from the paper, is recorded in the case on saving
  // (owner, 16 November 2026: «change the current status in the background to the current info viewed»).
  await farBar.getByLabel('ما هو المستند').fill('نوتة حضور جلسة 16-11-2026');const rec=farBar.getByRole('checkbox',{name:'تسجيل قرار هذه الجلسة في القضية TEST-1'});await rec.check();
  await farBar.getByLabel('ما هو المستند').press('Enter');await far.getByText('اختر قرار الجلسة، أو ألغِ «تسجيل القرار».').first().waitFor();
  await farBar.getByRole('combobox',{name:'قرار الجلسة'}).selectOption('صدور الحكم');await farBar.getByLabel('التفاصيل (كما كُتبت)').fill('بالطلبات');
  await farBar.getByLabel('ما هو المستند').press('Enter');
  // Its decision recorded: the office's «نوتة حضور + قرار جلسة».
  await far.getByText(/^آخر ما سُمّي: م نوتة حضور \+ قرار جلسة 16-11-2026 كود TEST-1\.pdf · سُجل قرار الجلسة في TEST-1/).waitFor({timeout:30000});
  {await db.exec('reset role');const procs=(await db.query("select p from public.mawatheeq_cases c, jsonb_array_elements(c.payload->'procedures') p where c.payload->>'code'='TEST-1' and p->>'decision'='صدور الحكم' and p->>'source'='إدخال يدوي'")).rows;await db.exec('set role anon');
   assert.equal(procs.length,1,'The decision recorded once in the case');assert.match(procs[0].p.text,/صدور الحكم — بالطلبات/);}
  assert.ok((await page.evaluate(async()=>{const root=await navigator.storage.getDirectory(),daily=await root.getDirectoryHandle('daily'),o=[];
   for await(const h of daily.values())if(h.kind==='directory')for await(const [n] of (await h.getDirectoryHandle('مواثيق')).entries())o.push(n);return o})).includes('م نوتة حضور + قرار جلسة 16-11-2026 كود TEST-1.pdf'),'Kept by the office computer in the day\'s «مواثيق» folder');
  // A newer listing from the office computer is taken in by itself with a small notice, never while a scan is being
  // named (owner, 24 November 2026: «automatic … with only a notification … instead of it taking the whole page»).
  {await farDay.getByRole('button',{name:'تسمية scan-0001.pdf'}).click();await farBar.waitFor();
   await far.evaluate(()=>dispatchEvent(new CustomEvent('mawatheeq:remote-fresh',{detail:'daily'})));await far.waitForTimeout(1500);
   assert.equal(await far.getByText('تحدّثت القوائم من جهاز المكتب.').count(),0,'Not while a scan is being named');
   assert.equal(await far.getByText('وصلت قائمة أحدث من جهاز المكتب.').count(),0,'No banner across the page');
   await farBar.getByRole('button',{name:'إغلاق'}).click();await far.getByText('تحدّثت القوائم من جهاز المكتب.').waitFor({timeout:15000});
   await far.getByRole('list',{name:/^ملفات /}).getByText('scan-0001.pdf').waitFor({timeout:30000});}
  await far.close();
  // Stopped again from this Chrome: nobody elsewhere sees it any more.
  await page.getByRole('button',{name:'إيقاف الوصول'}).click();await page.getByText('أُوقف الوصول من الفروع.').first().waitFor();}
 // The same room from a browser that cannot be given folders (Zen, Firefox): through «برنامج الملفات» on this computer,
 // its folders typed in once; the scans are copied by day and into a case, and nothing leaves the inbox.
 {const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mawatheeq-room-')),dirs={};for(const k of ['inbox','daily','cases','orders']){dirs[k]=path.join(tmp,k);fs.mkdirSync(dirs[k])}
  fs.writeFileSync(path.join(dirs.inbox,'scan-0101.pdf'),'%PDF-1.4 helper one');fs.writeFileSync(path.join(dirs.inbox,'scan-0102.pdf'),'%PDF-1.4 helper two');
  // It reaches the server (here the in-memory database) only when allowed to answer other branches, below.
  const toServer=async(url,init)=>{const b=JSON.parse(init.body);try{return {ok:true,status:200,text:async()=>JSON.stringify(await rpc('mawatheeq_files_bridge',[b.p_key,b.p_action,JSON.stringify(b.p_data)]))}}catch(e){return {ok:false,status:400,text:async()=>JSON.stringify({message:e.message,code:e.code})}}};
  const helper=createFilesServer({configPath:path.join(tmp,'mawatheeq-files.json'),port:0,fetchImpl:toServer}),port=await helper.listen();
  try{
   const zen=await context.newPage();await configurePage(zen);supportFilterSelects(zen.locator('body'));
   await zen.addInitScript(`delete window.showDirectoryPicker;delete Window.prototype.showDirectoryPicker;window.__mawatheeqFilesHelper='http://127.0.0.1:${port}';`);
   await zen.goto(base);await zen.getByRole('heading',{name:'اختر مساحة عملك',exact:true}).waitFor();await zen.getByRole('button',{name:'فتح الملفات',exact:true}).click();
   await zen.getByText(/برنامج الملفات .* يعمل على هذا الجهاز/).waitFor();
   for(const k of ['inbox','daily','cases','orders'])await zen.getByLabel('مسار '+{inbox:'الوارد من الماسح',daily:'المسح اليومي',cases:'ملفات القضايا',orders:'أوامر الأداء'}[k],{exact:true}).fill(dirs[k]);
   await zen.getByRole('button',{name:'حفظ المجلدات'}).click();await zen.getByText('حُفظت المجلدات في برنامج الملفات.').first().waitFor();await zen.screenshot({path:artifacts+'/file-room-helper-setup.png',fullPage:true});
   await zen.getByRole('button',{name:'الوارد',exact:true}).click();await zen.getByText('رُتب ملفان تلقائياً في المسح اليومي.').first().waitFor();
   const inbox=zen.getByRole('list',{name:'ملفات الوارد'});await inbox.getByText('scan-0102.pdf').click();await zen.locator('iframe.file-preview').waitFor();
   await zen.getByLabel('اسم المستند',{exact:true}).fill('صحيفة الدعوى');await zen.getByLabel('كود القضية',{exact:true}).selectOption('TEST-3');
   await zen.getByRole('button',{name:'حفظ في ملف القضية'}).click();await zen.getByText('حُفظ في ملف القضية TEST-3.').first().waitFor();await zen.screenshot({path:artifacts+'/file-room-helper.png',fullPage:true});
   const [ky,km,kd]=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait',year:'numeric',month:'numeric',day:'numeric'}).format(new Date(fs.statSync(path.join(dirs.inbox,'scan-0101.pdf')).mtimeMs)).split('-').map(Number),parts=[`${kd}-${km}-${ky}`];
   assert.deepEqual(fs.readdirSync(dirs.inbox).sort(),['.mawatheeq-placed.json','scan-0101.pdf','scan-0102.pdf'],'Nothing leaves the inbox');
   assert.deepEqual(fs.readdirSync(path.join(dirs.daily,...parts)).sort(),['scan-0101.pdf','scan-0102.pdf']);
   assert.deepEqual(fs.readdirSync(path.join(dirs.cases,'TEST-3')),['صحيفة الدعوى TEST-3.pdf']);
   assert.equal(fs.readFileSync(path.join(dirs.cases,'TEST-3','صحيفة الدعوى TEST-3.pdf'),'utf8'),'%PDF-1.4 helper two');
   await zen.reload();await zen.getByRole('button',{name:'فتح الملفات',exact:true}).click({timeout:4000}).catch(()=>{});await zen.getByRole('list',{name:'ملفات الوارد'}).getByText('scan-0101.pdf').waitFor();
   assert.equal(fs.readdirSync(path.join(dirs.daily,...parts)).length,2,'Opening again copies nothing twice');
   // From another branch (owner, 15 November 2026: «from egypt»): the office computer is allowed once, then a colleague
   // with no folders of their own sees its inbox and opens a scan; nothing can be filed from there.
   await zen.getByRole('button',{name:'المجلدات',exact:true}).click();await zen.getByRole('button',{name:'السماح بالوصول من الفروع'}).click();
   await zen.getByText('سُمح بفتح ملفات هذا الجهاز من الفروع.').first().waitFor();await zen.getByText(/^متصل: يمكن لزملاء الفروع/).waitFor({timeout:30000});
   await zen.screenshot({path:artifacts+'/file-room-branch-access.png',fullPage:true});
   const egypt=await context.newPage();await configurePage(egypt);supportFilterSelects(egypt.locator('body'));
   await egypt.addInitScript(`delete window.showDirectoryPicker;delete Window.prototype.showDirectoryPicker;window.__mawatheeqFilesHelper='http://127.0.0.1:9';`);
   await egypt.goto(base);await egypt.getByRole('heading',{name:'اختر مساحة عملك',exact:true}).waitFor();await egypt.getByRole('button',{name:'فتح الملفات',exact:true}).click();
   await egypt.getByText('عن بُعد: جهاز مكتب الكويت').waitFor({timeout:30000});
   const far=egypt.getByRole('list',{name:'ملفات الوارد'});await far.getByText('scan-0101.pdf').click({timeout:30000});await egypt.locator('iframe.file-preview').waitFor({timeout:30000});
   assert.equal(await egypt.getByRole('button',{name:'حفظ في ملف القضية'}).count(),0,'Nothing is filed from afar');
   assert.equal(await egypt.getByRole('button',{name:'المجلدات',exact:true}).count(),0,'The folders are set on the office computer only');
   await egypt.screenshot({path:artifacts+'/file-room-remote.png',fullPage:true});await egypt.close();
   // The office computer switched off (owner, 16 November 2026: «enhancing the current experience»): the colleague still
   // sees its folders as last seen from there, told it is away, and a file asked for fails at once with when it was seen.
   helper.stop();await db.exec("reset role; update mawatheeq_private.file_bridges set last_seen=now()-interval '10 minutes' where revoked_at is null; set role anon");
   const away=await context.newPage();await configurePage(away);supportFilterSelects(away.locator('body'));
   await away.addInitScript(`delete window.showDirectoryPicker;delete Window.prototype.showDirectoryPicker;window.__mawatheeqFilesHelper='http://127.0.0.1:9';`);
   await away.goto(base);await away.getByRole('heading',{name:'اختر مساحة عملك',exact:true}).waitFor();await away.getByRole('button',{name:'فتح الملفات',exact:true}).click();
   await away.getByText(/«جهاز مكتب الكويت» غير متصل الآن .*كما رآها هذا الجهاز آخر مرة/).waitFor({timeout:30000});
   const kept=away.getByRole('list',{name:'ملفات الوارد'});await kept.getByText('scan-0101.pdf').click();
   await away.getByText(/غير متصل الآن \(آخر اتصال/).first().waitFor({timeout:10000});await away.screenshot({path:artifacts+'/file-room-away.png',fullPage:true});await away.close();
   await zen.close();
  }finally{helper.stop();helper.server.close();fs.rmSync(tmp,{recursive:true,force:true})}}
 assert.deepEqual(errors,[]);console.log('Passed workspace UI: chooser, session refresh/new login/cross-tab replacement, shared secretary task, reviewed claim/bundle Word downloads, double-entry books (balanced posting, numbering, trial balance, ledger drill-down, profit and loss, balance sheet, new account), invoicing (customer added from the invoice, service line with discount, confirmed, partly paid, receipts, terms and services), bank (statement file imported, line matched to the invoice it names, charge to an account), reports (summary, partner ledger, aged, cash flow, comparison, Excel), advanced (taxes switched on and invoiced, asset depreciated, tax report, year-end checklist), precise ledger/void, employee/leave forms, archive custody/receipt/label/scan/stocktake, import with automatic and manual case links from both sides, civil ID/debtor/phone checks, select-all round-robin distribution with client links, client profile collection files, department-only readonly access, responsive layouts and no runtime errors.');
}catch(e){await screen('failure');console.error(await page.locator('body').innerText());throw e}
finally{
 await browser.close();await db.close();
}
