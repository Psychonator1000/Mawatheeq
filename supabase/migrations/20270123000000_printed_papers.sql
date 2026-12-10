begin;
-- What the secretaries printed and when (owner, 10 December 2026: «make it show what type of file printed and when»,
-- «add a search to make sure whether something was printed and when»): the inbox's «printed» lists every print of the
-- last 30 days (a paper printed twice is there twice), newest first, each with its kind, its case, when and by whom;
-- «printed_search» looks through every print ever made by the case (code, automatic number, parties) or the paper's
-- title, optionally of one kind. Only for those who print and the papers' managers. Safe to run again.
do $$
declare d text; f text;
 a text := $a$   'waiting',coalesce($a$;
 b text := $a$   'printed',case when printer then coalesce((select jsonb_agg(mawatheeq_private.paper_row(x,actor,false)
     ||jsonb_build_object('printedAt',l.at,'printedBy',mawatheeq_private.chat_name(l.who)) order by l.at desc)
    from (select l.paper_id,l.at,l.actor who from mawatheeq_private.case_paper_log l where l.action='printed' and l.at>clock_timestamp()-interval '30 days' order by l.at desc limit 300) l
    join mawatheeq_private.case_papers x on x.id=l.paper_id),'[]'::jsonb) else '[]'::jsonb end,
   'waiting',coalesce($a$;
 c text := $a$ when 'handovers' then$a$;
 e text := $a$ when 'printed_search' then
  perform mawatheeq_private.require_access(printer or manager);
  if length(btrim(coalesce(p_data->>'q','')))<2 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(t.r order by t.at desc) from (
    select mawatheeq_private.paper_row(x,actor,false)||jsonb_build_object('printedAt',l.at,'printedBy',mawatheeq_private.chat_name(l.who)) r,l.at
    from (select l.paper_id,l.at,l.actor who from mawatheeq_private.case_paper_log l where l.action='printed') l
    join mawatheeq_private.case_papers x on x.id=l.paper_id
    where (coalesce(p_data->>'kind','')='' or x.kind=p_data->>'kind')
     and (strpos(lower(coalesce(mawatheeq_private.paper_case_label(x.case_id),'')),lower(btrim(p_data->>'q')))>0
      or strpos(lower(coalesce(x.title,'')),lower(btrim(p_data->>'q')))>0 or x.case_id=btrim(p_data->>'q'))
    order by l.at desc limit 200) t),'[]'::jsonb);
 when 'handovers' then$a$;
begin
 d:=pg_get_functiondef('mawatheeq_private.paper_request(text,text,jsonb)'::regprocedure);
 f:=d;
 if position($a$'printed',case when printer$a$ in f)=0 then
  if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'paper_request is not as expected (printed list)'; end if;
  f:=replace(f,a,b);
 end if;
 if position($a$when 'printed_search' then$a$ in f)=0 then
  if (length(f)-length(replace(f,c,'')))/length(c)<>1 then raise exception 'paper_request is not as expected (printed search)'; end if;
  f:=replace(f,c,e);
 end if;
 if f<>d then execute f; end if;
end $$;
notify pgrst,'reload schema';
commit;
