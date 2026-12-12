begin;
-- Contracts in «تحضير الملفات» (owner, 12 December 2026, after the office's management asked for contracts to go through
-- the same preparation, approval and review as memos): a paper kind «عقد», with its two parties and its clauses.
alter table mawatheeq_private.case_papers drop constraint if exists case_papers_kind_check;
alter table mawatheeq_private.case_papers add constraint case_papers_kind_check check(kind in ('note','bundle','memo','claim','appeal','cassation','contract'));
do $$
declare d text := pg_get_functiondef('mawatheeq_private.paper_request(text,text,jsonb)'::regprocedure);
  a text := $q$v_kind not in ('note','bundle','memo','claim','appeal','cassation')$q$;
  b text := $q$v_kind not in ('note','bundle','memo','claim','appeal','cassation','contract')$q$;
begin
  if position(b in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception 'contract papers: kind check not found'; end if;
  execute replace(d, a, b);
end $$;
notify pgrst,'reload schema';
commit;
