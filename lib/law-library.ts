import {normalize} from './domain.ts';
import {normalizeDigits} from './document-fields.ts';
import {contentWords,isEnglish,readEnglish} from './law-english.ts';

/**
 * The laws of the assistant's page (owner, 22 December 2026: «if the app found a triggering word in the question, the app
 * responds with answers relevant to the question by only sticking to the rule phrasing and its number»). The text is
 * `public/law/kuwait-laws.json`: every article of the Ministry of Justice's collection (first part, February 2011), word
 * for word, with its chapter, the edition's own notes and the explanatory memoranda. Everything here runs in the
 * browser: which articles answer a question never depends on the office's station.
 */
export type Article={n?:string;k?:string;t?:string;h?:string[];p:string[];f?:string[];on?:string[];pg:number};
export type Law={id:string;short:string;title:string;of?:string;issued?:string;f?:string[];arts:Article[]};
export type LawBook={edition:string;laws:Law[]};
export type Hit={law:Law;article:Article;id:string;direct:boolean};
export type LawAnswer={hits:Hit[];words:string[];missing:string;noArticle:string;
 /** What to show as typed, when it is not what the articles say (English). */ typed?:string[];
 /** A short question's other articles, past the first ones. */ more:Hit[];
 /** The law a short question names, to open whole. */ law:string;
 /** Found by a known word or a number, not only by the words of the articles. */ sure:boolean};

let book:Promise<LawBook>|null=null;
export function loadLaws():Promise<LawBook>{
 return book??=fetch(new URL('law/kuwait-laws.json',document.baseURI)).then(r=>{if(!r.ok)throw new Error('تعذر تحميل مكتبة القوانين.');return r.json() as Promise<LawBook>}).catch(e=>{book=null;throw e});
}

/** What is known to have changed since the edition. The rest carry the edition's date and a reminder to check. */
const SUSPENDED=['51','65','71','79','107','174','181'];
export const LAW_STATUS:Record<string,string>={
 res:'حلّ محله المرسوم بقانون رقم ١١٤ لسنة ٢٠٢٤ في شأن إقامة الأجانب. النص هنا للرجوع فقط.',
 nat:'عُدّل بعد هذه الطبعة، ومن ذلك المرسومان بقانون رقم ٥٢ ورقم ٧٩ لسنة ٢٠٢٦. راجع النص الأخير.',
 elect:'صدر بعد هذه الطبعة القانون رقم ١٢٠ لسنة ٢٠٢٣ في شأن انتخابات أعضاء مجلس الأمة. راجع النص الأخير.',
 const:'أُوقف العمل ببعض مواده بالأمر الأميري الصادر في ١٠ مايو ٢٠٢٤، وهو مذكور عند كل مادة منها.',
 cc:'عُدّل بعد هذه الطبعة بالقانون رقم ١٠٩ لسنة ٢٠١٤ (الطعن المباشر) والقانون رقم ١١٩ لسنة ٢٠٢٣. راجع النص الأخير.',
};
export function lawStatus(lawId:string,k?:string){
 if(lawId==='const'&&k&&SUSPENDED.includes(k))return 'أُوقف العمل '+(k==='65'?'بالفقرتين الثانية والثالثة من هذه المادة':k==='71'?'بالفقرة الثانية من هذه المادة':'بهذه المادة')+' بالأمر الأميري الصادر في ١٠ مايو ٢٠٢٤ لمدة لا تزيد على أربع سنوات.';
 return lawId==='const'?'':LAW_STATUS[lawId]||'';
}

const norm=(s:string)=>normalizeDigits(normalize(s)).replace(/[ًٌٍَُِّْ]/g,'');
const STOP=new Set(('ما ماذا هل كيف متي اين من الي علي عن في مع او ان اذا كان كانت يكون تكون هو هي هذا هذه ذلك تلك التي الذي الذين لا لم لن قد كل بعض غير بين بعد قبل عند حتي ثم كما لو '+
 'يجوز يحق حق حكم احكام ماده الماده مواد المواد قانون القانون قوانين نص نصوص بند فقره حسب وفقا بموجب يعني معني شنو شلون وش ليش اريد ابي ابغي عندي هناك يوجد لي له لها لهم انا نحن انت دوله الكويت كويت كويتي كم احد شخص يمكن ممكن لماذا سؤال اشرح وضح اذكر رقم').split(' '));
/** A word without its article and endings, so «القبض» meets «قبض» and «جوازات» meets «جواز». */
export function stem(word:string){
 let w=norm(word).replace(/[^ء-ي0-9]/g,'');
 const pre=w.match(/^(?:وال|فال|بال|كال|ولل|لل|ال)/)?.[0];
 if(pre&&w.length-pre.length>=3)w=w.slice(pre.length);
 else if(w.length>=5&&/^[وف]/.test(w))w=w.slice(1);
 const suf=w.match(/(?:هما|يات|ها|هم|هن|نا|ات|ون|ين|ان|يه|ته|ه|ي|ا)$/)?.[0];
 if(suf&&w.length-suf.length>=3)w=w.slice(0,-suf.length);
 if(w.length>=4&&/[اي]$/.test(w))w=w.slice(0,-1);
 return w;
}
const words=(s:string)=>norm(s).split(/[^ء-ي0-9]+/).filter(w=>w.length>1&&!STOP.has(w)&&!STOP.has(w.replace(/^ال/,'')));

/**
 * The words that point at rules, each read against the articles themselves. The question is matched after the same
 * normalising (no hamza, ه for ة, ي for ى); the articles come in the order written.
 */
const TOPICS:{re:RegExp;at:string}[]=[
 // A single word, as people type it: where that subject is laid down.
 {re:/^(?:ال)?دستور$/,at:'const:1,2,4,6,50'},{re:/^(?:ال)?(?:محكمه|محاكم|قضاء)$/,at:'const:162,163,164,165,166'},{re:/^(?:ال)?امير$/,at:'const:54,55,56,60'},{re:/^(?:ال)?(?:مجلس|مجلس الامه|برلمان|نواب)$/,at:'const:79,80,82,83,85'},
 {re:/^(?:ال)?(?:وزير|وزراء|رئيس مجلس الوزراء|مجلس الوزراء|حكومه)$/,at:'const:56,123,125,126,130'},{re:/^(?:ال)?جنسيه$/,at:'nat:1,2,3,4,13,14'},{re:/^(?:ال)?(?:جواز|جوازات|سفر)$/,at:'pass:1,10,13,18'},
 {re:/^(?:ال)?اقامه$/,at:'res:9,10,11,12,24'},{re:/^(?:ال)?(?:زواج|زوجه|زوج)$/,at:'nat:8,9,10'},{re:/^(?:ال)?(?:انتخاب|انتخابات)$/,at:'elect:1,2,19 const:80,81'},{re:/^(?:ال)?(?:ملكيه|ملك)$/,at:'const:16,18'},
 {re:/القبض|قبض علي|يقبض|توقيف|اعتقال|احتجاز|الحبس الاحتياطي|حبس احتياطي|تعذيب/,at:'const:31,34,30'},
 {re:/متهم|البراءه|براءه|بريء|برئ|ادانه|حق الدفاع/,at:'const:34,33,32,31'},
 {re:/العقوبه شخصيه|لا جريمه|شرعيه العقوب|لا عقوبه/,at:'const:32,33'},
 {re:/رجعي|رجعيه|سريان القانون|نفاذ القانون|تاريخ العمل بالقانون|الجريده الرسميه|نشر القوانين/,at:'const:179,178,32'},
 {re:/التقاضي|اللجوء (?:الي|لل)\s?(?:القضاء|المحاكم|المحكمه|قضاء)|رفع دعوي/,at:'const:166,165'},
 {re:/علنيه|جلس\S* سريه|سريه الجلس/,at:'const:165,94'},
 {re:/استقلال القضاء|نزاهه القضا|القضاه|القاضي|عزل قاض/,at:'const:162,163,168'},
 {re:/النيابه العامه|الدعوي العموميه/,at:'const:167'},
 {re:/دستوريه (?:ال)?(?:قانون|قوانين|لوائح|لائحه|مرسوم|نص)|عدم دستوري|المحكمه الدستوريه|الدفع بعدم/,at:'const:173 cc:1,4,6 cc-reg:5,6,7'},
 {re:/القضاء الاداري|الخصومات الاداريه|دعوي اداريه|مجلس دوله/,at:'const:169,171'},
 {re:/ابعاد كويتي|ابعاد مواطن|نفي (?:ال)?(?:كويتي|مواطن)|منع\S* من العوده/,at:'const:28'},
 {re:/ابعاد|ترحيل|يبعد|يرحل/,at:'res:16,17,18,19,20,21,22'},
 {re:/كفيل|كفاله الاجنبي|مستقدم|تغيب|نقل (?:ال)?(?:كفاله|اقامه)/,at:'res:15 مكرر,12 مكرر,24'},
 {re:/(?:انتهاء|انتهت|تجديد|مخالف\S*|غرام\S*|عقوب\S*|ترخيص|مده) (?:مده )?(?:ال)?اقام|اقامه (?:ال)?(?:اجنبي|اجانب|وافد|زوجه|عاديه|موقته)|الوافد|قانون الاقامه|اقامته انته/,at:'res:9,10,11,12,24'},
 {re:/سمه الدخول|فيزا|تاشيره|دخول (?:ال)?(?:اجنبي|اجانب)/,at:'res:1,2,3,10'},
 {re:/رسوم (?:ال)?(?:اقام|تجديد (?:ال)?اقام)/,at:'res:23'},
 {re:/زياره/,at:'res:10'},
 {re:/خادم|خدم المنازل|عماله منزليه|العماله المنزليه/,at:'res:14'},
 {re:/ايواء|اسكان (?:ال)?(?:اجنبي|مخالف)|تسكين/,at:'res:8 مكرر,12 مكرر,7 مكرر'},
 {re:/سحب (?:ال)?(?:جنسيه|جناسي)|تسحب (?:ال)?جنسي|سحبت جنسي/,at:'nat:13,21 مكرر أ,21 مكرر ب const:27'},
 {re:/اسقاط (?:ال)?جنسي|تسقط (?:ال)?جنسي|اسقطت جنسي/,at:'nat:14 const:27'},
 {re:/(?:فقد|يفقد|فقدان) (?:ال)?جنسي|ازدواج|جنسيه (?:اخري|ثانيه|اجنبيه)|جنسيتين/,at:'nat:11,11 مكرر,10'},
 {re:/(?:رد|اعاده|استرداد) (?:ال)?جنسي/,at:'nat:15,12'},
 {re:/تجنيس|تجنس|متجنس|(?:منح|كسب|طلب|اكتساب|شروط) (?:ال)?جنسي/,at:'nat:4,5,7 مكرر,8,6,7'},
 {re:/زوج(?:ه|تي|ته) (?:ال)?(?:كويتي|اجنبيه)|زواج\S* (?:من |ب)\S*|تزوج\S* (?:من |ب)?(?:اجنبي|كويتي)/,at:'nat:8,9,10,7'},
 {re:/(?:اثبات|شهاده) (?:ال)?جنسي/,at:'nat:20,19,21,21 مكرر أ'},
 {re:/مجهول (?:الاب|الابوين|النسب)|لقيط|البدون|بدون جنسيه|ام كويتيه/,at:'nat:3,5,2'},
 {re:/(?:ال)?جنسيه الكويتيه|من هو الكويتي|كويتي بالتاسيس|بصفه اصليه|قانون الجنسيه/,at:'nat:1,2,3 const:27'},
 {re:/جواز\S* (?:ال)?دبلوماسي/,at:'pass:5,6,7'},{re:/جواز\S* (?:ال)?خاص/,at:'pass:5,8,9'},
 {re:/(?:سحب|رفض|منع|الغاء) (?:منح )?(?:ال)?جواز/,at:'pass:19,17'},
 {re:/(?:جواز|سفر) (?:سفر )?(?:ال)?(?:زوجه|زوجته|قاصر|القصر|ابن|ابناء|اولاد|طفل|اطفال)/,at:'pass:15,14'},
 {re:/(?:مده|صلاحيه|سريان|تجديد) (?:ال)?جواز/,at:'pass:13,10,18'},
 {re:/جواز سفر|جوازات|جواز السفر|تذكره مرور/,at:'pass:1,10,13,18,20,2'},
 {re:/نزع (?:ال)?ملكيه|استملاك|المنفعه العامه/,at:'const:18,16'},
 {re:/(?:ال)?ملكيه (?:ال)?خاصه|حق الملكيه/,at:'const:18,16'},
 {re:/مصادره/,at:'const:19'},{re:/الاموال العامه|المال العام/,at:'const:17,135,138'},
 {re:/حرمه (?:ال)?(?:مساكن|مسكن|منزل|منازل|بيت|بيوت)|تفتيش|دخول (?:ال)?(?:مسكن|منزل|بيت)/,at:'const:38,31'},
 {re:/تنصت|مراقبه (?:ال)?(?:هاتف|اتصالات|رسائل|مكالمات)|سريه (?:ال)?(?:مراسلات|اتصالات|رسائل|مكالمات)|المراسلات|مكالمات/,at:'const:39'},
 {re:/حريه (?:ال)?(?:راي|تعبير|بحث)/,at:'const:36,37'},{re:/صحافه|حريه (?:ال)?(?:نشر|طباعه)/,at:'const:37,36'},
 {re:/حريه (?:ال)?(?:اعتقاد|عقيده|دين|عباده|اديان)|شعائر/,at:'const:35'},{re:/دين الدوله|الشريعه الاسلاميه|مصدر (?:ال)?تشريع/,at:'const:2'},
 {re:/تجمع|تجمهر|مظاهر|مسيره|مواكب|اجتماع(?:ات)? (?:عام|خاص)|حق الاجتماع/,at:'const:44'},{re:/نقابه|نقابات|تكوين (?:ال)?جمعي|جمعيات/,at:'const:43'},
 {re:/حق التعليم|التعليم|الزامي/,at:'const:40,13'},{re:/حق العمل|العمل الاجباري|سخره|عمل اجباري/,at:'const:41,42'},{re:/اصحاب العمل|علاقه العمال|ملاك العقارات|المستاجر/,at:'const:22'},
 {re:/ضريبه|ضرائب/,at:'const:134,48,24'},{re:/المساواه|التمييز (?:بين|بسبب|العنصري)|سواسيه/,at:'const:29,7,8'},
 {re:/الاسره|امومه|طفوله|حمايه (?:ال)?(?:طفل|نشء)/,at:'const:9,10'},{re:/شيخوخه|تامين اجتماعي|معونه|العجز عن العمل/,at:'const:11'},{re:/الصحه العامه|رعايه صحيه/,at:'const:15'},
 {re:/لاجئ|لاجي|تسليم المجرم/,at:'const:46'},{re:/الوظائف العامه|الوظيفه العامه/,at:'const:26'},{re:/عريضه|عرائض|مخاطبه السلطات|شكوي الي (?:ال)?مجلس/,at:'const:45,115 na:152'},
 {re:/الثروات الطبيعيه|النفط|امتياز|احتكار/,at:'const:21,152,153'},{re:/اللغه الرسميه|لغه الدوله/,at:'const:3'},
 {re:/(?:مرسوم|مراسيم) (?:ال)?(?:بقانون|بقوانين|ضروره)|مراسيم الضروره|حاله الضروره/,at:'const:71 na:111,112'},
 {re:/حصانه|رفع الحصانه/,at:'const:111,110 na:20,21,22,19,23'},{re:/استجواب|طرح الثقه|عدم التعاون|سحب الثقه/,at:'const:100,101,102 na:133,134,135'},
 {re:/سؤال برلماني|اسئله (?:ال)?(?:عضو|اعضاء|نواب|نائب)/,at:'const:99 na:121,122'},{re:/لجنه تحقيق|لجان (?:ال)?تحقيق/,at:'const:114 na:147'},
 {re:/حل (?:ال)?(?:مجلس|برلمان)/,at:'const:107'},{re:/تعديل الدستور|تنقيح|تعديل المادة الثانية من الدستور/,at:'const:174,175,176'},{re:/تعطيل الدستور|وقف العمل بالدستور/,at:'const:181'},
 {re:/(?:شروط|يرشح|ترشيح|ترشح) ?(?:عضو\S*|نفس\S*|ل?عضويه)?.*(?:مجلس الامه|عضو|انتخاب|نائب)|شروط الترشيح|شروط العضويه/,at:'const:82 elect:19,20,21,22'},
 {re:/(?:حق|شروط) (?:ال)?(?:انتخاب|تصويت|ناخب)|من يحق له (?:الانتخاب|التصويت)|محروم من (?:ال)?انتخاب/,at:'elect:1,2,3,4'},
 {re:/شراء (?:ال)?اصوات|رشوه انتخابيه|جرائم (?:ال)?انتخاب/,at:'elect:44,45,43,46,47'},{re:/(?:افشا|افشي|كشف)\S* سر|سريه (?:ال)?(?:انتخاب|اقتراع|تصويت)/,at:'elect:33,43'},{re:/عقوب\S* .*انتخاب/,at:'elect:43,44,45,46'},{re:/انتخابات فرعيه|(?:ال)?فرعيه/,at:'elect:45'},
 {re:/(?:طعن|طعون|ابطال|بطلان)\S* (?:في |ب|علي )?(?:ال)?(?:انتخاب|انتخابي|عضوي|صحه العضوي)|الطعن الانتخابي|الطعون الانتخابيه/,at:'cc:5 cc-reg:9,10 elect:41,42 const:95'},
 {re:/دائره انتخابيه|دوائر انتخابيه|الدوائر الانتخابيه/,at:'dist:1,2,3 const:81'},
 {re:/توارث|ولي العهد|ولايه العهد|وراثه (?:ال)?(?:عرش|اماره)/,at:'emirate:1,4,6,7 const:4'},{re:/نائب الامير/,at:'const:61,62,63,64'},{re:/العفو|عفو (?:عن|شامل|اميري)/,at:'const:75'},
 {re:/احكام عرفيه|الاحكام العرفيه|حكم عرفي|حاله (?:ال)?طوارئ/,at:'const:69 martial:1,2,3,5,9'},{re:/تعبئه|الخدمه العسكريه|تجنيد/,at:'const:160,158,47 mob:1,16'},{re:/استيلاء/,at:'mob:7,11,12'},
 {re:/حرب دفاعيه|اعلان الحرب/,at:'const:68'},{re:/معاهد|اتفاقي\S* دولي/,at:'const:70,177'},{re:/ميزانيه/,at:'const:140,141,144,145,146'},{re:/ديوان المحاسبه|المراقبه الماليه/,at:'const:151'},
 {re:/العلم الوطني|(?:الوان|شكل) (?:ال)?علم|علم (?:ال)?(?:كويت|دوله)|رفع العلم/,at:'flag:1,2,3,4 const:5'},{re:/وسام|اوسمه|انواط|نوط/,at:'medal:1,2,3 const:76'},{re:/قلاده/,at:'collar:1,2,3'},
 {re:/فصل السلطات|الفصل بين السلطات/,at:'const:50,51,52,53'},{re:/الحريه الشخصيه/,at:'const:30,31'},
];
/** A law named in the question. */
const NAMED:{re:RegExp;id:string}[]=[
 {re:/لائحه (?:ال)?محكمه الدستوريه/,id:'cc-reg'},{re:/(?:قانون|انشاء) (?:ال)?محكمه الدستوريه/,id:'cc'},{re:/الدستور(?!يه)|دستور(?!ي)/,id:'const'},{re:/جنسي/,id:'nat'},{re:/جواز/,id:'pass'},
 {re:/اقامه|اجانب/,id:'res'},{re:/توارث|الاماره/,id:'emirate'},{re:/لائحه (?:الداخليه|مجلس)|اللائحه الداخليه/,id:'na'},{re:/الدوائر/,id:'dist'},{re:/انتخاب/,id:'elect'},
 {re:/العلم/,id:'flag'},{re:/قلاده/,id:'collar'},{re:/اوسمه|انواط/,id:'medal'},{re:/عرفي/,id:'martial'},{re:/تعبئه/,id:'mob'},
];
/** Laws people ask about that this collection does not hold: said plainly, never answered from another law. */
const ABSENT:{re:RegExp;name:string}[]=[
 {re:/مخدرات/,name:'قانون مكافحة المخدرات'},{re:/(?<![ء-ي])(?:ال)?(?:سرقه|سرقات|قتل|نصب|رشوه|تزوير|احتيال|خيانه الامانه)(?![ء-ي])/,name:'قانون الجزاء والإجراءات الجزائية'},{re:/نهايه الخدمه|فصل تعسفي/,name:'قانون العمل'},
 {re:/المرافعات/,name:'قانون المرافعات'},{re:/قانون الجزاء|الجزائيه|الاجراءات الجزائيه/,name:'قانون الجزاء والإجراءات الجزائية'},{re:/القانون المدني/,name:'القانون المدني'},{re:/قانون التجاره|التجاري|الشيك|(?<![ء-ي])شيك/,name:'قانون التجارة'},
 {re:/قانون العمل|العمل الاهلي|القطاع الاهلي/,name:'قانون العمل'},{re:/الاحوال الشخصيه|(?<![ء-ي])(?:ال)?(?:طلاق|حضانه|نفقه|ميراث)(?![ء-ي])/,name:'قانون الأحوال الشخصية'},{re:/قانون الايجار|الايجارات|اخلاء (?:ال)?(?:عين|مستاجر|شقه|عقار|محل)/,name:'قانون الإيجارات'},{re:/قانون الشركات|الشركات التجاريه/,name:'قانون الشركات'},
 {re:/قانون المرور/,name:'قانون المرور'},{re:/قانون (?:ال)?(?:افلاس|اعسار)/,name:'قانون الإفلاس'},{re:/قانون الاثبات/,name:'قانون الإثبات'},{re:/قانون المحاماه/,name:'قانون المحاماة'},{re:/جرائم (?:تقنيه|الكترونيه)|الجرائم الالكترونيه/,name:'قانون جرائم تقنية المعلومات'},
];
/** Questions about the office's own work: answered from its records, not from the laws, unless a law is named. */
const OFFICE=/قضيتي|قضاياي|قضايا|القضيه رقم|جلساتي|جلسات (?:اليوم|غد|الاسبوع|يوم)|مهله الطعن|مهل الطعن|تحصيل|موكل|تقرير|لخص|افتح|رول|مهام|مهمه|ترحيل (?:ال)?جلس|سجل الاحكام|كيف (?:اضيف|اسجل|اطبع|ارسل|ارفع)|حافظه|عقد الاتعاب|الكود/;

const UNITS:Record<string,number>={اولي:1,ثانيه:2,ثالثه:3,رابعه:4,خامسه:5,سادسه:6,سابعه:7,ثامنه:8,تاسعه:9,عاشره:10,حاديه:1};
const TENS:Record<string,number>={عشر:10,عشره:10,عشرون:20,عشرين:20,ثلاثون:30,ثلاثين:30,اربعون:40,اربعين:40,خمسون:50,خمسين:50,ستون:60,ستين:60,سبعون:70,سبعين:70,ثمانون:80,ثمانين:80,تسعون:90,تسعين:90,مائه:100,المائه:100};
/** One or two words that are the office's own work: its sessions and cases, not a rule. */
const OFFICE_WORD=/^(?:ال)?(?:جلس[هات]+|مواعيد|موعد|قضيه|دعاوي|اليوم|غدا|بكره|الاسبوع|بعد غد|مستند\S*|ملف\S*|\s)+$/;
const GREETING=/^(?:hi|hey|hello|thanks?|thank you|ok|yes|no|صباح (?:ال)?(?:خير|نور)|مساء (?:ال)?(?:خير|نور)|شكرا?|مرحبا?|السلام عليكم|سلام|اهلا|هلا)(?![ء-يa-z])/;
/** What to look for in the register when the question is a name or a word and nothing more. */
export function shortName(question:string):string{
 const en=isEnglish(question)?readEnglish(question):null,t=(en?en.rest:question).replace(/[؟?!.:()«»"]+/g,' ').replace(/\s+/g,' ').trim();
 if(!t||t.length<3||question.trim().split(/\s+/).length>3||/\d/.test(t))return '';
 const n=norm(t);return OFFICE.test(n)||OFFICE_WORD.test(n)||(!en&&!words(t).length)||GREETING.test(n)||GREETING.test(question.trim().toLowerCase())||ABSENT.some(x=>x.re.test(n))?'':t;
}
/** The question in the Arabic words the facts are gathered by. */
export const inArabic=(question:string)=>isEnglish(question)?readEnglish(question).ar:question;

/** The article numbers a text names: «المادة ٣١», «المواد 16 إلى 20», «م ٣١ و٣٤», «المادة الخامسة عشرة», «٧ مكرر». */
export function articleNumbers(text:string):string[]{
 const q=norm(/[a-z]/i.test(text)?readEnglish(text).place:text),out:string[]=[];
 for(const m of q.matchAll(/(?:^|[^ء-ي])[ولب]?(?:ال)?(?:ماده|مواد|مادتان|مادتين|م)\s*\(?\s*(\d{1,3}(?:\s*مكررا?(?:\s*\(?[اب]\)?(?![ء-ي]))?)?(?:\)?\s*(?:و|,|،|-|الي|حتي)\s*\(?\s*\d{1,3}(?:\s*مكررا?)?)*)/g)){
  const s=m[1];
  const range=s.match(/^(\d+)\)?\s*(?:-|الي|حتي)\s*\(?(\d+)$/);
  if(range&&+range[2]>+range[1]&&+range[2]-+range[1]<=12){for(let i=+range[1];i<=+range[2];i++)out.push(String(i));continue}
  for(const x of s.matchAll(/(\d+)(\s*مكررا?)?(?:\s*\(?([اب])\)?(?![ء-ي]))?/g))out.push(x[1]+(x[2]?' مكرر':'')+(x[2]&&x[3]?' '+(x[3]==='ا'?'أ':'ب'):''));
 }
 for(const m of q.matchAll(/(?:ال)?ماده\s+((?:و?(?:ال)?[ء-ي]+\s*){1,4})/g)){
  let n=0,seen=false;
  for(const raw of m[1].trim().split(/\s+/)){const w=raw.replace(/^و(?=ال|عشر|ثلاث|اربع|خمس|ست|سبع|ثمان|تسع)/,'').replace(/^ال/,'');const v=UNITS[w]??TENS[w];if(v===undefined)break;n+=v;seen=true}
  if(seen)out.push(String(n));
 }
 return [...new Set(out)];
}

/** Only a number typed, alone or beside a law's name («13», «13 و14», «16-20», «13 الدستور», «الجنسية 7 مكرر»): the article
 * of that number. A longer number is a case's, and any other word makes it a question. */
function bareNumbers(question:string):string[]{
 const q=norm(question).replace(/[؟?!.:()«»"]+/g,' ').replace(/\s+/g,' ').trim(),one='\\d{1,3}(?: ?مكررا?(?: [اب](?![ء-ي]))?)?',list=`${one}(?: ?(?:و|,|،|-|الي|حتي| ) ?${one})*`;
 const m=q.match(new RegExp(`^(?:رقم )?(${list})(?: (.*))?$`))||q.match(new RegExp(`^()(.*[ء-ي]) (?:رقم )?(${list})$`));if(!m)return [];
 const nums=m[3]&&!m[1]?m[3]:m[1],rest=(m[2]||'').replace(/^(?:من|في) /,'').trim();
 if(rest&&(rest.split(' ').length>5||OFFICE.test(rest)||!NAMED.some(x=>x.re.test(rest))||/[0-9]/.test(rest)))return [];
 return articleNumbers('ماده '+nums.replace(/(\d|مكررا?) (?=\d)/g,'$1،'));
}

type Index={docs:{law:Law;article:Article;tf:Map<string,number>;words:Set<string>;len:number}[];df:Map<string,number>;avg:number;at:Map<string,Hit>};
const indexes=new WeakMap<LawBook,Index>();
function indexOf(b:LawBook):Index{
 let ix=indexes.get(b);if(ix)return ix;
 ix={docs:[],df:new Map(),avg:0,at:new Map()};
 for(const law of b.laws)for(const article of law.arts){
  if(article.k)ix.at.set(law.id+':'+article.k,{law,article,id:law.id+':'+article.k,direct:false});
  if(law.of||!article.k||!article.p.length)continue;
  const tf=new Map<string,number>(),raw=words([...article.p,article.h?.at(-1)||''].join(' ')),ws=raw.map(stem);
  for(const w of ws)tf.set(w,(tf.get(w)||0)+1);
  for(const w of tf.keys())ix.df.set(w,(ix.df.get(w)||0)+1);
  ix.docs.push({law,article,tf,words:new Set(raw.map(w=>w.replace(/^ال/,''))),len:ws.length});ix.avg+=ws.length;
 }
 ix.avg/=ix.docs.length||1;indexes.set(b,ix);return ix;
}
const MAX=8;
/** The articles that answer a question, best first, and the words of it that led to them. Nothing found: no hits. */
export function findLaw(b:LawBook,asked:string):LawAnswer{
 if(!isEnglish(asked))return search(b,asked);
 const en=readEnglish(asked),nums=articleNumbers(en.place),bare=nums.length?[]:bareNumbers(en.place);
 // The number stays beside its law; the rest is asked by the Arabic words.
 const out=search(b,bare.length?en.place:en.ar,nums,contentWords(asked)<=2);
 return {...out,typed:out.hits.length?en.typed:[]};
}
function search(b:LawBook,question:string,given:string[]=[],brief=true):LawAnswer{
 const ix=indexOf(b),q=norm(question),out:LawAnswer={hits:[],words:[],missing:'',noArticle:'',more:[],law:'',sure:false};
 const absent=ABSENT.find(x=>x.re.test(q));if(absent)out.missing=absent.name;
 // The article's number is taken out first: «المادة ٥ من قانون الجنسية» names one law, not every law with that word.
 const typedNums=given.length?given:articleNumbers(question),nums=typedNums.length?typedNums:bareNumbers(question),named=absent?undefined:NAMED.find(x=>x.re.test(q));
 if(nums.length){
  if(absent)return out;
  const laws=named?[named.id]:b.laws.filter(l=>!l.of).map(l=>l.id);
  for(const n of nums)for(const id of laws){const h=ix.at.get(id+':'+n);if(h&&out.hits.length<20)out.hits.push({...h,direct:true})}
  if(!out.hits.length&&(typedNums.length||named))out.noArticle=nums.join('، ')+(named?'|'+named.id:'');
  out.sure=out.hits.length>0;return out;
 }
 const office=OFFICE.test(q)&&!/دستور|قانون (?:ال)?(?:جنسي|اقامه|انتخاب|جواز)|نص الماده/.test(q);
 if(office)return out;
 // One word or two are enough (owner, 22 December 2026: «even if I type a single word, make the app recognize the context»).
 const said=words(question),short=brief&&said.length>0&&said.length<=2&&!/[0-9]/.test(q);
 if(GREETING.test(q)||short&&OFFICE_WORD.test(q))return out;
 if(short||!said.length)out.law=named?.id||'';
 const score=new Map<string,number>(),used=new Set<string>();
 let rank=0;
 for(const t of TOPICS){
  const m=q.match(t.re);if(!m)continue;used.add(m[0].trim());
  let i=0;for(const group of t.at.split(/ (?=[a-z])/)){const [id,list]=group.split(':');for(const k of list.split(',')){const key=id+':'+k;score.set(key,Math.max(score.get(key)||0,20-i++*1.5-rank*.6))}}
  rank++;
 }
 const topical=score.size>0;out.sure=topical;
 // The words themselves, weighed by how rare they are in the laws.
 const qs=[...new Set(words(question).map(stem))].filter(w=>ix.df.has(w));
 const n=ix.docs.length,idf=(w:string)=>Math.log(1+(n-ix.df.get(w)!+.5)/(ix.df.get(w)!+.5));
 const total=qs.reduce((s,w)=>s+idf(w),0),asked=new Set(words(question).map(stem)).size;
 const cue=/قانون|ماده|مواد|دستور|لائحه|يجوز|عقوب|شرط|شروط|حق |حقوق|حكم |احكام|ينص|تنص|نص |مرسوم|انتخاب|المجلس|الامير|الوزير|وزراء|جنسي/.test(q);
 const partial=new Map<string,number>();
 for(const d of ix.docs){
  let s=0,hit=0;for(const w of qs){const f=d.tf.get(w);if(!f)continue;hit++;s+=idf(w)*(f*2.2)/(f+1.2*(.4+.6*d.len/ix.avg))}
  const key=d.law.id+':'+d.article.k;
  if(score.has(key)){score.set(key,score.get(key)!+Math.min(s,8)*.2);continue}
  // A word of a law that is not here: only an article that says that very word, beside the note that the law is missing.
  if(!hit||absent&&!(short&&said.length===1&&!/قانون/.test(q)&&d.words.has(said[0].replace(/^ال/,''))))continue;
  // A word alone: every article that says it, those with both words first.
  if(short){(hit===qs.length?score:partial).set(key,Math.min(s,topical?7:16)+(named?.id===d.law.id?3:0));continue}
  const cover=hit/Math.max(asked,1),weight=s/Math.max(total,1);
  // Without a trigger word, an article must hold most of what was asked, by at least two of its words (one, when the
  // question is plainly about a rule and the word is rare).
  if(topical?(hit>=2&&cover>=.6&&weight>.9):(hit>=(cue?2:3)&&cover>=.5&&weight>.7)||(cue&&hit===1&&asked<=2&&ix.df.get(qs.find(w=>d.tf.has(w))!)!<=25))score.set(key,Math.min(s,topical?7:16)+(named?.id===d.law.id?3:0));
 }
 if(!score.size)for(const [k,s] of partial)score.set(k,s);
 const best=[...score].sort((x,y)=>y[1]-x[1]),top=best[0]?.[1]||0;
 out.hits=best.filter(([,s])=>s>=top*.45).slice(0,MAX).map(([k])=>ix.at.get(k)!);
 if(short)out.more=best.map(([k])=>ix.at.get(k)!).filter(h=>!out.hits.includes(h));
 if(out.hits.length){for(const w of qs)if(out.hits.some(h=>words(h.article.p.join(' ')).some(x=>stem(x)===w)))used.add(words(question).find(x=>stem(x)===w)!)}
 // Shown as the person wrote them, each once.
 const typed=question.split(/[^ء-يًٌٍَُِّْ]+/).filter(Boolean);
 out.words=out.hits.length?[...new Set([...used].flatMap(u=>u.split(/\s+/)).map(u=>typed.find(x=>stem(x)===stem(u)||norm(x).includes(u))).filter((x):x is string=>!!x&&!STOP.has(norm(x))))]:[];
 return out;
}
/** What the constitution's memorandum says of one of its articles. */
export function memoOf(b:LawBook,h:Hit):Article[]{
 return b.laws.find(l=>l.of===h.law.id&&l.arts.some(a=>a.on))?.arts.filter(a=>h.article.k&&a.on?.includes(h.article.k))||[];
}
export const articleName=(a:Article)=>a.n?'مادة '+a.n:a.t||'الديباجة';
export const citation=(h:Hit)=>`${articleName(h.article)} من ${h.law.title}`;
/** The found articles as they go with a question to the assistant: the text itself, so the answer can keep to it. */
export function lawFacts(b:LawBook,hits:Hit[]){
 return hits.map(h=>({المادة:citation(h),النص:h.article.p.join('\n').slice(0,2500),...(memoOf(b,h).length?{المذكرة_التفسيرية:memoOf(b,h).flatMap(m=>m.p).join('\n').slice(0,1200)}:{}),...(lawStatus(h.law.id,h.article.k)?{تنبيه:lawStatus(h.law.id,h.article.k)}:{})}));
}
/** Checks an answer against the articles sent with it: which it relied on, any number it names that was not
 * sent, and whether anything it quotes is not in them word for word. */
export function checkAnswer(text:string,hits:Hit[]){
 const said=articleNumbers(text),keys=new Set(hits.map(h=>h.article.k));
 // What it puts between quotation marks must be the law's own words.
 const flat=(s:string)=>norm(s).replace(/[^ء-ي0-9]+/g,' ').trim(),texts=hits.map(h=>flat(h.article.p.join(' ')));
 const quotes=[...text.matchAll(/«([^«»]+)»/g)].map(m=>m[1]).filter(x=>flat(x).split(' ').length>=4);
 // Several laws have an article of the same number: the ones the answer names, when it names any.
 const q=norm(text),laws=new Set(NAMED.filter(x=>x.re.test(q)).map(x=>x.id)),of=hits.filter(h=>said.includes(h.article.k!)),named=of.filter(h=>laws.has(h.law.id));
 return {used:(named.length?named:of).map(h=>h.id),foreign:said.filter(n=>!keys.has(n)),
  misquoted:quotes.some(x=>x.split(/\.{2,}|…/).map(flat).some(part=>part&&!texts.some(t=>t.includes(part))))};
}
