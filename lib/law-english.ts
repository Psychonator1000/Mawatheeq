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
 [/\bcivil (?:code|law)\b/g,'القانون المدني'],[/\b(?:criminal|penal) procedures?(?: (?:code|law|act))?\b/g,'قانون الاجراءات الجزائية'],[/\b(?:penal|criminal) (?:code|law|act)\b/g,'قانون الجزاء'],[/\b(?:civil |commercial )*(?:procedures? (?:code|law|act)|pleadings? (?:code|law|act))\b/g,'قانون المرافعات'],
 [/\b(?:commerce|commercial|trade) (?:code|law|act)\b/g,'قانون التجارة'],[/\bdomestic (?:workers?|labou?r) (?:code|law|act)\b/g,'قانون العمالة المنزلية'],[/\b(?:private sector )?labou?r (?:code|law|act)\b/g,'قانون العمل'],[/\bcompan(?:y|ies) (?:code|law|act)\b/g,'قانون الشركات'],[/\bbankruptcy (?:code|law|act)\b/g,'قانون الافلاس'],[/\bevidence (?:code|law|act)\b/g,'قانون الاثبات'],
 [/\b(?:jaafari|jafari|shia) (?:personal status )?(?:code|law|act)\b/g,'قانون الاحوال الشخصية الجعفرية'],[/\b(?:personal status|family) (?:code|law|act)\b/g,'قانون الاحوال الشخصية'],[/\brent(?:al)?s? (?:code|law|act)\b/g,'قانون الايجار'],[/\btraffic (?:code|law|act)\b/g,'قانون المرور'],[/\b(?:cyber ?crimes?|information technology crimes?) (?:code|law|act)\b/g,'قانون جرائم تقنية المعلومات'],[/\b(?:legal profession|lawyers'?|advocates?) (?:code|law|act)\b/g,'قانون المحاماة'],[/\b(?:drugs?|narcotics?) (?:code|law|act)\b/g,'قانون المخدرات'],[/\bsocial (?:security|insurance) (?:code|law|act)\b/g,'قانون التامينات'],[/\bcapital markets? (?:code|law|act)\b/g,'قانون هيئة اسواق المال'],[/\bcivil service (?:code|law|act)\b/g,'قانون الخدمة المدنية'],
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
 [/\bkuwaiti'?s? (?:wife|husband|spouse)|\bmarr\w+ (?:to )?(?:a )?kuwaiti/,'زوجة الكويتي','زوج'],[/\bmarr(?:y|ied|iage)/,'عقد الزواج','زوج|طلاق'],[/\bstateless|\bbidoo?ns?\b|\bfoundling|unknown (?:parents?|father)/,'البدون'],[/\b(?:nationality|citizenship|citizens?)\b/,'الجنسية الكويتية','جنسي'],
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
 [/\bpunish|\bpenalt(?:y|ies)\b|\bsentenc/,'عقوبة'],[/\bfines?\b/,'غرامة'],[/\bprison|\bjail|\bimprison/,'الحبس'],[/\bcompensat|\bdamages\b/,'تعويض'],[/\binherit/,'الميراث'],[/\bcourts?\b/,'المحاكم','غياب|غيابي'],
];
/** Not coming to court, in the ways it is said; the place or the person must be named with it. */
const AWAY=String.raw`(?:(?:n'?t|\bnot|\bnever|\bfails? to|\bfail(?:ed|ing) to|\bwithout|\brefus\w+ to) (?:\w+ ){0,2}?(?:come|coming|show|showing|attend|attending|appear|appearing|go|going|turn|be there|be present|make it)\b|\bmiss(?:es|ed)?\b|\bmissing (?=my|his|her|their|a|the)|\bskip(?:s|ped|ping)?\b|\babsen(?:t|ce)\b|\bno[- ]?show)`,PLACE=String.raw`\b(?:courts?|hearing|trial|judge|plaintiff|claimant|defendant|litigant|opponent|summons)\b`;
const CODES:Entry[]=[
 [new RegExp(`${AWAY}.{0,60}?${PLACE}|${PLACE}.{0,60}?${AWAY}`),'غياب الخصوم عن الجلسة'],[/\b(?:in absentia|default judge?ment)/,'حكم غيابي'],
 [/\bend of service|\bindemnity|\bgratuity/,'نهاية الخدمة'],[/\bunfair(?:ly)? dismiss|\bwrongful(?:ly)? (?:dismiss|terminat)|\bfired\b|\bfire (?:me|him|her|them|an?|the|my)\b|\bdismiss(?:al|ed)?\b|\bterminat/,'فصل تعسفي'],[/\bsalar(?:y|ies)\b|\bwages?\b/,'الاجور','نهايه|فصل'],[/\bovertime|\bworking hours/,'ساعات العمل'],[/\bmaternity/,'اجازة الوضع'],[/\bpregnan/,'الحامل'],[/\bsick leave/,'اجازة مرضية'],[/\b(?:annual )?(?:leave|vacation)\b/,'اجازة سنوية','اجازه'],[/\bprobation/,'فترة التجربة'],[/\bresign/,'استقالة'],[/\b(?:work(?:place)?|labou?r) (?:injur|accident)/,'اصابة العمل'],[/\bemployment contract|\blabou?r contract/,'عقد العمل'],
 [/\bche(?:que|ck)s?\b|\bbounced\b/,'شيك'],[/\btheft\b|\bsteal|\bstole|\brobb|\bthief/,'السرقة'],[/\bmurder|\bhomicide|\bkill/,'القتل'],[/\bfraud|\bscam|\bswindl/,'الاحتيال'],[/\bbreach of trust|\bembezzl/,'خيانة الامانة'],[/\bbrib/,'الرشوة'],[/\bforg(?:e|ery|ing)/,'التزوير'],[/\bdefam|\bslander|\blibel|\binsult/,'القذف'],[/\bassault|\bbeat(?:ing)?\b|\binjur/,'الضرب','اصابه'],[/\bthreat|\bblackmail|\bextort/,'التهديد'],[/\bkidnap|\babduct/,'الخطف'],[/\brape|\bsexual/,'هتك العرض'],[/\bself[- ]defen[cs]e/,'الدفاع الشرعي'],[/\bperjury|\bfalse testimony/,'شهادة الزور'],[/\bpretrial|\bremand/,'الحبس الاحتياطي'],[/\bbail\b/,'اخلاء السبيل'],
 [/\bdivorc/,'الطلاق'],[/\bchild custody|\bcustody\b/,'الحضانة'],[/\balimony|\bmaintenance\b|\bchild support/,'النفقة'],[/\bdowry|\bmahr\b/,'المهر'],[/\bkhul/,'الخلع'],[/\bwills?\b(?= |$)(?<=\b(?:a|the|last|my|make|write) wills?)/,'الوصية'],[/\binherit|\bheirs?\b/,'الميراث'],
 [/\bevict/,'اخلاء المستاجر'],[/\b(?:rais|increas)\w* .*\brent|\brent (?:increas|rais)/,'زيادة الايجار'],[/\bsublet|\bsub-?leas/,'التاجير من الباطن'],[/\brent(?:al|s)?\b|\btenan|\blandlord|\blease/,'الايجار','ايجار|مستاجر|تاجير'],
 [/\bappeal (?:period|deadline|time)|\b(?:deadline|time(?: limit)?|period) (?:to|for) (?:an |the )?appeal|\bappeals?\b/,'ميعاد الاستئناف','طعن'],[/\bcassation\b/,'ميعاد الطعن بالتمييز'],[/\bpayment orders?\b/,'امر الاداء'],[/\btravel ban/,'منع السفر'],[/\battach(?:ment)?\b|\bseiz|\bgarnish/,'الحجز'],[/\barbitrat/,'التحكيم'],[/\bwitness/,'شهادة الشهود'],[/\bexperts?\b/,'خبير'],[/\bstatute of limitations?|\blimitation period|\btime[- ]barred|\bprescription\b/,'تقادم'],[/\blawyers?\b|(?<!of )\battorney/,'المحامي'],[/\bpower of attorney|\bproxy/,'توكيل'],
 [/\bcompan(?:y|ies)\b|\bshareholder|\bpartners?\b/,'الشركات'],[/\bbankrupt|\binsolven/,'الافلاس'],[/\bmortgag/,'الرهن'],[/\bpre-?emption/,'الشفعة'],[/\b(?:void|invalid|null) contract/,'بطلان العقد'],[/\b(?:cancel|rescind|terminat)\w* .*contract|\brescission/,'فسخ العقد'],[/\bdeposit\b|\bearnest/,'العربون'],[/\bguarant(?:ee|or)|\bsuret/,'الكفالة'],[/\bloans?\b/,'القرض'],[/\binterest\b/,'الفوائد'],[/\binsuranc/,'عقد التامين','تامين'],[/\bblood money|\bdiya\b/,'الدية'],
 [/\bdriving licen[cs]e|\bdriver'?s? licen[cs]e/,'رخصة القيادة'],[/\bcar accident|\btraffic accident|\baccident\b/,'حادث مرور'],[/\btraffic|\bspeeding|\bred light/,'مخالفات المرور','مرور'],[/\bdrugs?\b|\bnarcotic/,'مخدرات'],[/\bcyber ?crimes?|\bhack/,'الجرائم الالكترونية'],[/\bmoney launder/,'غسل الاموال'],[/\bweapons?\b|\bguns?\b|\bfirearm/,'السلاح'],[/\bcopyright|\bintellectual property/,'حقوق المؤلف'],[/\bdomestic violence/,'العنف الاسري'],[/\bdisab(?:led|ilit)/,'ذوي الاعاقة'],
];
/** Laws the library does not hold. */
const NOT_HELD:Entry[]=[[/\bmaritime|\bshipping law/,'التجارة البحرية'],[/\b(?:child(?:ren)?'?s?) rights/,'حقوق الطفل'],[/\bcustoms (?:law|act)/,'قانون الجمارك'],[/\btenders? (?:law|act)/,'قانون المناقصات'],[/\bconsumer protection/,'قانون المستهلك'],[/\bcompetition law|\bantitrust/,'قانون المنافسة']];
const OFFICE_WORDS:Entry[]=[
 [/\bhearings?\b|\bappointments?\b|\bschedule\b|\bagenda\b|\b(?:court )?sessions?\b/,'جلسات'],[/\btoday\b/,'اليوم'],[/\btomorrow\b/,'غدا'],[/\bthis week\b|\bweek\b/,'الاسبوع'],[/\bday after tomorrow\b/,'بعد غد'],
 [/\bdeadlines?\b|\boverdue\b|\bexpir\w+ appeal/,'مهلة الطعن'],[/\bcollections?\b|\bpayment orders?\b|\bdebts?\b/,'تحصيل'],[/\bmissing\b|\black/,'ينقص'],[/\bmy cases\b|\bcases\b/,'قضايا'],[/\bcase\b/,'القضية رقم'],
 [/\bsummar/,'لخص'],[/\breports?\b/,'تقرير'],[/\btasks?\b/,'مهام'],[/\bclients?\b/,'موكل'],[/\bopen (?:the )?(?:page|cases|register|judg)/,'افتح'],[/\bhow (?:do|can|to) (?:i |we )?(?:add|record|print|send|upload|register|enter)/,'كيف اسجل'],
];
/** Company names people type in English; the register holds them in Arabic. Any other name is searched as typed. */
const NAMES:Record<string,string>={zain:'زين',ooredoo:'اوريدو'};
const FILLER=/\b(?:the|a|an|of|in|on|for|to|is|are|was|be|what|whats|which|who|when|where|how|why|can|could|do|does|did|i|my|me|we|our|you|your|it|its|and|or|if|with|by|from|about|law|laws|kuwait|kuwaiti|show|tell|give|please|pls|rule|rules|legal|say|says|state|states|any|there|have|has|get|no|number)\b|'s\b/g;

export const isEnglish=(s:string)=>{const latin=(s.match(/[a-z]/gi)||[]).length;return latin>=2&&latin>(s.match(/[ء-ي]/g)||[]).length};
/** The laws' names and notes for a question in English. The text of the articles stays as issued, in Arabic. */
export const LAW_NAME_EN:Record<string,string>={const:'Constitution',emirate:'Succession law',flag:'National flag law',cc:'Constitutional Court law','cc-reg':'Constitutional Court regulations',elect:'Election law',na:'National Assembly bylaws',dist:'Electoral districts law',
 medal:'Medals law','medal-reg':'Medals decree',collar:'Mubarak the Great collar law',nat:'Nationality law',pass:'Passports law',res:'Foreigners residence law','martial-iss':'Law issuing the martial law','martial':'Martial law',mob:'General mobilisation law',
 civil:'Civil Code',proc:'Civil and Commercial Procedure Law',evid:'Evidence Law',com:'Commercial Code',comp:'Companies Law',bank:'Bankruptcy Law',penal:'Penal Code',penal70:'Law 31 of 1970 (penal)',crim:'Criminal Procedure Law',juv:'Juveniles Law',labor:'Private Sector Labour Law',domestic:'Domestic Workers Law',oil:'Oil Sector Labour Law',lcirc:'Labour Circuit Law',natlab:'National Labour Support Law',social:'Social Insurance Law',
 family:'Personal Status Law',jaafari:"Ja'fari Personal Status Law",fcourt:'Family Court Law',dv:'Domestic Violence Law',rent:'Real Estate Rent Law',reg:'Real Estate Registration Law',notary:'Notarisation Law',traffic:'Traffic Law',tcourt:'Traffic Court Law',drugs:'Narcotics Law',psych:'Psychotropic Substances Law',cyber:'Cybercrime Law',etrans:'Electronic Transactions Law',emedia:'Electronic Media Law',press:'Press and Publications Law',av:'Audiovisual Media Law',
 citra:'Communications Authority Law',cameras:'Surveillance Cameras Law',copy:'Copyright Law',fraud:'Commercial Fraud Law',cma:'Capital Markets Law',aml:'Anti-Money Laundering Law',nazaha:'Anti-Corruption Authority Law',funds:'Public Funds Protection Law',commis:'Commissions Disclosure Law',minist:'Trial of Ministers Law',traffick:'Trafficking in Persons Law',unity:'National Unity Law',weapons:'Weapons and Ammunition Law',explos:'Explosives Crimes Law',
 judic:'Judiciary Law',admin:'Administrative Circuit Law',small:'Small Claims Law',fees:'Court Fees Law',lawyers:'Legal Profession Law',experts:'Experts Law',investig:'Investigations Department Law',civserv:'Civil Service Law',civsys:'Civil Service Regulations',muni:'Municipality Law',env:'Environment Protection Law',disab:'Disability Rights Law',info:'Access to Information Law'};
export const LAW_STATUS_EN:Record<string,string>={
 res:'Replaced by Decree-Law 114 of 2024 on the residence of foreigners. This text is for reference only.',
 nat:'Amended after this edition, including by Decree-Laws 52 and 79 of 2026. Check the latest text.',
 elect:'Law 120 of 2023 on National Assembly elections was issued after this edition. Check the latest text.',
 cc:'Law 119 of 2023 amended this law, and the collection does not note it. Check the latest text.',
 drugs:'Repealed by Decree-Law 159 of 2025, in force from 15 December 2025. This text is for reference only.',
 psych:'Repealed by Decree-Law 159 of 2025, in force from 15 December 2025. This text is for reference only.',
 dv:'Decree-Law 11 of 2026 on protection from domestic violence was issued after this text. Check the latest text before relying on it.',
 crim:'Amended after this text by Decree-Law 157 of 2025 (penal orders). Check the latest text.',
 penal70:'Article 58 bis (not carrying out judgments) was amended in July 2025, after this text. Check the latest text.',
 proc:'Amended after this text, including article 297 (travel ban) by Decree-Law 68 of 2026, and Arbitration Law 120 of 2026 was issued. Check the latest text.',
 comp:'Amended after this text by Decree-Law 136 of 2026. Check the latest text.',
};
export const suspendedEn=(k:string)=>`${k==='65'?'The second and third paragraphs of this article were':k==='71'?'The second paragraph of this article was':'This article was'} suspended by the Amiri Order of 10 May 2024, for no more than four years.`;
export const ABSENT_EN:Record<string,string>={'قانون التجارة البحرية':'The maritime commerce law','قانون حقوق الطفل':'The child rights law','قانون المناقصات العامة':'The public tenders law','قانون الجمارك':'The customs law','قانون الوكالات التجارية':'The commercial agencies law','قانون حماية المستهلك':'The consumer protection law','قانون حماية المنافسة':'The competition law'};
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
 for(const list of [CODES,TOPIC,NOT_HELD,OFFICE_WORDS])for(const [re,to,key] of list){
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
