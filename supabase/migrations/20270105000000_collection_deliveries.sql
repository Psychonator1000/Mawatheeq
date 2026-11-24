begin;
-- Which delivery of payment orders each collection file came in (owner, 24 November 2026: «see how this shows here? I want
-- it to also show in tahseel as sections»): the folder of «أوامر الأداء» its order's PDF is in, «تسليم عدد 189 امر اداء
-- رفض اوريدو 13-10-2026». Kept beside the file, not in it, so recording it never makes an open file out of date: set when
-- the app matches a delivery's folder to its files (only where none is recorded yet, unless chosen otherwise), by whoever
-- may change collection files. Safe to run again.
create table if not exists mawatheeq_private.collection_deliveries (
  record_id uuid primary key references mawatheeq_private.department_records(id),
  delivery text not null check (length(btrim(delivery)) between 1 and 200),
  set_at timestamptz not null default now(),
  set_by uuid references mawatheeq_private.accounts(id)
);
alter table mawatheeq_private.collection_deliveries enable row level security;
revoke all on mawatheeq_private.collection_deliveries from public,anon,authenticated;

create or replace function mawatheeq_private.collection_set_delivery(p_token text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=mawatheeq_private.authorize(p_token); a jsonb:=mawatheeq_private.access_for(actor); item jsonb; r mawatheeq_private.department_records%rowtype;
 v_name text:=btrim(coalesce(p_data->>'delivery','')); v_replace boolean:=coalesce((p_data->>'replace')::boolean,false); n integer:=0; k integer;
begin
 perform mawatheeq_private.require_access(mawatheeq_private.has_section(actor,'collections') and coalesce((a->>'canEdit')::boolean,false));
 if length(v_name) not between 1 and 200 then raise exception 'اسم التسليم غير صالح.'; end if;
 if jsonb_typeof(p_data->'items')<>'array' or jsonb_array_length(p_data->'items') not between 1 and 1000 then raise exception 'اختر ملفات.'; end if;
 for item in select * from jsonb_array_elements(p_data->'items') loop
  select * into r from mawatheeq_private.department_records where id=nullif(item#>>'{}','')::uuid;
  perform mawatheeq_private.require_access(r.id is not null and r.workspace='collections' and r.kind='file'
   and mawatheeq_private.department_visible(actor,'collections',r.case_id));
  if v_replace then
   insert into mawatheeq_private.collection_deliveries(record_id,delivery,set_by) values(r.id,v_name,actor)
    on conflict (record_id) do update set delivery=excluded.delivery,set_at=now(),set_by=excluded.set_by
    where mawatheeq_private.collection_deliveries.delivery is distinct from excluded.delivery;
  else
   insert into mawatheeq_private.collection_deliveries(record_id,delivery,set_by) values(r.id,v_name,actor) on conflict (record_id) do nothing;
  end if;
  get diagnostics k=row_count; n:=n+k;
 end loop;
 if n>0 then insert into public.mawatheeq_audit(actor,record_id,action) values(actor,left(v_name,200),'collections_delivery_set'); end if;
 return jsonb_build_object('set',n);
end $$;
revoke all on function mawatheeq_private.collection_set_delivery(text,jsonb) from public,anon,authenticated;

do $$
declare d text; n text;
begin
 -- The collections entry point answers «set_delivery».
 d:=pg_get_functiondef('mawatheeq_private.department_request_collections(text,text,jsonb)'::regprocedure);
 if position('collection_set_delivery' in d)=0 then
  n:=replace(d,$q$return mawatheeq_private.collection_mark_printed(p_token,p_data); end if;$q$,
   $q$return mawatheeq_private.collection_mark_printed(p_token,p_data); end if;
 if p_action='set_delivery' and p_data->>'workspace'='collections' then return mawatheeq_private.collection_set_delivery(p_token,p_data); end if;$q$);
  if n=d then raise exception 'department_request_collections is not as expected'; end if;
  execute n;
 end if;
 -- Each collection file says which delivery it came in.
 d:=pg_get_functiondef('mawatheeq_private.department_json(mawatheeq_private.department_records)'::regprocedure);
 if position('collection_deliveries' in d)=0 then
  n:=replace(d,$q$where cp.record_id=r.id)) else '{}'::jsonb end$q$,
   $q$where cp.record_id=r.id)) else '{}'::jsonb end||case when r.workspace='collections' and r.kind='file' then jsonb_build_object('delivery',
    coalesce((select cd.delivery from mawatheeq_private.collection_deliveries cd where cd.record_id=r.id),'')) else '{}'::jsonb end$q$);
  if n=d then raise exception 'department_json is not as expected'; end if;
  execute n;
 end if;
end $$;
notify pgrst,'reload schema';
commit;
