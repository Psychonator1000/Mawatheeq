-- «توزيع الرول» (the office's boss, 30 December 2026): whoever hands out the sessions roll names, for every sitting of a
-- day, the lawyer who attends, the adviser who attends (experts, «الشئون», «التحقيقات») and the administrator who follows
-- its decision. The three names live on the hearing in the calendar; «assigneeId» stays who attends, so the day list, the
-- daily report, the reminders and the archive hand-over keep working as they are.
--   * a new right, «توزيع الرول»: the accounts that manage the office's settings have it from the start;
--   * a named person sees the sitting (its code, parties and place), not the case file unless it is theirs already;
--   * the names are changed from the distribution page only: saving a hearing anywhere else keeps them.

begin;
create or replace function mawatheeq_private.work_named(p_item jsonb,p_user uuid) returns boolean
 language sql immutable set search_path to '' as $$
 select coalesce(p_user::text=p_item->>'lawyerId',false) or coalesce(p_user::text=p_item->>'counselId',false) or coalesce(p_user::text=p_item->>'clerkId',false);
$$;
-- The names of a saved hearing as it is saved again: they stay, and whoever attended is replaced by the new attendant.
create or replace function mawatheeq_private.keep_work_names(p_old jsonb,p_item jsonb) returns jsonb
 language sql immutable set search_path to '' as $$
 select (p_item-'lawyerId'-'counselId'-'clerkId')||case when coalesce(p_old->>'kind','')<>'hearing' or p_item->>'kind' is distinct from 'hearing'
    or coalesce(p_old->>'caseId','')<>coalesce(p_item->>'caseId','') then '{}'::jsonb
  else coalesce((select jsonb_object_agg(k,case when k<>'clerkId' and coalesce(p_old->>k,'')<>'' and p_old->>k=p_old->>'assigneeId' then coalesce(p_item->>'assigneeId','') else p_old->>k end)
    from unnest(array['lawyerId','counselId','clerkId']) k where p_old ? k),'{}'::jsonb) end;
$$;

do $$
declare d text; o text; n text;
begin
 -- The right.
 d:=pg_get_functiondef('mawatheeq_private.admin_powers(uuid)'::regprocedure);
 if position('"tickets","records"]''::jsonb' in d)>0 then execute replace(d,'"tickets","records"]''::jsonb','"tickets","records","roll"]''::jsonb');
 elsif position('"roll"' in d)=0 then raise exception 'admin_powers is not as expected'; end if;
 d:=pg_get_functiondef('mawatheeq_private.save_access_powers(uuid,jsonb,integer)'::regprocedure);
 if position($q$jsonb_array_length(v_powers)>7$q$ in d)>0 and position($q$'tickets','records')$q$ in d)>0 then
  execute replace(replace(d,$q$jsonb_array_length(v_powers)>7$q$,$q$jsonb_array_length(v_powers)>8$q$),$q$'tickets','records')$q$,$q$'tickets','records','roll')$q$);
 elsif position($q$'records','roll')$q$ in d)=0 then raise exception 'save_access_powers is not as expected'; end if;

 -- Who sees a hearing: the people named on it too.
 d:=pg_get_functiondef('mawatheeq_private.can_work_payload(uuid,jsonb)'::regprocedure);
 if position('work_named' in d)=0 then
  o:=$q$select coalesce(mawatheeq_private.can_access_work(p_user) and case when$q$; n:=$q$p_item->>'assigneeId'=p_user::text end,false);$q$;
  if position(o in d)=0 or position(n in d)=0 then raise exception 'can_work_payload is not as expected'; end if;
  execute replace(replace(d,o,$q$select coalesce(mawatheeq_private.can_access_work(p_user) and (mawatheeq_private.work_named(p_item,p_user) or case when$q$),n,$q$p_item->>'assigneeId'=p_user::text end),false);$q$);
 end if;
 d:=pg_get_functiondef('mawatheeq_private.work_visible_ids(uuid)'::regprocedure);
 if position('work_named' in d)=0 then
  o:=$q$where a.ok and case when coalesce(w.payload->>'caseId','')<>''$q$; n:=$q$or w.created_by=p_user end;$q$;
  if position(o in d)=0 or position(n in d)=0 then raise exception 'work_visible_ids is not as expected'; end if;
  execute replace(replace(d,o,$q$where a.ok and (mawatheeq_private.work_named(w.payload,p_user) or case when coalesce(w.payload->>'caseId','')<>''$q$),n,$q$or w.created_by=p_user end);$q$);
 end if;

 -- The day of someone named on a sitting: its case is told by code and parties, whether or not the file is theirs.
 d:=pg_get_functiondef('mawatheeq_private.my_schedule(text,jsonb)'::regprocedure);
 if position('work_named' in d)=0 then
  o:=$q$mawatheeq_private.can_case(actor,c.id)$q$; n:=$q$where w.payload->>'assigneeId'=actor::text and$q$;
  if position(o in d)=0 or position(n in d)=0 or position($q$'id',w.id,$q$ in d)=0 then raise exception 'my_schedule is not as expected'; end if;
  execute replace(replace(replace(d,o,$q$(mawatheeq_private.work_named(w.payload,actor) or mawatheeq_private.can_case(actor,c.id))$q$),
   n,$q$where (w.payload->>'assigneeId'=actor::text or mawatheeq_private.work_named(w.payload,actor)) and$q$),
   $q$'id',w.id,$q$,$q$'id',w.id,'follow',coalesce(w.payload->>'clerkId','')=actor::text and actor::text not in (coalesce(w.payload->>'assigneeId',''),coalesce(w.payload->>'lawyerId',''),coalesce(w.payload->>'counselId','')),$q$);
 end if;
 d:=pg_get_functiondef('mawatheeq_private.daily_request(text,text,jsonb)'::regprocedure);
 if position('work_named' in d)=0 then
  o:=$q$left join public.mawatheeq_cases c on c.id=w.payload->>'caseId' and mawatheeq_private.can_case(actor,c.id)$q$; n:=$q$and w.payload->>'assigneeId'=actor::text and w.payload->>'dueDate'=v_date::text$q$;
  if position(o in d)=0 or position(n in d)=0 then raise exception 'daily_request is not as expected'; end if;
  execute replace(replace(d,o,$q$left join public.mawatheeq_cases c on c.id=w.payload->>'caseId' and (mawatheeq_private.work_named(w.payload,actor) or mawatheeq_private.can_case(actor,c.id))$q$),
   n,$q$and (w.payload->>'assigneeId'=actor::text or mawatheeq_private.work_named(w.payload,actor)) and w.payload->>'dueDate'=v_date::text$q$);
 end if;

 -- Saving a hearing: the names come from the saved one, never from the request. Whoever attends may stay as they are even
 -- when the case is not theirs to open (a hearing brought in from the court's roll), so its time or place can be corrected.
 d:=pg_get_functiondef('mawatheeq_private.office_request_core(text,text,jsonb)'::regprocedure);
 if position('keep_work_names' in d)=0 then
  o:=$q$  item:=p_data->'item';
$q$; n:=$q$(coalesce(item->>'caseId','')='' or mawatheeq_private.can_work_payload(u.id,item))$q$;
  if position(o in d)=0 or position(n in d)=0 or position($q$ else raise exception 'العملية المطلوبة غير متاحة.';$q$ in d)=0
   or position($q$select coalesce(jsonb_agg(mawatheeq_private.office_work_json(t)),'[]') into result from
   (select * from mawatheeq_private.work_items where id in$q$ in d)=0 then raise exception 'office_request_core is not as expected'; end if;
  d:=replace(d,o,$q$  item:=mawatheeq_private.keep_work_names(old.payload,p_data->'item');
$q$);
  d:=replace(d,n,$q$(coalesce(item->>'caseId','')='' or mawatheeq_private.can_work_payload(u.id,item-'lawyerId'-'counselId'-'clerkId')
      or (item->>'caseId'=old.payload->>'caseId' and (item->>'assigneeId'=old.payload->>'assigneeId' or mawatheeq_private.work_named(old.payload,u.id))))$q$);
  d:=replace(d,$q$ else raise exception 'العملية المطلوبة غير متاحة.';$q$,$q$  p_data:=jsonb_set(p_data,'{item}',item);
 else raise exception 'العملية المطلوبة غير متاحة.';$q$);
  -- Someone named on a sitting of a case that is not theirs reads which case it is.
  d:=replace(d,$q$select coalesce(jsonb_agg(mawatheeq_private.office_work_json(t)),'[]') into result from
   (select * from mawatheeq_private.work_items where id in$q$,$q$select coalesce(jsonb_agg(mawatheeq_private.office_work_json(t)||case when mawatheeq_private.work_named(t.payload,actor) and not mawatheeq_private.can_case(actor,t.payload->>'caseId')
    then mawatheeq_private.case_told(t.payload) else '{}'::jsonb end),'[]') into result from
   (select * from mawatheeq_private.work_items where id in$q$);
  execute d;
 end if;
 d:=pg_get_functiondef('mawatheeq_private.office_request_impl(text,text,jsonb)'::regprocedure);
 if position($q$'lawyerId'$q$ in d)=0 then
  o:=$q$from jsonb_array_elements(case when jsonb_typeof(item->'checklist')='array' then item->'checklist' else '[]'::jsonb end) ci),'[]'::jsonb));$q$;
  if position(o in d)=0 then raise exception 'office_request_impl is not as expected'; end if;
  execute replace(d,o,$q$from jsonb_array_elements(case when jsonb_typeof(item->'checklist')='array' then item->'checklist' else '[]'::jsonb end) ci),'[]'::jsonb))
     ||coalesce((select jsonb_object_agg(k,item->k) from unnest(array['lawyerId','counselId','clerkId']) k where item ? k),'{}'::jsonb);$q$);
 end if;
 d:=pg_get_functiondef('mawatheeq_private.office_request(text,text,jsonb)'::regprocedure);
 if position('roll_request' in d)=0 then
  o:=$q$ if p_action='my_schedule' then return mawatheeq_private.my_schedule(p_token,p_data); end if;$q$;
  if position(o in d)=0 then raise exception 'office_request is not as expected'; end if;
  execute replace(d,o,o||$q$
 if p_action in ('roll_days','roll_save') then return mawatheeq_private.roll_request(p_token,p_action,p_data); end if;$q$);
 end if;
end $$;

-- For someone named on a sitting of a case that is not theirs to open: which case it is («5317 · الموكل ضد الخصم») and
-- whether the sitting is in the case's log already.
create or replace function mawatheeq_private.case_told(p_item jsonb) returns jsonb
 language sql stable set search_path to '' as $$
 select coalesce((select jsonb_build_object('caseRef',btrim(coalesce(nullif(c.payload->>'code',''),c.payload->>'autoNumber','')||' · '||coalesce(nullif(c.payload->>'clientEntityName',''),c.payload->>'client','')
    ||case when coalesce(c.payload->>'opponent','')<>'' then ' ضد '||(c.payload->>'opponent') else '' end,' ·'),
   'posted',exists(select 1 from mawatheeq_private.case_entries(c.payload) e where e->>'date'=p_item->>'dueDate' and e->>'kind' in ('جلسة','جلسة خبراء')))
  from public.mawatheeq_cases c where c.id=p_item->>'caseId'),'{}'::jsonb);
$$;

-- The distribution page: the people a sitting can be given to with the days' hearings, and a day's names saved together.
create or replace function mawatheeq_private.roll_request(p_token text,p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
 language plpgsql security definer set search_path to '' as $$
declare actor uuid; v_from date; v_to date; v_date text; r jsonb; w mawatheeq_private.work_items; c public.mawatheeq_cases; item jsonb; v_id uuid; v_ref text;
 v_lawyer text; v_counsel text; v_clerk text; v_who text; v_saved integer:=0;
begin
 actor:=mawatheeq_private.authorize(p_token);
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>500000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 perform mawatheeq_private.require_access(coalesce(mawatheeq_private.admin_powers(actor) ? 'roll',false) and mawatheeq_private.can_read_cases(actor));
 if p_action='roll_days' then
  begin v_from:=(p_data->>'from')::date; v_to:=(p_data->>'to')::date;
  exception when others then raise exception 'نطاق التاريخ غير صالح.' using errcode='22023'; end;
  if v_from is null or v_to is null or v_to<v_from or v_to-v_from>100 then raise exception 'نطاق التاريخ غير صالح.' using errcode='22023'; end if;
  return jsonb_build_object(
   'people',(select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'name',coalesce(nullif(u.display_name,''),u.username),'owner',m.role='owner',
      'jobs',case when jsonb_typeof(x.permissions->'jobRoles')='array' and jsonb_array_length(x.permissions->'jobRoles')>0 then x.permissions->'jobRoles'
       when coalesce(x.permissions->>'jobRole','')<>'' then jsonb_build_array(x.permissions->>'jobRole') else '[]'::jsonb end,
      'lawyerNames',case when jsonb_typeof(x.permissions->'lawyerNames')='array' then x.permissions->'lawyerNames' else '[]'::jsonb end) order by coalesce(nullif(u.display_name,''),u.username)),'[]')
     from mawatheeq_private.accounts u join public.mawatheeq_members m on m.user_id=u.id left join mawatheeq_private.member_access x on x.user_id=u.id
     where u.enabled and coalesce(x.permissions->>'accountKind','')<>'client' and not exists(select 1 from mawatheeq_private.connection_keys k where k.account_id=u.id)),
   'hearings',(select coalesce(jsonb_agg((h.payload-'checklist'-'completionNote'-'remindDays')||jsonb_build_object('id',h.id,'revision',h.revision) order by h.payload->>'dueDate',h.created_at),'[]')
     from mawatheeq_private.work_items h where h.payload->>'kind'='hearing' and h.payload->>'dueDate' between v_from::text and v_to::text
      and coalesce(h.payload->>'status','')<>'cancelled' and mawatheeq_private.can_case(actor,h.payload->>'caseId')));
 end if;
 perform mawatheeq_private.require_access((mawatheeq_private.access_for(actor)->>'canEdit')::boolean);
 v_date:=p_data->>'date';
 if coalesce(v_date,'') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'اختر يوم الجلسات.'; end if;
 perform v_date::date;
 if jsonb_typeof(p_data->'rows') is distinct from 'array' or jsonb_array_length(p_data->'rows') not between 1 and 400 then raise exception 'لا جلسات لحفظ توزيعها.'; end if;
 -- One distribution at a time, so two of them never create the same hearing twice nor wait for each other.
 perform pg_advisory_xact_lock(hashtext('mawatheeq-roll-names'));
 for r in select value from jsonb_array_elements(p_data->'rows') order by value->>'workId',value->>'caseId' loop
  select * into c from public.mawatheeq_cases where id=r->>'caseId';
  perform mawatheeq_private.require_access(c.id is not null and mawatheeq_private.can_case(actor,c.id));
  v_ref:=coalesce(nullif(c.payload->>'code',''),c.payload->>'autoNumber','');
  if c.archived then raise exception 'القضية % في الأرشيف. أعد فتح الصفحة.',v_ref using errcode='40001'; end if;
  v_lawyer:=coalesce(r->>'lawyerId',''); v_counsel:=coalesce(r->>'counselId',''); v_clerk:=coalesce(r->>'clerkId','');
  if exists(select 1 from unnest(array[v_lawyer,v_counsel,v_clerk]) p where p<>'' and not exists(select 1 from mawatheeq_private.accounts u join public.mawatheeq_members m on m.user_id=u.id
    left join mawatheeq_private.member_access x on x.user_id=u.id where u.id::text=p and u.enabled and coalesce(x.permissions->>'accountKind','')<>'client')) then
   raise exception 'اختر موظفاً فعالاً للجلسة %.',v_ref; end if;
  v_id:=nullif(r->>'workId','')::uuid; w:=null;
  if v_id is null then
   if exists(select 1 from mawatheeq_private.work_items h where h.payload->>'kind'='hearing' and h.payload->>'caseId'=c.id and h.payload->>'dueDate'=v_date and coalesce(h.payload->>'status','')<>'cancelled') then
    raise exception 'تغيّرت جلسة القضية % منذ فتحت الصفحة. راجعها ثم اعتمد التوزيع.',v_ref using errcode='40001'; end if;
   if not exists(select 1 from mawatheeq_private.case_entries(c.payload) e where e->>'followup'=v_date) then raise exception 'لا جلسة للقضية % في هذا اليوم.',v_ref using errcode='40001'; end if;
   v_id:=gen_random_uuid();
   item:=jsonb_build_object('id',v_id,'caseId',c.id,'title',left(coalesce(nullif(btrim(r->>'title'),''),'جلسة '||v_ref),200),'kind','hearing','dueDate',v_date,
    'dueTime',case when r->>'dueTime' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then r->>'dueTime' else '' end,'assigneeId','','priority','normal','status','open',
    'location',left(coalesce(r->>'location',''),500),'notes','','completionNote','','remindDays',1,'checklist','[]'::jsonb);
  else
   perform pg_advisory_xact_lock(hashtext('office-work-'||v_id::text));
   select * into w from mawatheeq_private.work_items where id=v_id for update;
   if w.id is null or w.revision is distinct from (r->>'revision')::integer or w.payload->>'caseId' is distinct from c.id or w.payload->>'dueDate' is distinct from v_date
    or w.payload->>'kind'<>'hearing' or w.payload->>'status'='cancelled' then
    raise exception 'تغيّرت جلسة القضية % منذ فتحت الصفحة. راجعها ثم اعتمد التوزيع.',v_ref using errcode='40001'; end if;
   item:=w.payload;
  end if;
  -- Who attends: the lawyer at a court, the adviser before experts and in investigations; the other one when that is all there is.
  v_who:=case when r->>'lead'='counsel' then coalesce(nullif(v_counsel,''),v_lawyer) else coalesce(nullif(v_lawyer,''),v_counsel) end;
  -- Nobody chosen: whoever had it before keeps it, unless it was this page that gave it to them.
  if v_who='' and coalesce(item->>'assigneeId','') not in (coalesce(item->>'lawyerId',''),coalesce(item->>'counselId','')) then v_who:=coalesce(item->>'assigneeId',''); end if;
  item:=item||jsonb_build_object('assigneeId',v_who,'lawyerId',v_lawyer,'counselId',v_counsel,'clerkId',v_clerk);
  if w.payload is distinct from item then perform mawatheeq_private.put_work(item,actor,actor); v_saved:=v_saved+1; end if;
 end loop;
 return jsonb_build_object('saved',v_saved);
end $$;

update mawatheeq_private.member_access
   set permissions=jsonb_set(permissions,'{adminPowers}',permissions->'adminPowers'||'["roll"]'::jsonb)
 where permissions->'adminPowers' ? 'settings' and not permissions->'adminPowers' ? 'roll';

revoke all on function mawatheeq_private.work_named(jsonb,uuid),mawatheeq_private.keep_work_names(jsonb,jsonb),mawatheeq_private.case_told(jsonb),mawatheeq_private.roll_request(text,text,jsonb) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
