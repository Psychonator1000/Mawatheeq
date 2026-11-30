begin;
-- «المساعد» answered «I find nothing» to «ما القضايا التي انتهت مهلة الطعن فيها؟» (owner, 30 November 2026: «what an awful
-- start»): a question carried only the cases matching a number or a name typed in it. Now a question also carries the
-- lists it is about, read through the register's own list (so only what the person may see, with the fields their
-- view hides left out): the sessions and follow-ups of a day, the deadlines passed or within five days. Each case goes
-- as a few lines (its parties, judgment, deadline and latest sessions), and in full when it is the case asked about.

create or replace function mawatheeq_private.assistant_case(p_row jsonb,p_detail boolean) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_strip_nulls(jsonb_build_object(
  'code',nullif(p->>'code',''),'autoNumber',nullif(p->>'autoNumber',''),'caseNumber',nullif(p->>'caseNumber',''),
  'client',coalesce(nullif(p->>'clientEntityName',''),nullif(p->>'client','')),'opponent',nullif(p->>'opponent',''),'role',nullif(p->>'role',''),
  'court',nullif(p->>'court',''),'type',nullif(p->>'type',''),'judgmentDate',nullif(p->>'date',''),'outcome',nullif(s->>'outcome',''),
  'ruling',nullif(left(p->>'ruling',case when p_detail then 700 else 160 end),''),'subject',nullif(left(p->>'subject',160),''),
  'lawyer',nullif(p->>'lawyer',''),'appeal',nullif(s->>'appeal',''),'appealDue',nullif(s->>'due',''),
  'daysLeft',case when jsonb_typeof(s->'remaining')='number' then s->'remaining' end,'alert',nullif(s->>'alert',''),'status',nullif(s->>'status',''),
  'archived',case when (p_row->>'archived')::boolean then true end,'withExperts',case when mawatheeq_private.expert_case(p) then true end,
  'sessions',(select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('date',nullif(e->>'date',''),'kind',nullif(e->>'kind',''),
     'text',nullif(left(e->>'text',case when p_detail then 300 else 120 end),''),'decision',nullif(left(e->>'decision',200),''),
     'venue',nullif(e->>'venue',''),'court',nullif(e->>'court',''),'next',nullif(e->>'followup',''),'time',nullif(e->>'nextTime',''))) order by n desc)
    from (select e,n from jsonb_array_elements(case when jsonb_typeof(p->'procedures')='array' then p->'procedures' else '[]' end) with ordinality t(e,n)
     order by coalesce(e->>'date','') desc,n desc limit case when p_detail then 12 else 3 end) x)))
 from (select coalesce(p_row->'payload','{}') p,coalesce(p_row->'state','{}') s) v
$$;
revoke all on function mawatheeq_private.assistant_case(jsonb,boolean) from public,anon,authenticated;

do $$
declare def text; old text; new text;
begin
 def:=pg_get_functiondef('mawatheeq_private.assistant_request(text,text,jsonb)'::regprocedure);
 old:=$o$ when 'facts' then
  v_q:=left(btrim(coalesce(p_data->>'q','')),80);
  if v_q='' or not mawatheeq_private.can_read_cases(actor) then return '[]'; end if;
  facts:=mawatheeq_private.case_list_request(p_token,jsonb_build_object('filters',jsonb_build_object('search',v_q),'limit',8));
  return coalesce(facts->'rows',facts,'[]');$o$;
 new:=$n$ when 'facts' then
  -- {q}: the cases matching a number or a name; {list}: a view of the register (a day's sessions, the deadlines).
  if not mawatheeq_private.can_read_cases(actor) then return jsonb_build_object('total',0,'cases','[]'::jsonb); end if;
  v_q:=left(btrim(coalesce(p_data->>'q','')),80);
  if v_q<>'' then
   facts:=mawatheeq_private.case_list_request(p_token,jsonb_build_object('filters',jsonb_build_object('search',v_q),'limit',8));
  elsif jsonb_typeof(p_data->'list')='object' then
   facts:=mawatheeq_private.case_list_request(p_token,jsonb_build_object('view',p_data#>>'{list,view}','deadlineFilter',p_data#>>'{list,deadlineFilter}',
    'reportDate',p_data#>>'{list,reportDate}','archive',false,'sort',jsonb_build_object('key','remaining','dir','1'),
    'limit',case when coalesce(p_data#>>'{list,limit}','') ~ '^\d{1,2}$' then least((p_data#>>'{list,limit}')::integer,40) else 25 end));
  else return jsonb_build_object('total',0,'cases','[]'::jsonb); end if;
  return jsonb_build_object('total',coalesce((facts->>'total')::integer,0),'cases',coalesce((select jsonb_agg(mawatheeq_private.assistant_case(x,jsonb_array_length(facts->'rows')<=2))
   from jsonb_array_elements(case when jsonb_typeof(facts->'rows')='array' then facts->'rows' else '[]' end) x),'[]'));$n$;
 if position(new in def)>0 then return; end if;
 if position(old in def)=0 then raise exception 'assistant_request: the facts step is not as expected'; end if;
 execute replace(def,old,new);
end $$;
commit;
