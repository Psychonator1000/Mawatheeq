begin;
-- The first sitting's papers (owner, 23 December 2026: «when creating a sitting, the first sitting note and hafza should
-- be automatically made, hafza will be made according to the dawa. second sittings and so on are entered by hand»).
-- `first_sitting` gives whoever may see the case what its bundle is written from: which papers the case has already, and
-- the payment orders its claim came from, in التحصيل. An order is the case's when it is linked to it, or when the same
-- client's claim names its contract number (or the order's automatic number) and the debtor's name agrees.
-- `refused` is what the order itself says (its refusal date), or the delivery it came in («… امر اداء رفض …»).
-- Safe to run again.
create or replace function mawatheeq_private.sitting_company(p_name text) returns text
language sql immutable set search_path='' as $$
 select case when p_name ~* 'stc|الكويتي[ةه]' and p_name ~ 'ت' and p_name ~* 'stc|[اإ]تصالات' then 'stc' when p_name ~* 'zain|زين' then 'zain'
  when p_name ~* 'ooredoo|اوريدو|الوطني[ةه] للاتصالات' then 'ooredoo' else btrim(mawatheeq_private.norm_search(coalesce(p_name,''))) end;
$$;
create or replace function mawatheeq_private.sitting_name(p_name text) returns text[]
language sql immutable set search_path='' as $$
 select array(select distinct w from unnest(string_to_array(regexp_replace(translate(mawatheeq_private.norm_search(coalesce(p_name,'')),'ىیک','ييك'),'(^|\s)(عبد|ابو)\s+','\1\2','g'),' ')) w where length(w)>1);
$$;
create or replace function mawatheeq_private.sitting_digits(p text) returns text
language sql immutable set search_path='' as $$
 select replace(translate(coalesce(p,''),'٠١٢٣٤٥٦٧٨٩','0123456789'),'.','');
$$;
create or replace function mawatheeq_private.first_sitting(p_case text) returns jsonb
language sql stable set search_path='' as $$
 with c as (
  select id,mawatheeq_private.sitting_digits(payload->>'subject') s,mawatheeq_private.sitting_name(payload->>'opponent') who,
   mawatheeq_private.sitting_company(coalesce(nullif(payload->>'clientEntityName',''),payload->>'client')) co,
   coalesce(payload->>'clientEntityId','') entity
  from public.mawatheeq_cases where id=p_case),
 f as materialized (
  select r.id,r.case_id,r.payload p,r.updated_at,regexp_replace(mawatheeq_private.sitting_digits(r.payload->>'account'),'\D','','g') account,
   regexp_replace(mawatheeq_private.sitting_digits(r.payload->>'orderAuto'),'\D','','g') auto
  from mawatheeq_private.department_records r where r.workspace='collections' and r.kind='file' and not r.archived),
 hit as (
  select f.*,f.case_id is not distinct from c.id linked from f,c
  where f.case_id=c.id or (f.case_id is null
   and ((length(f.account)>=5 and c.s ~ ('(^|\D)'||f.account||'(\D|$)')) or (length(f.auto)>=8 and c.s ~ ('(^|\D)'||f.auto||'(\D|$)')))
   and (mawatheeq_private.sitting_company(f.p->>'company')=c.co or (c.entity<>'' and f.p->>'clientEntityId'=c.entity))
   and (select count(*) from unnest(mawatheeq_private.sitting_name(f.p->>'defendant')) w where w=any(c.who))>=2)),
 one as (select distinct on (coalesce(nullif(account,''),id::text)) * from hit
  where linked or not exists(select 1 from hit h where h.linked) order by coalesce(nullif(account,''),id::text),updated_at desc)
 select jsonb_build_object(
  'has',coalesce((select jsonb_agg(jsonb_build_object('kind',x.kind,'sittingDate',x.sitting_date)) from mawatheeq_private.case_papers x where x.case_id=p_case and x.kind in ('note','bundle')),'[]'::jsonb),
  'orders',coalesce((select jsonb_agg(jsonb_build_object('refused',coalesce(p->>'rejectedDate','')<>'' or exists(select 1 from mawatheeq_private.collection_deliveries d where d.record_id=one.id and d.delivery like '%رفض%'))
    ||(select jsonb_object_agg(k,coalesce(p->k,'""'::jsonb)) from unnest(array['account','phone','amount','statementDate','demandDate','rejectedDate','orderNumber','receiptDate','defendant','defendantGender']) k)
    ||jsonb_build_object('evidence',case when jsonb_typeof(p->'evidence')='array' then p->'evidence' else '[]'::jsonb end) order by account)
   from (select * from one limit 6) one),'[]'::jsonb));
$$;
revoke all on function mawatheeq_private.sitting_company(text),mawatheeq_private.sitting_name(text),mawatheeq_private.sitting_digits(text),mawatheeq_private.first_sitting(text) from public,anon,authenticated;
do $$
declare def text; old text:=$o$when 'get' then$o$;
begin
 def:=pg_get_functiondef('mawatheeq_private.paper_request(text,text,jsonb)'::regprocedure);
 if position('''first_sitting''' in def)=0 then
  if position(old in def)=0 then raise exception 'paper_request is not as expected'; end if;
  execute replace(def,old,$n$when 'first_sitting' then
  v_case:=p_data->>'caseId';
  perform mawatheeq_private.require_access(mawatheeq_private.can_case(actor,v_case));
  return mawatheeq_private.first_sitting(v_case);
 $n$||old);
 end if;
end $$;
commit;
