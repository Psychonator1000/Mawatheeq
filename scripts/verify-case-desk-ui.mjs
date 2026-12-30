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
const artifacts=(process.env.OFFICE_TEST_ARTIFACTS||'/tmp/mawatheeq-office-ui')+'/case-desk';fs.mkdirSync(artifacts,{recursive:true});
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
const today=day(0);
const sitting=(id,date,decision,followup)=>({id,kind:'جلسة',date,court:'المحكمة الكلية',venue:'المحكمة',decision,text:decision,followup});
const seed=[
 {id:'desk-due',code:'DESK-DUE',procedures:[sitting('p1',day(-7),'تأجيل للإعلان',today)]},
 {id:'desk-missed',code:'DESK-MISSED',court:'المحكمة الكلية - تجاري / 3',procedures:[sitting('p2',day(-9),'تأجيل لتقديم مستندات',day(-2))]},
 {id:'desk-struck',code:'DESK-STRUCK',contractNumber:'ع-1',procedures:[sitting('p3',day(-10),'شطب الدعوى','')]},
 {id:'desk-study',code:'DESK-STUDY',workflow:'study',procedures:[]},
];
for(const c of seed)await rpc('mawatheeq_local_request',[login.token,'save_case',JSON.stringify({case:{autoNumber:'',client:'شركة اختبار المكتب',clientGroup:'شركة اختبار المكتب',opponent:'خصم تجريبي',date:'',type:'',outcome:'',ruling:'',appealConfirmation:'',revision:0,...c}})]);
const reporterId=(await rpc('mawatheeq_office_request',[login.token,'context','{}'])).members.find(m=>m.username==='ui_reporter').id;
await rpc('mawatheeq_office_request',[login.token,'set_member_access',JSON.stringify({id:reporterId,revision:0,permissions:{sections:['daily'],caseScope:'selected',caseIds:[],canEdit:true,canExport:false}})]);
const caseOf=async id=>(await rpc('mawatheeq_local_request',[login.token,'cases_page',JSON.stringify({})])).map(r=>({...r.payload,id:r.id})).find(c=>c.id===id);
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
 if(!['mawatheeq_local_login','mawatheeq_push_request','mawatheeq_case_file_request','mawatheeq_appearance_request','mawatheeq_ticket_request','mawatheeq_passkey_request','mawatheeq_local_request','mawatheeq_client_request','mawatheeq_office_request','mawatheeq_paper_request','mawatheeq_department_request','mawatheeq_finance_request','mawatheeq_daily_request','mawatheeq_reception_request','mawatheeq_night_request'].includes(name))return route.fulfill({status:400,json:{message:'Unexpected synthetic endpoint'}});
 const args=name==='mawatheeq_local_login'?[body.p_username,body.p_password]:[body.p_token,body.p_action,JSON.stringify(body.p_data||{})];
 try{await route.fulfill({json:await rpc(name,args)})}catch(e){await route.fulfill({status:400,json:{message:e.message,code:e.code||'P0001'}})}
});
}
await configurePage(page);
const base='http://127.0.0.1:4175/Mawatheeq/';
const click=async name=>page.getByRole('button',{name,exact:true}).first().click();
// Pages kept out of the sidebar (reached from «مهام اليوم والتقرير») open by their address.
const HIDDEN={'ترحيل الجلسات':'posting'};
const nav=async name=>{if(HIDDEN[name])await page.evaluate(h=>{location.hash=h},HIDDEN[name]);else await page.locator('.nav-button',{hasText:name}).first().click();await page.getByRole('heading',{level:1,name,exact:true}).waitFor()};
const count=async(label,expected)=>{let n='';for(let i=0;i<50;i++){n=(await page.locator('.nav-button',{hasText:label}).first().innerText()).replace(/\D/g,'');if(n===expected)return n;await page.waitForTimeout(200)}return n};
const screen=async name=>page.screenshot({path:artifacts+'/'+name+'.png',fullPage:true});
try{
 await page.goto(base);await page.getByLabel('اسم المستخدم',{exact:true}).fill('ui_owner');await page.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');await click('فتح مساحة العمل');
 await click('فتح القضايا');await page.locator('.nav-section',{hasText:'الجلسات والمواعيد'}).waitFor();
 // A section of the side menu folds at its heading, stays folded after a reload, and opens when the box goes to a page in it.
 {const part=page.getByRole('button',{name:'قسم الموكلون والتقارير',exact:true}),row=page.locator('.nav-button',{hasText:'ملخص الموكلين'}),tall=()=>part.locator('xpath=following-sibling::*[1]').evaluate(e=>Math.round(e.getBoundingClientRect().height));
  assert.equal(await part.getAttribute('aria-expanded'),'true');await screen('nav-open');await part.click();await page.waitForTimeout(450);assert.equal(await part.getAttribute('aria-expanded'),'false');assert.equal(await tall(),0,'Folded');
  await page.getByRole('button',{name:'قسم القضايا',exact:true}).click();await page.getByRole('button',{name:'قسم الجلسات والمواعيد',exact:true}).click();await page.waitForTimeout(450);await screen('nav-folded');
  await page.getByRole('button',{name:'قسم القضايا',exact:true}).click();await page.getByRole('button',{name:'قسم الجلسات والمواعيد',exact:true}).click();
  await page.reload();await part.waitFor();assert.equal(await part.getAttribute('aria-expanded'),'false','Remembered');
  await page.getByLabel('انتقل إلى صفحة').fill('ملخص');await page.keyboard.press('Enter');await page.getByRole('heading',{level:1,name:'ملخص الموكلين',exact:true}).waitFor();await row.waitFor();assert.equal(await part.getAttribute('aria-expanded'),'true');await page.waitForTimeout(450);assert.ok(await tall()>60);await nav('سجل الأحكام')}
 assert.equal(await count('سجل الأحكام','3'),'3','Cases under study stay out of the judgments register');
 // On a Friday or Saturday the hearing set for today is also flagged as a weekend date, a second error.
 {const weekend=[5,6].includes(new Date(today+'T12:00:00Z').getUTCDay()),n=weekend?'2':'1';
 assert.equal(await count('أخطاء الترحيل',n),n,'One posting error in the sidebar (two on a weekend day)');}

 await nav('ترحيل الجلسات');const row=page.locator('tr:visible',{hasText:'DESK-DUE'});await row.waitFor();
 await row.getByLabel('قرار جلسة DESK-DUE').selectOption('شطب الدعوى');await row.getByRole('button',{name:'ترحيل'}).click();
 await page.getByText('رُحّلت جلسة DESK-DUE').waitFor();await page.getByText('لا جلسات بانتظار الترحيل في هذا اليوم').waitFor();
 const due=await caseOf('desk-due');assert.equal(due.procedures.length,2,'Posting adds the sitting to the case');assert.equal(due.procedures.at(-1).decision,'شطب الدعوى');
 await screen('posting');

 await nav('أخطاء الترحيل');await page.locator('tr:visible',{hasText:'DESK-MISSED'}).first().waitFor();await page.getByText('جلسات فائتة لم تُرحَّل (1)').waitFor();await screen('posting-errors');
 // An open list is drawn above the rows and panels after it (each animated row cell has its own layer).
 {const row=page.locator('tr:visible',{hasText:'DESK-MISSED'}).first();await row.getByRole('combobox').first().click();const list=page.locator('.filter-select-list');await list.waitFor();
  const hidden=await list.evaluate(ul=>[...ul.querySelectorAll('li')].filter(li=>{const r=li.getBoundingClientRect(),box=ul.getBoundingClientRect();if(r.bottom>innerHeight||r.top<box.top||r.bottom>box.bottom)return false;const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !hit||!ul.contains(hit)}).map(li=>li.textContent));
  assert.deepEqual(hidden,[],'No option of an open list is covered');await screen('posting-errors-list');await page.keyboard.press('Escape');}
 await nav('القضايا الموقوفة');await page.locator('.story-row',{hasText:'DESK-STRUCK'}).waitFor();await page.locator('.story-row',{hasText:'DESK-DUE'}).waitFor();await screen('stayed');
 assert.equal(await page.locator('.nav-button',{hasText:/^الأحكام/}).count(),0,'Judgments issued open as a window from the register, not the sidebar');{const side=await page.locator('.nav-button').allInnerTexts();const at=side.findIndex(t=>t.includes('سجل الأحكام'));assert.ok(at>=0&&side[at+1]?.includes('سجل الجلسات')&&side[at+2]?.includes('سجل الأعمال الإدارية'),'The sittings roll and the administrative works sit in the sidebar right under the register: '+side.join(' | '))}await nav('سجل الأحكام');await page.locator('.page-head:visible').getByRole('button',{name:'رول الجلسات',exact:true}).click();{const roll=page.getByRole('dialog');await roll.getByRole('heading',{name:'رول الجلسات',exact:true}).waitFor();await roll.getByText('لا جلسات في هذه الفترة').waitFor();await page.keyboard.press('Escape');await roll.waitFor({state:'detached'});}await page.locator('.page-head:visible').getByRole('button',{name:'رول الأعمال الإدارية',exact:true}).click();{const roll=page.getByRole('dialog');await roll.getByRole('heading',{name:'رول الأعمال الإدارية',exact:true}).waitFor();await page.keyboard.press('Escape');await roll.waitFor({state:'detached'});}await page.getByRole('heading',{level:1,name:'سجل الأحكام',exact:true}).waitFor();await page.locator('.nav-button',{hasText:'سجل الجلسات'}).first().click();await page.getByRole('heading',{level:1,name:'سجل الجلسات',exact:true}).waitFor();{const head=await page.locator('.page-head .actions .btn:visible').allInnerTexts();assert.ok(['رول الأحكام','رول الجلسات','رول الأعمال الإدارية','الأحكام الصادرة','كشوف القضايا'].every(b=>head.some(h=>h.includes(b))),'The sittings register carries the register\'s buttons: '+head.join(' | '))}await page.locator('.calm-sum .sum-group',{hasText:'الفترة'}).waitFor();await page.locator('.list-desk-panel .pagination:visible').waitFor();await screen('sessions-register');await page.getByRole('button',{name:'رول الجلسات للطباعة'}).click();const win=page.getByRole('dialog');await win.getByRole('heading',{name:'رول الجلسات',exact:true}).waitFor();await win.getByText('لا جلسات في هذه الفترة').waitFor();await screen('sessions-roll-window');await page.keyboard.press('Escape');await win.waitFor({state:'detached'});await page.locator('.nav-button',{hasText:'سجل الأعمال الإدارية'}).first().click();await page.getByRole('heading',{level:1,name:'سجل الأعمال الإدارية',exact:true}).waitFor();await page.locator('.calm-sum .sum-group',{hasText:'الحالة'}).waitFor();await page.locator('.list-desk-panel .pagination:visible').waitFor();await screen('admin-register');await nav('سجل الأحكام');
 await click('الأحكام الصادرة');await win.getByRole('heading',{name:'الأحكام الصادرة',exact:true}).waitFor();await win.getByText('لا أحكام في هذه الفترة').waitFor();await page.keyboard.press('Escape');await win.waitFor({state:'detached'});await page.getByRole('heading',{level:1,name:'سجل الأحكام',exact:true}).waitFor();
 await nav('القضايا بدون عقود');await page.locator('.story-row',{hasText:'DESK-MISSED'}).waitFor();assert.equal(await page.locator('.story-row',{hasText:'DESK-STRUCK'}).count(),0,'Cases with a contract are not listed');await screen('no-contract');
 const contract=page.locator('.story-row',{hasText:'DESK-MISSED'});await contract.getByLabel('رقم العقد DESK-MISSED').fill('ع-77');await contract.getByRole('button',{name:'حفظ العقد'}).click();
 await page.getByText('حُفظ في ملف القضية').waitFor();assert.equal((await caseOf('desk-missed')).contractNumber,'ع-77');

 await nav('الاستشارات');await click('استشارة جديدة');const dialog=page.getByRole('dialog');
 const client=dialog.getByLabel('الموكل',{exact:true});await client.click();const options=await dialog.locator('.filter-select-list [role=option] b').allTextContents();await client.press('Escape');assert.ok(options.includes('شركة اختبار المكتب'),'Clients can be picked');
 await client.selectOption({label:'شركة اختبار المكتب'});await dialog.getByLabel('موضوع الاستشارة',{exact:true}).fill('مراجعة عقد إيجار تجريبي');await dialog.getByRole('button',{name:'حفظ',exact:true}).click();
 await page.getByText('حُفظت الاستشارة').waitFor();await page.locator('.story-row',{hasText:'مراجعة عقد إيجار تجريبي'}).waitFor();await screen('consultations');
 assert.equal(await count('سجل الأحكام','3'),'3','Consultations stay out of the judgments register');

 await nav('قضايا تحت الدراسة');const study=page.locator('.story-row',{hasText:'DESK-STUDY'});await study.waitFor();await screen('study');await study.getByRole('button',{name:'قيد الدعوى'}).click();
 const filing=page.getByRole('dialog');await filing.getByLabel('رقم القضية',{exact:true}).fill('123/2026');
 await filing.getByRole('button',{name:/^موعد الجلسة الأولى/}).click();await page.locator('.date-popover').getByRole('button',{name:'اليوم',exact:true}).click();
 await filing.getByRole('button',{name:'قيد الدعوى',exact:true}).click();await page.getByText(/قُيدت الدعوى DESK-STUDY/).waitFor();
 const filed=await caseOf('desk-study');assert.equal(filed.workflow,'','Filing moves the case into the register');assert.equal(filed.procedures.at(-1).followup,today);
 // The first sitting's note and bundle are made with it (owner, 23 December 2026); no order in التحصيل, and it says so.
 await page.getByText(/أُنشئت نوتة الجلسة الأولى وحافظتها\. لا يوجد في التحصيل أمر أداء لهذه الدعوى/).waitFor();
 {const papers=(await rpc('mawatheeq_paper_request',[login.token,'list',JSON.stringify({caseId:'desk-study'})])).papers;assert.deepEqual(papers.map(p=>[p.kind,p.status,p.sittingDate]).sort(),[['bundle','draft',today],['note','draft',today]]);}
 assert.equal(await count('سجل الأحكام','4'),'4');
 await nav('ترحيل الجلسات');await page.locator('tr:visible',{hasText:'DESK-STUDY'}).waitFor();

 // «مهام اليوم والتقرير»: the owner sees the whole team's missions, posts a sitting from the list, and writes a report.
 await nav('مهام اليوم والتقرير');assert.deepEqual((await page.locator('.nav-section',{hasText:'الجلسات والمواعيد'}).locator('xpath=following-sibling::*[1]').locator('.nav-button').allInnerTexts()).map(x=>x.replace(/\s*\d+$/,'').trim()),['مهام اليوم والتقرير','مطابقة الجلسات','أخطاء الترحيل','يستحق نظرة'],'One page for the day, checking the sittings (the owner has its right), posting errors and what is worth a look');
 const mission=code=>page.locator('.mission',{hasText:code});await mission('DESK-STUDY').waitFor();
 assert.match(await mission('DESK-MISSED').getAttribute('class'),/late/,'A sitting not posted is late');assert.match(await mission('DESK-DUE').getAttribute('class'),/done/,'A sitting posted today is done');
 await page.getByText('لا أحد مكلف بالتقرير اليومي').waitFor({state:'detached'}).catch(()=>{});await page.locator('.team-story',{hasText:'ui_reporter'}).waitFor();await screen('daily-team');
 await mission('DESK-STUDY').getByRole('button',{name:'ترحيل'}).click();await page.getByLabel('قرار جلسة DESK-STUDY').selectOption('شطب الدعوى');await mission('DESK-STUDY').getByRole('button',{name:/حفظ في القضية/}).click();
 await page.getByText('رُحّلت جلسة DESK-STUDY').waitFor();await page.waitForFunction(()=>document.querySelector('.mission:has(.mission-main b)')&&[...document.querySelectorAll('.mission')].some(m=>m.textContent.includes('DESK-STUDY')&&m.classList.contains('done')));
 assert.equal((await caseOf('desk-study')).procedures.at(-1).decision,'شطب الدعوى','Posted into the case');
 await page.getByLabel('تقرير من').selectOption('me');const mine=page.getByRole('region',{name:'تقريري اليومي'});await mine.getByText('لم يُحفظ بعد').waitFor();
 // The cursor is in the new line the moment it is added, never moved there later from under someone already typing
 // (23 December 2026: on a slow computer the work's words went into the case's search box and were lost).
 assert.equal(await mine.getByRole('button',{name:'إضافة سطر: الأعمال الإدارية داخل المحاكم'}).evaluate(b=>{b.click();return !!document.activeElement?.closest('[data-part="admin"] [data-line="0"]')}),true,'In the new line at once');
 await mine.getByLabel('العمل المنجز',{exact:true}).fill('قيد صحيفة دعوى');
 {const own=mine.locator('[data-part="admin"]').getByRole('combobox',{name:'القضية',exact:true});await own.click();await own.fill('missed');await page.getByRole('option',{name:/DESK-MISSED/}).click();}
 await mine.getByLabel('النتيجة أو الإجراء المتخذ',{exact:true}).fill('تم القيد');
 // Lines kept where they belong (owner, 18 November 2026): each column keeps its name above it; «تم …» typed as the
 // work moves to the result on leaving the box; the same line twice says «مكرر»; sending points out what is missing.
 await mine.locator('[data-part="admin"] .report-cols').getByText('النتيجة أو الإجراء المتخذ').waitFor();
 await mine.getByRole('button',{name:'إضافة سطر: المهام المنجزة'}).click();
 {const work=mine.locator('[data-part="tasks"] [data-line="0"]').getByLabel('المهمة',{exact:true});await work.fill('تم دفع رسوم تظلم');await work.press('Tab');
  assert.equal(await work.inputValue(),'دفع رسوم تظلم');assert.equal(await mine.locator('[data-part="tasks"] [data-line="0"]').getByLabel('النتيجة',{exact:true}).inputValue(),'تم','«تم» moved to the result');}
 await mine.getByRole('button',{name:'إضافة سطر: المهام المنجزة'}).click();await mine.locator('[data-part="tasks"] [data-line="1"]').getByLabel('المهمة',{exact:true}).fill('تسجيل دعوى');
 await mine.getByRole('button',{name:'إضافة سطر: المهام المنجزة'}).click();
 {const third=mine.locator('[data-part="tasks"] [data-line="2"]');await third.getByLabel('المهمة',{exact:true}).fill('دفع رسوم تظلم');await third.getByLabel('النتيجة',{exact:true}).fill('تم');
  await third.locator('.report-dup').getByText('مكرر').waitFor();}
 await mine.getByRole('button',{name:'إرسال التقرير'}).click();
 {const check=page.getByRole('alertdialog');await check.getByText('سطر واحد بلا نتيجة').waitFor();await check.getByText('سطر مكرر').waitFor();await screen('daily-check');
  await check.getByRole('button',{name:'أكمل التقرير'}).click();await check.waitFor({state:'detached'});
  const empty=mine.locator('[data-part="tasks"] [data-line="1"]').getByLabel('النتيجة',{exact:true});assert.equal(await empty.getAttribute('aria-invalid'),'true','The empty result is marked');
  await page.waitForFunction(()=>document.activeElement?.closest('[data-line="1"]'),null,{timeout:3000});
  await empty.fill('سُجّلت برقم 55');assert.equal(await empty.getAttribute('aria-invalid'),null);
  await mine.locator('[data-part="tasks"] [data-line="2"]').getByRole('button',{name:'حذف السطر المكرر'}).click();
  assert.equal(await mine.locator('[data-part="tasks"] .report-dup').count(),0);}
 // A hearing added by hand names its case by picking it (typing part of the code finds it), and takes its court from it;
 // the court is one from the list, and words typed into it that match nothing are not kept.
 await mine.getByRole('button',{name:'إضافة سطر: الجلسات التي تم حضورها'}).click();const pickCase=mine.getByRole('combobox',{name:'كود القضية'}).last();
 await pickCase.click();await pickCase.fill('missed');await page.getByRole('option',{name:/DESK-MISSED/}).click();
 assert.equal(await pickCase.getAttribute('data-value'),'desk-missed','The line is linked to the case');
 await page.waitForFunction(()=>[...document.querySelectorAll('[aria-label="كود القضية"]')].some(e=>e.value==='DESK-MISSED'),null,{timeout:3000});
 const pickCourt=mine.getByRole('combobox',{name:'المحكمة / الدائرة'}).last();
 assert.equal(await pickCourt.getAttribute('data-value'),(await caseOf('desk-missed')).court||'','The court comes from the case');
 await pickCourt.click();await pickCourt.fill('كلام حر لا يطابق');await page.getByText('لا توجد نتيجة مطابقة في القائمة').waitFor();await page.keyboard.press('Tab');
 assert.equal(await pickCourt.getAttribute('data-value'),(await caseOf('desk-missed')).court||'','Free wording is not kept');
 await mine.getByLabel('ما تم في الجلسة / القرار',{exact:true}).last().fill('تأجيل');
 await mine.getByRole('button',{name:'إرسال التقرير'}).click();await page.locator('[data-sonner-toast]').getByText('أُرسل التقرير').waitFor();await mine.getByText(/^أُرسل /).first().waitFor();await screen('daily-mine');
 // Once sent, the button says so; a change makes it ask to send the changes (owner, 19 November 2026: «ليه ما يطلع ارسال»).
 {const done=page.getByRole('group',{name:'التقرير'}).getByRole('button',{name:'أُرسل التقرير'});await done.waitFor();assert.equal(await done.isDisabled(),true,'Nothing to send again');}
 const stored=(await rpc('mawatheeq_daily_request',[login.token,'mine',JSON.stringify({date:today})])).report;
 assert.deepEqual(stored.payload.admin.map(({logged,...l})=>[l,!!logged]),[[{text:'قيد صحيفة دعوى',result:'تم القيد',caseRef:'DESK-MISSED',caseId:'desk-missed'},true]]);
 // Both lines reached the case (owner, 22 December 2026), say so, and the sitting does not come back as a second line.
 {const log=(await caseOf('desk-missed')).procedures.filter(x=>x.source==='التقرير اليومي');assert.deepEqual(log.map(x=>[x.kind||'',x.date,x.text]).sort(),[['',today,'قيد صحيفة دعوى — تم القيد'],['جلسة',today,'تأجيل']].sort());
  await mine.getByText('سُجّلت في القضية').first().waitFor();await page.waitForTimeout(1500);assert.equal(await mine.getByText('سُجّلت في القضية').count(),2);
  assert.equal(await page.evaluate(()=>[...document.querySelectorAll('[data-part="hearings"] [aria-label="كود القضية"]')].filter(e=>e.value==='DESK-MISSED').length),1,'One line for one sitting');}
 assert.deepEqual(stored.payload.tasks.map(l=>[l.text,l.result]),[['دفع رسوم تظلم','تم'],['تسجيل دعوى','سُجّلت برقم 55']]);assert.ok(stored.payload.hearings.some(l=>l.caseId==='desk-missed'&&l.text==='DESK-MISSED'),'Saved with its case');assert.ok(stored.submittedAt,'Sent');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+2),true,'The day fits one screen');
 // An account holding only the report section: the report and nothing else, no case at all.
 {const other=await context.browser().newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});const p2=await other.newPage();await configurePage(p2);
  await p2.goto(base);await p2.getByLabel('اسم المستخدم',{exact:true}).fill('ui_reporter');await p2.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');await p2.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();
  const open=p2.getByRole('button',{name:'فتح القضايا',exact:true});if(await open.count())await open.click();
  const own=p2.getByRole('region',{name:'تقريري اليومي'});await own.waitFor();assert.equal(await p2.locator('.day-missions').count(),0,'No missions column');
  assert.deepEqual(await p2.locator('.nav-button').allInnerTexts().then(t=>t.map(x=>x.trim()).filter(x=>/سجل الأحكام|ترحيل|المهام والجلسات/.test(x))),[],'No case pages');
  // He opens no case, yet names the hearing he attended by its code: found on the server, its court filled from it.
  await own.getByRole('button',{name:'إضافة سطر: الجلسات التي تم حضورها'}).click();{const pick=own.getByRole('combobox',{name:'كود القضية'}).last();
   await pick.click();await pick.fill('DESK-MI');await p2.getByRole('option',{name:/DESK-MISSED/}).click();
   assert.equal(await pick.getAttribute('data-value'),'desk-missed','Linked to the case');
   assert.equal(await own.getByRole('combobox',{name:'المحكمة / الدائرة'}).last().getAttribute('data-value'),(await caseOf('desk-missed')).court||'','Its court and circuit');}
  await own.getByRole('button',{name:'إضافة سطر: الأعمال والمراجعات الخارجية'}).click();await own.getByPlaceholder('الجهة التي تمت مراجعتها').fill('وزارة العدل — شهادة');await own.getByRole('button',{name:'حفظ مسودة',exact:true}).click();await own.getByText('مسودة محفوظة — لم تُرسل').waitFor();
  await p2.screenshot({path:artifacts+'/daily-reporter.png'});
  // «تقويمي»: his own month, the tasks given to him, though he opens no tasks page.
  await rpc('mawatheeq_office_request',[login.token,'save_work',JSON.stringify({item:{id:crypto.randomUUID(),revision:0,caseId:'',title:'زيارة تجريبية للموكل',kind:'task',dueDate:today,dueTime:'10:00',assigneeId:reporterId,priority:'normal',status:'open',location:'',notes:'',completionNote:''}})]);
  await p2.getByRole('tab',{name:'تقويمي'}).click();await p2.locator('.day-cal-cell.today').getByText('زيارة تجريبية للموكل').waitFor();
  await p2.screenshot({path:artifacts+'/daily-reporter-calendar.png'});await other.close();}
 // An account limited to some cases sees the scope notice above the page; the report's bar still sits whole on screen
 // (owner, 18 November 2026: it was cut off at the bottom), and its send button names whom the report goes to.
 {await db.exec('reset role');
  for(const [u,n] of [['ui_scoped',''],['ui_head','مسؤول تجريبي']])await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password,display_name) values ($1,extensions.crypt('Synthetic-password-123',extensions.gen_salt('bf',4)),false,$2)",[u,n]);
  await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'editor' from mawatheeq_private.accounts where username in ('ui_scoped','ui_head');set role anon");
  const ids=(await rpc('mawatheeq_office_request',[login.token,'context','{}'])).members;const idOf=u=>ids.find(m=>m.username===u).id;
  for(const u of ['ui_scoped','ui_head'])await rpc('mawatheeq_office_request',[login.token,'set_member_access',JSON.stringify({id:idOf(u),revision:0,permissions:{sections:['daily','cases'],caseScope:'selected',caseIds:['desk-due'],canEdit:true,canExport:false}})]);
  await rpc('mawatheeq_daily_request',[login.token,'set_manager',JSON.stringify({userId:idOf('ui_scoped'),managerId:idOf('ui_head')})]);
  const ctx=await context.browser().newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});const p3=await ctx.newPage();await configurePage(p3);
  await p3.goto(base);await p3.getByLabel('اسم المستخدم',{exact:true}).fill('ui_scoped');await p3.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');await p3.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();
  const open=p3.getByRole('button',{name:'فتح القضايا',exact:true});if(await open.count())await open.click();
  await p3.locator('.access-scope').waitFor();await p3.evaluate(()=>{location.hash='daily'});
  const own=p3.getByRole('region',{name:'تقريري اليومي'});await own.waitFor();
  await own.getByRole('button',{name:'إضافة سطر: أعمال أخرى'}).click();await own.getByLabel('العمل المنجز',{exact:true}).fill('اتصال بالموكل');
  const send=p3.getByRole('button',{name:'إرسال إلى أ/ مسؤول تجريبي'});await send.waitFor();
  const box=await p3.evaluate(()=>{const b=document.querySelector('.day-bar').getBoundingClientRect();return {bottom:Math.round(b.bottom),height:innerHeight,page:document.documentElement.scrollHeight}});
  await p3.screenshot({path:artifacts+'/daily-scoped.png'});
  assert.ok(box.bottom<=box.height,`The bar sits whole on screen (${box.bottom} > ${box.height})`);assert.ok(box.page<=box.height+2,'The page itself does not scroll');
  // A screen that draws the top of the page taller (another system's fonts): the day still fits, its bar in view.
  await p3.addStyleTag({content:'.main .access-scope{margin-bottom:220px!important}'});await p3.setViewportSize({width:1440,height:901});
  await p3.waitForFunction(()=>{const ws=document.querySelector('.workspace'),bar=document.querySelector('.day-bar').getBoundingClientRect();
   return document.documentElement.scrollHeight<=innerHeight+2&&ws.scrollHeight<=ws.clientHeight+2&&bar.bottom<=ws.getBoundingClientRect().bottom},null,{timeout:5000});
  await ctx.close();}
 // An account whose case pages are all hidden in its page settings, the case workspace remembered from before (as when
 // the owner switches into it): it opens straight into the workspace it uses, never «هذا القسم غير متاح لحسابك».
 {await db.exec('reset role');
  await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values ('ui_hidden',extensions.crypt('Synthetic-password-123',extensions.gen_salt('bf',4)),false)");
  await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'editor' from mawatheeq_private.accounts where username='ui_hidden';set role anon");
  const id=(await rpc('mawatheeq_office_request',[login.token,'context','{}'])).members.find(m=>m.username==='ui_hidden').id;
  const pages=['overview','cases','study','consultations','stayed','noContract','verification','conflicts','daily','postingErrors','look','clients','summary','analytics','deadlines','work','mail','paper','settings'];
  await rpc('mawatheeq_office_request',[login.token,'set_member_access',JSON.stringify({id,revision:0,permissions:{sections:['cases','collections'],caseScope:'all',caseIds:[],canEdit:true,canExport:false,view:Object.fromEntries(pages.map(p=>['page:'+p,'hide']))}})]);
  const ctx=await context.browser().newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});await ctx.addInitScript(()=>sessionStorage.setItem('mawatheeq.workspace.v1','legal'));
  const p4=await ctx.newPage();await configurePage(p4);
  await p4.goto(base);await p4.getByLabel('اسم المستخدم',{exact:true}).fill('ui_hidden');await p4.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');await p4.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();
  await p4.locator('.department-shell.theme-collections').waitFor({timeout:15000});
  assert.equal(await p4.getByText('هذا القسم غير متاح لحسابك').count(),0,'Never the empty page');
  await p4.screenshot({path:artifacts+'/hidden-pages.png'});await ctx.close();}
 // A look saved before the calligraphy became the default, still on the old defaults, opens with the calligraphy; a look
 // chosen since (marked v: 2) is kept, the old dot network included (owner, 18 November 2026).
 {const ctx=await context.browser().newContext({viewport:{width:1200,height:800},reducedMotion:'reduce'});
  await ctx.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.setItem('mawatheeq.appearance.v1',JSON.stringify({theme:'emerald',backdrop:'constellation',pattern:'pinstripe'}))}});
  const p5=await ctx.newPage();await configurePage(p5);await p5.goto(base);await p5.getByLabel('اسم المستخدم',{exact:true}).waitFor();
  assert.deepEqual(await p5.evaluate(()=>{const d=document.documentElement.dataset;return [d.theme,d.backdrop,d.pattern]}),['emerald','calligraphy','calligraphy'],'Old defaults become the calligraphy; the theme chosen stays');
  await p5.evaluate(()=>localStorage.setItem('mawatheeq.appearance.v1',JSON.stringify({theme:'emerald',backdrop:'constellation',pattern:'pinstripe',v:2})));await p5.reload();await p5.getByLabel('اسم المستخدم',{exact:true}).waitFor();
  assert.deepEqual(await p5.evaluate(()=>[document.documentElement.dataset.backdrop,document.documentElement.dataset.pattern]),['constellation','pinstripe'],'Chosen since: kept');
  await ctx.close();}

 await page.getByLabel('تقرير من').selectOption('team');const sent=page.locator('.team-story',{hasText:'ui_reporter'});await sent.getByText('مسودة').waitFor();
 // Each card tells the person's day: what the report holds so far, and the sittings and tasks as bars.
 await sent.locator('.team-story-line',{hasText:/^التقرير: .*خارجي 1/}).waitFor();assert.equal(await sent.locator('.team-meter').count(),2,'Sittings and tasks bars');
 // The team's day on one screen: cards beside the office's list, the page itself not scrolling; chips pick out a status.
 {const box=await page.evaluate(()=>{const [a,b]=[...document.querySelectorAll('.team-day .day-sec')].map(e=>e.getBoundingClientRect());return {side:!!(a&&b)&&Math.abs(a.top-b.top)<4&&a.width>200&&b.width>200,fits:document.documentElement.scrollHeight<=innerHeight+2,wide:a&&b?Math.round(a.width+b.width):0,screen:innerWidth}});
  assert.ok(box.side,'The team and the office list sit side by side');assert.ok(box.fits,'The page does not scroll');assert.ok(box.wide>box.screen*0.75,'The two columns use the width of the screen');
  await page.locator('.team-chips').getByRole('button',{name:/^مسودة/}).click();assert.ok(await page.locator('.team-story').count()>=1);assert.equal(await page.locator('.team-story:not(.s-draft)').count(),0,'Only drafts are shown');
  await page.screenshot({path:artifacts+'/team-day.png'});await page.locator('.team-chips').getByRole('button',{name:/^الكل/}).click();}
 await sent.locator('.team-story-main').click();await page.getByText('وزارة العدل — شهادة').waitFor();

 // The views of the page: all the day's sittings, the dates ahead, the month — and a day of the month opens that day.
 await page.getByRole('tab',{name:'ترحيل الجلسات'}).click();await page.getByRole('region',{name:'ترحيل الجلسات'}).locator('.mission',{hasText:'DESK-DUE'}).waitFor();
 await page.getByRole('tab',{name:'المواعيد'}).click();await page.getByRole('region',{name:'المواعيد'}).waitFor();
 // Late in a month its last days lie under the messages. They wait while the mouse is over them, and go once it has left,
 // even when one of them went away under it (they stayed for good: components/ui/sonner.tsx).
 await page.mouse.move(700,20);await page.locator('[data-sonner-toast]').first().waitFor({state:'detached'});
 await page.getByRole('tab',{name:'التقويم'}).click();await page.locator('.day-cal-cell.today').click();await page.getByRole('tab',{name:'اليوم',selected:true}).waitFor();await mission('DESK-DUE').waitFor();
 // «الأداء»: one row a person; the owner's sent report counts, the reporter's draft does not; a row opens that person's day.
 await page.getByRole('tab',{name:'الأداء'}).click();const perf=page.locator('.perf-table tbody tr:visible',{hasText:'ui_reporter'});await perf.waitFor();
 assert.match(await page.locator('.perf-table tbody tr:visible',{hasText:'ui_owner'}).innerText(),/1 من/,'The owner sent one report');assert.match(await perf.innerText(),/0 من[\s\S]*مسودة|مسودة[\s\S]*0 من/,'The reporter has a draft, none sent');
 // Any from–to range, and one person's reports over it printed together (one report a page).
await page.getByRole('button',{name:'فترة مخصصة'}).click();await page.locator('.perf-range').waitFor();await perf.waitFor();
{await page.evaluate(()=>{window.__printedPerson='';window.__mawatheeqPrint=h=>{window.__printedPerson=h}});
 await page.locator('.perf-table tbody tr:visible',{hasText:'ui_owner'}).getByRole('button',{name:/تقاريره/}).click();await page.waitForFunction(()=>window.__printedPerson);
 assert.match(await page.evaluate(()=>window.__printedPerson),/تقرير الأعمال اليومية/,'The person\'s reports print');await page.evaluate(()=>{delete window.__mawatheeqPrint});}
assert.equal(await page.getByRole('tab',{name:'الأداء',selected:true}).count(),1,'Printing a person\'s reports stays on the performance view');
await perf.click();await page.getByRole('tab',{name:'اليوم',selected:true}).waitFor();await page.getByRole('region',{name:'تقرير الزميل'}).getByText('وزارة العدل — شهادة').waitFor();
 await page.setViewportSize({width:390,height:844});await screen('posting-mobile');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true,'No horizontal page scroll on phones');
 // A lead who confirms her team's reports before they reach the cases (owner, 26 December 2026): what waits stands above
 // the team and on the menu; she returns it with a word, the writer sends it again, and only «اعتماد» writes the sitting.
 {const ids=(await rpc('mawatheeq_office_request',[login.token,'context','{}'])).members,idOf=u=>ids.find(m=>m.username===u).id,later=day(9),past=day(-1);
  await rpc('mawatheeq_local_request',[login.token,'save_case',JSON.stringify({case:{...(await caseOf('desk-due')),id:'desk-direct',code:'DESK-DIRECT',autoNumber:'',caseNumber:'',revision:0,procedures:[{id:'dd',date:day(-7),kind:'جلسة',venue:'المحكمة',court:'المحكمة الكلية - تجاري / 3',decision:'تأجيل للإعلان',text:'تأجيل للإعلان',followup:today,recordedBy:'ui_owner'}]}})]);
  for(const u of ['ui_scoped','ui_head'])await rpc('mawatheeq_office_request',[login.token,'set_member_access',JSON.stringify({id:idOf(u),revision:1,permissions:{sections:['daily','cases'],caseScope:'selected',caseIds:['desk-due','desk-direct'],canEdit:true,canExport:false}})]);
  // Switched on by the owner from her box in «فريق المكتب», as it first opens.
  {const ctx=await context.browser().newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'}),o=await ctx.newPage();await configurePage(o);await o.goto(base);await o.getByLabel('اسم المستخدم',{exact:true}).fill('ui_owner');await o.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');
   await o.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();await o.getByRole('button',{name:/^فتح فريق المكتب/}).first().click();await o.locator('.org-canvas [data-person="ui_head"]').first().click();
   await o.locator('.org-confirms').getByRole('checkbox').click();await o.locator('.org-panel').getByText(/ويعتمد تقاريرهم/).waitFor();await o.locator('.org-confirms').scrollIntoViewIfNeeded();await o.waitForTimeout(300);await o.screenshot({path:artifacts+'/confirm-switch.png'});await ctx.close();}
  const writer=await rpc('mawatheeq_local_login',['ui_scoped','Synthetic-password-123']),line={text:'DESK-MISSED',caseId:'desk-missed',court:'تجاري / 3',result:'أُجّلت للاطلاع',nextDate:later};
  await rpc('mawatheeq_daily_request',[writer.token,'save',JSON.stringify({date:past,revision:0,submit:true,payload:{hearings:[line],admin:[],tasks:[],external:[],other:[{text:'اتصال بالموكل',result:'تم'}],pending:[],notes:''}})]);
  const held=async()=>(await caseOf('desk-missed')).procedures.filter(p=>p.source==='التقرير اليومي'&&p.date===past).length;assert.equal(await held(),0,'Sent, and in no case yet');
  const enter=async(user,seen)=>{const ctx=await context.browser().newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'}),q=await ctx.newPage();await configurePage(q);await q.goto(base);
   await q.getByLabel('اسم المستخدم',{exact:true}).fill(user);await q.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');await q.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();
   const open=q.getByRole('button',{name:'فتح القضايا',exact:true});await q.locator('.access-scope').or(open).first().waitFor();if(await open.count())await open.click();await q.locator('.access-scope').waitFor();await q.evaluate(()=>{location.hash='daily'});await q.locator(seen).first().waitFor();return {q,ctx}};
  const lead=await enter('ui_head','.reports-waiting'),q=lead.q,shot=(p,name)=>p.screenshot({path:artifacts+'/'+name+'.png'}),box=q.locator('.reports-waiting'),toast=(p,text)=>p.locator('[data-sonner-toast]').getByText(text).first().waitFor();
  await box.getByText('تقرير واحد بانتظار اعتمادك').waitFor();assert.match(await box.locator('li').innerText(),/ui_scoped[^]*جلسة واحدة[^]*أقرب جلسة/);
  await q.locator('.nav-button',{hasText:'مهام اليوم والتقرير'}).locator('.nav-count.alert',{hasText:'1'}).waitFor();await shot(q,'confirm-waiting');
  await box.locator('li button').click();const bar=q.locator('.confirm-bar');await bar.getByText('جلسة واحدة').waitFor();await q.locator('.read-mark.not',{hasText:'تُسجَّل بعد الاعتماد'}).waitFor();await shot(q,'confirm-read');
  {const b=await q.evaluate(()=>[document.querySelector('.confirm-bar').getBoundingClientRect().bottom,innerHeight]);assert.ok(b[0]<=b[1],'The buttons sit on screen')}
  await bar.getByRole('button',{name:'إعادة للتعديل'}).click();assert.ok(await bar.getByRole('button',{name:'إعادة التقرير'}).isDisabled(),'Not without a word');await bar.getByLabel('ما المطلوب تعديله؟').fill('راجع موعد الجلسة القادمة');await shot(q,'confirm-return');
  await bar.getByRole('button',{name:'إعادة التقرير'}).click();await toast(q,/أُعيد التقرير إلى/);await box.waitFor({state:'detached'});await q.locator('.team-story',{hasText:'ui_scoped'}).getByText('أُعيد للتعديل').waitFor();assert.equal(await held(),0);
  // The writer: told in the menu, the word above his report, and «إرسال من جديد».
  const own=await enter('ui_scoped','.day-bar'),w=own.q;await w.locator('.nav-button',{hasText:'مهام اليوم والتقرير'}).locator('.nav-count.alert',{hasText:'1'}).waitFor();
  await w.getByRole('button',{name:'اليوم السابق',exact:true}).click();await w.locator('.report-back').getByText('راجع موعد الجلسة القادمة').waitFor();await shot(w,'confirm-returned');
  await w.getByRole('button',{name:'إرسال من جديد إلى أ/ مسؤول تجريبي'}).click();await toast(w,/بانتظار اعتماد أ\/ مسؤول تجريبي/);await w.locator('.day-bar').getByText(/بانتظار الاعتماد/).waitFor();assert.equal(await w.locator('.report-back').count(),0);
  await w.locator('.report-logged.not',{hasText:'تُسجَّل بعد الاعتماد'}).waitFor();await w.locator('.nav-button',{hasText:'مهام اليوم والتقرير'}).locator('.nav-count').waitFor({state:'detached'});await shot(w,'confirm-sent-again');assert.equal(await held(),0);
  // Confirmed: in the case at once, once, and the list above the team is gone.
  await q.getByRole('button',{name:'اليوم التالي',exact:true}).click();await box.locator('li button').click();
  // Changed while she reads it: not confirmed unread, and the new words come in by themselves.
  {const now=(await rpc('mawatheeq_daily_request',[writer.token,'mine',JSON.stringify({date:past})])).report;await rpc('mawatheeq_daily_request',[writer.token,'save',JSON.stringify({date:past,revision:now.revision,payload:{...now.payload,notes:'أُضيفت بعد الفتح'}})]);
   await bar.getByRole('button',{name:'اعتماد التقرير'}).click();await toast(q,/تغيّر التقرير منذ فتحته/);await q.locator('.report-notes-text',{hasText:'أُضيفت بعد الفتح'}).waitFor();assert.equal(await held(),0);}
  await bar.getByRole('button',{name:'اعتماد التقرير'}).click();await toast(q,/اعتُمد تقرير/);await box.waitFor({state:'detached'});
  assert.equal(await held(),1);const s=(await caseOf('desk-missed')).procedures.at(-1);assert.deepEqual([s.date,s.followup],[past,later]);
  await q.locator('.team-story',{hasText:'ui_scoped'}).getByText(/اعتُمد/).waitFor();await q.locator('.nav-button',{hasText:'مهام اليوم والتقرير'}).locator('.nav-count').waitFor({state:'detached'});await shot(q,'confirm-done');
  await q.locator('.team-story',{hasText:'ui_scoped'}).locator('.team-story-main').click();await q.locator('.read-mark',{hasText:'في القضية'}).waitFor();assert.equal(await q.locator('.confirm-bar').count(),0);
  // A sitting posted straight into its case waits for her as well: said so to the writer, in no case until she confirms.
  {const log=async()=>(await caseOf('desk-direct')).procedures,row=w.locator('.mission',{hasText:'DESK-DIRECT'}),mine=w.locator('.held-mine li'),line=q.locator('.waiting-sitting'),
    again=async()=>{await q.getByRole('button',{name:'اليوم السابق',exact:true}).click();await q.getByRole('button',{name:'اليوم التالي',exact:true}).click()};
   await w.getByRole('button',{name:'اليوم التالي',exact:true}).click();await row.getByRole('button',{name:'ترحيل',exact:true}).click();await w.getByLabel('قرار جلسة DESK-DIRECT').selectOption('شطب الدعوى');await row.getByRole('button',{name:/حفظ في القضية/}).click();
   await toast(w,/أُرسلت الجلسة للاعتماد إلى أ\/ مسؤول تجريبي/);await row.getByText('بانتظار الاعتماد',{exact:true}).waitFor();await mine.getByText(/تنتظر اعتماد أ\/ مسؤول تجريبي/).waitFor();await shot(w,'sitting-sent');assert.equal((await log()).length,1,'Not in the case');
   // She reads the decision on its own line, and returns it with a word.
   await again();await box.getByText('جلسة واحدة بانتظار اعتمادك').waitFor();await line.getByText(/شطب الدعوى/).waitFor();await shot(q,'sitting-waiting');
   await line.getByRole('button',{name:'إعادة',exact:true}).click();assert.ok(await line.getByRole('button',{name:'إعادة الجلسة'}).isDisabled(),'Not without a word');await line.getByLabel('ما المطلوب تعديله؟').fill('أُجّلت ولم تُشطب');await shot(q,'sitting-return');await line.getByRole('button',{name:'إعادة الجلسة'}).click();
   await toast(q,/أُعيدت الجلسة إلى/);await line.waitFor({state:'detached'});
   // Told so when the app next asks; entered again from the case itself, where the one that came back stands above the list.
   await w.reload();await w.locator('.held-mine li.returned').getByText(/أُجّلت ولم تُشطب/).waitFor();await shot(w,'sitting-returned');
   await row.locator('.mission-main').click();const win=w.locator('.case-window,.dk-pane').first();await win.getByRole('tab',{name:/^الجلسات/}).click();await win.locator('.held-mine li.returned').waitFor();await shot(w,'sitting-in-case');
   const add=win.getByRole('button',{name:'تسجيل جلسة',exact:true});if(await add.count())await add.first().click();
   await win.getByRole('combobox',{name:'قرار الجلسة'}).selectOption('تأجيل للاطلاع والرد');await win.getByRole('button',{name:/^موعد الجلسة التالية/}).click();await w.locator('.date-popover').getByRole('button',{name:'اليوم',exact:true}).click();await win.getByRole('button',{name:'تسجيل الجلسة',exact:true}).click();
   await toast(w,/أُرسلت الجلسة للاعتماد/);await win.locator('.held-mine li.waiting').waitFor();assert.equal(await win.locator('.held-mine li').count(),1,'It takes the place of the first');assert.equal((await log()).length,1);await shot(w,'sitting-in-case-waiting');
   // Confirmed from its line: in the case as it was entered, under the writer's name.
   await again();await line.getByText(/تأجيل للاطلاع/).waitFor();await line.getByRole('button',{name:'اعتماد',exact:true}).click();await toast(q,/اعتُمدت الجلسة وسُجّلت في القضية/);await line.waitFor({state:'detached'});
   const got=(await log()).at(-1);assert.deepEqual([(await log()).length,got.date,got.decision,got.followup,got.recordedBy],[2,today,'تأجيل للاطلاع والرد',today,'ui_scoped']);}
  await rpc('mawatheeq_daily_request',[login.token,'set_confirmer',JSON.stringify({userId:idOf('ui_head'),on:false})]);await lead.ctx.close();await own.ctx.close();}
 // A sitting the case's log does not expect, brought from the court's roll into the calendar: on the day's list with its
 // place, posted from there or from «أخطاء الترحيل» with that place, and closed on the calendar by the same save.
 {const office=(action,data)=>rpc('mawatheeq_office_request',[login.token,action,JSON.stringify(data)]),rolled=(n,dueDate,o={})=>office('save_work',{item:{id:`57000000-0000-4000-8000-00000000000${n}`,revision:0,caseId:'desk-roll',title:'جلسة',kind:'hearing',dueDate,dueTime:'',assigneeId:'',priority:'normal',status:'open',location:'الأحمدى · ت جزئى / 7 · قاعة 8 · الدور 1',notes:'الغرض: للاطلاع',completionNote:'',...o}});
  await rpc('mawatheeq_local_request',[login.token,'save_case',JSON.stringify({case:{...(await caseOf('desk-due')),id:'desk-roll',code:'DESK-ROLL',autoNumber:'',caseNumber:'',court:'',lawyer:'',revision:0,procedures:[]}})]);
  await rolled(1,today);await rolled(2,today,{title:'جلسة خبراء',dueTime:'09:30',location:'إدارة الخبراء · خبراء الرقعى · غرفة 510'});await rolled(3,day(-4));
  const state=async()=>{await db.exec('reset role');const r=(await db.query("select id::text,payload->>'status' s from mawatheeq_private.work_items where payload->>'caseId'='desk-roll'")).rows;await db.exec('set role anon');return Object.fromEntries(r.map(w=>[w.id.slice(-1),w.s]))};
  await page.setViewportSize({width:1440,height:1000});await page.reload();await nav('مهام اليوم والتقرير');
  const team=page.getByLabel('تقرير من');if(await team.count()&&await team.inputValue()!=='team')await team.selectOption('team');
  const court=page.locator('.mission:visible',{hasText:'ت جزئى / 7 · مكتب 8 · الدور 1'}).filter({hasText:'DESK-ROLL'}).and(page.locator('.mission:not(.late)')),experts=page.locator('.mission:visible',{hasText:'خبراء الرقعى'});
  await court.waitFor();await experts.getByText('09:30').waitFor();await screen('calendar-sittings');
  await court.getByRole('button',{name:'ترحيل',exact:true}).click();await court.getByLabel('قرار جلسة DESK-ROLL').selectOption('شطب الدعوى');await court.getByRole('button',{name:/حفظ في القضية/}).click();await page.getByText('رُحّلت جلسة DESK-ROLL').first().waitFor();
  const got=(await caseOf('desk-roll')).procedures;assert.deepEqual([got.length,got[0].date,got[0].kind,got[0].court,got[0].decision],[1,today,'جلسة','ت جزئى / 7','شطب الدعوى']);assert.deepEqual(await state(),{1:'done',2:'open',3:'open'},'Its own row only');
  await experts.getByRole('button',{name:'ترحيل',exact:true}).waitFor();
  await nav('أخطاء الترحيل');const missed=page.locator('tr:visible',{hasText:'DESK-ROLL'});await missed.getByText(/ت جزئى \/ 7 · مكتب 8/).waitFor();await screen('calendar-missed');
  await missed.getByLabel('قرار جلسة DESK-ROLL').selectOption('شطب الدعوى');await missed.getByRole('button',{name:'ترحيل'}).click();await missed.waitFor({state:'detached'});
  assert.deepEqual((await caseOf('desk-roll')).procedures.map(p=>p.date).sort(),[day(-4),today].sort());assert.deepEqual(await state(),{1:'done',2:'open',3:'done'});}
 // «جلساتي اليوم» on a phone: the day's sittings by courthouse, the result and the paper's photo from the sheet at the foot,
 // closed by the phone's back gesture, in both looks.
 {const office=(action,data)=>rpc('mawatheeq_office_request',[login.token,action,JSON.stringify(data)]);
  await office('create_member',{username:'ui_court',password:'Synthetic-password-123',displayName:'محام الهاتف',permissions:{sections:['cases','work','daily'],workspaces:['legal'],caseScope:'all',caseIds:[],canEdit:true,canExport:false,revision:0,jobRole:'lawyer',jobRoles:['lawyer']}});
  const mine=async(sql,args=[])=>{await db.exec('reset role');const r=(await db.query(sql,args)).rows;await db.exec('set role anon');return r};
  await mine("update mawatheeq_private.accounts set must_change_password=false where username='ui_court'");const me=(await mine("select id from mawatheeq_private.accounts where username='ui_court'"))[0].id;
  const put=async(n,code,dueDate,location,o={})=>{await rpc('mawatheeq_local_request',[login.token,'save_case',JSON.stringify({case:{...(await caseOf('desk-due')),id:'court-'+code,code:'COURT-'+code,autoNumber:'',caseNumber:'',court:'',lawyer:'محام الهاتف',revision:0,procedures:[]}})]);
   await office('save_work',{item:{id:`58000000-0000-4000-8000-00000000000${n}`,revision:0,caseId:'court-'+code,title:'جلسة',kind:'hearing',dueDate,dueTime:'',assigneeId:me,priority:'normal',status:'open',location,notes:'الغرض: للاطلاع',completionNote:'',...o}})};
  await put(1,'A',today,'الأحمدى · ت جزئى / 7 · قاعة 8 · الدور 2');await put(2,'B',today,'الأحمدى · ت م جزئى / 12 · قاعة 12 · الدور 1');await put(3,'C',today,'إدارة الخبراء · خبراء الرقعى · قاعة 510 · الدور 3',{title:'جلسة خبراء',dueTime:'09:30'});await put(4,'D',day(-3),'حولى · ت كلى / 4 · قاعة 6 · الدور 5');
  for(const look of ['desk','classic']){
   const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'}),q=await ctx.newPage();await configurePage(q);await q.addInitScript(l=>{window.__mawatheeqLook=l},look);
   const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*'};let failed=false;
   await q.route('**/functions/v1/local-files',async route=>{const b=route.request().postDataJSON();if(!b)return route.fulfill({status:204,headers:cors});if(!/^case_/.test(b.action||''))return route.fallback();const action=b.action.slice(5);
    try{const r=await rpc('mawatheeq_case_file_request',[b.sessionToken,action,JSON.stringify(action==='upload'?{caseId:b.caseId,size:b.size,mime:b.mime}:{id:b.id})]);return route.fulfill({headers:cors,json:{path:r.path,token:'synthetic',url:'https://office-fixture.supabase.co/storage/v1/object/sign/x'}})}catch(e){return route.fulfill({headers:cors,json:{error:e.message}})}});
   await q.route('**/storage/v1/object/**',async route=>{const r=route.request();if(r.method()==='OPTIONS')return route.fulfill({status:204,headers:{...cors,'access-control-allow-methods':'*'}});if(!failed){failed=true;return route.fulfill({status:500,headers:cors,json:{message:'synthetic'}})}const path=new URL(r.url()).pathname.split('/mawatheeq-case-files/')[1];if(path)await mine("insert into storage.objects(bucket_id,name) values('mawatheeq-case-files',$1)",[decodeURIComponent(path)]);return route.fulfill({headers:cors,json:{Key:path}})});
   await q.goto(base);await q.getByLabel('اسم المستخدم',{exact:true}).fill('ui_court');await q.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');await q.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();
   await q.waitForFunction(()=>!document.querySelector('input[type=password]'));await q.evaluate(()=>{location.hash='daily'});await q.getByRole('heading',{name:'جلساتي اليوم'}).waitFor();const card=c=>q.locator(`.cd-card[data-code="COURT-${c}"]`),sheet=q.locator('.cd-sheet'),shot=n=>q.screenshot({path:`${artifacts}/court-${look}-${n}.png`}),fits=async w=>assert.ok(await q.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&innerWidth===390),look+': '+w);
   await card('A').waitFor();await fits('the list');
   if(look==='desk'){
    assert.deepEqual(await q.locator('.cd>.cd-card').evaluateAll(l=>l.map(x=>x.dataset.code)),['COURT-B','COURT-A','COURT-C'],'The floors go up, the experts last');assert.equal(await q.locator('.cd-court').count(),2);
    await card('B').getByText('الدور 1 · مكتب 12').waitFor();await card('C').getByText('9:30 ص').waitFor();await q.locator('.cd-head',{hasText:'3 جلسات'}).waitFor();await shot('list');
    // Opened, closed by going back, and nothing is saved before the decision and its date.
    await card('B').getByRole('button',{name:'سجّل النتيجة'}).click();await sheet.waitFor();assert.ok(await sheet.locator('.cd-save').isDisabled());await q.goBack();await sheet.waitFor({state:'detached'});await card('B').waitFor();
    await card('B').getByRole('button',{name:'سجّل النتيجة'}).click();await sheet.getByRole('button',{name:'تأجيل إداري'}).click();await sheet.getByRole('button',{name:'حفظ في القضية'}).click();await q.getByText('اختر موعد الجلسة القادمة').first().waitFor();
    await sheet.getByRole('button',{name:/بعد 3 أسابيع/}).click();
    const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
    await sheet.getByLabel('تصوير الورقة').setInputFiles({name:'paper.png',mimeType:'image/png',buffer:pixel});await sheet.locator('.cd-photos img').waitFor();await shot('sheet');await fits('the sheet');
    // The photo's first try fails: the result is in the case already, and only the photo is tried again.
    await sheet.getByRole('button',{name:'حفظ في القضية'}).click();await q.getByText(/سُجّلت النتيجة، ولم تُحفظ الصورة/).waitFor();await sheet.getByText('سُجّلت النتيجة. بقيت صورة الورقة.').waitFor();await sheet.getByRole('button',{name:'حفظ الصورة'}).click();await sheet.waitFor({state:'detached'});
    await card('B').locator('.cd-done',{hasText:'تأجيل إداري'}).waitFor();await q.locator('.cd-head',{hasText:'بقي 2'}).waitFor();
    const got=(await caseOf('court-B')).procedures;assert.deepEqual([got.length,got[0].date,got[0].decision,got[0].followup,got[0].court],[1,today,'تأجيل إداري',day(21),'ت م جزئى / 12']);
    assert.equal((await mine("select payload->>'status' s from mawatheeq_private.work_items where id='58000000-0000-4000-8000-000000000002'"))[0].s,'done','Its row on the calendar is closed');
    assert.deepEqual((await mine("select title,category,doc_date::text d from mawatheeq_private.case_files where case_id='court-B'")),[{title:'ورقة جلسة '+today.split('-').reverse().join('-'),category:'محاضر الجلسات',d:today}],'The photo is with the case\'s papers');
    // The experts have their own decisions; any other is written in one's own words.
    await card('C').getByRole('button',{name:'سجّل النتيجة'}).click();await sheet.getByRole('button',{name:'حجزت للتقرير'}).waitFor();await sheet.getByRole('button',{name:'قرار آخر…'}).click();await sheet.getByLabel('اكتب القرار').fill('مناقشة الطرفين');await sheet.getByRole('button',{name:/بعد أسبوعين/}).click();await sheet.getByRole('button',{name:'حفظ في القضية'}).click();await sheet.waitFor({state:'detached'});await card('C').locator('.cd-done').waitFor();
    const seen=(await caseOf('court-C')).procedures[0];assert.deepEqual([seen.kind,seen.followup],['جلسة خبراء',day(14)]);assert.match(seen.text,/مناقشة الطرفين/);
    // An earlier one without a result, recorded from the strip above the list; it leaves the strip.
    await q.locator('.cd-late',{hasText:'جلسة سابقة بلا نتيجة'}).click();await card('D').getByRole('button',{name:'سجّل النتيجة'}).click();await sheet.getByRole('button',{name:'قرار آخر…'}).click();await sheet.getByRole('button',{name:'أو اختر من باقي القرارات'}).click();await sheet.getByRole('button',{name:'شطب الدعوى'}).click();await sheet.getByRole('button',{name:'حفظ في القضية'}).click();await sheet.waitFor({state:'detached'});await q.locator('.cd-late').waitFor({state:'detached'});
    assert.deepEqual((await caseOf('court-D')).procedures.map(p=>[p.date,p.decision]),[[day(-3),'شطب الدعوى']]);
    // The photo is beside its sitting in the case, and going back returns to the list.
    await card('B').locator('.cd-who').click();await q.getByRole('tab',{name:/^الجلسات/}).first().click();await q.locator('.session-paper').waitFor();await q.goBack();await card('B').waitFor();
   }else{await shot('list');await card('A').getByRole('button',{name:'سجّل النتيجة'}).click();await sheet.waitFor();await fits('the sheet');await sheet.getByRole('button',{name:'صدور الحكم'}).click();await sheet.getByLabel('منطوق الحكم').fill('رفض الدعوى');await shot('sheet');await sheet.getByRole('button',{name:'حفظ في القضية'}).click();await sheet.waitFor({state:'detached'});await card('A').locator('.cd-done',{hasText:'صدور الحكم'}).waitFor();
    assert.match((await caseOf('court-A')).procedures[0].text,/رفض الدعوى/);}
   await ctx.close();}
  // «تنبيهات الهاتف»: turned on from the account menu, the kinds and their hours chosen, a sent alert shown by the phone and
  // opening its page when pressed, silent while signed out and back with its person; an iPhone's browser says what it needs.
  {const root=async(sql,args=[])=>{await db.exec('reset role');const r=(await db.query(sql,args)).rows;await db.exec('set role anon');return r},phones=()=>root('select name from mawatheeq_private.push_devices where user_id=$1',[me]);
   await root(`update mawatheeq_private.push_office set keys='{"publicKey":"BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8","privateKey":{}}'`);
   const UA={android:'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',iphone:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'};
   const signIn=async q=>{await q.getByLabel('اسم المستخدم',{exact:true}).fill('ui_court');await q.getByLabel('كلمة المرور',{exact:true}).fill('Synthetic-password-123');await q.getByRole('button',{name:'فتح مساحة العمل',exact:true}).click();await q.locator('.dk-strip').waitFor()};
   const menu=async(q,name)=>{await q.locator('.dk-strip').getByRole('button',{name:'القائمة'}).click();await q.locator('.account-trigger:visible').click();await q.getByRole('button',{name,exact:true}).click()};
   for(const kind of ['android','iphone']){
    const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce',userAgent:UA[kind],permissions:['notifications']}),q=await ctx.newPage();await configurePage(q);
    // The browser's own push service is not reached from here: what it would give a phone is made up, the rest is the real thing.
    await q.addInitScript(()=>{window.__mawatheeqLook='desk';const keys={p256dh:'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',auth:'BTBZMqHH6r4Tts7J_aSIgg'},sub=k=>({endpoint:'https://fcm.googleapis.com/fcm/send/synthetic',options:{applicationServerKey:k},toJSON:()=>({keys}),unsubscribe:async()=>{localStorage.removeItem('t-sub');return true}});
     PushManager.prototype.getSubscription=async()=>localStorage.getItem('t-sub')?sub(null):null;PushManager.prototype.subscribe=async x=>{localStorage.setItem('t-sub','1');return sub(x.applicationServerKey)}});
    await q.goto(base);await signIn(q);await menu(q,'تنبيهات الهاتف');const box=q.locator('.pa'),turn=name=>box.getByRole('switch',{name}),on=async(name,v)=>q.waitForFunction(([n,v])=>[...document.querySelectorAll('.pa [role=switch]')].some(b=>document.getElementById(b.getAttribute('aria-labelledby'))?.textContent===n&&b.getAttribute('aria-checked')===v),[name,String(v)]);
    await turn('جلسات الغد').waitFor();
    if(kind==='iphone'){await box.getByText('على iPhone أضف مواثيق إلى الشاشة الرئيسية أولاً').waitFor();assert.equal(await turn('التنبيهات على هذا الهاتف').count(),0);await q.screenshot({path:artifacts+'/alerts-iphone.png'});await ctx.close();continue}
    assert.ok(await turn('جلسات الغد').isDisabled(),'The kinds wait for the phone itself');await turn('التنبيهات على هذا الهاتف').click();await on('التنبيهات على هذا الهاتف',true);assert.deepEqual(await phones(),[{name:'Android · Chrome'}]);
    await turn('مهلة طعن تقترب').click();await on('مهلة طعن تقترب',false);await box.getByLabel('وقت جلسات الغد').selectOption('20:00');await box.locator('.pa-time>span',{hasText:'8:00 م'}).waitFor();await box.getByRole('button',{name:'جرّب التنبيه'}).click();await q.getByText('أُرسل تنبيه تجربة إلى هذا الهاتف.').waitFor();
    assert.deepEqual(await root("select c.tomorrow_at::text t,c.deadline d,(select count(*)::int from mawatheeq_private.push_box b where b.key like 'try:%') n from mawatheeq_private.push_choices c where c.user_id=$1",[me]),[{t:'20:00:00',d:false,n:1}]);
    await q.screenshot({path:artifacts+'/alerts.png'});assert.ok(await q.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.pa').getBoundingClientRect().bottom<=document.querySelector('.dk-strip').getBoundingClientRect().top+1),'The red bar stays at the foot');
    // The bar's buttons lead out of it, as from any page.
    await q.locator('.dk-strip').getByRole('button',{name:'القضايا'}).click();await box.waitFor({state:'detached'});
    // The phone shows what is sent, and pressing it opens its page in the app that is open.
    const cdp=await ctx.newCDPSession(q);let regs=[];cdp.on('ServiceWorker.workerRegistrationUpdated',e=>{regs=e.registrations});await cdp.send('ServiceWorker.enable');for(let i=0;i<40&&!regs.length;i++)await q.waitForTimeout(100);
    await cdp.send('ServiceWorker.deliverPushMessage',{origin:new URL(base).origin,registrationId:regs[0].registrationId,data:JSON.stringify({title:'غداً 3 جلسات',body:'أولها 8:30 ص في الأحمدي، الدور 1، مكتب 8',view:'daily',tag:'tomorrow:x'})});
    // Asked for again until it is there: waitForFunction takes the promise of an async function for an answer and does not wait.
    let told=[];for(let i=0;i<100&&!told.length;i++){told=await q.evaluate(async()=>(await (await navigator.serviceWorker.getRegistration()).getNotifications()).map(n=>({title:n.title,body:n.body,icon:n.icon})));if(!told.length)await q.waitForTimeout(100)}
    assert.equal(told.length,1,'The alert shows on the phone');assert.equal(told[0].title,'غداً 3 جلسات');assert.ok(told[0].body.startsWith('أولها 8:30 ص'),told[0].body);assert.match(told[0].icon,/app-icon-192\.png$/);
    const worker=ctx.serviceWorkers()[0];await worker.evaluate(async()=>{const [n]=await self.registration.getNotifications();self.dispatchEvent(new NotificationEvent('notificationclick',{notification:n}))});await q.getByRole('heading',{name:'جلساتي اليوم'}).waitFor();
    // Opened by an alert while closed: its page at once, in its workspace.
    await q.goto(base+'?alert=daily#daily');await q.getByRole('heading',{name:'جلساتي اليوم'}).waitFor();assert.equal(new URL(q.url()).search,'');
    await menu(q,'خروج');await q.getByLabel('كلمة المرور',{exact:true}).waitFor();assert.deepEqual(await phones(),[],'Signed out, the phone tells nothing');
    await signIn(q);for(let i=0;i<50&&!(await phones()).length;i++)await q.waitForTimeout(100);assert.equal((await phones()).length,1,'Back with its person');
    await menu(q,'تنبيهات الهاتف');await on('التنبيهات على هذا الهاتف',true);await turn('التنبيهات على هذا الهاتف').click();await on('التنبيهات على هذا الهاتف',false);assert.deepEqual(await phones(),[]);await q.goBack();await box.waitFor({state:'detached'});
    await ctx.close();}}}
 assert.deepEqual(errors,[],'No page errors');
 console.log('Passed cases desk: posting a sitting, posting errors, stayed cases, roll, contracts, a consultation and filing a case under study.');
}finally{await browser.close();await db.close()}
