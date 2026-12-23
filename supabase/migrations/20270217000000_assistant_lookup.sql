begin;
-- «المساعد» (owner, 23 December 2026: «make it ready for literally any kind of question I could ever ask»): one lookup over
-- the office's records in place of a prepared answer for each kind of question. The assistant's computer only fills in what
-- to look for; the search, the counting and the totals are done here, through the person's own access. Read only.
alter table mawatheeq_private.assistant_requests drop constraint if exists assistant_requests_kind_check;
alter table mawatheeq_private.assistant_requests add constraint assistant_requests_kind_check check (kind in ('ask','read','plan'));

/* The records a person may see on a subject, each as the few plain fields a question can be about. */
drop function if exists mawatheeq_private.assistant_rows(uuid,text);
create or replace function mawatheeq_private.assistant_rows(actor uuid,p_about text,p_where jsonb default '[]') returns setof jsonb
language plpgsql stable set search_path='' as $$
declare a jsonb:=mawatheeq_private.access_for(actor); v_all boolean:=a->>'caseScope'='all'; v_names text[]; v_drop text[]:='{}'; v_hide text[]; today text:=mawatheeq_private.kuwait_today()::text; v_cases boolean:=mawatheeq_private.can_read_cases(actor); v_head jsonb; v_from text; v_to text;
begin
 if coalesce(a->>'accountKind','')='client' then return; end if;
 if not v_all and jsonb_typeof(a->'lawyerNames')='array' then select array_agg(mawatheeq_private.normalized(x)) into v_names from jsonb_array_elements_text(a->'lawyerNames') x; end if;
 -- What is hidden from this person's screen is not told to them here either.
 if jsonb_typeof(a->'view')='object' and a->'view'<>'{}'::jsonb then
  v_hide:=mawatheeq_private.case_keys_in_mode(a->'view',array['hide']);
  v_drop:=v_hide||case when 'date'=any(v_hide) then array['judgmentDate','appealDue','daysLeft','deadline'] else '{}' end||case when 'executionFile'=any(v_hide) then array['execution'] else '{}' end;
 end if;
 if p_about='cases' and v_cases then
  return query
  with born as (select record_id,min(created_at) at from public.mawatheeq_audit where action in ('create_case','import_case','register_import_case','roll_import_case') or action like 'workbook\_add:%' group by 1)
  select jsonb_strip_nulls(jsonb_build_object('caseId',c.id,'code',nullif(p->>'code',''),'autoNumber',nullif(p->>'autoNumber',''),'caseNumber',nullif(p->>'caseNumber',''),
    'client',coalesce(nullif(p->>'clientEntityName',''),nullif(p->>'client','')),'opponent',nullif(p->>'opponent',''),'role',nullif(p->>'role',''),'court',nullif(p->>'court',''),
    'stage',nullif(p->>'stage',''),'type',nullif(p->>'type',''),'subject',nullif(left(p->>'subject',300),''),'lawyer',nullif(p->>'lawyer',''),'ruling',nullif(left(p->>'ruling',300),''),
    'outcome',nullif(l.state->>'outcome',''),'judgmentDate',nullif(p->>'date',''),'appeal',nullif(l.state->>'appeal',''),'appealDue',nullif(l.state->>'due',''),'daysLeft',case when jsonb_typeof(l.state->'remaining')='number' then l.state->'remaining' end,
    'deadline',nullif(l.state->>'alert',''),'status',nullif(l.state->>'status',''),'execution',l.execution_file,'insurance',l.insurance,'telecom',l.telecom,'experts',mawatheeq_private.expert_case(p),
    'nextSession',(select min(f) from unnest(l.followups) f where f>=today),'lastSession',(select max(f) from unnest(l.followups) f where f<today),'added',to_char(b.at at time zone 'Asia/Kuwait','YYYY-MM-DD')))-v_drop
   from mawatheeq_private.case_list l join public.mawatheeq_cases c on c.id=l.id left join born b on b.record_id=c.id cross join lateral (select coalesce(c.light,c.payload) p) q
   where l.workflow='' and not l.archived and (v_all or (a->'caseIds') ? c.id or (v_names is not null and (c.lawyer_norm<>'' and c.lawyer_norm=any(v_names) or c.lawyer2_norm<>'' and c.lawyer2_norm=any(v_names))));
 elsif p_about='sessions' and v_cases then
  -- What the question says of the case is looked at first, and the days it names: the rest is never opened.
  select coalesce(jsonb_agg(x),'[]') into v_head from jsonb_array_elements(p_where) x where x->>0 in ('code','autoNumber','client','opponent','lawyer','stage','subject');
  select max(x->>2) filter (where x->>1 in ('from','is')),min(x->>2) filter (where x->>1 in ('to','is')) into v_from,v_to from jsonb_array_elements(p_where) x where x->>0='date' and x->>2 ~ '^\d{4}(-\d{2}){0,2}$';
  return query
  with heads as materialized (select c.id,jsonb_strip_nulls(jsonb_build_object('caseId',c.id,'code',nullif(p->>'code',''),'autoNumber',nullif(p->>'autoNumber',''),'client',coalesce(nullif(p->>'clientEntityName',''),nullif(p->>'client','')),
     'opponent',nullif(p->>'opponent',''),'lawyer',nullif(p->>'lawyer',''),'stage',nullif(p->>'stage',''),'subject',nullif(left(p->>'subject',120),''),'court',nullif(p->>'court','')))-v_drop h
    from public.mawatheeq_cases c join mawatheeq_private.case_list l on l.id=c.id cross join lateral (select coalesce(c.light,c.payload) p) q
    where l.workflow='' and not l.archived and (v_all or (a->'caseIds') ? c.id or (v_names is not null and (c.lawyer_norm<>'' and c.lawyer_norm=any(v_names) or c.lawyer2_norm<>'' and c.lawyer2_norm=any(v_names))))),
  seen as materialized (select * from heads where mawatheeq_private.assistant_meets(h,v_head)),
  e as materialized (select s.id,x->>'date' d,x->>'followup' f,x->>'kind' k,x->>'decision' dec,x->>'court' ct,x->>'venue' v,x->>'nextTime' nt from seen s join public.mawatheeq_cases c on c.id=s.id,
    jsonb_array_elements(case when jsonb_typeof(c.payload->'procedures')='array' then c.payload->'procedures' else '[]' end) x where x->>'kind' like 'جلسة%'),
  w as materialized (select distinct on (s.id,i.payload->>'dueDate') s.id,i.payload->>'dueDate' d,nullif(i.payload->>'dueTime','') tm,nullif(i.payload->>'location','') v,(select coalesce(nullif(u.display_name,''),u.username) from mawatheeq_private.accounts u where u.id::text=i.payload->>'assigneeId') who,
     coalesce(i.payload->>'status','') not in ('done','not_done','cancelled') op
    from mawatheeq_private.work_items i join seen s on s.id=i.payload->>'caseId' where i.payload->>'kind'='hearing' and coalesce(i.payload->>'dueDate','')<>'' and i.payload->>'status'<>'cancelled' order by s.id,i.payload->>'dueDate',i.payload->>'assigneeId' nulls last),
  -- A day a session was put off to, or one put in the diary, is a session of its own until what happened in it is recorded.
  u as (select id,d,k,dec,ct,v,null::text tm,case when d<today then 'منعقدة' else 'قادمة' end st,nullif(f,'') nx from e where coalesce(d,'')<>''
   union all select distinct on (e.id,e.f) e.id,e.f,e.k,e.dec,e.ct,e.v,nullif(e.nt,''),case when e.f<today then 'لم تُسجل نتيجتها' else 'قادمة' end,null from e
    where coalesce(e.f,'')<>'' and not exists(select 1 from e z where z.id=e.id and z.d=e.f)
   union all select w.id,w.d,'جلسة',null,null,w.v,w.tm,case when w.d<today then 'لم تُسجل نتيجتها' else 'قادمة' end,null from w where w.op and not exists(select 1 from e z where z.id=w.id and w.d in (z.d,z.f)))
  select s.h||jsonb_strip_nulls(jsonb_build_object('date',u.d,'time',coalesce(u.tm,w.tm),'state',u.st,'kind',u.k,'decision',nullif(left(u.dec,200),''),'putOffTo',u.nx,'venue',nullif(u.v,''),'assignee',w.who)||case when 'court'=any(v_drop) then '{}'::jsonb else jsonb_strip_nulls(jsonb_build_object('court',nullif(u.ct,''))) end)
   from u join seen s on s.id=u.id left join w on w.id=u.id and w.d=u.d where (v_from is null or u.d>=v_from) and (v_to is null or left(u.d,length(v_to))<=v_to);
 elsif p_about='tasks' and mawatheeq_private.can_access_work(actor) then
  return query
  select jsonb_strip_nulls(jsonb_build_object('caseId',nullif(w.payload->>'caseId',''),'title',nullif(w.payload->>'title',''),'kind',case w.payload->>'kind' when 'hearing' then 'جلسة' when 'task' then 'مهمة' else w.payload->>'kind' end,
    'status',case w.payload->>'status' when 'open' then 'مفتوحة' when 'in_progress' then 'قيد العمل' when 'done' then 'منجزة' when 'not_done' then 'لم تنجز' when 'cancelled' then 'ملغاة' else w.payload->>'status' end,
    'assignee',(select coalesce(nullif(u.display_name,''),u.username) from mawatheeq_private.accounts u where u.id::text=w.payload->>'assigneeId'),'due',nullif(w.payload->>'dueDate',''),'time',nullif(w.payload->>'dueTime',''),
    'late',(coalesce(w.payload->>'dueDate','9999')<today and coalesce(w.payload->>'status','') not in ('done','not_done','cancelled')),
    'priority',nullif(w.payload->>'priority',''),'place',nullif(w.payload->>'location',''),'result',nullif(left(w.payload->>'completionNote',200),''),'created',to_char(w.created_at at time zone 'Asia/Kuwait','YYYY-MM-DD'),
    'completed',to_char(w.completed_at at time zone 'Asia/Kuwait','YYYY-MM-DD'))||case when c.id is null then '{}'::jsonb else jsonb_build_object('code',nullif(c.light->>'code',''),'client',nullif(c.light->>'client',''),'opponent',nullif(c.light->>'opponent',''))-v_drop end)
   from mawatheeq_private.work_items w left join public.mawatheeq_cases c on c.id=nullif(w.payload->>'caseId','')
   where v_all or w.payload->>'assigneeId'=actor::text and coalesce(w.payload->>'caseId','')='' or coalesce(w.payload->>'caseId','')<>'' and mawatheeq_private.can_work_payload(actor,w.payload);
 elsif p_about='clients' and mawatheeq_private.has_section(actor,'clients') then
  return query
  with n as (select c.light->>'clientEntityId' e,count(*) n,max(nullif(c.light->>'date','')) d from public.mawatheeq_cases c join mawatheeq_private.case_list l on l.id=c.id where l.workflow='' and not l.archived
    and (v_all or (a->'caseIds') ? c.id or (v_names is not null and (c.lawyer_norm<>'' and c.lawyer_norm=any(v_names) or c.lawyer2_norm<>'' and c.lawyer2_norm=any(v_names)))) group by 1)
  select jsonb_strip_nulls(jsonb_build_object('name',nullif(e.payload->>'name',''),'kind',case e.payload->>'kind' when 'individual' then 'فرد' when 'organization' then 'جهة' when 'group' then 'مجموعة' else 'غير محدد' end,
    'sector',nullif(e.payload->>'sector',''),'cases',coalesce(n.n,0),'lastJudgment',n.d)) from mawatheeq_private.client_entities e left join n on n.e=e.id::text where e.merged_into is null and (v_all or n.e is not null);
 elsif p_about='collections' then
  return query
  select jsonb_strip_nulls(jsonb_build_object('company',nullif(r.payload->>'company',''),'debtor',nullif(r.payload->>'defendant',''),'amount',case when replace(r.payload->>'amount',',','') ~ '^\d+(\.\d+)?$' then replace(r.payload->>'amount',',','')::numeric end,
    'account',nullif(r.payload->>'account',''),'orderAuto',nullif(r.payload->>'orderAuto',''),'orderNumber',nullif(r.payload->>'orderNumber',''),'fileAutoNumber',nullif(r.payload->>'fileAutoNumber',''),'lawsuitNumber',nullif(r.payload->>'lawsuitNumber',''),
    'court',nullif(r.payload->>'court',''),'fileStatus',nullif(r.payload->>'fileStatus',''),'executionStatus',nullif(r.payload->>'executionStatus',''),'hearingDate',nullif(r.payload->>'hearingDate',''),'demandDate',nullif(r.payload->>'demandDate',''),
    'rejectedDate',nullif(r.payload->>'rejectedDate',''),'closed',coalesce(r.payload->>'closedDate','')<>'','nationality',nullif(r.payload->>'nationality',''),'added',to_char(r.created_at at time zone 'Asia/Kuwait','YYYY-MM-DD'),
    'delivery',(select nullif(d.delivery,'') from mawatheeq_private.collection_deliveries d where d.record_id=r.id)))
   from mawatheeq_private.department_records r where r.workspace='collections' and r.kind='file' and not r.archived and mawatheeq_private.department_visible_with(a,actor,r.workspace,r.case_id);
 elsif p_about='archive' then
  return query
  with m as (select distinct on (m.subject_id) m.subject_id,m.payload p from mawatheeq_private.department_records m where m.workspace='archive' and m.kind='movement' and coalesce(m.payload->>'status','')='posted' order by m.subject_id,m.payload->>'date' desc,m.created_at desc)
  select jsonb_strip_nulls(jsonb_build_object('caseId',case when v_cases then r.case_id end,'number',nullif(r.payload->>'number',''),'title',nullif(r.payload->>'title',''),'type',nullif(r.payload->>'type',''),
    'place',(select nullif(btrim(concat_ws(' ',l.payload->>'code',l.payload->>'name')),'') from mawatheeq_private.department_records l where l.id::text=coalesce(nullif(m.p->>'locationId',''),r.payload->>'locationId') and l.kind='location'),
    'out',coalesce(m.p->>'toState','in')<>'in','holder',case when coalesce(m.p->>'toState','in')<>'in' then nullif(m.p->>'holder','') end,'since',nullif(m.p->>'date',''),'dueBack',case when coalesce(m.p->>'toState','in')<>'in' then nullif(m.p->>'dueDate','') end))
    ||case when v_cases and c.id is not null then jsonb_strip_nulls(jsonb_build_object('code',nullif(c.light->>'code',''),'client',nullif(c.light->>'client',''),'opponent',nullif(c.light->>'opponent','')))-v_drop else '{}'::jsonb end
   from mawatheeq_private.department_records r left join m on m.subject_id=r.id left join public.mawatheeq_cases c on c.id=r.case_id
   where r.workspace='archive' and r.kind='file' and not r.archived and mawatheeq_private.department_visible_with(a,actor,r.workspace,r.case_id);
 elsif p_about='staff' and mawatheeq_private.has_section(actor,'hr') then
  return query
  select jsonb_strip_nulls(jsonb_build_object('name',nullif(r.payload->>'name',''),'title',nullif(r.payload->>'title',''),'department',nullif(r.payload->>'department',''),'status',case r.payload->>'status' when 'active' then 'على رأس العمل' else nullif(r.payload->>'status','') end,'startDate',nullif(r.payload->>'startDate','')))
   from mawatheeq_private.department_records r where r.workspace='hr' and r.kind='employee' and not r.archived;
 end if;
end $$;

/* Whether a record meets the conditions: [[field, how, value], …], all of them, the values as norm_search spells them. */
create or replace function mawatheeq_private.assistant_meets(r jsonb,p_where jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare c jsonb; f text; how text; v text; w text; n numeric; x text;
 -- As norm_search spells it, without its patterns: this runs for every record.
 c_from constant text:='أإآىة٠١٢٣٤٥٦٧٨٩ًٌٍَُِّْـ'; c_to constant text:='ااايه0123456789';
begin
 for c in select value from jsonb_array_elements(p_where) loop
  f:=c->>0; how:=c->>1; w:=coalesce(c->>2,''); v:=r->>f;
  if how='empty' then if coalesce(v,'')<>'' then return false; end if; continue; end if;
  if how='filled' then if coalesce(v,'')='' then return false; end if; continue; end if;
  if how='not' then
   if coalesce(v,'')<>'' and position(w in lower(translate(v,c_from,c_to)))>0 then return false; end if; continue; end if;
  if v is null then return false; end if;
  if how in ('from','to') then
   if jsonb_typeof(r->f)='number' then
    if w !~ '^-?\d+(\.\d+)?$' then return false; end if; n:=w::numeric;
    if how='from' and v::numeric<n or how='to' and v::numeric>n then return false; end if;
   -- «to 2026-12» takes the whole month, «to 2026» the whole year.
   elsif how='from' and v collate "C"<w collate "C" or how='to' and left(v,length(w)) collate "C">w collate "C" then return false; end if;
   continue; end if;
  v:=lower(btrim(translate(v,c_from,c_to)));
  if how='is' then if v<>w then return false; end if;
  else foreach x in array string_to_array(w,' ') loop if position(x in v)=0 then return false; end if; end loop; end if;
 end loop;
 return true;
end $$;

/* {about, where:[[field,how,value]], groupBy, sum, sort:[field,asc|desc], limit}: how many, the total, the groups or the records. */
create or replace function mawatheeq_private.assistant_lookup(actor uuid,p_spec jsonb) returns jsonb
language plpgsql stable set search_path='' as $$
declare v_about text:=p_spec->>'about'; v_where jsonb:='[]'; c jsonb; v_group text:=split_part(coalesce(p_spec->>'groupBy',''),':',1); v_cut integer:=case split_part(coalesce(p_spec->>'groupBy',''),':',2) when 'year' then 4 when 'month' then 7 when 'day' then 10 end;
 v_sum text:=coalesce(p_spec->>'sum',''); v_key text:=coalesce(p_spec#>>'{sort,0}',''); v_desc boolean:=coalesce(p_spec#>>'{sort,1}','')='desc'; v_limit integer; v_me text; w text; result jsonb;
begin
 if v_about is null or v_about not in ('cases','sessions','tasks','clients','collections','archive','staff') then raise exception 'الطلب غير صالح.'; end if;
 v_limit:=case when coalesce(p_spec->>'limit','') ~ '^\d{1,3}$' then least(greatest((p_spec->>'limit')::integer,1),50) else 25 end;
 select coalesce(nullif(display_name,''),username) into v_me from mawatheeq_private.accounts where id=actor;
 if jsonb_typeof(p_spec->'where')='array' then
  for c in select value from jsonb_array_elements(p_spec->'where') limit 8 loop
   if jsonb_typeof(c)<>'array' or coalesce(c->>0,'') !~ '^[a-zA-Z]{1,20}$' or coalesce(c->>1,'') not in ('is','has','not','from','to','empty','filled') then raise exception 'شرط البحث غير صالح.'; end if;
   w:=left(btrim(coalesce(c->>2,'')),100); if lower(w)='me' then w:=v_me; end if;
   if w='' and c->>1 not in ('empty','filled') then continue; end if;
   v_where:=v_where||jsonb_build_array(jsonb_build_array(c->>0,c->>1,mawatheeq_private.norm_search(w)));
  end loop;
  -- What costs least to look at comes first.
  select coalesce(jsonb_agg(x order by case when x->>1 in ('from','to','empty','filled') then 0 else 1 end),'[]') into v_where from jsonb_array_elements(v_where) x;
 end if;
 with hit as materialized (select r from mawatheeq_private.assistant_rows(actor,v_about,v_where) r where mawatheeq_private.assistant_meets(r,v_where)),
 g as (select coalesce(nullif(left(r->>v_group,coalesce(v_cut,200)),''),'—') name,count(*) n,sum(case when jsonb_typeof(r->v_sum)='number' then (r->>v_sum)::numeric end) s from hit where v_group<>'' group by 1),
 o as (select r,row_number() over (order by (r->v_key is null),case when jsonb_typeof(r->v_key)='number' and not v_desc then (r->>v_key)::numeric end,case when jsonb_typeof(r->v_key)='number' and v_desc then (r->>v_key)::numeric end desc,
    case when not v_desc then r->>v_key end collate "C",case when v_desc then r->>v_key end collate "C" desc,r->>'code' desc) i from hit where v_group='')
 select jsonb_strip_nulls(jsonb_build_object('about',v_about,'total',(select count(*) from hit),'sum',case when v_sum<>'' then (select coalesce(sum((r->>v_sum)::numeric),0) from hit where jsonb_typeof(r->v_sum)='number') end,
  'groupCount',case when v_group<>'' then (select count(*) from g) end,
  'groups',case when v_group<>'' then (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('name',name,'count',n,'sum',s)) order by case when v_cut is null then coalesce(s,n) end desc,name collate "C" desc),'[]') from (select * from g order by case when v_cut is null then coalesce(s,n) end desc,name collate "C" desc limit v_limit) z) end,
  'rows',case when v_group='' then (select coalesce(jsonb_agg(r order by i),'[]') from o where i<=v_limit) end)) into result;
 return result;
end $$;
/* The names a question may mean, as they are written in the records this person sees. */
create or replace function mawatheeq_private.assistant_names(actor uuid) returns jsonb
language plpgsql stable set search_path='' as $$
declare a jsonb:=mawatheeq_private.access_for(actor); result jsonb:='{}'; v jsonb;
begin
 if mawatheeq_private.can_read_cases(actor) and a->>'caseScope'='all' and not ('lawyer'=any(mawatheeq_private.case_keys_in_mode(coalesce(a->'view','{}'),array['hide']))) then
  select jsonb_agg(lawyer) into v from (select lawyer from mawatheeq_private.case_list where lawyer<>'' and workflow='' group by 1 order by count(*) desc limit 40) x; result:=result||jsonb_build_object('lawyer',coalesce(v,'[]')); end if;
 if mawatheeq_private.can_access_work(actor) then
  select jsonb_agg(n) into v from (select distinct coalesce(nullif(u.display_name,''),u.username) n from mawatheeq_private.accounts u where u.enabled and exists(select 1 from mawatheeq_private.work_items w where w.payload->>'assigneeId'=u.id::text)) x; result:=result||jsonb_build_object('assignee',coalesce(v,'[]')); end if;
 if mawatheeq_private.has_section(actor,'collections') then
  select jsonb_agg(n) into v from (select distinct payload->>'company' n from mawatheeq_private.department_records where workspace='collections' and kind='file' and coalesce(payload->>'company','')<>'' limit 20) x; result:=result||jsonb_build_object('company',coalesce(v,'[]')); end if;
 return result;
end $$;
revoke all on function mawatheeq_private.assistant_rows(uuid,text,jsonb) from public,anon,authenticated;
revoke all on function mawatheeq_private.assistant_meets(jsonb,jsonb) from public,anon,authenticated;
revoke all on function mawatheeq_private.assistant_lookup(uuid,jsonb) from public,anon,authenticated;
revoke all on function mawatheeq_private.assistant_names(uuid) from public,anon,authenticated;

do $$
declare def text; old text; new text;
begin
 def:=pg_get_functiondef('mawatheeq_private.assistant_request(text,text,jsonb)'::regprocedure);
 if position('assistant_lookup' in def)=0 then
  old:=$o$ when 'facts' then
$o$; new:=$n$ when 'names' then return mawatheeq_private.assistant_names(actor);
 when 'lookup' then return mawatheeq_private.assistant_lookup(actor,p_data);
$n$||old;
  if position(old in def)=0 then raise exception 'assistant_request is not as expected (facts)'; end if; def:=replace(def,old,new);
  old:=$o$ when 'ask','read' then$o$; if position(old in def)=0 then raise exception 'assistant_request is not as expected (ask)'; end if; def:=replace(def,old,$n$ when 'ask','read','plan' then$n$);
  old:=$o$if p_action='ask' and length(v_q)$o$; if position(old in def)=0 then raise exception 'assistant_request is not as expected (length)'; end if; def:=replace(def,old,$n$if p_action in ('ask','plan') and length(v_q)$n$);
  execute def;
 end if;
 select pg_get_functiondef(p.oid) into def from pg_proc p where p.pronamespace='mawatheeq_private'::regnamespace and p.proname='assistant_station';
 if position('''plan''' in def)=0 then
  old:=$o$'question',r.question||case when$o$;
  new:=$n$'question',r.question||case when r.kind='plan' then E'\n\nDo not answer the question. Say only which records to look up for it, as "lookup" in the facts explains, by returning exactly this shape: {"text":"","open":{"page":"lookup","filters":{"about":"…","where":[["field","how","value"]],"groupBy":"","sum":"","sort":["field","desc"],"limit":25}}}. If no records are needed, return {"text":"none","open":null}.' else '' end||case when$n$;
  if position(old in def)=0 then raise exception 'assistant_station is not as expected'; end if; execute replace(def,old,new);
 end if;
end $$;
commit;
