-- A second lawyer on a case (owner, 8 December 2026: «add 2 lawyers as an option because sometimes we need two lawyers
-- to work on it»), kept in payload.lawyer2. Whoever sees the cases of a lawyer named on the case sees it by either name,
-- and the register's lawyer filter finds it by either. Whether the first is a lawyer or an advisor is payload.lawyerRole
-- («مستشار» or empty), which only changes the label the case shows. Safe to run again.
alter table public.mawatheeq_cases add column if not exists lawyer2_norm text not null default '';
create index if not exists mawatheeq_cases_lawyer2_norm_idx on public.mawatheeq_cases(lawyer2_norm) where lawyer2_norm<>'';

create or replace function mawatheeq_private.case_light() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' or new.payload is distinct from old.payload or new.light is null then
  new.light:=mawatheeq_private.trim_case(new.payload);
  new.lawyer_norm:=coalesce(mawatheeq_private.normalized(new.payload->>'lawyer'),'');
  new.lawyer2_norm:=coalesce(mawatheeq_private.normalized(new.payload->>'lawyer2'),'');
 end if;
 return new;
end $$;

-- A case is open to an account limited to some lawyers' cases when either lawyer is one of them.
create or replace function mawatheeq_private.can_case(p_user uuid, p_case text) returns boolean language plpgsql stable set search_path='' as $$
declare a jsonb:=mawatheeq_private.access_for(p_user); l text; l2 text;
begin
 if not coalesce((a->'sections') ?| array['overview','cases','clients','deadlines','analytics','verification','work','conflicts'],false) then return false; end if;
 if a->>'caseScope'='all' then return true; end if;
 if coalesce((a->'caseIds') ? p_case,false) then return true; end if;
 if coalesce(jsonb_typeof(a->'lawyerNames'),'')<>'array' or a->>'caseScope'<>'selected' then return false; end if;
 select c.lawyer_norm,c.lawyer2_norm into l,l2 from public.mawatheeq_cases c where c.id=p_case;
 return exists(select 1 from jsonb_array_elements_text(a->'lawyerNames') x
  where (coalesce(l,'')<>'' and mawatheeq_private.normalized(x)=l) or (coalesce(l2,'')<>'' and mawatheeq_private.normalized(x)=l2));
end $$;

create or replace function mawatheeq_private.lawyer_case(p_user uuid, p_case text) returns boolean language sql stable set search_path='' as $$
 select coalesce(jsonb_typeof(mawatheeq_private.access_for(p_user)->'lawyerNames')='array'
  and mawatheeq_private.access_for(p_user)->>'caseScope'='selected'
  and exists(select 1 from public.mawatheeq_cases c where c.id=p_case and exists(
   select 1 from jsonb_array_elements_text(mawatheeq_private.access_for(p_user)->'lawyerNames') x
   where (c.lawyer_norm<>'' and mawatheeq_private.normalized(x)=c.lawyer_norm) or (c.lawyer2_norm<>'' and mawatheeq_private.normalized(x)=c.lawyer2_norm))),false);
$$;

do $$
declare f text; d text;
 old_s text:=$q$c.lawyer_norm<>'' and c.lawyer_norm=any(v_names)$q$;
 new_s text:=$q$(c.lawyer_norm<>'' and c.lawyer_norm=any(v_names) or c.lawyer2_norm<>'' and c.lawyer2_norm=any(v_names))$q$;
 old_f text:=$q$coalesce(nullif(mawatheeq_private.js_trim(p->>'lawyer'),''),'-')=f->>'lawyerName')$q$;
 new_f text:=$q$(coalesce(nullif(mawatheeq_private.js_trim(p->>'lawyer'),''),'-')=f->>'lawyerName' or mawatheeq_private.js_trim(p->>'lawyer2')=f->>'lawyerName'))$q$;
begin
 foreach f in array array['mawatheeq_private.local_request_register(text,text,jsonb)','mawatheeq_private.local_request_view(text,text,jsonb)','mawatheeq_private.case_list_request(text,jsonb)'] loop
  d:=pg_get_functiondef(f::regprocedure);
  if position(old_s in d)>0 and position('lawyer2_norm' in d)=0 then execute replace(d,old_s,new_s);
  elsif position('lawyer2_norm' in d)=0 then raise exception '% is not as expected',f;
  end if;
 end loop;
 d:=pg_get_functiondef('mawatheeq_private.case_fits(jsonb,mawatheeq_private.case_list,jsonb)'::regprocedure);
 if position(old_f in d)>0 then execute replace(d,old_f,new_f);
 elsif position($q$p->>'lawyer2'$q$ in d)=0 then raise exception 'case_fits is not as expected';
 end if;
end $$;
