import type {CollectionData} from './departments';
import {genderUnsure,oddName,partyNames} from './document-fields';
/** A file whose debtor's first name does not say «السيد» or «السيدة», with neither chosen. */
export const GENDER_UNSURE='السيد أو السيدة (يحتاج تحديد)';
export const COLLECTION_FIELDS:[string,[string,string][]][]=[
 ['الأطراف والعنوان',[['company','المدعي (الموكل)'],['defendant','المدعى عليه'],['defendantGender','السيد أو السيدة'],['defendantJob','وظيفة / إقامة المدعى عليه'],['civilId','الرقم المدني للمدعى عليه'],['nationality','الجنسية'],['address','العنوان'],['address2','تفاصيل إضافية للعنوان'],['companyCivil','الرقم المدني للمدعي'],['companyRegister','السجل التجاري للمدعي'],['phone','رقم الاشتراك (الخط)']]],
 ['المطالبة وأمر الأداء',[['code','رقم ملف التحصيل'],['customerId','رقم العميل لدى الموكل'],['fileAutoNumber','الرقم الآلي لأمر الأداء (أعلى الطلب)'],['account','رقم العقد / الحساب'],['amount','مبلغ المطالبة (د.ك)'],['orderNumber','رقم أمر الأداء'],['court','محكمة أمر الأداء'],['rejectedDate','تاريخ رفض أمر الأداء'],['demandDate','تاريخ التكليف بالوفاء'],['statementDate','تاريخ كشف الحساب']]],
 ['الدعوى والجلسة',[['lawsuitNumber','رقم الدعوى'],['lawsuitYear','سنة الدعوى'],['hearingCourt','محكمة الجلسة'],['hearingCircuit','الدائرة'],['hearingDate','تاريخ الجلسة'],['hearingDay','يوم الجلسة']]],
 ['الإيصال',[['receiptNumber','رقم الإيصال'],['receiptDate','تاريخ الإيصال'],['receiptFee','رسوم الإيصال (د.ك)'],['orderAuto','الرقم الآلي في الإيصال']]],
];
export const COLLECTION_LABELS=Object.fromEntries(COLLECTION_FIELDS.flatMap(([,fields])=>fields));
// The papers are prepared before the lawsuit is filed («تحت الرفع»): its number, court, circuit and hearing date are
// written in after filing, so they are not required here (the server checks the same lists).
const required={
// Only what the office's own claims carry (owner's example, 11 November 2026): identity numbers, the payment order's
// court and rejection date are left as a dotted blank to fill in by hand when unknown. The subscription line and the
// statement's date are no longer in the claim (owner, 17 November 2026), so the subscription number no longer holds a
// claim back; it is still read and kept on the file.
 claim:['company','defendant','nationality','address','amount','amountWords','account','orderNumber','demandDate'],
 bundle:['company','defendant'],
};
/** Empty fields each document still needs, by field key: which documents ask for it. */
export function missingFieldKeys(data:CollectionData):Map<string,('claim'|'bundle')[]> {
 const out=new Map<string,('claim'|'bundle')[]>();
 for(const kind of ['claim','bundle'] as const)for(const k of required[kind])if(!String(data[k]||'').trim())out.set(k,[...(out.get(k)||[]),kind]);
 return out;
}
export function missingDocumentFields(data:CollectionData,kind:'claim'|'bundle') {
 const missing=required[kind].filter(k=>!String(data[k]||'').trim()).map(k=>COLLECTION_LABELS[k]||'المبلغ كتابة');
 // A misread name is no name to print (owner, 25 November 2026: «المبلغ» printed as the debtor would be wrong): the file
 // waits, and reading its order again may put it right.
 if(oddName(data.defendant)&&!missing.includes(COLLECTION_LABELS.defendant))missing.push(COLLECTION_LABELS.defendant+' (يحتاج تدقيق)');
 // «السيد» or «السيدة» never guessed on a name that does not tell (owner, 25 November 2026: «make sure mrs is accurate»).
 if(genderUnsure(partyNames(data.defendant,data.defendants)[0]||'',data.defendantGender))missing.push(GENDER_UNSURE);
 if(kind==='bundle'&&!data.evidence.some(e=>e.included))missing.push('مستند واحد على الأقل بالحافظة');
 return missing;
}
