import assert from 'node:assert/strict';
import { reviewStatus, workBucket, analysisValue, monthGrid, shiftMonth } from '../lib/office.ts';
import { changeRows, fieldLabels } from '../lib/change-log.ts';
import { partyMatches, caseFiltersHash, caseLinkFilters } from '../lib/case-browse.ts';

const c={id:'fixture',revision:3,opponent:'أحمد علي',client:'شركة اختبار',clientEntityId:'entity',archived:false};
assert.equal(reviewStatus(c,[],'judgment'),'unreviewed');
const r={id:1,caseId:c.id,scope:'judgment',caseRevision:3,decision:'verified',current:true};
assert.equal(reviewStatus(c,[r],'judgment'),'verified');
assert.equal(reviewStatus({...c,revision:4},[r],'judgment'),'outdated');
assert.equal(reviewStatus(c,[{...r,current:false}],'judgment'),'outdated');
assert.equal(reviewStatus(c,[r],'announcement'),'unreviewed');
assert.equal(reviewStatus(c,[r,{...r,id:2,decision:'needs_review'}],'judgment'),'needs_review');
assert.equal(workBucket({dueDate:'2026-10-03',status:'open'},'2026-10-04'),'overdue');
assert.equal(workBucket({dueDate:'2026-10-04',status:'in_progress'},'2026-10-04'),'today');
assert.equal(workBucket({dueDate:'2026-10-05',status:'open'},'2026-10-04'),'upcoming');
assert.equal(workBucket({dueDate:'2026-10-01',status:'done'},'2026-10-04'),'closed');
assert.equal(workBucket({dueDate:'2026-10-01',status:'cancelled'},'2026-10-04'),'closed');
assert.equal(workBucket({dueDate:'',status:'open'},'2026-10-04'),'undated');
// The change log: only what changed, wherever it stands in the case.
{const text=(b,a)=>changeRows(b,a).map(r=>[r.label,r.before,r.after]);
 assert.deepEqual(text({opponent:'old',revision:1},{opponent:'new',revision:2}),[['الخصم','old','new']]);
 const sitting={id:'p1',date:'2025-11-19',kind:'جلسة',decision:'للاطلاع',followup:'2025-12-24'},other={id:'p2',date:'2025-12-24',kind:'جلسة',decision:'للحكم'},stage={id:'s1',level:'ابتدائي',date:'2026-07-15',procedures:[sitting,other]};
 assert.deepEqual(text({stages:[stage],absent:undefined},{stages:[{...stage,closedAt:null,closedBy:''}],absent:false,clientSector:'other'}),[],'Empty fields that stayed empty are not a change');
 assert.deepEqual(text({stages:[stage]},{stages:[{...stage,procedures:[{...sitting,followup:'2025-12-31'},other]}]}),[['ابتدائي · جلسة 19/11/2025 · الموعد التالي','24/12/2025','31/12/2025']]);
 assert.deepEqual(text({procedures:[sitting]},{procedures:[other,sitting]}),[['جلسة 24/12/2025 (إضافة)','—','التاريخ: 24/12/2025 · النوع: جلسة · القرار: للحكم']]);
 assert.deepEqual(text({procedures:[sitting,other]},{procedures:[sitting]}).map(r=>r[0]),['جلسة 24/12/2025 (حذف)']);
 assert.deepEqual(text({procedures:[sitting,other]},{procedures:[other,sitting]}),[['الإجراءات','—','تغيّر الترتيب']]);
 assert.deepEqual(text({absent:true},{absent:false}),[['غيابي','نعم','لا']]);assert.deepEqual(text({absent:true},{}),[['غيابي','نعم','—']]);assert.equal(changeRows({fee:0},{fee:null}).length,1,'Zero is a value');
 assert.deepEqual(text({clientEntityId:'a',clientEntityName:'سالم'},{clientEntityId:'b',clientEntityName:'منى'}),[['ملف الموكل','سالم','منى']]);
 // Two items under one id are not guessed at: the list is shown whole.
 assert.equal(changeRows({procedures:[sitting,sitting]},{procedures:[sitting,other]}).length,1);
 for(const k of 'level,movedOn,closedAt,closedBy,appealedBy,note,text,decision,followup,nextTime,venue,recordedBy,code2,code2Letter,stage,stages,clientCivilId,opponentCivilId,contractNumber,contractDate,contractFee,otherAutoNumbers,importSources'.split(','))assert.ok(fieldLabels[k],'An Arabic name for '+k);}
const entities=[{id:'entity',name:'شركة اختبار',aliases:['الاسم القديم'],contacts:[{name:'سالم مثال'}]}];
assert.equal(partyMatches([c],entities,'').length,0);
assert.equal(partyMatches([c],entities,'احمد علي')[0].matches[0].role,'خصم');
assert.equal(partyMatches([c],entities,'الاسم القديم')[0].matches[0].role,'صيغة أخرى للموكل');
assert.equal(partyMatches([{...c,archived:true}],entities,'سالم مثال')[0].record.archived,true);
assert.equal(partyMatches([c],entities,'اسم غير موجود').length,0);
for(const field of ['type','outcome','status','appeal','appealRecorded']){
 const st={outcome:'لصالحنا',status:'جاهز للتنفيذ',appeal:'لا يوجد'};
 const value=analysisValue(c,st,field);
 const filters=caseLinkFilters(caseFiltersHash({analysisField:field,analysisValue:value}));
 assert.equal(filters.analysisField,field);assert.equal(filters.analysisValue,value);
 assert.equal(analysisValue(c,st,filters.analysisField),filters.analysisValue);
}
assert.equal(caseLinkFilters('#cases?analysisField=password&analysisValue=x').analysisField,undefined);
const october=monthGrid('2026-10');
assert.equal(october.length,35);assert.equal(october[0],'2026-09-27');assert.equal(october[4],'2026-10-01');assert.equal(october.at(-1),'2026-10-31');
assert.equal(monthGrid('2026-02').length,28,'February 2026 starts on Sunday and fills four weeks');
assert.equal(monthGrid('2028-02').filter(d=>d.startsWith('2028-02')).length,29,'Leap-year February');
for(const zone of ['Asia/Kuwait','America/Los_Angeles','Pacific/Kiritimati']){process.env.TZ=zone;assert.equal(monthGrid('2026-03')[0],'2026-03-01','Calendar cells do not shift with the browser timezone')}
assert.equal(shiftMonth('2026-12',1),'2027-01');assert.equal(shiftMonth('2026-01',-1),'2025-12');
console.log('Passed office logic: distinct evidence approvals, stale revisions, date-only workload, field changes, archived-party matches, analytic links and month calendar grids.');
