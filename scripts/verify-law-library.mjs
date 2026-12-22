import assert from 'node:assert/strict';
import fs from 'node:fs';
import {findLaw,articleNumbers,checkAnswer,inArabic,lawFacts,lawStatus,memoOf,shortName,stem} from '../lib/law-library.ts';
import {ABSENT_EN,LAW_NAME_EN,LAW_STATUS_EN,isEnglish} from '../lib/law-english.ts';

// The laws of the assistant's page (owner, 22 December 2026).
const book=JSON.parse(fs.readFileSync('public/law/kuwait-laws.json','utf8'));
const law=id=>book.laws.find(l=>l.id===id),art=(id,k)=>law(id).arts.find(a=>a.k===k);
// Every article is there, once, in order: the counts are the edition's own.
const COUNTS={const:183,emirate:10,flag:6,cc:9,'cc-reg':31,elect:53,na:183,dist:4,medal:10,'medal-reg':13,collar:9,nat:24,pass:22,res:28,'martial-iss':2,martial:12,mob:31};
assert.deepEqual(book.laws.filter(l=>!l.of).map(l=>l.id).sort(),Object.keys(COUNTS).sort());
for(const [id,n] of Object.entries(COUNTS)){
 const ks=law(id).arts.filter(a=>a.k).map(a=>a.k);
 assert.deepEqual(ks.filter(k=>/^\d+$/.test(k)).map(Number),Array.from({length:n},(_,i)=>i+1),id);
 assert.equal(new Set(ks).size,ks.length,id+' repeats an article');
 for(const a of law(id).arts)assert.ok(a.p.length||id==='elect'&&a.k==='52',`${id} ${a.k} is empty`);
}
const all=JSON.stringify(book);
assert.doesNotMatch(all,/�|undefined/);
// The text is the edition's, letter for letter.
assert.deepEqual(art('const','2').p,['دين الدولة الإسلام، والشريعة الإسلامية مصدر رئيسي للتشريع.']);
assert.equal(art('const','31').p[0],'لا يجوز القبض على إنسان أو حبسه أو تفتيشه أو تحديد إقامته أو تقييد حريته في الإقامة أو التنقل إلا وفق أحكام القانون.');
assert.equal(art('nat','2').p[0],'يكون كويتياً كل من ولد، في الكويت أو في الخارج، لأب كويتي.');
assert.match(art('elect','43').p.join(' '),/أفشى سر إعطاء ناخب لرأيه/);
assert.match(all,/بلوغ/);assert.match(all,/الإبلاغ/);

const ids=q=>findLaw(book,q).hits.map(h=>h.id);
// By number, in each way it is written.
assert.deepEqual(ids('المادة ٣١ من الدستور'),['const:31']);
assert.deepEqual(ids('م 34 و 166 دستور'),['const:34','const:166']);
assert.deepEqual(ids('المواد 162 إلى 165 من الدستور'),['const:162','const:163','const:164','const:165']);
assert.deepEqual(ids('المادة الخامسة عشرة من الدستور'),['const:15']);
assert.deepEqual(ids('ما نص المادة 7 مكرر من قانون الجنسية؟'),['nat:7 مكرر']);
assert.ok(ids('المادة 5').length>1,'No law named: the article of each');
// Only the number typed (owner, 22 December 2026: «I only type the number»): that article in every law that has it.
const having=k=>book.laws.filter(l=>!l.of&&l.arts.some(a=>a.k===k)).map(l=>l.id+':'+k);
for(const q of ['13','١٣',' 13 ','رقم 13','مادة 13','13؟'])assert.deepEqual(ids(q),having('13'),q);
assert.deepEqual(ids('1'),having('1'));assert.equal(ids('1')[0],'const:1');
assert.deepEqual(ids('13 الدستور'),['const:13']);assert.deepEqual(ids('دستور 13'),['const:13']);assert.deepEqual(ids('13 من قانون الجنسية'),['nat:13']);
assert.deepEqual(ids('الجنسية 7 مكرر'),['nat:7 مكرر']);assert.deepEqual(ids('31 34 دستور'),['const:31','const:34']);assert.deepEqual(ids('162-165 دستور'),['const:162','const:163','const:164','const:165']);
for(const q of ['7001','400','2026/40','13 جلسة','12/5','القضية رقم 13'])assert.deepEqual(ids(q),[],q);
assert.equal(findLaw(book,'400').noArticle,'');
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
for(const q of ['ما جلساتي اليوم وغداً؟','لخّص القضية رقم 7001','ما القضايا التي انتهت مهلة الطعن فيها؟','ما الذي ينقص ملفات التحصيل؟','كيف أسجل جلسة؟','صباح الخير','عمل إضافي يوم الجمعة','مدة الاحتفاظ بمستندات'])assert.deepEqual(ids(q),[],q);
// One word is enough (owner, 22 December 2026: «even if I type a single word, make the app recognize the context»).
for(const [q,first] of [['القبض','const:31'],['المتهم','const:34'],['جنسية','nat:1'],['جواز','pass:1'],['إقامة','res:9'],['كفيل','res:15 مكرر'],['زواج','nat:8'],['ضرائب','const:134'],['محكمة','const:162'],['الأمير','const:54'],['ملكية','const:16'],['تعليم','const:40'],['خادمة','res:14'],['حرب','const:68'],['تعويض','const:18'],['قرض','const:137']])assert.equal(ids(q)[0],first,q);
{const r=findLaw(book,'حبس'),said=[...r.hits,...r.more].map(h=>h.id);assert.equal(new Set(said).size,said.length);assert.ok(said.length>8,'The rest of the articles that say the word wait behind a button')}
assert.equal(findLaw(book,'الدستور').law,'const');assert.equal(findLaw(book,'هل يجوز سحب الجنسية؟').more.length,0);
// A name, or the office's own words, are not a rule.
for(const q of ['جلسات','مواعيد','تحصيل','محمد','العجمي','مرحبا','السلام عليكم'])assert.deepEqual(ids(q),[],q);
assert.equal(shortName('العجمي'),'العجمي');assert.equal(shortName('محمد العجمي'),'محمد العجمي');for(const q of ['جلسات','تحصيل','مرحبا','13','صباح الخير','ما الذي ينقص ملفات التحصيل؟','سرقة'])assert.equal(shortName(q),'',q);
for(const [q,name] of [['سرقة','قانون الجزاء والإجراءات الجزائية'],['مخدرات','قانون مكافحة المخدرات'],['شيك','قانون التجارة']]){const r=findLaw(book,q);assert.equal(r.missing,name);assert.deepEqual(r.hits,[],q)}
// In English («did you add english chat support?»): the same articles, the text untouched.
for(const [q,first] of [['arrest','const:31'],['nationality','nat:1'],['passport','pass:1'],['visa','res:1'],['sponsor','res:15 مكرر'],['taxes','const:134'],['court','const:162'],['marriage','nat:8'],["what are my rights if I'm arrested?",'const:31'],['can they revoke my citizenship?','nat:13'],
 ['How long is a passport valid?','pass:13'],['can the police search my house without a warrant','const:38'],["what's the penalty for buying votes",'elect:44'],['who appoints the prime minister','const:56'],['deport a foreigner','res:16'],['Can a Kuwaiti hold dual citizenship?','nat:11'],['freedom of speech','const:36']])assert.equal(ids(q)[0],first,q);
assert.deepEqual(ids('Article 31 of the Constitution'),['const:31']);assert.deepEqual(ids('constitution 13'),['const:13']);assert.deepEqual(ids('articles 31 and 34 of the constitution'),['const:31','const:34']);assert.deepEqual(ids('articles 162 to 165 constitution'),['const:162','const:163','const:164','const:165']);
assert.deepEqual(ids('nationality law 7 bis'),['nat:7 مكرر']);assert.deepEqual(ids('article 31'),having('31'));assert.match(findLaw(book,'article 400 of the constitution').noArticle,/400/);
assert.deepEqual(findLaw(book,'can they revoke my citizenship?').typed,['revoke my citizenship']);
for(const q of ['hearings','deadlines','cases','Ahmad','hello','what are my hearings today and tomorrow?','summarize case 7001','how do I record a hearing'])assert.deepEqual(ids(q),[],q);
assert.match(inArabic('what are my hearings today and tomorrow?'),/جلسات.*اليوم.*غدا/);assert.match(inArabic('summarize case 7001'),/7001/);assert.equal(inArabic('ما جلساتي اليوم؟'),'ما جلساتي اليوم؟');
for(const [q,name] of [['bounced cheque penalty','قانون التجارة'],['labor law article 5','قانون العمل'],['theft','قانون الجزاء والإجراءات الجزائية']]){const r=findLaw(book,q);assert.deepEqual(r.hits,[],q);assert.equal(r.missing,name)}
assert.ok(isEnglish('Article 31'));assert.ok(!isEnglish('13'));assert.ok(!isEnglish('المادة 31 PDF'));
for(const l of book.laws.filter(l=>!l.of)){assert.ok(LAW_NAME_EN[l.id],l.id);if(lawStatus(l.id))assert.ok(LAW_STATUS_EN[l.id],l.id+' has its note in English')}
for(const m of fs.readFileSync('lib/law-library.ts','utf8').matchAll(/,name:'([^']+)'/g))assert.ok(ABSENT_EN[m[1]],m[1]);
assert.deepEqual(checkAnswer('No one may be arrested except by law (Article 31).',findLaw(book,'المادة 31 من الدستور').hits),{used:['const:31'],foreign:[],misquoted:false});
assert.deepEqual(checkAnswer('See Article 99.',findLaw(book,'المادة 31 من الدستور').hits).foreign,['99']);
// A law the collection does not hold is said, not answered from another.
for(const [q,name] of [['المادة 5 من قانون العمل','قانون العمل'],['عقوبة الشيك بدون رصيد','قانون التجارة'],['ميعاد الاستئناف في قانون المرافعات','قانون المرافعات']]){const r=findLaw(book,q);assert.deepEqual(r.hits,[],q);assert.equal(r.missing,name)}
// What changed since the edition.
assert.match(lawStatus('const','51'),/أُوقف/);assert.equal(lawStatus('const','31'),'');assert.match(lawStatus('res','9'),/١١٤ لسنة ٢٠٢٤/);
// The memorandum beside its article, and what goes with a question to the station.
const hits=findLaw(book,'المادة 31 من الدستور').hits;
assert.equal(memoOf(book,hits[0])[0].t,'المادة (٣١)');
const [f]=lawFacts(book,hits);assert.equal(f.المادة,'مادة ٣١ من دستور دولة الكويت');assert.ok(f.النص.startsWith('لا يجوز القبض'));
// An answer is held to the articles sent with it.
assert.deepEqual(articleNumbers('كما في المادة (١٦٦) والمادة 7 مكرر'),['166','7 مكرر']);
assert.deepEqual(checkAnswer('«لا يجوز القبض على إنسان أو حبسه» (المادة ٣١).',hits),{used:['const:31'],foreign:[],misquoted:false});
assert.deepEqual(checkAnswer('المادة ٩٩ تقول «يجوز القبض على كل إنسان دائماً».',hits),{used:[],foreign:['99'],misquoted:true});
assert.deepEqual(checkAnswer('المادة ١٣ من الدستور تكفل التعليم.',findLaw(book,'13').hits).used,['const:13']);
assert.equal(stem('القبض'),stem('قبض'));
console.log('law library ok');
