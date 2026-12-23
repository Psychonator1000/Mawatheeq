begin;
-- «المساعد» (owner, 23 December 2026: «give me a summary story in arabic of what happened in case code 4096» was answered in
-- English, with twelve cases and a list of fields): a case named by its exact number is that case alone, sent whole and in
-- order (its earlier court levels too), without the register's own marks; and the question is handed over with the language
-- asked for and, when its story is asked for, with how to tell it. Safe to run again.
create or replace function mawatheeq_private.assistant_story(p_id text,p_view jsonb,p_kind text) returns jsonb
language plpgsql stable set search_path='' as $$
declare p jsonb; v_levels jsonb:='[]'; v_events jsonb; v_count integer; v_next jsonb; s jsonb; v_today text:=mawatheeq_private.kuwait_today()::text;
begin
 select case when jsonb_typeof(p_view)='object' and p_view<>'{}'::jsonb then mawatheeq_private.case_for_view(c.payload,p_view,p_kind) else c.payload end,l.state
  into p,s from public.mawatheeq_cases c join mawatheeq_private.case_list l on l.id=c.id where c.id=p_id;
 if p is null then return null; end if;
 if jsonb_typeof(p->'stages')='array' then
  select coalesce(jsonb_agg(case when jsonb_typeof(p_view)='object' and p_view<>'{}'::jsonb then mawatheeq_private.case_for_view(x,p_view,p_kind) else x end order by n),'[]')
   into v_levels from jsonb_array_elements(p->'stages') with ordinality t(x,n) where jsonb_typeof(x)='object';
 end if;
 with e as (
  select x,0 lv,n from jsonb_array_elements(case when jsonb_typeof(p->'procedures')='array' then p->'procedures' else '[]' end) with ordinality t(x,n)
  union all select x,1,n from jsonb_array_elements(v_levels) l,jsonb_array_elements(case when jsonb_typeof(l->'procedures')='array' then l->'procedures' else '[]' end) with ordinality t(x,n)
 ), told as (
  -- A session is what was decided in it: its text only repeats what the one before it was put off for.
  select distinct on (x->>'date',w) x->>'date' d,w,x->>'kind' k,lv,n from (select e.*,left(btrim(case when x->>'kind' like 'جلسة%' then coalesce(nullif(x->>'decision',''),x->>'text') else x->>'text' end),500) w from e) q
  where coalesce(x->>'date','')<>'' and coalesce(w,'')<>'' order by x->>'date',w,lv desc,n
 ), kept as (select *,row_number() over (order by d desc,lv,n desc) r,count(*) over () c from told)
 select max(c),jsonb_agg(jsonb_build_object('date',d,'kind',k,'what',w) order by d,lv desc,n) into v_count,v_events from kept where r<=45;
 select jsonb_strip_nulls(jsonb_build_object('date',x->>'followup','time',nullif(x->>'nextTime',''),'for',nullif(left(x->>'decision',200),''),'court',nullif(x->>'court',''))) into v_next
  from jsonb_array_elements(case when jsonb_typeof(p->'procedures')='array' then p->'procedures' else '[]' end) x where coalesce(x->>'followup','')>=v_today order by x->>'followup' limit 1;
 return jsonb_strip_nulls(jsonb_build_object('id',p_id,'code',nullif(p->>'code',''),'autoNumber',nullif(p->>'autoNumber',''),'caseNumber',nullif(p->>'caseNumber',''),
  'client',coalesce(nullif(p->>'clientEntityName',''),nullif(p->>'client','')),'clientRole',nullif(p->>'role',''),'opponent',nullif(p->>'opponent',''),
  'court',nullif(p->>'court',''),'stage',nullif(p->>'stage',''),'subject',nullif(left(p->>'subject',400),''),'lawyer',nullif(p->>'lawyer',''),
  'judgmentDate',nullif(p->>'date',''),'type',nullif(p->>'type',''),'ruling',nullif(left(p->>'ruling',1500),''),
  'outcome',nullif(nullif(p->>'outcome',''),'غير محدد'),'inExecution',case when p->>'executionFile'='true' or p->>'legacyStatus'='تنفيذ' then true end,
  'appealDue',case when jsonb_typeof(s->'remaining')='number' and (s->>'remaining')::numeric>=0 then nullif(s->>'due','') end,
  'daysLeft',case when jsonb_typeof(s->'remaining')='number' and (s->>'remaining')::numeric>=0 then s->'remaining' end,
  'withExperts',case when mawatheeq_private.expert_case(p) then true end,'nextSession',v_next,
  'earlierLevels',(select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('level',nullif(l->>'level',''),'autoNumber',nullif(l->>'autoNumber',''),'court',nullif(l->>'court',''),
     'judgmentDate',nullif(l->>'date',''),'ruling',nullif(left(l->>'ruling',800),''),'outcome',nullif(nullif(l->>'outcome',''),'غير محدد')))) from jsonb_array_elements(v_levels) l),
  'events',v_events,'eventsNotSent',nullif(greatest(coalesce(v_count,0)-45,0),0)));
end $$;
revoke all on function mawatheeq_private.assistant_story(text,jsonb,text) from public,anon,authenticated;

do $$
declare def text; old text; new text;
begin
 def:=pg_get_functiondef('mawatheeq_private.assistant_request(text,text,jsonb)'::regprocedure);
 old:=$o$  return jsonb_build_object('total',coalesce((facts->>'total')::integer,0),'cases',$o$;
 new:=$n$  if v_q ~ '^\d{1,12}$' and exists(select 1 from jsonb_array_elements(facts->'rows') x where v_q in (x#>>'{payload,code}',x#>>'{payload,autoNumber}')) then
   select jsonb_build_object('total',count(*),'cases',jsonb_agg(mawatheeq_private.assistant_story(x->>'id',a->'view',coalesce(a->>'accountKind','')))) into facts
    from jsonb_array_elements(facts->'rows') x where v_q in (x#>>'{payload,code}',x#>>'{payload,autoNumber}');
   return facts;
  end if;
$n$||old;
 if position('assistant_story' in def)=0 then
  if position(old in def)=0 then raise exception 'assistant_request: the facts are not as expected'; end if; execute replace(def,old,new); end if;
 select pg_get_functiondef(p.oid) into def from pg_proc p where p.pronamespace='mawatheeq_private'::regnamespace and p.proname='assistant_station';
 old:=$o$Do not mention this note.' else '' end$o$;
 new:=$n$Do not mention this note.' when r.context->>'lang'='ar' then E'\n\nمهم: طلب السائل الإجابة بالعربية، فاكتب «text» كله بالعربية الفصحى، ولا تذكر هذه الملاحظة.' else '' end
   ||case when r.context->>'story'='yes' then case when r.context->>'lang'='en' then E'\nTell what happened as a short story in plain connected sentences, two or three paragraphs at most: who the parties are and what the dispute is about, then what happened in order of its dates, then the ruling and where the case stands now. Do not list field names or say what is missing. Put similar postponements together. Add nothing that is not in the facts.'
     else E'\n\nاحكِ ما جرى في القضية قصة قصيرة بجمل متصلة سهلة، في فقرتين أو ثلاث على الأكثر: من الأطراف وعلى ماذا النزاع، ثم ما حدث بترتيب التواريخ، ثم الحكم وأين وصلت القضية الآن. لا تسرد أسماء الحقول ولا تذكر ما هو ناقص. اجمع التأجيلات المتشابهة في جملة واحدة. لا تضف ما ليس في المعطيات.' end else '' end$n$;
 if position('''story''' in def)=0 then
  if position(old in def)=0 then raise exception 'assistant_station: the note is not as expected'; end if; def:=replace(def,old,new);
  -- A story is told from the case alone, not from the answers before it.
  old:=$o$where coalesce(r.context->>'lang','')<>'en' or$o$; new:=$n$where coalesce(r.context->>'story','')<>'yes' and (coalesce(r.context->>'lang','')<>'en' or$n$;
  if position(old in def)=0 then raise exception 'assistant_station: the history is not as expected'; end if; def:=replace(def,old,new);
  old:=$o$!~ '[ء-ي]')$o$; if position(old in def)=0 then raise exception 'assistant_station: the history is not as expected'; end if;
  execute replace(def,old,$n$!~ '[ء-ي]'))$n$); end if;
end $$;
commit;
