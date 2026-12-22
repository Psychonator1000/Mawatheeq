import assert from 'node:assert/strict';
import fs from 'node:fs';
import {findLaw,articleNumbers,checkAnswer,lawFacts,lawStatus,memoOf,stem} from '../lib/law-library.ts';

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
