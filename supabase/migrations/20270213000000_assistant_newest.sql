begin;
-- «المساعد»: the cases added last (owner, 23 December 2026: «what's the latest10 added cases»), by when each was first
-- recorded, only those the person may see, each as the few lines the other facts are; and a question typed in English is
-- handed to the assistant's computer with the language beside it, not only inside the facts. Safe to run again.
create or replace function mawatheeq_private.assistant_newest(actor uuid,p_limit integer) returns jsonb
language plpgsql stable set search_path='' as $$
declare a jsonb:=mawatheeq_private.access_for(actor); v_all boolean; v_names text[]; v jsonb; kind text; result jsonb;
begin
 v_all:=a->>'caseScope'='all'; v:=a->'view'; kind:=coalesce(a->>'accountKind','');
 if not v_all and jsonb_typeof(a->'lawyerNames')='array' then
  select array_agg(mawatheeq_private.normalized(x)) into v_names from jsonb_array_elements_text(a->'lawyerNames') x; end if;
 with born as (
  select record_id,min(created_at) at from public.mawatheeq_audit
  where action in ('create_case','import_case','register_import_case','roll_import_case') or action like 'workbook\_add:%' group by record_id
 ), mine as (
  select c.id,b.at,l.code_n from born b join public.mawatheeq_cases c on c.id=b.record_id join mawatheeq_private.case_list l on l.id=c.id
  where l.workflow='' and not l.archived
   and (v_all or (a->'caseIds') ? c.id or (v_names is not null and (c.lawyer_norm<>'' and c.lawyer_norm=any(v_names) or c.lawyer2_norm<>'' and c.lawyer2_norm=any(v_names))))
 ), last as (select * from mine order by at desc,code_n desc nulls last,id limit least(greatest(coalesce(p_limit,10),1),25))
 select jsonb_build_object('total',(select count(*) from last),'addedToday',(select count(*) from mine where (at at time zone 'Asia/Kuwait')::date=mawatheeq_private.kuwait_today()),
  'addedLast7Days',(select count(*) from mine where at>now()-interval '7 days'),
  'cases',coalesce((select jsonb_agg(jsonb_build_object('added',to_char(x.at at time zone 'Asia/Kuwait','YYYY-MM-DD'))||(mawatheeq_private.assistant_case(jsonb_build_object('id',c.id,'archived',c.archived,'state',l.state,
     'payload',case when jsonb_typeof(v)='object' and v<>'{}'::jsonb then mawatheeq_private.case_for_view(coalesce(c.light,c.payload),v,kind) else coalesce(c.light,c.payload) end),false)-'sessions'-'ruling')
     order by x.at desc,x.code_n desc nulls last,x.id)
   from last x join public.mawatheeq_cases c on c.id=x.id join mawatheeq_private.case_list l on l.id=x.id),'[]')) into result;
 return result;
end $$;
revoke all on function mawatheeq_private.assistant_newest(uuid,integer) from public,anon,authenticated;

do $$
declare def text; old text; new text;
begin
 def:=pg_get_functiondef('mawatheeq_private.assistant_request(text,text,jsonb)'::regprocedure);
 old:=$o$  v_q:=left(btrim(coalesce(p_data->>'q','')),80);$o$;
 new:=$n$  if p_data#>>'{list,view}'='newest' then
   return mawatheeq_private.assistant_newest(actor,case when coalesce(p_data#>>'{list,limit}','') ~ '^\d{1,2}$' then (p_data#>>'{list,limit}')::integer end); end if;
$n$||old;
 if position('assistant_newest' in def)=0 then
  if position(old in def)=0 then raise exception 'assistant_request: the facts step is not as expected'; end if;
  execute replace(def,old,new);
 end if;
 select pg_get_functiondef(p.oid) into def from pg_proc p where p.pronamespace='mawatheeq_private'::regnamespace and p.proname='assistant_station';
 old:=$o$'question',r.question,$o$;
 new:=$n$'question',r.question||case when r.context->>'lang'='en' then E'\n(Write "text" in English.)' else '' end,$n$;
 if position(new in def)=0 then
  if position(old in def)=0 then raise exception 'assistant_station: the question is not as expected'; end if;
  execute replace(def,old,new);
 end if;
end $$;
commit;
