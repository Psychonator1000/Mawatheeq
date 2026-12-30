import assert from 'node:assert/strict';import {caseState,emptyCase,validDate,addDays,daysBetween,elapsedDaysLabel,remainingDaysLabel,DEFAULT_RULES,wafiCode,caseFolderCode} from '../lib/domain.ts';
const r=DEFAULT_RULES;const base={...emptyCase(),client:'موكل',outcome:'لصالحنا',date:'2026-01-01',type:'حكم أول درجة'};
assert.equal(caseState(base,r,'2026-02-05').eligible,false);assert.equal(caseState(base,r,'2026-02-05').status,'بانتظار تأكيد الطعن');assert.equal(caseState({...base,appealConfirmation:'لا يوجد'},r,'2026-01-02').eligible,true);assert.equal(caseState({...base,appealConfirmation:'لا يوجد'},r,'2026-02-01').status,'جاهز للتنفيذ');assert.equal(caseState({...base,appealConfirmation:'تم'},r,'2026-02-01').eligible,false);assert.equal(caseState(base,r,'2026-01-31').remaining,0);assert.equal(caseState(base,r,'2026-01-26').alert,'خلال خمسة أيام');assert.equal(caseState(base,r,'2026-01-25').alert,'ضمن المهلة');assert.equal(caseState({...base,type:'حكم استئناف'}).due,'2026-03-02');assert.equal(caseState({...base,type:'إشكال'}).due,'2026-01-16');assert.equal(caseState({...base,role:'متهمة',outcome:'غير صالحنا',appealConfirmation:'لا يوجد'}).status,'جنح');assert.equal(caseState({...base,role:'متهم',outcome:'لصالحنا',appealConfirmation:'لا يوجد'}).eligible,true);assert.equal(caseState({...base,outcome:'غير صالحنا',appealConfirmation:'لا يوجد'},r,'2026-02-05').status,'بانتظار تأكيد الإجراءات');assert.equal(caseState({...base,outcome:'غير صالحنا',appealConfirmation:'لا يوجد',noActionConfirmation:'نعم'},r,'2026-02-05').status,'منتهي');assert.equal(validDate('2026-02-30'),false);assert.equal(addDays('2026-99-99',30),'');console.log('Passed: 30/60/15-day boundaries, execution eligibility, unknown confirmation, criminal exclusion, closure and invalid dates.');
const first=caseState({...base,date:'2026-09-01'},r,'2026-09-28');
assert.equal(first.elapsed,27);assert.equal(first.remaining,3);assert.equal(first.executionRemaining,3);
const appeal=caseState({...base,date:'2026-08-03',type:'حكم استئناف'},r,'2026-09-28');
assert.equal(appeal.elapsed,56);assert.equal(appeal.remaining,4);assert.equal(appeal.executionRemaining,-26);
assert.equal(caseState(base,r,'2026-01-31').remaining,0);
assert.equal(caseState(base,r,'2026-02-01').remaining,-1);
assert.equal(caseState(base,r,'2025-12-31').elapsed,-1);
assert.equal(daysBetween('2024-02-28','2024-03-01'),2);
assert.equal(daysBetween('2026-03-07','2026-03-09'),2);
assert.equal(daysBetween('2026-02-30','2026-03-01'),null);
assert.equal(caseState({...base,date:''},r,'2026-09-28').elapsed,null);
assert.equal(caseState({...base,type:'يحتاج مراجعة'},r,'2026-09-28').remaining,null);
assert.equal(caseState(base,r,'').remaining,null);
assert.equal(caseState(base,r,'').executionRemaining,null);
assert.equal(remainingDaysLabel(0),'اليوم');
assert.equal(remainingDaysLabel(-2),'انتهت منذ 2 يوم');
assert.equal(remainingDaysLabel(null),'غير محدد');
assert.equal(remainingDaysLabel(null,true),'نهائي');
assert.equal(elapsedDaysLabel(-1),'الحكم بعد 1 يوم');
assert.equal(elapsedDaysLabel(null),'غير محدد');
// Court levels: moving on keeps the closed level intact and opens the next one with its own number.
{const {currentLevel,nextLevel,moveToNextLevel,undoLastMove,canUndoMove,stagesOf,allCaseNumbers,awaitingJudgment}=await import('../lib/case-stages.ts');
 const c={...base,id:'stage-case',caseNumber:'2026/100',autoNumber:'111',court:'الكلية',ruling:'إلزام',appealConfirmation:'تم',procedures:[{id:'p1',date:'2026-01-02',text:'جلسة'}]};
 assert.equal(currentLevel(c),'ابتدائي');assert.equal(nextLevel(c),'استئناف');
 assert.equal(currentLevel({...c,type:'حكم ابتدائي'}),'ابتدائي');assert.equal(currentLevel({...c,type:'حكم تمييز'}),'تمييز');assert.equal(nextLevel({...c,type:'حكم تمييز'}),null);
 const moved=moveToNextLevel(c,{caseNumber:' 2026/55 استئناف ',autoNumber:'222',court:'الاستئناف',appealedBy:'الخصم',movedOn:'2026-01-20',note:''},'s1');
 assert.equal(moved.stage,'استئناف');assert.equal(moved.type,'حكم استئناف');assert.equal(moved.caseNumber,'2026/55 استئناف');assert.equal(moved.date,'');assert.equal(moved.outcome,'غير محدد');
 assert.deepEqual(moved.procedures,[]);assert.equal(moved.appealConfirmation,'');assert.equal(moved.client,c.client);assert.equal(moved.opponent,c.opponent);
 const [closed]=stagesOf(moved);assert.equal(closed.level,'ابتدائي');assert.equal(closed.caseNumber,'2026/100');assert.equal(closed.date,'2026-01-01');assert.equal(closed.outcome,'لصالحنا');assert.equal(closed.ruling,'إلزام');assert.equal(closed.procedures.length,1);assert.equal(closed.appealedBy,'الخصم');
 assert.deepEqual(allCaseNumbers(moved),['2026/100','2026/55 استئناف']);
 assert.equal(awaitingJudgment(moved),true);assert.equal(caseState(moved,r,'2026-02-05').status,'متداول','Waiting for the appeal judgment is in progress, not missing data');
 assert.equal(caseState(c,r,'2026-02-05').status,caseState({...c},r,'2026-02-05').status);
 assert.equal(canUndoMove(moved),true);const undone=undoLastMove(moved);assert.equal(undone.caseNumber,'2026/100');assert.equal(undone.date,'2026-01-01');assert.equal(stagesOf(undone).length,0);assert.equal(undone.procedures.length,1);
 assert.equal(canUndoMove({...moved,procedures:[{id:'p2',date:'2026-02-01',text:'جلسة'}]}),false,'No undo once the new level has work');
 // A judgment of the next degree already in the log goes with the case to that degree, and comes back when the move is undone.
 {const {enterLogged,loggedAbove}=await import('../lib/case-stages.ts'),{loggedJudgment}=await import('../lib/domain.ts'),J={id:'j',date:'2026-04-20',kind:'حكم / إجراء',text:'حكم استئناف: رفض وتأييد'},with_={...c,appealRecorded:'تم الاستئناف',procedures:[...c.procedures,J]};
  const at='2026-05-01',log=loggedJudgment(with_,at);assert.deepEqual(log,{date:'2026-04-20',type:'حكم استئناف',text:'رفض وتأييد',id:'j'});assert.equal(loggedAbove(with_,log),true);
  const up=moveToNextLevel(with_,{caseNumber:'',autoNumber:'',court:'',appealedBy:'الخصم',movedOn:'2026-04-25',note:''},'s9');assert.deepEqual([up.procedures.map(p=>p.id),stagesOf(up)[0].procedures.length],[['j'],c.procedures.length]);
  assert.deepEqual([caseState(up,r,at).remaining,caseState(up,r,at).awaiting],[49,false],'Its deadline is still counted after the move');
  assert.equal(canUndoMove(up),true);assert.deepEqual(undoLastMove(up).procedures,with_.procedures);assert.equal(loggedAbove(up,loggedJudgment(up,at)),false);
  const set=enterLogged(up,up,loggedJudgment(up,at));assert.deepEqual([set.date,set.type,set.ruling,loggedJudgment(set,at)],['2026-04-20','حكم استئناف','رفض وتأييد',null]);
  const over=enterLogged(with_,{...with_,ruling:'قديم',outcome:'لصالحنا'},{...log,text:'للحكم'});assert.deepEqual([over.ruling,over.outcome,over.appealRecorded],['','غير محدد',''],'A newer judgment takes nothing of the old one');}
 // A sitting is changed, removed, or set in another degree, wherever it stands; the rest of the case is as it was.
 {const {placeOf,changeEntry}=await import('../lib/case-stages.ts'),P={id:'p1',date:'2026-01-02',text:'جلسة'},up={...moved,procedures:[{id:'n1',date:'2026-02-01',text:'أول جلسة'}]},at=x=>[x.procedures.map(p=>p.id+':'+p.text),x.stages[0].procedures.map(p=>p.id+':'+p.text)];
  assert.deepEqual([placeOf(up,'p1'),placeOf(up,'n1')],['s1','']);assert.deepEqual(at(changeEntry(up,'p1',{...P,text:'للحكم'})),[['n1:أول جلسة'],['p1:للحكم']]);
  assert.deepEqual(at(changeEntry(up,'p1',P,'')),[['n1:أول جلسة','p1:جلسة'],[]]);assert.deepEqual(at(changeEntry(up,'n1',up.procedures[0],'s1')),[[],['p1:جلسة','n1:أول جلسة']]);assert.deepEqual(at(changeEntry(up,'p1',null)),[['n1:أول جلسة'],[]]);
  const {procedures,...rest}=changeEntry(up,'p1',null).stages[0],{procedures:_,...was}=up.stages[0];assert.deepEqual(rest,was);assert.equal(changeEntry(c,'p1',null).stages,c.stages,'A case of one degree gets no list of degrees');}
 const third=moveToNextLevel({...moved,date:'2026-05-01',outcome:'لصالحنا'},{caseNumber:'2026/9 تمييز',autoNumber:'333',court:'التمييز',appealedBy:'نحن',movedOn:'2026-05-10',note:'طعن'},'s2');
 assert.equal(currentLevel(third),'تمييز');assert.equal(stagesOf(third).length,2);assert.throws(()=>moveToNextLevel(third,{caseNumber:'',autoNumber:'',court:'',appealedBy:'',movedOn:'',note:''}));
 // Sent back to first instance (إعادة إلى أول درجة): three reasons, each with its reasoning; cassation-only reason not offered on appeal.
 const {REMAND_REASONS,remandReasonsFor,remandToFirstLevel,remandedFrom}=await import('../lib/case-stages.ts');
 assert.equal(REMAND_REASONS.length,3);assert.ok(REMAND_REASONS.every(x=>x.label&&x.why.length>40));
 assert.deepEqual(remandReasonsFor(c),[],'Nothing to send back from first instance');
 assert.deepEqual(remandReasonsFor(moved).map(x=>x.id),['jurisdiction','objection']);assert.equal(remandReasonsFor(third).length,3);
 const rd={reason:'jurisdiction',date:'2026-04-01',ruling:'',caseNumber:'',autoNumber:'',court:'',note:'تفاصيل'};
 assert.throws(()=>remandToFirstLevel(c,rd));assert.throws(()=>remandToFirstLevel(moved,{...rd,reason:'cassation'}));assert.throws(()=>remandToFirstLevel(moved,{...rd,reason:''}));
 const back=remandToFirstLevel({...moved,procedures:[{id:'p3',date:'2026-03-01',text:'جلسة'}]},rd,'s3');
 assert.equal(currentLevel(back),'ابتدائي');assert.equal(back.type,'حكم أول درجة');assert.equal(back.date,'');assert.equal(back.outcome,'غير محدد');assert.deepEqual(back.procedures,[]);
 assert.equal(back.caseNumber,'2026/100','First instance keeps its earlier number when none is given');assert.equal(back.court,'الكلية');
 const shut=stagesOf(back)[1];assert.equal(shut.level,'استئناف');assert.equal(shut.remand,'jurisdiction');assert.equal(shut.date,'2026-04-01');assert.equal(shut.procedures.length,1);assert.match(shut.note,/عدم الاختصاص.*تفاصيل/);assert.match(shut.ruling,/إعادة الدعوى/);
 assert.equal(remandedFrom(back)?.id,'s3');assert.equal(remandedFrom(moved),undefined);assert.equal(nextLevel(back),'استئناف','The new first-instance judgment can be appealed again');
 assert.equal(canUndoMove(back),true);const reopened=undoLastMove(back);assert.equal(currentLevel(reopened),'استئناف');assert.equal(reopened.procedures.length,1);assert.equal(stagesOf(reopened).length,1);
 const fromCass=remandToFirstLevel(third,{...rd,reason:'cassation',caseNumber:'2026/700',court:'الكلية - دائرة 3'},'s4');assert.equal(fromCass.caseNumber,'2026/700');assert.equal(stagesOf(fromCass).length,3);
}
// An advisor named on a case is titled «المستشار» from his account's job, whatever the case says.
{const {personTitle}=await import('../lib/lawyer-match.ts');
  const people=[{displayName:'آية زينهم',permissions:{jobRole:'counsel',jobRoles:['counsel']}},{displayName:'أحمد علي',permissions:{jobRoles:['lawyer','counsel']}}];
  assert.equal(personTitle('ايه زينهم',people),'المستشارة');assert.equal(personTitle('أحمد علي',people),'المحامي');
  assert.equal(personTitle('اسم خارجي',people),'المحامي');assert.equal(personTitle('اسم خارجي',people,true),'المستشار');
  assert.equal(personTitle('مريم خالد',[]),'المحامية');}
{const {matchLawyer,visibleCases,lawyerLabels}=await import('../lib/lawyer-match.ts');
 const recs=[{id:'1',lawyer:'ا/ ايه'},{id:'2',lawyer:'ا/ ايه'},{id:'3',lawyer:'ا/ جمال الخطيب'},{id:'4',lawyer:'المحامى يوسف الشطى'},{id:'5',lawyer:''},{id:'6',lawyer:'ا/ محمد'},{id:'7',lawyer:'ا/ محمد يحيى'}];
 const labels=lawyerLabels(recs).map(([l])=>l);assert.deepEqual(lawyerLabels(recs)[0],['ا/ ايه',2]);
 assert.equal(matchLawyer('ا/ ايه زينهم',labels),'ا/ ايه','An account name with an extra surname finds the shorter case name');
 assert.equal(matchLawyer('المحامي يوسف الشطي',labels),'المحامى يوسف الشطى','Spelling variants match');
 assert.equal(matchLawyer('ا/ جمال',labels),'ا/ جمال الخطيب','A shortened account name finds the full case name when unique');
 assert.equal(matchLawyer('ا/ محمد',labels),'ا/ محمد','Exact beats near');assert.equal(matchLawyer('ا/ محمد علي',labels),'ا/ محمد');
 assert.equal(matchLawyer('ا/ نور',labels),undefined,'No guessing when nothing matches');assert.equal(matchLawyer('',labels),undefined);
 assert.equal(matchLawyer('ا/',['ا/ ايه','ا/ جمال الخطيب']),undefined,'Several candidates: no guess');
 assert.equal(visibleCases({caseScope:'selected',caseIds:[],lawyerNames:['ا/ ايه']},recs),2);
 assert.equal(visibleCases({caseScope:'selected',caseIds:['3'],lawyerNames:['ا/ ايه']},recs),3);
 assert.equal(visibleCases({caseScope:'selected',caseIds:[]},recs),0);assert.equal(visibleCases({caseScope:'all',caseIds:[]},recs),7);}
{const {sessionProcedure,decisionOf,nextVenue,nextSessionTitle,isSession,DECISIONS}=await import('../lib/sessions.ts');
 const base={date:'2026-10-12',venue:'المحكمة',court:' الدائرة 3 ',decision:'تأجيل للإعلان',details:'',nextDate:'2026-11-02',nextTime:'09:00',recordedBy:'owner'};
 const p=sessionProcedure(base,'s1');assert.deepEqual([p.kind,p.court,p.text,p.followup,p.nextTime,p.decision],['جلسة','الدائرة 3','تأجيل للإعلان','2026-11-02','09:00','تأجيل للإعلان']);assert.equal(isSession(p),true);
 assert.equal(sessionProcedure({...base,details:'لعدم الإعلان'}).text,'تأجيل للإعلان — لعدم الإعلان');
 const j=sessionProcedure({...base,decision:'صدور الحكم'});assert.equal(j.followup,'','A judgment has no next session');assert.equal(decisionOf('المحكمة','صدور الحكم').judgment,true);
 assert.equal(nextSessionTitle({...base,decision:'حجز للحكم'},'ابتدائي',{code:'X1',autoNumber:''}),'النطق بالحكم · ابتدائي · X1');
 assert.equal(nextVenue({...base,decision:'إحالة إلى إدارة الخبراء'}),'إدارة الخبراء','A referral moves the next session to the experts');
 assert.equal(nextVenue({...base,venue:'إدارة الخبراء',decision:'حجزت للتقرير'}),'المحكمة');
  assert.equal(nextVenue({...base,venue:'إدارة الخبراء',decision:'إيداع التقرير'}),'المحكمة');
 assert.equal(sessionProcedure({...base,venue:'إدارة الخبراء',decision:'معاينة'}).kind,'جلسة خبراء');
 assert.equal(isSession({id:'x',date:'',text:'إجراء'}),false);assert.ok(DECISIONS.every(d=>d.label));}
// Wafi codes: the letter always joined to the number; a case's folder is its Al Jasim code, its Wafi code only when it has no other.
assert.equal(wafiCode({code2:'658',code2Letter:'و'}),'و658');assert.equal(wafiCode({code2:'و658'}),'و658');assert.equal(wafiCode({code2:'658'}),'و658');assert.equal(wafiCode({}),'');
assert.equal(caseFolderCode({code:'913',code2:'658'}),'913');assert.equal(caseFolderCode({code:'',code2:'658'}),'و658');assert.equal(caseFolderCode({code:'845',insurance:true,code2:'1'}),'ت-845');
console.log('Passed: session decisions (next session, judgment, experts), lawyer name matching (variants, extended/shortened names, no guessing), court levels (move, closed snapshot, waiting status, undo rules), elapsed/remaining counters, selected report dates, execution timing, today, overdue, future, missing and invalid dates, leap years and DST boundaries.');
