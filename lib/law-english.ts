/**
 * English typed to the assistant (owner, 22 December 2026: «also did you add english chat support?»). The laws and the
 * register are Arabic, so what is asked is put into the Arabic words the search already knows. The law's text is never
 * translated: it is shown as issued. Each entry: what is typed, its Arabic, and a stem that makes a general word needless
 * when a more exact one was already found («revoke citizenship» is not also «citizenship»).
 */
type Entry=[RegExp,string,string?];
/** Put in place, so a number beside a law's name stays beside it. */
const IN_PLACE:[RegExp,string][]=[
 [/\b(?:articles?|art\.?)(?=[\s\d(]|$)/g,'المادة'],[/\bbis\b/g,'مكرر'],[/(\d)\s*(?:and|&)\s*(?=\d)/g,'$1 و'],[/(\d)\s*(?:to|through|till|until)\s*(?=\d)/g,'$1 الى '],
 [/\bconstitutional court (?:regulations?|bylaws?|rules)\b/g,'لائحة المحكمة الدستورية'],[/\bconstitutional court(?: law| act)?\b/g,'قانون المحكمة الدستورية'],[/\bconstitution\b/g,'الدستور'],
 [/\b(?:nationality|citizenship) (?:law|act|code)\b/g,'قانون الجنسية'],[/\bpassports? (?:law|act)\b/g,'قانون الجوازات'],[/\b(?:residen(?:cy|ce)|foreigners'?|aliens'?) (?:law|act)\b/g,'قانون الاقامة'],
 [/\belect(?:ion|ions|oral) (?:law|act)\b/g,'قانون الانتخاب'],[/\b(?:national assembly|parliament) (?:bylaws?|regulations?|rules)\b/g,'اللائحة الداخلية'],[/\bmartial law\b/g,'الاحكام العرفية'],[/\bflag law\b/g,'قانون العلم'],
];
const TOPIC:Entry[]=[
 [/\b(?:arrest|detain|detention|custody (?:of|by) (?:the )?police|torture|apprehend)/,'القبض'],[/\b(?:accused|defendant'?s? rights|suspect|innocen|presum|guilt|right (?:to|of) (?:a )?defen[cs]e)/,'المتهم'],
 [/\bretroactiv|\bretrospectiv/,'رجعي'],[/\b(?:right to (?:sue|litigat)|litigat|access to (?:the )?courts?)/,'التقاضي'],[/\b(?:public|open|closed|secret) (?:hearings?|sessions?|trials?)\b/,'علنية الجلسات'],
 [/\bjudicial independence|independen\w+ (?:of )?(?:the )?(?:judges?|judiciary|courts?)|\bjudges?\b|\bjudiciary\b/,'استقلال القضاء'],[/\bpublic prosecut|\bprosecut(?:or|ion)\b/,'النيابة العامة'],
 [/\bunconstitutional|constitutionality/,'عدم دستورية'],[/\badministrative (?:courts?|judiciary|cases?|disputes?)/,'القضاء الاداري'],
 [/\b(?:deport|exile|banish)\w* (?:of )?(?:a )?(?:kuwaiti|citizen)|\bexile\b/,'ابعاد كويتي','ابعاد'],[/\bdeport|\bexpel|\bexpuls/,'ابعاد','ابعاد'],[/\bsponsor|\bkafeel\b|\bkafala\b|\babscond/,'كفيل'],
 [/\bresiden(?:cy|ce) fees?|fees? (?:of|for) (?:the )?residen/,'رسوم الاقامة','اقام'],[/\bentry visa|\bvisas?\b/,'سمة الدخول'],[/\bvisit(?:or|s|ing)?\b/,'زيارة'],[/\b(?:residen(?:cy|ce)|iqama|expat|foreigner|alien)/,'قانون الاقامة','اقام|ابعاد'],
 [/\bmaids?\b|\bdomestic (?:workers?|help|servants?)|\bservants?\b/,'خادم'],[/\bharbou?r|\bshelter/,'ايواء'],
 [/\b(?:withdraw|revok|revoc|strip)\w*\b.*\b(?:nationality|citizenship)|\b(?:nationality|citizenship)\b.*\b(?:withdraw|revok|revoc|strip)/,'سحب الجنسية','جنسي'],
 [/\b(?:forfeit|drop|cancel)\w*\b.*\b(?:nationality|citizenship)/,'اسقاط الجنسية','جنسي'],[/\bdual (?:nationality|citizenship)|\bsecond (?:nationality|citizenship)|\bdual\b|\blos\w* (?:\w+ )?(?:nationality|citizenship)/,'ازدواج الجنسية فقد الجنسية','جنسي'],
 [/\b(?:restor|regain|recover)\w* (?:\w+ )?(?:nationality|citizenship)/,'رد الجنسية','جنسي'],[/\bnaturali[sz]|\b(?:get|obtain|acquir|grant|apply|gain)\w* (?:\w+ ){0,2}(?:nationality|citizenship)/,'تجنيس','جنسي'],
 [/\bmarr(?:y|ied|iage)|\bwife\b|\bhusband\b|\bspouse/,'زوجة الكويتي','زوج'],[/\bstateless|\bbidoo?ns?\b|\bfoundling|unknown (?:parents?|father)/,'البدون'],[/\b(?:nationality|citizenship|citizens?)\b/,'الجنسية الكويتية','جنسي'],
 [/\bdiplomatic passport/,'جواز دبلوماسي','جواز'],[/\bspecial passport/,'جواز خاص','جواز'],[/\b(?:passports?|travel)\b.*\b(?:wife|child|children|minor|son|daughter)|\b(?:wife|child|children|minor)\w*\b.*\bpassport/,'جواز سفر الزوجة','جواز'],
 [/\bpassport\b.*\b(?:valid|expir|renew|duration|long)|\b(?:valid|expir|renew|duration)\w*\b.*\bpassport/,'مدة الجواز','جواز'],[/\bpassports?\b/,'جواز سفر','جواز'],
 [/\bexpropriat|\beminent domain|\bcompulsory purchase/,'نزع الملكية','ملكيه'],[/\bprivate property|\bproperty\b|\bownership\b/,'الملكية الخاصة','ملكيه'],[/\bconfiscat/,'مصادرة'],[/\bpublic (?:funds?|money|property)/,'المال العام'],
 [/\b(?:search|raid|enter)\w*\b.*\b(?:home|house|premises|residence)|\bsearch\b|\bprivacy of (?:the )?homes?|\bwarrant/,'تفتيش'],[/\bwiretap|\beavesdrop|\bsurveillance|\bprivacy\b|\b(?:phone|calls?|messages?|correspondence)\b/,'المراسلات'],
 [/\bfree(?:dom)? (?:of )?(?:speech|expression|opinion)/,'حرية الراي'],[/\bpress\b|\bpublish|\bjournalis|\bmedia\b/,'صحافة'],[/\bfree(?:dom)? (?:of )?(?:religion|belief|worship)|\bworship/,'حرية الاعتقاد','دين'],[/\breligion\b|\bislam|\bsharia/,'دين الدولة','دين'],
 [/\bprotest|\bdemonstrat|\bassembl(?:y|ies) (?:right|freedom)|\bfreedom of assembly|\bgathering|\bright to assemble/,'تجمع'],[/\bunions?\b|\bassociations?\b|\bsyndicate/,'نقابة'],[/\beducation|\bschools?\b/,'التعليم'],[/\bforced labou?r|\bright to work/,'حق العمل'],
 [/\btax(?:es|ation)?\b/,'ضرائب'],[/\bequality|\bdiscriminat|\bequal\b/,'المساواة'],[/\bfamily\b|\bmotherhood|\bchildhood/,'الاسرة'],[/\bsocial security|\bold age|\bpensions?\b/,'تامين اجتماعي'],[/\bhealth/,'رعاية صحية'],
 [/\brefugee|\basylum|\bextradit/,'لاجئ'],[/\bpublic (?:office|jobs?|service|employ\w+)/,'الوظيفة العامة'],[/\bpetition/,'عريضة'],[/\boil\b|\bnatural (?:resources?|wealth)|\bmonopol|\bconcession/,'الثروات الطبيعية'],[/\blanguage\b/,'اللغة الرسمية'],
 [/\bdecree[- ]laws?|\bnecessity decree|\bdecrees?\b/,'مرسوم بقانون'],[/\bimmunity/,'حصانة'],[/\binterpellat|\bgrilling|\bno[- ]confidence|\bconfidence vote/,'استجواب'],[/\bparliamentary question/,'سؤال برلماني'],[/\b(?:inquiry|investigat\w+) committee/,'لجنة تحقيق'],
 [/\bdissol\w+/,'حل المجلس'],[/\b(?:amend\w*|revis\w+)\b.*\bconstitution|\bconstitution\w*\b.*\b(?:amend|revis)/,'تعديل الدستور'],[/\bcandida|\brun for (?:office|parliament)/,'شروط الترشيح','انتخاب'],[/\b(?:who can|right to|eligible to) vote|\bvoters?\b|\bvoting\b|\bvote\b/,'حق الانتخاب','انتخاب'],
 [/\b(?:buy|bought|sell|purchas)\w* (?:of )?votes?|\bvote[- ]buying|\belect\w+ (?:crimes?|offen[cs]es?|briber?y?)/,'شراء اصوات','اصوات'],[/\belect\w+ (?:appeals?|challenges?|disputes?)|\b(?:appeal|challeng|contest)\w* .*\belection/,'الطعن الانتخابي'],[/\bconstituenc|\bdistricts?\b/,'الدوائر الانتخابية'],[/\belections?\b|\belectoral\b/,'الانتخاب شروط الناخب','انتخاب'],
 [/\bcrown prince|\bsuccession|\bheir\b/,'ولي العهد'],[/\bdeputy (?:emir|amir)/,'نائب الامير','امير'],[/\bpardon|\bamnesty|\bclemency/,'العفو'],[/\b(?:emir|amir)\b/,'الامير','امير'],[/\bprime minister/,'رئيس مجلس الوزراء','وزراء'],[/\bministers?\b|\bcabinet\b/,'الوزراء','وزراء'],[/\bparliament|\bnational assembly|\bmps?\b/,'مجلس الامة','مجلس'],
 [/\bstate of emergency|\bemergency\b/,'حالة الطوارئ'],[/\bmobili[sz]|\bconscript|\bmilitary service|\barmy\b/,'تعبئة'],[/\bwar\b/,'اعلان الحرب'],[/\btreat(?:y|ies)\b/,'معاهدات'],[/\bbudget/,'ميزانية'],[/\baudit/,'ديوان المحاسبة'],
 [/\bflags?\b/,'علم الكويت'],[/\bmedals?\b|\bdecorations?\b/,'وسام'],[/\bseparation of powers/,'فصل السلطات'],[/\bpersonal (?:freedom|liberty)|\bliberty\b|\bfreedoms?\b/,'الحرية الشخصية','حريه'],
 [/\bpunish|\bpenalt(?:y|ies)\b|\bsentenc/,'عقوبة'],[/\bfines?\b/,'غرامة'],[/\bprison|\bjail|\bimprison/,'الحبس'],[/\bcompensat/,'تعويض'],[/\binherit/,'الميراث'],[/\bcourts?\b/,'المحاكم'],
];
const NOT_HELD:Entry[]=[
 [/\blabou?r (?:law|code|act)|\bend of service|\bsalar(?:y|ies)\b|\bwages?\b|\bunfair dismissal/,'قانون العمل'],[/\bcivil (?:code|law)\b/,'القانون المدني'],[/\bcommercial (?:code|law)|\bche(?:que|ck)s?\b|\bbounced\b/,'قانون التجارة الشيك'],
 [/\bpenal (?:code|law)|\bcriminal (?:code|law|procedure)/,'قانون الجزاء'],[/\btheft\b|\bsteal|\bstole/,'السرقة'],[/\bmurder|\bhomicide/,'القتل'],[/\bfraud|\bscam/,'الاحتيال'],[/\bbrib/,'الرشوة'],[/\bforg(?:e|ery)/,'التزوير'],[/\b(?:civil )?procedures? (?:law|code)|\bpleadings/,'قانون المرافعات'],[/\bdivorc/,'الطلاق'],[/\bchild custody/,'الحضانة'],[/\balimony/,'النفقة'],[/\bpersonal status/,'الاحوال الشخصية'],
 [/\brent(?:al|s)?\b|\btenan|\blandlord|\bevict|\blease/,'قانون الايجار'],[/\bcompan(?:y|ies) (?:law|act)/,'قانون الشركات'],[/\btraffic/,'قانون المرور'],[/\bbankrupt|\binsolven/,'قانون الافلاس'],[/\bevidence (?:law|act)/,'قانون الاثبات'],[/\bdrugs?\b|\bnarcotic/,'مخدرات'],[/\bcyber ?crimes?/,'الجرائم الالكترونية'],
];
const OFFICE_WORDS:Entry[]=[
 [/\bhearings?\b|\bappointments?\b|\bschedule\b|\bagenda\b|\b(?:court )?sessions?\b/,'جلسات'],[/\btoday\b/,'اليوم'],[/\btomorrow\b/,'غدا'],[/\bthis week\b|\bweek\b/,'الاسبوع'],[/\bday after tomorrow\b/,'بعد غد'],
 [/\bdeadlines?\b|\boverdue\b|\bexpir\w+ appeal|\bappeals?\b|\bcassation\b/,'مهلة الطعن'],[/\bcollections?\b|\bpayment orders?\b|\bdebts?\b/,'تحصيل'],[/\bmissing\b|\black/,'ينقص'],[/\bmy cases\b|\bcases\b/,'قضايا'],[/\bcase\b/,'القضية رقم'],
 [/\bsummar/,'لخص'],[/\breports?\b/,'تقرير'],[/\btasks?\b/,'مهام'],[/\bclients?\b/,'موكل'],[/\bopen (?:the )?(?:page|cases|register|judg)/,'افتح'],[/\bhow (?:do|can|to) (?:i |we )?(?:add|record|print|send|upload|register|enter)/,'كيف اسجل'],
];
/** Company names people type in English; the register holds them in Arabic. Any other name is searched as typed. */
const NAMES:Record<string,string>={zain:'زين',ooredoo:'اوريدو'};
const FILLER=/\b(?:the|a|an|of|in|on|for|to|is|are|was|be|what|whats|which|who|when|where|how|why|can|could|do|does|did|i|my|me|we|our|you|your|it|its|and|or|if|with|by|from|about|law|laws|kuwait|kuwaiti|show|tell|give|please|pls|rule|rules|legal|say|says|state|states|any|there|have|has|get|no|number)\b|'s\b/g;

export const isEnglish=(s:string)=>{const latin=(s.match(/[a-z]/gi)||[]).length;return latin>=2&&latin>(s.match(/[ء-ي]/g)||[]).length};
/** The laws' names and notes for a question in English. The text of the articles stays as issued, in Arabic. */
export const LAW_NAME_EN:Record<string,string>={const:'Constitution',emirate:'Succession law',flag:'National flag law',cc:'Constitutional Court law','cc-reg':'Constitutional Court regulations',elect:'Election law',na:'National Assembly bylaws',dist:'Electoral districts law',
 medal:'Medals law','medal-reg':'Medals decree',collar:'Mubarak the Great collar law',nat:'Nationality law',pass:'Passports law',res:'Foreigners residence law','martial-iss':'Law issuing the martial law','martial':'Martial law',mob:'General mobilisation law'};
export const LAW_STATUS_EN:Record<string,string>={
 res:'Replaced by Decree-Law 114 of 2024 on the residence of foreigners. This text is for reference only.',
 nat:'Amended after this edition, including by Decree-Laws 52 and 79 of 2026. Check the latest text.',
 elect:'Law 120 of 2023 on National Assembly elections was issued after this edition. Check the latest text.',
 cc:'Amended after this edition by Law 109 of 2014 (direct challenge) and Law 119 of 2023. Check the latest text.',
};
export const suspendedEn=(k:string)=>`${k==='65'?'The second and third paragraphs of this article were':k==='71'?'The second paragraph of this article was':'This article was'} suspended by the Amiri Order of 10 May 2024, for no more than four years.`;
export const ABSENT_EN:Record<string,string>={'قانون المرافعات':'The civil procedure law','قانون الجزاء والإجراءات الجزائية':'The penal and criminal procedure law','القانون المدني':'The civil code','قانون التجارة':'The commercial law','قانون العمل':'The labour law',
 'قانون الأحوال الشخصية':'The personal status law','قانون الإيجارات':'The rent law','قانون الشركات':'The companies law','قانون المرور':'The traffic law','قانون الإفلاس':'The bankruptcy law','قانون الإثبات':'The evidence law','قانون المحاماة':'The legal profession law','قانون جرائم تقنية المعلومات':'The cybercrime law','قانون مكافحة المخدرات':'The narcotics law'};
/** How many words were asked, leaving out the small ones. */
export const contentWords=(q:string)=>q.toLowerCase().replace(FILLER,' ').split(/[^a-z]+/).filter(Boolean).length;
export type Read={ar:string;place:string;typed:string[];rest:string};
/** ar: every Arabic word it stands for. place: the text with law names and numbers put in place. typed: the English words
 * that were understood. rest: what was not (a name, most often). */
export function readEnglish(question:string):Read{
 let place=question.toLowerCase().replace(/[’`]/g,"'");
 const source=place,typed:string[]=[];
 for(const [re,to] of IN_PLACE){for(const m of place.matchAll(re))if(/[a-z]{4,}/.test(m[0])&&!/article|through|until/.test(m[0]))typed.push(m[0].trim());place=place.replace(re,to)}
 let ar=place.replace(/[a-z][a-z'’-]*/g,' '),rest=source;
 for(const [re] of IN_PLACE)rest=rest.replace(re,m=>/\d/.test(m)?m:' ');
 for(const list of [TOPIC,NOT_HELD,OFFICE_WORDS])for(const [re,to,key] of list){
  const m=source.match(re);if(!m)continue;
  rest=rest.replace(new RegExp(`(?:${re.source})[a-z']*`,'g'),' ');
  if(key&&new RegExp(key).test(ar.replace(/ة/g,'ه')))continue;
  ar+=' '+to;
  // The word itself, whole, as typed.
  const from=m.index||0,to2=from+m[0].length+(source.slice(from+m[0].length).match(/^[a-z]*/)?.[0].length||0),said=source.slice(from,to2).trim();
  if(said.split(' ').length<=4)typed.push(said);
 }
 rest=rest.replace(FILLER,' ').replace(/[^a-z0-9\s-]/g,' ').replace(/\s+/g,' ').trim();
 rest=NAMES[rest]||rest;
 return {ar:ar.replace(/[.,;:?!'"()]+/g,' ').replace(/\s+/g,' ').trim(),place,typed:[...new Set(typed)],rest};
}
