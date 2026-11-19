begin;
-- Who made a case and who changed it last (owner, 19 November 2026: «tell who created the files and who made each change
-- somewhere»), shown on the case's own panel. Read from the case's change log, which already records each save with
-- its account; a case from before the log or from an import has no maker to name. Only for someone who may see the case.
-- Safe to run again.
create or replace function mawatheeq_private.case_authors(p_token text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=mawatheeq_private.authorize(p_token); v_case text:=p_data->>'caseId'; first_row record; last_row record; n integer;
begin
 if v_case is null or not exists(select 1 from public.mawatheeq_cases where id=v_case) then raise exception 'احفظ القضية أولاً.'; end if;
 if not mawatheeq_private.can_case(actor,v_case) then raise exception 'لا تملك صلاحية هذه القضية.' using errcode='42501'; end if;
 select t.created_at at_, t.before_payload is null made, coalesce(nullif(a.display_name,''),a.username) by_ into first_row
  from mawatheeq_private.case_changes t left join mawatheeq_private.accounts a on a.id=t.actor_id where t.case_id=v_case order by t.id limit 1;
 select t.created_at at_, coalesce(nullif(a.display_name,''),a.username) by_ into last_row
  from mawatheeq_private.case_changes t left join mawatheeq_private.accounts a on a.id=t.actor_id where t.case_id=v_case order by t.id desc limit 1;
 select count(*) into n from mawatheeq_private.case_changes where case_id=v_case;
 return jsonb_build_object(
  'created',case when first_row.made then jsonb_build_object('by',coalesce(first_row.by_,''),'at',first_row.at_) end,
  'since',first_row.at_,
  'updated',case when last_row.at_ is not null then jsonb_build_object('by',coalesce(last_row.by_,''),'at',last_row.at_) end,
  'changes',n);
end $$;
revoke all on function mawatheeq_private.case_authors(text,jsonb) from public,anon,authenticated;

do $$
declare d text; n text;
begin
 d:=pg_get_functiondef('mawatheeq_private.office_request(text,text,jsonb)'::regprocedure);
 if position('case_authors' in d)>0 then return; end if;
 n:=regexp_replace(d,'(\n)begin(\r?\n)',E'\\1begin\\2 if p_action=''case_authors'' then return mawatheeq_private.case_authors(p_token,p_data); end if;\\2');
 if n=d then raise exception 'office_request is not as expected'; end if;
 execute n;
end $$;
notify pgrst,'reload schema';
commit;
