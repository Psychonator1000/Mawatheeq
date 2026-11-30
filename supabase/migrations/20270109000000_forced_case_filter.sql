begin;
-- A filter an account cannot step out of (owner, 30 November 2026, for the boss: «for advisors/lawyers we should be able
-- to filter out what they see by force and none changeable filter which means that if we filter things for them they
-- don't even see the filter buttons … "رؤية قضايا الخبراء فقط"»). Chosen in employee setup as «caseFilter»: «experts»
-- lets the account see only the cases that have ever been with the experts (an expert session, the experts as the
-- venue, or a decision naming the experts or the expert). It is kept as the account's own list of cases
-- (caseScope «selected», as client accounts are), so every page and every check of the server applies it as it applies
-- any limited account; a case that goes to the experts later joins the list by itself. Safe to run again.

create or replace function mawatheeq_private.expert_case(p_payload jsonb) returns boolean
language sql immutable set search_path='' as $$
 select exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_payload->'procedures')='array' then p_payload->'procedures' else '[]'::jsonb end) p
  where coalesce(p->>'kind','') ~ 'خبر' or coalesce(p->>'venue','') ~ 'خبراء'
   or coalesce(p->>'decision','') ~ 'خبراء|الخبير' or coalesce(p->>'text','') ~ 'خبراء|الخبير')
$$;
create or replace function mawatheeq_private.expert_case_ids() returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(c.id order by c.id),'[]') from public.mawatheeq_cases c where mawatheeq_private.expert_case(c.payload)
$$;
revoke all on function mawatheeq_private.expert_case(jsonb),mawatheeq_private.expert_case_ids() from public,anon,authenticated;

-- A case that goes to the experts joins the lists of the expert-only accounts («ever»: it stays after).
create or replace function mawatheeq_private.sync_expert_cases() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if mawatheeq_private.expert_case(new.payload) then
  update mawatheeq_private.member_access m set permissions=jsonb_set(m.permissions,'{caseIds}',coalesce(m.permissions->'caseIds','[]')||jsonb_build_array(new.id))
   where m.permissions->>'caseFilter'='experts' and not coalesce((m.permissions->'caseIds') ? new.id,false);
 end if;
 return new;
end $$;
revoke all on function mawatheeq_private.sync_expert_cases() from public,anon,authenticated;
drop trigger if exists expert_account_cases on public.mawatheeq_cases;
create trigger expert_account_cases after insert or update of payload on public.mawatheeq_cases for each row execute function mawatheeq_private.sync_expert_cases();

-- Saving an account: «caseFilter» kept on top of everything the other steps keep, and for «experts» the case list made
-- the expert cases (whatever else was chosen for its cases). Any other value, or none, removes the filter.
do $$
begin
 if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='mawatheeq_private' and p.proname='save_access_unfiltered') then
  alter function mawatheeq_private.save_access(uuid,jsonb,integer) rename to save_access_unfiltered;
 end if;
end $$;
create or replace function mawatheeq_private.save_access(p_user uuid,p_permissions jsonb,p_revision integer) returns jsonb
language plpgsql set search_path='' as $$
declare f text; p jsonb:=p_permissions; result jsonb;
begin
 f:=case when jsonb_typeof(p)='object' and p->>'caseFilter'='experts' then 'experts' else '' end;
 -- Nothing else opens cases to it: no lawyer names, no hand-picked cases.
 if f='experts' then p:=(p-'lawyerNames')||jsonb_build_object('caseScope','selected','caseIds','[]'::jsonb); end if;
 if jsonb_typeof(p)='object' then p:=p-'caseFilter'; end if;
 result:=mawatheeq_private.save_access_unfiltered(p_user,p,p_revision);
 if f='experts' then
  update mawatheeq_private.member_access set permissions=(permissions-'lawyerNames')||jsonb_build_object('caseFilter','experts','caseScope','selected','caseIds',mawatheeq_private.expert_case_ids())
   where user_id=p_user returning permissions||jsonb_build_object('revision',revision) into result;
  update mawatheeq_private.access_changes set after_permissions=coalesce(after_permissions,'{}'::jsonb)||jsonb_build_object('caseFilter','experts')
   where id=(select max(id) from mawatheeq_private.access_changes where user_id=p_user);
 end if;
 return result;
end $$;
revoke all on function mawatheeq_private.save_access(uuid,jsonb,integer),mawatheeq_private.save_access_unfiltered(uuid,jsonb,integer) from public,anon,authenticated;
commit;
