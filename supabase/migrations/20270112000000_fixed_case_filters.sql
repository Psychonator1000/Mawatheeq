begin;
-- An account's fixed filter, as the register filters (owner, 30 November 2026: «see how I filter inside the app? why don't
-- I have the same flexibility»). «caseFilters» holds any of the register's filters (the words, the code, the client, the
-- opponent, the judgment's year and month, the lawyer, the file's status, and the finer filters: the appeal, the
-- experts, the judgment's type and result, the court, the lawyer by name, the client's role, execution, the case
-- number, the judgment's dates, words of the subject), matched by the register's own rules (`matchesCaseFilters` in
-- lib/case-browse.ts; scripts/verify-fixed-filter.mjs requires both to agree). The account sees the cases that match and
-- nothing else, and has nothing to change it with; a case that comes to match joins its list and one that stops matching
-- leaves it. The deadlines and the next session, which change by the day, are not among them. The «experts» filter of
-- 20270109000000 is the filter {experts: yes}. Safe to run again.

-- The filters kept: known keys with a short text each.
create or replace function mawatheeq_private.clean_case_filters(f jsonb) returns jsonb language sql immutable set search_path='' as $$
 select coalesce(jsonb_object_agg(k,v),'{}'::jsonb) from jsonb_each_text(case when jsonb_typeof(f)='object' then f else '{}' end) e(k,v)
 where k in ('search','code','opponent','clientEntityId','year','month','lawyerSet','fileStatus','appeal','experts','judgmentType','result','court',
  'lawyerName','role','execution','caseNumberSet','from','to','subject') and btrim(v)<>'' and length(v)<=200
$$;

-- Whether a case matches the filters, as the register says (`l`: its row of the register's index).
create or replace function mawatheeq_private.case_fits(p jsonb,l mawatheeq_private.case_list,f jsonb) returns boolean
language sql stable set search_path='' as $$
 select l.id is not null
  and (coalesce(f->>'search','')='' or position(mawatheeq_private.norm_search(f->>'search') in l.search)>0)
  and (coalesce(f->>'code','')='' or position(mawatheeq_private.norm_search(f->>'code') in l.code_text)>0)
  and (coalesce(f->>'opponent','')='' or position(mawatheeq_private.norm_search(f->>'opponent') in l.opponent_text)>0)
  and (coalesce(f->>'clientEntityId','')='' or coalesce(p->>'clientEntityId','')=f->>'clientEntityId')
  and (coalesce(f->>'year','')='' or left(l.month,4)=f->>'year')
  and (coalesce(f->>'month','')='' or substr(l.month,6)=f->>'month')
  and (coalesce(f->>'lawyerSet','')='' or (f->>'lawyerSet'='none')=(mawatheeq_private.js_trim(p->>'lawyer')=''))
  and (coalesce(f->>'fileStatus','')='' or coalesce(nullif(mawatheeq_private.js_trim(p->>'legacyStatus'),''),'-')=f->>'fileStatus')
  and (coalesce(f->>'appeal','')='' or (case l.state->>'appeal' when 'تم' then 'yes' when 'لا يوجد' then 'no' else 'unsure' end)=f->>'appeal')
  and (coalesce(f->>'experts','')='' or (case when mawatheeq_private.expert_case(p) then 'yes' else 'no' end)=f->>'experts')
  and (coalesce(f->>'judgmentType','')='' or coalesce(nullif(case when mawatheeq_private.js_trim(p->>'type')='حكم ابتدائي' then 'حكم أول درجة'
    else mawatheeq_private.js_trim(p->>'type') end,''),'-')=f->>'judgmentType')
  and (coalesce(f->>'result','')='' or coalesce(nullif(l.state->>'outcome',''),'-')=f->>'result')
  and (coalesce(f->>'court','')='' or coalesce(nullif(mawatheeq_private.js_trim(p->>'court'),''),'-')=f->>'court')
  and (coalesce(f->>'lawyerName','')='' or coalesce(nullif(mawatheeq_private.js_trim(p->>'lawyer'),''),'-')=f->>'lawyerName')
  and (coalesce(f->>'role','')='' or coalesce(nullif(mawatheeq_private.js_trim(p->>'role'),''),'-')=f->>'role')
  and (coalesce(f->>'execution','')='' or coalesce(nullif(mawatheeq_private.js_trim(p->>'executionNote'),''),'-')=f->>'execution')
  and (coalesce(f->>'caseNumberSet','')='' or (case when mawatheeq_private.js_trim(p->>'caseNumber')<>'' then 'set' else 'none' end)=f->>'caseNumberSet')
  and (coalesce(f->>'from','')='' or (mawatheeq_private.js_trim(p->>'date')<>'' and mawatheeq_private.js_trim(p->>'date') collate "C">=(f->>'from') collate "C"))
  and (coalesce(f->>'to','')='' or (mawatheeq_private.js_trim(p->>'date')<>'' and mawatheeq_private.js_trim(p->>'date') collate "C"<=(f->>'to') collate "C"))
  and (coalesce(f->>'subject','')='' or position(mawatheeq_private.norm_search(f->>'subject') in mawatheeq_private.norm_search(coalesce(p->>'subject','') || ' ' || coalesce(p->>'ruling','')))>0)
$$;

-- Every case that matches, by id.
create or replace function mawatheeq_private.filter_case_ids(f jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform mawatheeq_private.case_list_fresh();
 return (select coalesce(jsonb_agg(c.id order by c.id),'[]') from public.mawatheeq_cases c join mawatheeq_private.case_list l on l.id=c.id
  where mawatheeq_private.case_fits(c.payload,l,f));
end $$;
revoke all on function mawatheeq_private.clean_case_filters(jsonb),mawatheeq_private.case_fits(jsonb,mawatheeq_private.case_list,jsonb),
 mawatheeq_private.filter_case_ids(jsonb) from public,anon,authenticated;

-- A case saved: it joins the lists of the accounts whose filters it now matches, and leaves those it no longer matches.
-- (Runs after the register's index is rebuilt for it: triggers of one event run in the order of their names.)
create or replace function mawatheeq_private.sync_filtered_cases() returns trigger language plpgsql security definer set search_path='' as $$
declare l mawatheeq_private.case_list; m record; fits boolean;
begin
 select * into l from mawatheeq_private.case_list where id=new.id;
 for m in select user_id,permissions from mawatheeq_private.member_access where jsonb_typeof(permissions->'caseFilters')='object' for update loop
  fits:=mawatheeq_private.case_fits(new.payload,l,m.permissions->'caseFilters');
  if fits and not coalesce((m.permissions->'caseIds') ? new.id,false) then
   update mawatheeq_private.member_access set permissions=jsonb_set(permissions,'{caseIds}',coalesce(permissions->'caseIds','[]')||jsonb_build_array(new.id)) where user_id=m.user_id;
  elsif not fits and coalesce((m.permissions->'caseIds') ? new.id,false) then
   update mawatheeq_private.member_access set permissions=jsonb_set(permissions,'{caseIds}',
    coalesce((select jsonb_agg(x) from jsonb_array_elements(permissions->'caseIds') x where x#>>'{}'<>new.id),'[]')) where user_id=m.user_id;
  end if;
 end loop;
 return new;
end $$;
revoke all on function mawatheeq_private.sync_filtered_cases() from public,anon,authenticated;
drop trigger if exists expert_account_cases on public.mawatheeq_cases;
drop trigger if exists filtered_account_cases on public.mawatheeq_cases;
create trigger filtered_account_cases after insert or update on public.mawatheeq_cases for each row execute function mawatheeq_private.sync_filtered_cases();

-- Saving an account: its filters kept (the experts-only choice of before is the filter {experts: yes}) and its cases made
-- those that match; nothing else opens cases to it. No filters, no fixed filter.
create or replace function mawatheeq_private.save_access(p_user uuid,p_permissions jsonb,p_revision integer) returns jsonb
language plpgsql set search_path='' as $$
declare f jsonb; p jsonb:=p_permissions; result jsonb;
begin
 f:=case when jsonb_typeof(p)<>'object' then '{}'::jsonb when jsonb_typeof(p->'caseFilters')='object' then mawatheeq_private.clean_case_filters(p->'caseFilters')
  when p->>'caseFilter'='experts' then '{"experts":"yes"}'::jsonb else '{}'::jsonb end;
 if f<>'{}' then p:=(p-'lawyerNames')||jsonb_build_object('caseScope','selected','caseIds','[]'::jsonb); end if;
 if jsonb_typeof(p)='object' then p:=p-'caseFilter'-'caseFilters'; end if;
 result:=mawatheeq_private.save_access_unfiltered(p_user,p,p_revision);
 if f<>'{}' then
  update mawatheeq_private.member_access set permissions=(permissions-'lawyerNames'-'caseFilter')||jsonb_build_object('caseFilters',f,'caseScope','selected','caseIds',mawatheeq_private.filter_case_ids(f))
   where user_id=p_user returning permissions||jsonb_build_object('revision',revision) into result;
  update mawatheeq_private.access_changes set after_permissions=coalesce(after_permissions,'{}'::jsonb)||jsonb_build_object('caseFilters',f)
   where id=(select max(id) from mawatheeq_private.access_changes where user_id=p_user);
 end if;
 return result;
end $$;
revoke all on function mawatheeq_private.save_access(uuid,jsonb,integer) from public,anon,authenticated;

-- The lists of cases the app reads leave out sessions older than six months (20261110000000_light_case_lists), and with
-- them, for 1,075 of the office's cases, the sessions that say the case was with the experts: the register's «الخبراء»
-- filter missed them. A case so cut keeps the answer as «withExperts». Written once on the cases as they are, without a
-- change to their history or their «changed at».
create or replace function mawatheeq_private.trim_case(p jsonb) returns jsonb language sql immutable set search_path='' as $$
 with e as (select x, ord from jsonb_array_elements(case when jsonb_typeof(p->'procedures')='array' then p->'procedures' else '[]' end) with ordinality t(x,ord)),
 s as (select ord, row_number() over (order by coalesce(x->>'date','') desc, ord desc) rn from e where x->>'kind' in ('جلسة','جلسة خبراء')),
 k as (select x, ord from e where coalesce(x->>'kind','') not in ('جلسة','جلسة خبراء') or coalesce(x->>'date','')='' or x->>'date'>=to_char(current_date-180,'YYYY-MM-DD')
   or ord in (select ord from s where rn<=3))
 select case when (select count(*) from k)=(select count(*) from e) then p
  else p||jsonb_build_object('procedures',(select coalesce(jsonb_agg(x order by ord),'[]') from k),'proceduresTrimmed',true,
   'proceduresKept',(select coalesce(jsonb_agg(x->>'id' order by ord),'[]') from k),'proceduresTotal',(select count(*) from e))
   ||case when mawatheeq_private.expert_case(p) then '{"withExperts":true}'::jsonb else '{}'::jsonb end end
$$;
alter table public.mawatheeq_cases disable trigger user;
update public.mawatheeq_cases set light=mawatheeq_private.trim_case(payload)
 where light ? 'proceduresTrimmed' and mawatheeq_private.expert_case(payload) and not coalesce((light->>'withExperts')::boolean,false);
alter table public.mawatheeq_cases enable trigger user;

-- The accounts set to «experts only» keep it, as the filter {experts: yes}.
update mawatheeq_private.member_access set permissions=(permissions-'caseFilter')||jsonb_build_object('caseFilters','{"experts":"yes"}'::jsonb)
 where permissions->>'caseFilter'='experts';
commit;
