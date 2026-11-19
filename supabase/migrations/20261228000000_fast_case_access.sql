begin;
-- The office's database at full load (owner, 19 November 2026: «canceling statement due to statement timeout», the
-- day page not opening for colleagues, the database's processor at 99%). Whether an account may see a case read the
-- account's permissions up to six times for each case, and the client list asked it for every client against every
-- case: hundreds of thousands of checks for each page opened by an account limited to some cases. The permissions are
-- now read once per check, the answer stops at the first thing that settles it, and the client list finds the clients
-- of the visible cases in one pass. Same answers as before. Safe to run again.

create or replace function mawatheeq_private.can_case(p_user uuid,p_case text) returns boolean
language plpgsql stable set search_path='' as $$
declare a jsonb:=mawatheeq_private.access_for(p_user); l text;
begin
 -- As can_read_cases: one of the case pages is open to the account.
 if not coalesce((a->'sections') ?| array['overview','cases','clients','deadlines','analytics','verification','work','conflicts'],false) then return false; end if;
 if a->>'caseScope'='all' then return true; end if;
 if coalesce((a->'caseIds') ? p_case,false) then return true; end if;
 -- As lawyer_case: the cases of the lawyers named on the account.
 if coalesce(jsonb_typeof(a->'lawyerNames'),'')<>'array' or a->>'caseScope'<>'selected' then return false; end if;
 -- The case's lawyer as kept beside it (lawyer_norm), not read out of its whole record each time.
 select c.lawyer_norm into l from public.mawatheeq_cases c where c.id=p_case;
 return coalesce(l,'')<>'' and exists(select 1 from jsonb_array_elements_text(a->'lawyerNames') x where mawatheeq_private.normalized(x)=l);
end $$;
revoke all on function mawatheeq_private.can_case(uuid,text) from public,anon,authenticated;

create or replace function mawatheeq_private.client_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid; a jsonb; result jsonb; full_profiles boolean; v_offset integer;
begin
 actor:=mawatheeq_private.authorize(p_token); a:=mawatheeq_private.access_for(actor);
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>2000000 then raise exception 'الطلب غير صالح.'; end if;
 if p_action in ('list','lookup') then
  perform mawatheeq_private.require_access(case when p_action='list' then mawatheeq_private.has_section(actor,'clients') else mawatheeq_private.can_read_cases(actor) end);
  full_profiles:=a->>'caseScope'='all' and mawatheeq_private.has_section(actor,'clients');
  v_offset:=greatest(0,least(coalesce((p_data->>'offset')::integer,0),1000000));
  if full_profiles then
   select coalesce(jsonb_agg(t.payload||jsonb_build_object('id',t.id,'revision',t.revision)),'[]') into result
    from (select e.* from mawatheeq_private.client_entities e where e.merged_into is null order by e.id limit 500 offset v_offset) t;
  else
   -- The clients (and their people) of the cases this account may see, found in one pass over the cases.
   with seen as materialized (
     select c.payload->>'clientEntityId' cid,c.payload->>'clientContactId' pid from public.mawatheeq_cases c
      where coalesce(c.payload->>'clientEntityId','')<>'' and mawatheeq_private.can_case(actor,c.id))
   select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.payload->'name','kind',t.payload->'kind','sector',t.payload->'sector','needsReview',t.payload->'needsReview','notes','','aliases','[]'::jsonb,
     'contacts',(select coalesce(jsonb_agg(jsonb_build_object('id',p->'id','name',p->'name','role',p->'role','phone','','notes','')),'[]') from jsonb_array_elements(t.payload->'contacts') p
       where exists(select 1 from seen s where s.cid=t.id::text and s.pid=p->>'id')))
     ||jsonb_build_object('id',t.id,'revision',t.revision)),'[]') into result
    from (select e.* from mawatheeq_private.client_entities e where e.merged_into is null and e.id::text in (select cid from seen) order by e.id limit 500 offset v_offset) t;
  end if;
  return jsonb_build_object('clients',result,'canMerge',mawatheeq_private.is_owner());
 elsif p_action='save' then
  perform mawatheeq_private.require_access((a->>'canEdit')::boolean and a->>'caseScope'='all' and mawatheeq_private.has_section(actor,'clients'));
 elsif p_action='merge' then
  if not mawatheeq_private.is_owner() then raise exception 'دمج الموكلين متاح لمسؤول المكتب فقط.' using errcode='42501'; end if;
 else raise exception 'العملية المطلوبة غير متاحة.';
 end if;
 return mawatheeq_private.client_request_impl(p_token,p_action,p_data);
end $$;
notify pgrst,'reload schema';
commit;
