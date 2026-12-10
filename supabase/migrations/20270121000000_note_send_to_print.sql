begin;
-- A session note goes to the secretaries to print like the other papers, without their approval and review (owner,
-- 10 December 2026: «now that the note is ready, it gets sent as "ready to print" to the secretaire. just like the hafza
-- and mothakera but without their additional steps»): a new note is a draft; «إرسال للطباعة» makes it ready at once and
-- it shows in the secretaries' list; printing it marks it printed. Writing on it afterwards (the sitting's result)
-- keeps where it stands. Safe to run again.
do $$
declare d text; f text;
 swaps text[][] := array[
  array[$a$case when v_kind='note' then 'ready' else 'draft' end,$a$, $a$'draft',$a$],
  array[$a$perform mawatheeq_private.require_access(p.kind<>'note' and p.status='draft' and (manager or (mawatheeq_private.can_case(actor,p.case_id) and coalesce((a->>'canEdit')::boolean,false))));$a$,
        $a$perform mawatheeq_private.require_access(p.status='draft' and (manager or (mawatheeq_private.can_case(actor,p.case_id) and (p.kind='note' or coalesce((a->>'canEdit')::boolean,false)))));$a$],
  array[$a$if coalesce(p.approver,s.approver) is null or coalesce(p.reviewer,s.reviewer) is null then$a$,
        $a$if p.kind<>'note' and (coalesce(p.approver,s.approver) is null or coalesce(p.reviewer,s.reviewer) is null) then$a$],
  array[$a$set status='approval',approver=coalesce(approver,s.approver)$a$, $a$set status=case when p.kind='note' then 'ready' else 'approval' end,approver=coalesce(approver,s.approver)$a$],
  array[$a$set status=case when kind='note' then 'ready' else 'printed' end,printed_by=actor$a$, $a$set status='printed',printed_by=actor$a$],
  array[$a$where x.status='ready' and x.kind<>'note'),$a$, $a$where x.status='ready'),$a$],
  -- The writer (or whoever may change the draft) chooses its approver and reviewer while it is a draft (owner, 10 December
  -- 2026: the writer «wanted to make it so that etemad is for him but he was surprised it switched to mohammed yehea»).
  array[$a$when 'assign' then
  perform mawatheeq_private.require_access(manager);$a$,
        $a$when 'assign' then
  perform mawatheeq_private.require_access(manager or (p.status='draft' and p.kind<>'note' and mawatheeq_private.can_case(actor,p.case_id) and (actor=p.created_by or coalesce((a->>'canEdit')::boolean,false))));$a$]];
 i int;
begin
 d:=pg_get_functiondef('mawatheeq_private.paper_request(text,text,jsonb)'::regprocedure);
 f:=d;
 for i in 1..array_length(swaps,1) loop
  if position(swaps[i][1] in f)>0 then f:=replace(f,swaps[i][1],swaps[i][2]);
  elsif position(swaps[i][2] in f)=0 then raise exception 'paper_request is not as expected (change %)', i;
  end if;
 end loop;
 if f<>d then execute f; end if;
end $$;
notify pgrst,'reload schema';
commit;
