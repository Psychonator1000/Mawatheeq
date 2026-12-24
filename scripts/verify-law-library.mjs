import assert from 'node:assert/strict';
import fs from 'node:fs';
import {findByTerms,findLaw,readLawTerms,articleNumbers,checkAnswer,inArabic,GROUPS,lawFacts,lawStatus,memoOf,mergeLaws,textDate,shortName,stem} from '../lib/law-library.ts';
import {ABSENT_EN,LAW_NAME_EN,LAW_STATUS_EN,isEnglish} from '../lib/law-english.ts';

// The laws of the assistant's page (owner, 22 December 2026).
const file=name=>JSON.parse(fs.readFileSync('public/law/'+name,'utf8'));
const first=file('kuwait-laws.json'),second=file('kuwait-laws-2.json'),book=mergeLaws(first,second.laws);
const law=id=>book.laws.find(l=>l.id===id),art=(id,k)=>law(id).arts.find(a=>a.k===k);
// Every article is there, once, in order: the counts are the edition's own.
const COUNTS={const:183,emirate:10,flag:6,'cc-reg':31,elect:53,dist:4,medal:10,'medal-reg':13,collar:9,nat:24,pass:22,res:28,'martial-iss':2,martial:12,mob:31};
assert.deepEqual(first.laws.filter(l=>!l.of).map(l=>l.id).sort(),Object.keys(COUNTS).sort());
for(const [id,n] of Object.entries(COUNTS)){
 const ks=law(id).arts.filter(a=>a.k).map(a=>a.k);
 assert.deepEqual(ks.filter(k=>/^\d+$/.test(k)).map(Number),Array.from({length:n},(_,i)=>i+1),id);
 assert.equal(new Set(ks).size,ks.length,id+' repeats an article');
 for(const a of law(id).arts)assert.ok(a.p.length||id==='elect'&&a.k==='52',`${id} ${a.k} is empty`);
}
// The codes and the other laws (the same day: «back to the multiple parts, can we add all of them?»): each up to its last
// article, none skipped. A run of repealed articles is one entry; article 69 of the Communications Authority Law is not in the printed text.
const LAST={civil:1082,proc:304,evid:73,com:800,comp:306,bank:308,penal:286,penal70:61,crim:250,juv:69,labor:149,domestic:54,oil:24,lcirc:5,natlab:18,social:132,family:347,jaafari:510,fcourt:17,dv:26,rent:29,reg:63,notary:26,traffic:50,tcourt:10,drugs:58,psych:55,cyber:21,etrans:46,emedia:27,press:33,av:21,citra:91,cameras:17,copy:51,fraud:18,cma:165,aml:45,nazaha:59,funds:32,commis:7,minist:16,traffick:14,unity:5,weapons:29,explos:11,judic:74,admin:17,small:10,fees:24,lawyers:46,experts:53,investig:27,civserv:40,civsys:88,muni:53,env:181,disab:72,info:17,cc:9,na:183};
assert.deepEqual(second.laws.filter(l=>!l.of).map(l=>l.id).sort(),Object.keys(LAST).sort());
for(const [id,n] of Object.entries(LAST)){
 const arts=law(id).arts.filter(a=>a.k),ks=arts.map(a=>a.k),held=new Set(arts.flatMap(a=>{const from=+a.k.split(' ')[0];return a.to?Array.from({length:a.to-from+1},(_,i)=>from+i):[from]}));
 assert.deepEqual(Array.from({length:n},(_,i)=>i+1).filter(x=>!held.has(x)),id==='citra'?[69]:[],id);assert.equal(Math.max(...held),n,id);
 assert.equal(new Set(ks).size,ks.length,id+' repeats an article');
 for(const a of arts)assert.ok(a.p.length||a.f?.length,`${id} ${a.k} is empty and says nothing of why`);
 assert.equal(law(id).asOf,'١ يوليو ٢٠٢٥');
}
// Each law stands in one group of the library, once, and is found by name in it.
assert.deepEqual(GROUPS.flatMap(g=>g[1]).sort(),book.laws.filter(l=>!l.of).map(l=>l.id).sort());
assert.equal(textDate(book,law('civil')),'النص حتى ١ يوليو ٢٠٢٥');assert.equal(textDate(book,law('nat')),'طبعة فبراير ٢٠١١');
const all=JSON.stringify(book);
assert.doesNotMatch(all,/�|undefined/);
// The text is the edition's, letter for letter.
assert.deepEqual(art('const','2').p,['دين الدولة الإسلام، والشريعة الإسلامية مصدر رئيسي للتشريع.']);
assert.equal(art('const','31').p[0],'لا يجوز القبض على إنسان أو حبسه أو تفتيشه أو تحديد إقامته أو تقييد حريته في الإقامة أو التنقل إلا وفق أحكام القانون.');
assert.equal(art('nat','2').p[0],'يكون كويتياً كل من ولد، في الكويت أو في الخارج، لأب كويتي.');
assert.match(art('elect','43').p.join(' '),/أفشى سر إعطاء ناخب لرأيه/);
assert.equal(art('civil','196').p[0].split('،')[0],'العقد شريعة المتعاقدين');
assert.match(art('civil','227').p[0],/كل من أحدث بفعله الخاطئ ضرراً بغيره يلتزم بتعويضه/);assert.match(art('penal','149').p[0],/من قتل نفسا عمدا/);assert.match(art('proc','141').p[0],/ميعاد الاستئناف ثلاثون يوما/);assert.match(art('labor','51').p.join(' '),/مكافأة نهاية الخدمة/);assert.deepEqual(art('na','27').p,['لا يجوز للعضو أن يتدخل في عمل أي من السلطتين القضائية والتنفيذية.']);
assert.match(all,/بلوغ/);assert.match(all,/الإبلاغ/);

const ids=q=>findLaw(book,q).hits.map(h=>h.id);
// By number, in each way it is written.
assert.deepEqual(ids('المادة ٣١ من الدستور'),['const:31']);
assert.deepEqual(ids('م 34 و 166 دستور'),['const:34','const:166']);
assert.deepEqual(ids('المواد 162 إلى 165 من الدستور'),['const:162','const:163','const:164','const:165']);
assert.deepEqual(ids('المادة الخامسة عشرة من الدستور'),['const:15']);
assert.deepEqual(ids('ما نص المادة 7 مكرر من قانون الجنسية؟'),['nat:7 مكرر']);
const everyId=q=>{const r=findLaw(book,q);return [...r.hits,...r.more].map(h=>h.id)};
assert.ok(ids('المادة 5').length>1,'No law named: the article of each');
// Only the number typed (owner, 22 December 2026: «I only type the number»): that article in every law that has it.
const having=k=>book.laws.filter(l=>!l.of&&l.arts.some(a=>a.k===k)).map(l=>l.id+':'+k);
for(const q of ['13','١٣',' 13 ','رقم 13','مادة 13','13؟'])assert.deepEqual(everyId(q),having('13'),q);
assert.deepEqual(everyId('1'),having('1'));assert.equal(ids('1')[0],'const:1');assert.equal(ids('1').length,8);
assert.deepEqual(ids('13').slice(0,4),['const:13','civil:13','penal:13','proc:13']);
assert.deepEqual(ids('13 الدستور'),['const:13']);assert.deepEqual(ids('دستور 13'),['const:13']);assert.deepEqual(ids('13 من قانون الجنسية'),['nat:13']);
assert.deepEqual(ids('الجنسية 7 مكرر'),['nat:7 مكرر']);assert.deepEqual(ids('31 34 دستور'),['const:31','const:34']);assert.deepEqual(ids('162-165 دستور'),['const:162','const:163','const:164','const:165']);
for(const [q,at] of [['المادة 227 من القانون المدني','civil:227'],['مدني 227','civil:227'],['217 جزاء','penal:217'],['المادة 1082 من القانون المدني','civil:1082'],['المادة 5 من القانون رقم 67 لسنة 1980','civil:5'],['قانون 6/2010 مادة 51','labor:51'],['المادة 13 من قانون العمل','labor:13'],['المادة 600 من قانون التجارة','com:555'],
 ['article 217 of the penal code','penal:217'],['labor law article 5','labor:5'],['civil code 227','civil:227'],['criminal procedure 69','crim:69'],['المادة 10 من قانون الأحوال الشخصية الجعفرية','jaafari:10'],['المادة 10 من قانون الأحوال الشخصية','family:10']])assert.deepEqual(ids(q),[at],q);
assert.equal(findLaw(book,'المادة 3 من القانون رقم 5 لسنة 1999').missing,'القانون رقم ٥ لسنة ١٩٩٩');
for(const q of ['7001','1200','2026/40','13 جلسة','12/5','القضية رقم 13'])assert.deepEqual(ids(q),[],q);
assert.equal(findLaw(book,'1200').noArticle,'');
assert.match(findLaw(book,'المادة 400 من الدستور').noArticle,/400/);
// By a trigger word: the right article first.
for(const [q,first] of [['ما حقوق المتهم عند القبض عليه؟','const:31'],['هل يجوز سحب الجنسية؟','nat:13'],['متى تسقط الجنسية','nat:14'],['هل يجوز إبعاد كويتي عن بلده؟','const:28'],['ترحيل الوافد','res:16'],
 ['نزع الملكية للمنفعة العامة','const:18'],['تفتيش البيت بدون إذن','const:38'],['هل يحق للشرطة مراقبة الهاتف','const:39'],['حق التقاضي','const:166'],['هل تسري القوانين بأثر رجعي','const:179'],['كم مدة جواز السفر','pass:13'],['جواز سفر الزوجة','pass:15'],
 ['رسوم الإقامة','res:23'],['حالة الطوارئ','const:69'],['ما هي ألوان العلم','flag:1'],['من يعين رئيس الوزراء','const:56'],['مكافأة أعضاء المجلس','const:119'],['ماهي عقوبة شراء الأصوات','elect:44']])assert.equal(ids(q)[0],first,q);
assert.deepEqual(findLaw(book,'ما حقوق المتهم عند القبض عليه؟').words,['القبض','المتهم']);
// Each article a trigger word points at is there.
const source=fs.readFileSync('lib/law-library.ts','utf8');
for(const [,at] of source.matchAll(/,at:'([^']+)'/g))for(const group of at.split(/ (?=[a-z])/)){const [id,list]=group.split(':');for(const k of list.split(','))assert.ok(art(id,k),`${id}:${k}`)}
// The office's own questions, and small talk, bring no articles.
for(const q of ['ما جلساتي اليوم وغداً؟','لخّص القضية رقم 7001','ما القضايا التي انتهت مهلة الطعن فيها؟','ما الذي ينقص ملفات التحصيل؟','كيف أسجل جلسة؟','صباح الخير','مدة الاحتفاظ بمستندات','كيف أسجل جلسة؟'])assert.deepEqual(ids(q),[],q);
// One word is enough (owner, 22 December 2026: «even if I type a single word, make the app recognize the context»).
for(const [q,first] of [['القبض','const:31'],['المتهم','const:34'],['جنسية','nat:1'],['جواز','pass:1'],['إقامة','res:9'],['كفيل','res:15 مكرر'],['زواج','family:8'],['ضرائب','const:134'],['محكمة','const:162'],['الأمير','const:54'],['ملكية','const:16'],['تعليم','const:40'],['خادمة','domestic:7'],['حرب','const:68'],['تعويض','civil:227'],['قرض','civil:543']])assert.equal(ids(q)[0],first,q);
// The codes, by what people ask.
for(const [q,first] of [['سرقة','penal:217'],['قتل','penal:149'],['نصب','penal:231'],['شيك بدون رصيد','penal:237'],['تزوير','penal:257'],['رشوة','penal70:35'],['سب وقذف في تويتر','penal:210'],['الدفاع الشرعي','penal:32'],['مخدرات','drugs:31'],['نهاية الخدمة','labor:51'],['كم مكافأة نهاية الخدمة لعامل عمل 7 سنوات','labor:51'],['عمل إضافي يوم الجمعة','labor:64'],['طلاق','family:97'],['خلع','family:111'],['حضانة','family:189'],['رؤية المحضون','family:196'],
 ['نفقة الأولاد','family:202'],['ميراث','family:288'],['متى يحق للمؤجر إخلاء المستأجر؟','rent:20'],['زيادة الإيجار','rent:11'],['تقادم','civil:438'],['الشفعة','civil:891'],['المقاصة','civil:425'],['ميعاد الاستئناف في قانون المرافعات','proc:141'],['كم مهلة الطعن بالتمييز','proc:152'],['أمر أداء','proc:166'],['منع السفر','proc:297'],['حبس المدين','proc:292'],['وكالة تجارية','com:260'],['رخصة القيادة','traffic:15'],['شركة ذات مسؤولية محدودة','comp:92'],['ازدراء الأديان','penal:109']])assert.equal(ids(q)[0],first,q);
assert.deepEqual(ids('قانون العمل'),['labor:1','labor:2','labor:3','labor:4','labor:5']);assert.equal(findLaw(book,'القانون المدني').law,'civil');
{const r=findLaw(book,'حبس'),said=[...r.hits,...r.more].map(h=>h.id);assert.equal(new Set(said).size,said.length);assert.ok(said.length>8,'The rest of the articles that say the word wait behind a button')}
assert.equal(findLaw(book,'الدستور').law,'const');
// A name, or the office's own words, are not a rule.
for(const q of ['جلسات','مواعيد','تحصيل','محمد','العجمي','سالم','جابر العتيبي','مرحبا','السلام عليكم'])assert.deepEqual(ids(q),[],q);
assert.equal(shortName('العجمي'),'العجمي');assert.equal(shortName('محمد العجمي'),'محمد العجمي');for(const q of ['جلسات','تحصيل','مرحبا','13','صباح الخير','ما الذي ينقص ملفات التحصيل؟'])assert.equal(shortName(q),'',q);
for(const [q,name] of [['حقوق الطفل','قانون حقوق الطفل'],['التجارة البحرية','قانون التجارة البحرية']]){const r=findLaw(book,q);assert.equal(r.missing,name);assert.deepEqual(r.hits,[],q)}
// In English («did you add english chat support?»): the same articles, the text untouched.
for(const [q,first] of [['arrest','const:31'],['nationality','nat:1'],['passport','pass:1'],['visa','res:1'],['sponsor','res:15 مكرر'],['taxes','const:134'],['court','const:162'],['marriage','family:8'],['theft','penal:217'],['bounced cheque penalty','penal:237'],['end of service','labor:51'],['divorce','family:97'],['custody','family:189'],['eviction','rent:20'],['travel ban','proc:297'],['time limit to appeal','proc:141'],['can they fire me while pregnant','labor:41'],["what are my rights if I'm arrested?",'const:31'],['can they revoke my citizenship?','nat:13'],
 ['How long is a passport valid?','pass:13'],['can the police search my house without a warrant','const:38'],["what's the penalty for buying votes",'elect:44'],['who appoints the prime minister','const:56'],['deport a foreigner','res:16'],['Can a Kuwaiti hold dual citizenship?','nat:11'],['freedom of speech','const:36']])assert.equal(ids(q)[0],first,q);
assert.deepEqual(ids('Article 31 of the Constitution'),['const:31']);assert.deepEqual(ids('constitution 13'),['const:13']);assert.deepEqual(ids('articles 31 and 34 of the constitution'),['const:31','const:34']);assert.deepEqual(ids('articles 162 to 165 constitution'),['const:162','const:163','const:164','const:165']);
assert.deepEqual(ids('nationality law 7 bis'),['nat:7 مكرر']);assert.deepEqual(everyId('article 31'),having('31'));assert.match(findLaw(book,'article 400 of the constitution').noArticle,/400/);
assert.deepEqual(findLaw(book,'can they revoke my citizenship?').typed,['revoke my citizenship']);
for(const q of ['hearings','deadlines','cases','Ahmad','hello','what are my hearings today and tomorrow?','summarize case 7001','how do I record a hearing'])assert.deepEqual(ids(q),[],q);
assert.match(inArabic('what are my hearings today and tomorrow?'),/جلسات.*اليوم.*غدا/);assert.match(inArabic('summarize case 7001'),/7001/);assert.equal(inArabic('ما جلساتي اليوم؟'),'ما جلساتي اليوم؟');
for(const [q,name] of [['maritime law','قانون التجارة البحرية'],['child rights','قانون حقوق الطفل']]){const r=findLaw(book,q);assert.deepEqual(r.hits,[],q);assert.equal(r.missing,name)}
assert.ok(isEnglish('Article 31'));assert.ok(!isEnglish('13'));assert.ok(!isEnglish('المادة 31 PDF'));
for(const l of book.laws.filter(l=>!l.of)){assert.ok(LAW_NAME_EN[l.id],l.id);if(lawStatus(l.id))assert.ok(LAW_STATUS_EN[l.id],l.id+' has its note in English')}
for(const m of fs.readFileSync('lib/law-library.ts','utf8').matchAll(/,name:'([^']+)'/g))assert.ok(ABSENT_EN[m[1]],m[1]);
assert.deepEqual(checkAnswer('No one may be arrested except by law (Article 31).',findLaw(book,'المادة 31 من الدستور').hits),{used:['const:31'],foreign:[],misquoted:false});
assert.deepEqual(checkAnswer('See Article 99.',findLaw(book,'المادة 31 من الدستور').hits).foreign,['99']);
// A law the collection does not hold is said, not answered from another.
for(const [q,name] of [['المادة 5 من قانون التجارة البحرية','قانون التجارة البحرية'],['المادة 5 من قانون حقوق الطفل','قانون حقوق الطفل']]){const r=findLaw(book,q);assert.deepEqual(r.hits,[],q);assert.equal(r.missing,name)}
// What changed since the edition.
assert.match(lawStatus('const','51'),/أُوقف/);assert.equal(lawStatus('const','31'),'');for(const id of ['drugs','psych','dv','crim','penal70','proc','comp','cc'])assert.ok(lawStatus(id),id);
assert.match(lawStatus('res','9'),/١١٤ لسنة ٢٠٢٤/);
// The memorandum beside its article, and what goes with a question to the station.
const hits=findLaw(book,'المادة 31 من الدستور').hits;
assert.equal(memoOf(book,hits[0])[0].t,'المادة (٣١)');
const [f]=lawFacts(book,hits);assert.equal(f.المادة,'مادة ٣١ من دستور دولة الكويت');assert.ok(f.النص.startsWith('لا يجوز القبض'));
assert.equal(lawFacts(book,findLaw(book,'مدني 227').hits)[0].المادة,'مادة ٢٢٧ من القانون المدني الصادر بالمرسوم بالقانون رقم ٦٧ لسنة ١٩٨٠');
// An answer is held to the articles sent with it.
assert.deepEqual(articleNumbers('كما في المادة (١٦٦) والمادة 7 مكرر'),['166','7 مكرر']);
assert.deepEqual(checkAnswer('«لا يجوز القبض على إنسان أو حبسه» (المادة ٣١).',hits),{used:['const:31'],foreign:[],misquoted:false});
assert.deepEqual(checkAnswer('المادة ٩٩ تقول «يجوز القبض على كل إنسان دائماً».',hits),{used:[],foreign:['99'],misquoted:true});
assert.deepEqual(checkAnswer('المادة ١٣ من الدستور تكفل التعليم.',findLaw(book,'13').hits).used,['const:13']);
assert.equal(stem('القبض'),stem('قبض'));
// Someone who did not come (owner, 24 December 2026), however it is said; «لخص» inside «الخصوم» is not a request.
for(const q of ["answer in arabic, what would happen if someone didn't come to their court day, and what the law says",'what if someone didnt show up to court','what happens if I miss my court date','what if the plaintiff does not show up','I skipped court','غياب الخصوم','ماذا يحدث إذا لم يحضر الشخص جلسة المحكمة','ما رحت المحكمة شو يصير','تخلف المدعي عن الحضور']){const r=ids(q);assert.equal(r[0],'proc:59',q);assert.ok(r.includes('crim:122'),q)}
assert.equal(ids('تخلف المتهم عن الحضور')[0],'crim:122');assert.equal(ids('الحكم الغيابي')[0],'crim:187');assert.equal(ids('تخلف الشاهد عن الحضور')[0],'evid:46');
for(const q of ['which hearings did we miss this week','which cases are missing a next hearing','ما الجلسات التي لم يحضرها المحامي','القضايا التي لم يحضر فيها الخصم','my employee is absent from work'])assert.ok(!ids(q).includes('proc:59'),q);assert.equal(ids('غياب العامل')[0],'labor:42');
// Put in the law's terms by the assistant: read, searched, and only the library's own articles come of it.
{const plan=where=>readLawTerms({text:'',open:{page:'lookup',filters:{about:'laws',where}}}),t=plan([['text','has','نقل العامل إلى عمل آخر'],['text','has','تغيير طبيعة العمل'],['text','has','تكليف العامل بعمل غير المتفق عليه'],['text','has','job'],['law','is','قانون العمل']]);
 assert.deepEqual(t,{terms:['نقل العامل إلى عمل آخر','تغيير طبيعة العمل','تكليف العامل بعمل غير المتفق عليه'],laws:['labor']});assert.equal(plan([]),null);assert.equal(readLawTerms({text:'none',open:null}),null);assert.equal(readLawTerms({open:{page:'lookup',filters:{about:'cases',where:[['client','has','زين']]}}}),null);
 const q='my boss changed my job without asking',r=findByTerms(book,t,findLaw(book,q));assert.equal(r.hits[0].law.id,'labor');assert.ok(r.hits.slice(0,3).some(h=>h.id==='labor:28'),r.hits.map(h=>h.id).join());assert.ok(r.hits.length<=8);assert.deepEqual(r.terms,t.terms);
 const none=findByTerms(book,{terms:['زقزقة'],laws:[]},null);assert.deepEqual(none.hits,[]);
 const junk=findByTerms(book,{terms:['تخلف المدعى عليه عن الحضور','غياب الخصوم','شطب الدعوى','الحكم الغيابي'],laws:['proc']},findLaw(book,'court'));assert.equal(junk.hits[0].id,'proc:59');assert.ok(!junk.hits.slice(0,4).some(h=>h.law.id==='const'))}
console.log('law library ok');
