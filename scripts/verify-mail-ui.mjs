// Synthetic end-to-end test of the mail window in the browser: opened from the envelope anywhere, it holds the person's own mail.
// The administrator connects the secretary's mailbox (tested against a fake IMAP/SMTP server), mail arrives and is announced by
// the envelope, a reply goes out, a colleague added to it reads the incoming mail only, and one who takes her work over with the
// mail option answers from it until the handover ends. Run the Pages dev server on 127.0.0.1:4175 first; run with --experimental-strip-types.
// Needs postal-mime (installed, or MAIL_TEST_MODULES) and Playwright (PLAYWRIGHT_MODULES_PATH).
import {supportFilterSelects} from './filter-select-helper.mjs';
import {classicLook} from './classic-look.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {buildMessage} from '../supabase/functions/mail/protocol.ts';
import {handle} from '../supabase/functions/mail/core.ts';
import {startFakeMail} from './mail-fakes.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright',{paths:[process.env.PLAYWRIGHT_MODULES_PATH||process.cwd()]}));
const PostalMime=(await import(process.env.MAIL_TEST_MODULES?pathToFileURL(path.join(process.env.MAIL_TEST_MODULES,'postal-mime/src/postal-mime.js')).href:'postal-mime')).default;
const artifacts=(process.env.OFFICE_TEST_ARTIFACTS||'/tmp/mawatheeq-office-ui')+'/mail';fs.mkdirSync(artifacts,{recursive:true});

const fake=await startFakeMail({user:'amal@example.test',password:'synthetic-app-pass'});
fake.add('INBOX',buildMessage({from:{name:'محكمة الاستئناف',address:'court@example.test'},to:[{address:'amal@example.test'}],subject:'إعلان بموعد جلسة',text:'الجلسة يوم الأحد.',messageId:'<old-1@example.test>',date:new Date('2026-10-10T08:00:00Z')}));

const db=new PGlite({extensions:{pgcrypto}});
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
grant usage on schema storage to anon,authenticated,service_role;`);
for(const file of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));
await db.query(`insert into mawatheeq_private.accounts(username,password_hash,must_change_password,display_name) values
 ('ui_owner',extensions.crypt($1,extensions.gen_salt('bf',4)),false,'المسؤول'),('amal',extensions.crypt($1,extensions.gen_salt('bf',4)),false,'أمل'),('badr',extensions.crypt($1,extensions.gen_salt('bf',4)),false,'بدر')`,['Synthetic-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,case when username='ui_owner' then 'owner' else 'editor' end from mawatheeq_private.accounts;set role anon");
const rpc=async(name,args)=>(await db.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) result`,args)).rows[0].result;
const owner=await rpc('mawatheeq_local_login',['ui_owner','Synthetic-password-123']);
const office=(action,data)=>rpc('mawatheeq_office_request',[owner.token,action,JSON.stringify(data)]);
for(const u of ['amal','badr']){await rpc('mawatheeq_local_login',[u,'Synthetic-password-123']);const m=(await office('context',{})).members.find(x=>x.username===u);
 await office('set_member_access',{id:m.id,revision:m.permissions.revision,permissions:{sections:['secretary'],caseScope:'all',caseIds:[],canEdit:true,canExport:false}})}

// The «mail» edge function, served from its own code with the fake servers and the synthetic database.
const store=new Map();
const fnDeps=token=>({connect:fake.connect,parse:raw=>PostalMime.parse(raw),
 rpc:async(action,data={})=>{await db.exec('reset role;set role service_role');try{return await rpc('mawatheeq_mail_service',[token,action,JSON.stringify(data)])}catch(e){throw Object.assign(new Error(e.message),{code:e.code,db:true})}finally{await db.exec('reset role;set role anon')}},
 upload:async(p,d)=>{store.set(p,d)},download:async p=>store.get(p),signUpload:async()=>'synthetic',signDownload:async p=>'https://office-fixture.supabase.co/storage/v1/object/sign/mawatheeq-mail/'+p+'?token=synthetic'});

const browser=classicLook(await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})}));
const errors=[];
async function open(username){
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
 await context.route('**/app-config.json',route=>route.fulfill({json:{supabaseUrl:'https://office-fixture.supabase.co',supabasePublishableKey:'sb_publishable_synthetic'}}));
 await context.route('https://office-fixture.supabase.co/**',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
  const name=url.pathname.split('/').pop(),body=req.postDataJSON();
  if(name==='mail'){const out=await handle(fnDeps(body.sessionToken),body);return route.fulfill({status:out.status,json:out.data})}
  if(!name.startsWith('mawatheeq_'))return route.fulfill({status:400,json:{message:'Unexpected synthetic endpoint'}});
  const args=name==='mawatheeq_local_login'?[body.p_username,body.p_password]:[body.p_token,body.p_action,JSON.stringify(body.p_data||{})];
  try{await route.fulfill({json:await rpc(name,args)})}catch(e){await route.fulfill({status:400,json:{message:e.message,code:e.code||'P0001'}})}
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));supportFilterSelects(page.locator('body'));
 await page.goto('http://127.0.0.1:4175/Mawatheeq/');
 await page.getByLabel('اسم المستخدم',{exact:true}).fill(username);await page.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');
 await page.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();
 return {context,page};
}
const click=(page,name)=>page.getByRole('button',{name,exact:true}).first().click();
const screen=(page,name)=>page.screenshot({path:artifacts+'/'+name+'.png',fullPage:true});
try{
 // The administrator connects the secretary's own mailbox to the secretary section.
 const {page}=await open('ui_owner');
 // The mail icon is in the workspace chooser too (owner, 23 December 2026).
 await page.locator('.chooser-account').getByRole('button',{name:'البريد',exact:true}).waitFor();await screen(page,'mail-chooser');
 // It opens the mail at once, over the chooser, with no section to choose (owner, 23 December 2026: «open like the chat one»).
 await page.locator('.chooser-account').getByRole('button',{name:'البريد',exact:true}).click();
 await page.getByRole('heading',{name:'لم يُربط بريدك بعد'}).waitFor();await screen(page,'mail-empty');
 // The setup is a page of the same window (owner, 23 December 2026: «in the chat not a separate window»); with no mailbox yet it opens on connecting one.
 await click(page,'إعدادات البريد');
 {const d=page.getByRole('region',{name:'ربط بريد'});await d.waitFor();assert.equal(await page.getByRole('dialog').count(),0,'No window over the mail');
  await d.getByLabel('لمن هذا البريد',{exact:true}).selectOption({label:'بريد أمل'});
  // The address is enough (owner, 23 December 2026: «why must I tell what branch?»): no section, and the servers filled in.
  assert.equal(await d.getByLabel('لمن يُفتح',{exact:true}).count(),0,'A personal mailbox asks for no section');
  const address=d.getByLabel('عنوان البريد',{exact:true}),provider=d.getByLabel('مزود البريد',{exact:true}),imap=d.getByLabel('خادم الوارد (IMAP)',{exact:true}),smtp=d.getByLabel('خادم الإرسال (SMTP)، اتركه فارغاً للعرض فقط',{exact:true});
  await address.fill('someone@gmail.com');assert.equal(await provider.inputValue(),'gmail');
  await address.fill('amal@example.test');assert.equal(await provider.inputValue(),'custom');assert.equal(await imap.inputValue(),'mail.example.test');assert.equal(await smtp.inputValue(),'mail.example.test');
  await provider.selectOption('gmail');await provider.selectOption('custom');assert.equal(await imap.inputValue(),'mail.example.test','Gmail\'s server does not stay behind');assert.equal(await smtp.inputValue(),'mail.example.test');
  await imap.fill('https://webmail.example.test:2096/cpsess1/');assert.equal(await imap.inputValue(),'mail.example.test','The webmail page\'s address is enough');
  await d.getByLabel('الاسم الظاهر للمستلم',{exact:true}).fill('مكتب مواثيق — السكرتارية');
  await d.getByLabel('كلمة مرور البريد',{exact:true}).fill('wrong-pass');
  await d.getByLabel('خادم الوارد (IMAP)',{exact:true}).fill('127.0.0.1');await d.getByLabel('منفذ الوارد',{exact:true}).fill(String(fake.IMAP_PORT));
  await d.getByLabel('خادم الإرسال (SMTP)، اتركه فارغاً للعرض فقط',{exact:true}).fill('127.0.0.1');await d.getByLabel('منفذ الإرسال',{exact:true}).fill('587');
  await d.getByText('الإرسال من الخادم يعمل بالمنفذ 465 (SSL) فقط').waitFor();
  await d.getByLabel('منفذ الإرسال',{exact:true}).fill(String(fake.SMTP_PORT));
  assert.equal(await d.getByLabel(/يظهر مقروءاً في البريد الأصلي/).isChecked(),true,'Read in the app shows as read on the server by default');
  await d.getByRole('button',{name:'اختبار الاتصال',exact:true}).click();await page.getByText(/الكلمة التي تفتح بها صفحة Webmail/).first().waitFor();
  await d.getByLabel('كلمة مرور البريد',{exact:true}).fill('synthetic-app-pass');
  await d.getByRole('button',{name:'اختبار الاتصال',exact:true}).click();await d.getByText('نجح الاتصال · مجلد الصادر: Sent Items').waitFor();
  await screen(page,'mail-connect');await d.getByRole('button',{name:'حفظ',exact:true}).click();await d.waitFor({state:'detached'});}
 await page.getByRole('region',{name:'amal@example.test'}).waitFor();await screen(page,'mail-boxes-admin');await click(page,'رجوع إلى البريد');
 // Existing mail is fetched as already read; new mail is announced by the mail icon.
 // Her mail is not mixed into the administrator's own window: it is chosen.
 await page.getByRole('heading',{name:'لم يُربط بريدك بعد'}).waitFor();
 await page.locator('.mailroom-find').getByLabel('البريد',{exact:true}).selectOption({label:'amal@example.test'});
 await page.locator('.mail-row').filter({hasText:'إعلان بموعد جلسة'}).waitFor();
 assert.equal(await page.locator('.mail-row.unread').count(),0,'Mail already in the mailbox is not counted as new');
 fake.add('INBOX',buildMessage({from:{name:'الموكل',address:'client@example.test'},to:[{address:'amal@example.test'}],subject:'استفسار عن القضية',text:'متى الجلسة القادمة؟',html:'<p dir="rtl">متى <b>الجلسة</b> القادمة؟</p><img src="https://tracker.example/p.png">',messageId:'<new-1@example.test>'}));
 await click(page,'جلب البريد');
 await page.locator('.mail-row.unread').filter({hasText:'استفسار عن القضية'}).waitFor();await screen(page,'mail-list');
 await click(page,'إغلاق البريد');await page.locator('.mailroom').waitFor({state:'detached'});
 await page.locator('.workspace-chooser').waitFor();
 // Her own envelope announces it, in the case workspace or any other, and opens her window.
 const {page:hers,context:hersCtx}=await open('amal');
 await hers.getByRole('button',{name:'البريد: 1 غير مقروءة',exact:true}).click();
 await hers.locator('.mail-row.unread').filter({hasText:'استفسار عن القضية'}).waitFor();await screen(hers,'mail-own');
 assert.equal(await hers.getByRole('group',{name:'صفحات المساحة'}).getByRole('button',{name:/البريد/}).count(),0,'No mail tab inside a section');
 await page.locator('.chooser-account').getByRole('button',{name:'البريد',exact:true}).click();
 await page.locator('.mailroom-find').getByLabel('البريد',{exact:true}).selectOption({label:'amal@example.test'});
 // What the assistant read in the letter shows under its title, to whoever may read the mailbox.
 await db.exec('reset role');await db.query("insert into mawatheeq_private.night_notes(kind,ref,source,body) select 'mail',id::text,'x','إرسال صورة الحكم.' from mawatheeq_private.mail_messages where subject like '%استفسار عن القضية%' and folder='inbox'");await db.exec('set role anon');
 await page.getByRole('group',{name:'المجلد'}).getByRole('button',{name:'الكل',exact:true}).click();await page.getByRole('group',{name:'المجلد'}).getByRole('button',{name:'الوارد',exact:true}).click();
 await page.locator('.mail-row').filter({hasText:'استفسار عن القضية'}).click();
 const reader=page.locator('.mail-message');await reader.getByRole('heading',{name:'استفسار عن القضية'}).waitFor();
 await page.locator('.mail-row .mail-ask').filter({hasText:'إرسال صورة الحكم.'}).waitFor();
 assert.match(await reader.locator('iframe.mail-frame').getAttribute('srcdoc'),/img-src data:;/,'Outside pictures are blocked until asked for');
 await reader.getByRole('button',{name:'عرض الصور الخارجية',exact:true}).click();
 assert.match(await reader.locator('iframe.mail-frame').getAttribute('srcdoc'),/img-src data: https:/);
 await reader.getByText(/قرأها: المسؤول/).waitFor();await screen(page,'mail-reading');
 // Reply from the secretary's address.
 await reader.getByRole('button',{name:'رد',exact:true}).click();
 {const d=page.getByRole('dialog',{name:'رد'});assert.equal(await d.getByLabel('إلى',{exact:true}).inputValue(),'client@example.test');
  assert.equal(await d.getByLabel('الموضوع',{exact:true}).inputValue(),'رد: استفسار عن القضية');
  const body=d.locator('textarea.mail-body');await body.fill('الجلسة الأحد القادم.\n\nالمسؤول');await screen(page,'mail-reply');
  await d.getByRole('button',{name:'إرسال',exact:true}).click();await d.waitFor({state:'detached'});}
 await page.getByText('أُرسلت الرسالة').waitFor();
 // Opened by the administrator, it stays unread in her own mailbox; opened by her, it is read there at the next fetch.
 await click(page,'جلب البريد');await page.waitForTimeout(1500);
 assert.equal(fake.folders.INBOX.msgs.find(x=>x.uid===2).seen,false,'The administrator\'s look does not mark her mail');
 await hers.locator('.mail-row').filter({hasText:'استفسار عن القضية'}).click();await hers.locator('.mail-message').getByText(/قرأها:.*أمل/).waitFor();
 await click(page,'جلب البريد');
 for(let i=0;i<50&&!fake.folders.INBOX.msgs.find(x=>x.uid===2).seen;i++)await new Promise(r=>setTimeout(r,200));
 assert.equal(fake.folders.INBOX.msgs.find(x=>x.uid===2).seen,true,'Opened in the app, read on the server');
 assert.equal(fake.folders.INBOX.msgs.find(x=>x.uid===1).seen,false,'Mail not opened in the app stays unread there');
 assert.equal(fake.smtpSent.length,1);assert.deepEqual(fake.smtpSent[0].to,['<client@example.test>']);
 assert.equal((await PostalMime.parse(fake.smtpSent[0].raw)).from.name,'مكتب مواثيق — السكرتارية');
 await reader.getByText(/رد عليها المسؤول/).waitFor();
 await page.getByRole('group',{name:'المجلد'}).getByRole('button',{name:'الصادر',exact:true}).click();await page.locator('.mail-row').filter({hasText:'رد: استفسار عن القضية'}).waitFor();
 // She adds a colleague to her mailbox: the colleague reads the incoming mail, and only that.
 const {page:temp,context:tempCtx}=await open('badr');
 const envelope=p=>p.locator('.mail-trigger').click();
 await envelope(temp);await temp.getByRole('heading',{name:'لم يُربط بريدك بعد'}).waitFor();await click(temp,'إغلاق البريد');
 await click(hers,'بريدي');
 {const d=hers.getByRole('region',{name:'من يقرأ وارد هذا البريد'});await d.getByLabel('بحث عن موظف',{exact:true}).fill('بدر');await d.getByRole('checkbox',{name:'بدر',exact:true}).check();
  await d.getByLabel('بحث عن موظف',{exact:true}).fill('');await screen(hers,'mail-readers');await d.getByRole('button',{name:'حفظ (1)',exact:true}).click();}
 await hers.locator('.mail-list .mail-tags i').filter({hasText:'1'}).waitFor();assert.equal(await hers.getByRole('dialog').count(),0);await click(hers,'رجوع إلى البريد');
 await temp.reload();await envelope(temp);await temp.locator('.mail-row').filter({hasText:'استفسار عن القضية'}).click();
 await temp.locator('.mail-message').getByRole('heading',{name:'استفسار عن القضية'}).waitFor();
 assert.equal(await temp.locator('.mail-message').getByRole('button',{name:'رد',exact:true}).count(),0,'A reader does not answer from it');await screen(temp,'mail-reader');
 // She goes on leave and hands her work over with the mail; it opens fully once the colleague accepts, and closes with the handover.
 await click(hers,'إغلاق البريد');await click(hers,'تسليم العمل لزميل');
 {const d=hers.getByRole('dialog',{name:'تسليم العمل لزميل'});await d.getByLabel('الزميل المستلم').selectOption({label:'بدر'});
  const mail=d.getByRole('checkbox',{name:/افتح له بريدي أيضاً/});assert.equal(await mail.isChecked(),false,'The mail goes only when asked');await mail.check();await screen(hers,'mail-handover');
  await d.getByRole('button',{name:'إرسال للزميل ليؤكد'}).click();await d.getByText('مع البريد',{exact:true}).waitFor();}
 await temp.reload();await temp.getByRole('button',{name:/^تسليم العمل لزميل: 1/}).click();
 {const d=temp.getByRole('dialog',{name:'تسليم العمل لزميل'});await d.getByText('مع البريد',{exact:true}).waitFor();await screen(temp,'mail-handover-answer');await d.getByRole('button',{name:'استلام',exact:true}).click();await d.getByText('قائم الآن').waitFor();}
 await temp.reload();await envelope(temp);
 await temp.locator('.mail-row').filter({hasText:'استفسار عن القضية'}).click();await temp.locator('.mail-message').getByRole('button',{name:'رد',exact:true}).waitFor();
 await temp.getByRole('group',{name:'المجلد'}).getByRole('button',{name:'الصادر',exact:true}).click();await temp.locator('.mail-row').filter({hasText:'رد: استفسار عن القضية'}).waitFor();
 await screen(temp,'mail-stand-in');
 await hers.getByRole('dialog',{name:'تسليم العمل لزميل'}).getByRole('button',{name:'إنهاء',exact:true}).click();await hers.getByRole('dialog',{name:'تسليم العمل لزميل'}).getByText('انتهى').waitFor();
 await temp.reload();await envelope(temp);await temp.locator('.mail-row').filter({hasText:'استفسار عن القضية'}).click();await temp.locator('.mail-message').getByRole('heading',{name:'استفسار عن القضية'}).waitFor();
 assert.equal(await temp.locator('.mail-message').getByRole('button',{name:'رد',exact:true}).count(),0,'Back to reading only once the handover ends');
 // Phone width: list then message, no sideways scrolling.
 await page.setViewportSize({width:390,height:844});
 // An open message takes the whole width on a phone; closing it shows the list again.
 if(await page.locator('.mail-message').count())await page.getByRole('button',{name:'إغلاق الرسالة',exact:true}).click();
 await page.getByRole('group',{name:'المجلد'}).getByRole('button',{name:'الوارد',exact:true}).click();
 await screen(page,'mail-mobile-list');await page.locator('.mail-row').first().click();await page.locator('.mail-message').waitFor();await screen(page,'mail-mobile');
 await click(page,'إغلاق الرسالة');await click(page,'إعدادات البريد');await screen(page,'mail-mobile-boxes');await page.locator('.mail-row').first().click();await page.getByRole('region',{name:'amal@example.test'}).waitFor();await screen(page,'mail-mobile-setup');await click(page,'رجوع إلى الصناديق');await click(page,'رجوع إلى البريد');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true,'Mail fits a phone');
 await tempCtx.close();await hersCtx.close();
 // The same window over a workspace, and the case workspace's page list opens it too, leaving its page underneath.
 await page.setViewportSize({width:1440,height:1000});await click(page,'إغلاق البريد');await click(page,'فتح القضايا');
 await page.locator('.mail-trigger').click();await page.locator('.mailroom').waitFor();await screen(page,'mail-over-cases');await page.keyboard.press('Escape');await page.locator('.mailroom').waitFor({state:'detached'});
 // From the settings, Escape goes back to the messages first, then out.
 await page.locator('.mail-trigger').click();await click(page,'إعدادات البريد');await page.locator('.mail-row').first().waitFor();await page.keyboard.press('Escape');await page.locator('.mail-row').first().waitFor({state:'detached'});await page.locator('.mailroom').waitFor();await page.keyboard.press('Escape');await page.locator('.mailroom').waitFor({state:'detached'});
 await page.locator('[data-sidebar=sidebar]').getByRole('button',{name:/^البريد/}).click();await page.locator('.mailroom').waitFor();
 assert.deepEqual(errors,[]);
 console.log('Passed mail UI: connecting a mailbox with a connection test (wrong password and blocked port explained), first fetch as read, the mail window opened from the envelope over the chooser and any workspace, her mail on her own envelope and chosen by the administrator without marking it read, outside pictures blocked until asked, reply recorded as answered, a colleague added to read the incoming mail only, the mail handed over with the work until it ends, phone layout, no runtime errors.');
}finally{await browser.close();fake.close()}
