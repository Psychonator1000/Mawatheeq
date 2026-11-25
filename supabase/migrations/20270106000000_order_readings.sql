begin;
-- A delivery's payment orders read by several office computers at once (owner, 25 November 2026: «this is truly
-- unacceptable. the reason we made the app was to make it flexible to use and faster to work with … if you're going to
-- sacrifice quality then I'd rather not»): the orders to read wait here, by delivery (its folder of «أوامر الأداء») and
-- file name; each computer that helps takes the next one nobody is reading, reads it the very same way and saves it, and
-- says how it went. One taken by a computer that stopped answering is free again after 15 minutes; after three such
-- tries it is told as not read. Only who may change collection files adds, takes or reports. Safe to run again.
create table if not exists mawatheeq_private.order_readings (
  id uuid primary key default gen_random_uuid(),
  delivery text not null check (length(btrim(delivery)) between 1 and 200),
  file_name text not null check (length(file_name) between 1 and 300),
  status text not null default 'waiting' check (status in ('waiting','taken','done','failed')),
  device text check (length(device) <= 64),
  taken_by uuid references mawatheeq_private.accounts(id),
  taken_until timestamptz,
  tries integer not null default 0,
  outcome text check (outcome in ('made','completed','same')),
  error text check (length(error) <= 500),
  added_by uuid references mawatheeq_private.accounts(id),
  added_at timestamptz not null default now(),
  done_at timestamptz,
  unique (delivery, file_name)
);
create index if not exists order_readings_open on mawatheeq_private.order_readings(added_at) where status in ('waiting','taken');
alter table mawatheeq_private.order_readings enable row level security;
revoke all on mawatheeq_private.order_readings from public,anon,authenticated;

create or replace function mawatheeq_private.collection_order_reading(p_token text,p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=mawatheeq_private.authorize(p_token); a jsonb:=mawatheeq_private.access_for(actor); r mawatheeq_private.order_readings%rowtype;
 v_delivery text:=btrim(coalesce(p_data->>'delivery','')); v_device text:=left(btrim(coalesce(p_data->>'device','')),64); n integer:=0; k integer; f jsonb;
begin
 perform mawatheeq_private.require_access(mawatheeq_private.has_section(actor,'collections') and coalesce((a->>'canEdit')::boolean,false));
 if p_action='reading_add' then
  -- The orders of a delivery to read; one already waiting, being read or read stays as it is, one not read is tried again.
  if length(v_delivery) not between 1 and 200 then raise exception 'اسم التسليم غير صالح.'; end if;
  if jsonb_typeof(p_data->'files')<>'array' or jsonb_array_length(p_data->'files') not between 1 and 1000 then raise exception 'اختر أوامر.'; end if;
  for f in select * from jsonb_array_elements(p_data->'files') loop
   if jsonb_typeof(f)<>'string' or length(f#>>'{}') not between 1 and 300 or f#>>'{}' !~* '\.pdf$' or f#>>'{}' ~ '[/\\]' then raise exception 'اسم أمر غير صالح.'; end if;
   insert into mawatheeq_private.order_readings(delivery,file_name,added_by) values(v_delivery,f#>>'{}',actor)
    on conflict (delivery,file_name) do update set status='waiting',tries=0,error=null,outcome=null,taken_by=null,taken_until=null,device=null,done_at=null,added_by=excluded.added_by,added_at=now()
    where mawatheeq_private.order_readings.status='failed';
   get diagnostics k=row_count; n:=n+k;
  end loop;
  if n>0 then insert into public.mawatheeq_audit(actor,record_id,action) values(actor,left(v_delivery,200),'collections_reading_added'); end if;
  return jsonb_build_object('added',n);
 elsif p_action='reading_take' then
  if length(v_device)=0 then raise exception 'جهاز غير معروف.'; end if;
  -- Tried three times by computers that stopped answering: told as not read.
  update mawatheeq_private.order_readings set status='failed',error='انقطعت قراءته على الأجهزة ثلاث مرات.',taken_until=null,done_at=now()
   where status='taken' and taken_until<now() and tries>=3;
  -- The next order nobody is reading: waiting, or taken by a computer whose time ran out; the oldest delivery first.
  select * into r from mawatheeq_private.order_readings where (status='waiting' or (status='taken' and taken_until<now()))
   and (v_delivery='' or delivery=v_delivery) order by added_at,delivery,file_name limit 1 for update skip locked;
  if r.id is null then return jsonb_build_object('id',null); end if;
  update mawatheeq_private.order_readings set status='taken',taken_by=actor,device=v_device,taken_until=now()+interval '15 minutes',tries=tries+1 where id=r.id;
  return jsonb_build_object('id',r.id,'delivery',r.delivery,'file',r.file_name);
 elsif p_action in ('reading_done','reading_release') then
  select * into r from mawatheeq_private.order_readings where id=nullif(p_data->>'id','')::uuid for update;
  if r.id is null then raise exception 'الأمر غير موجود.'; end if;
  -- Read and saved by another computer meanwhile: nothing to change.
  if r.status='done' then return jsonb_build_object('ok',true); end if;
  if p_action='reading_release' then
   -- Given back unread (the computer stopped helping, or could not fetch it): free for the next one, its tries kept.
   if r.status='taken' then update mawatheeq_private.order_readings set status='waiting',taken_by=null,device=null,taken_until=null where id=r.id; end if;
  elsif p_data ? 'error' then
   update mawatheeq_private.order_readings set status='failed',error=left(coalesce(nullif(btrim(p_data->>'error'),''),'تعذرت القراءة.'),500),taken_until=null,done_at=now() where id=r.id;
  else
   if coalesce(p_data->>'outcome','') not in ('made','completed','same') then raise exception 'نتيجة غير صالحة.'; end if;
   update mawatheeq_private.order_readings set status='done',outcome=p_data->>'outcome',error=null,taken_until=null,done_at=now() where id=r.id;
  end if;
  return jsonb_build_object('ok',true);
 elsif p_action='reading_state' then
  -- Each delivery being read, or read in the last day: how many are left, being read (on how many computers), read and
  -- not read; with one delivery named, its orders too.
  return jsonb_build_object('deliveries',(select coalesce(jsonb_agg(x.o order by x.first),'[]'::jsonb) from (
    select min(added_at) first,jsonb_build_object('delivery',delivery,
     'waiting',count(*) filter (where status='waiting' or (status='taken' and taken_until<now())),
     'reading',count(*) filter (where status='taken' and taken_until>=now()),
     'computers',count(distinct device) filter (where status='taken' and taken_until>=now()),
     'done',count(*) filter (where status='done'),'failed',count(*) filter (where status='failed')) o
    from mawatheeq_private.order_readings group by delivery
    having count(*) filter (where status in ('waiting','taken'))>0 or max(done_at)>now()-interval '1 day') x),
   'files',case when v_delivery='' then '[]'::jsonb else (select coalesce(jsonb_agg(jsonb_build_object('file',file_name,'status',
     case when status='taken' and taken_until<now() then 'waiting' else status end,'error',error) order by file_name),'[]'::jsonb)
    from mawatheeq_private.order_readings where delivery=v_delivery) end);
 end if;
 raise exception 'طلب غير معروف.';
end $$;
revoke all on function mawatheeq_private.collection_order_reading(text,text,jsonb) from public,anon,authenticated;

do $$
declare d text; n text;
begin
 -- The collections entry point answers «reading_add», «reading_take», «reading_done», «reading_release», «reading_state».
 d:=pg_get_functiondef('mawatheeq_private.department_request_collections(text,text,jsonb)'::regprocedure);
 if position('collection_order_reading' in d)=0 then
  n:=replace(d,$q$return mawatheeq_private.collection_set_delivery(p_token,p_data); end if;$q$,
   $q$return mawatheeq_private.collection_set_delivery(p_token,p_data); end if;
 if p_action in ('reading_add','reading_take','reading_done','reading_release','reading_state') and p_data->>'workspace'='collections' then return mawatheeq_private.collection_order_reading(p_token,p_action,p_data); end if;$q$);
  if n=d then raise exception 'department_request_collections is not as expected'; end if;
  execute n;
 end if;
end $$;
notify pgrst,'reload schema';
commit;
