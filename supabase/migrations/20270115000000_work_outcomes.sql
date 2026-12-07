begin;
-- The office's administrative work is «مؤجل / منجز / غير منجز», with the reason when it was not done (owner's boss,
-- 7 December 2026: «الاعمال الادارية تصنف مؤجل / منجز - غير منجز مع اضافة سبب عدم الانجاز»).
-- Two statuses join the four: «postponed» (still open, moved to a later day) and «not_done» (over, with its reason in
-- the completion note, which is then required as the result is for «done»). Only these lists change; each function is
-- otherwise kept exactly as it is. Safe to run again.
do $$
declare d text;
 old_list text:='not in (''open'',''in_progress'',''done'',''cancelled'')';
 new_list text:='not in (''open'',''in_progress'',''postponed'',''done'',''not_done'',''cancelled'')';
 old_done text:='if item->>''status''=''done'' and btrim(coalesce(item->>''completionNote'',''''))='''' then raise exception ''دوّن نتيجة المهمة أو قرار الجلسة قبل إتمامها.''; end if;';
 new_done text:=old_done||E'\n    if item->>''status''=''not_done'' and btrim(coalesce(item->>''completionNote'',''''))='''' then raise exception ''اكتب سبب عدم الإنجاز.''; end if;';
begin
 d:=pg_get_functiondef('mawatheeq_private.office_request_impl(text,text,jsonb)'::regprocedure);
 if position(new_list in d)=0 then
  if position(old_list in d)=0 or position(old_done in d)=0 then raise exception 'office_request_impl no longer has the expected work statuses'; end if;
  execute replace(replace(d,old_list,new_list),old_done,new_done);
 end if;

 -- The register's «has a sitting» filter: work that was not done is over, like done and cancelled work.
 d:=pg_get_functiondef('mawatheeq_private.case_list_request(text,jsonb)'::regprocedure);
 if position('not in (''done'',''not_done'',''cancelled'')' in d)=0 then
  if position('coalesce(w.payload->>''status'','''') not in (''done'',''cancelled'')' in d)=0 then raise exception 'case_list_request no longer has the expected work statuses'; end if;
  execute replace(d,'coalesce(w.payload->>''status'','''') not in (''done'',''cancelled'')','coalesce(w.payload->>''status'','''') not in (''done'',''not_done'',''cancelled'')');
 end if;

 -- A roll import finds the sitting already booked: postponed work is still open.
 d:=pg_get_functiondef('mawatheeq_private.import_roll(jsonb,text,boolean,uuid)'::regprocedure);
 if position('in (''open'',''in_progress'',''postponed'')' in d)=0 then
  if position('x.payload->>''status'' in (''open'',''in_progress'')' in d)=0 then raise exception 'import_roll no longer has the expected work statuses'; end if;
  execute replace(d,'x.payload->>''status'' in (''open'',''in_progress'')','x.payload->>''status'' in (''open'',''in_progress'',''postponed'')');
 end if;
end $$;
commit;
