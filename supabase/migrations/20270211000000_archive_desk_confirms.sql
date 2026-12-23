begin;
-- The archive confirms by itself, and hands files out by sitting (owner, 23 December 2026).
-- * A file is asked for in a meeting, or comes back with someone else: the archive records that it handed the file over
--   («confirm_handover», or a sheet sent as already «delivered») and that it is back («approve_return», as before),
--   without waiting for the other person to press anything. The hand-out keeps who confirmed it (receivedBy), and its
--   holder sees that name; a return can name who brought the file back (broughtBy).
-- * Some shelves hold files by the dates of their sittings, a month or a period each, and are emptied for the next one when
--   it ends. A place keeps which it is (shelfKind 'sittings', dateFrom, dateTo; empty is an ordinary cases shelf), and
--   each file on the handover sheet says which kind of shelf it was taken from (fromShelf 'sittings' with the sitting's
--   date, or 'cases'), kept on the hand-out itself so it goes back where it belongs.
-- * «sittings»: the sittings of the cases this archive account sees between two dates (day, time, court, who attends),
--   from the cases' latest sitting and the office calendar, as «ترحيل الجلسات» and the calendar read them.
-- Safe to run again.

do $$ begin
 if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='mawatheeq_private' and p.proname='archive_request_cleared') then
  alter function mawatheeq_private.archive_request(text,text,jsonb) rename to archive_request_cleared;
 end if;
end $$;

-- Places keep their kind of shelf and its dates.
create or replace function mawatheeq_private.archive_payload(k text,p jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare result jsonb; f text;
begin
 if k='location' then
  result:=mawatheeq_private.department_fields(p,array['code','name','cabinet','shelf','box','capacity','notes','position','shelfKind','dateFrom','dateTo']);
  if result->>'shelfKind' not in ('','sittings') then raise exception 'حدد نوع الرف: قضايا أو جلسات.'; end if;
  if result->>'shelfKind'='sittings' then
   perform mawatheeq_private.department_date(result->>'dateFrom',true); perform mawatheeq_private.department_date(result->>'dateTo',true);
   if result->>'dateTo'<result->>'dateFrom' then raise exception 'نهاية فترة الرف تسبق بدايتها.'; end if;
  else result:=result||'{"dateFrom":"","dateTo":""}'::jsonb;
  end if;
  if result->>'position'<>'' and result->>'position' !~ '^[0-9]{1,6}$' then raise exception 'ترتيب الخزانة رقم صحيح.'; end if;
  if length(result->>'code') not between 1 and 40 or length(result->>'name') not between 1 and 200 then raise exception 'أكمل رمز الموقع واسمه.'; end if;
  if result->>'capacity'<>'' and result->>'capacity' !~ '^[0-9]{1,5}$' then raise exception 'السعة عدد ملفات صحيح.'; end if;
  foreach f in array array['cabinet','shelf','box'] loop if length(result->>f)>40 then raise exception 'راجع الخزانة والرف والصندوق.'; end if; end loop;
 elsif k='file' then
  result:=mawatheeq_private.department_fields(p,array['number','title','type','volume','pages','locationId','originals','confidential','intakeDate','retentionUntil','notes','contents']);
  if length(result->>'number') not between 1 and 40 or result->>'number' !~ '^[A-Za-z0-9./ $+%-]+$' then raise exception 'رقم الأرشيف أحرف لاتينية وأرقام وشرطة فقط.'; end if;
  if length(result->>'title') not between 1 and 300 or length(result->>'type') not between 1 and 100 or length(result->>'volume')>40 then raise exception 'أكمل عنوان الملف ونوعه.'; end if;
  if result->>'pages'<>'' and result->>'pages' !~ '^[0-9]{1,6}$' then raise exception 'عدد الأوراق رقم صحيح.'; end if;
  if length(result->>'contents')>4000 then raise exception 'قائمة محتويات الملف طويلة جداً.'; end if;
  if result->>'originals' not in ('yes','no') or result->>'confidential' not in ('yes','no') then raise exception 'حدد الأصول والسرية.'; end if;
  perform mawatheeq_private.department_date(result->>'intakeDate'); perform mawatheeq_private.department_date(result->>'retentionUntil');
 elsif k='movement' then
  result:=mawatheeq_private.department_fields(p,array['type','date','holder','holderId','purpose','dueDate','locationId','notes']);
  if result->>'type' not in ('checkout','court','client','return','move','audit') then raise exception 'اختر نوع الحركة.'; end if;
  perform mawatheeq_private.department_date(result->>'date',true); perform mawatheeq_private.department_date(result->>'dueDate');
  if result->>'type' in ('checkout','court','client') and length(result->>'holder') not between 1 and 200 then raise exception 'حدد مستلم الملف.'; end if;
  if result->>'dueDate'<>'' and result->>'dueDate'<result->>'date' then raise exception 'موعد الإعادة يسبق تاريخ التسليم.'; end if;
  if result->>'type'='move' and result->>'locationId'='' then raise exception 'اختر الموقع الجديد.'; end if;
  if length(result->>'holder')>200 or length(result->>'purpose')>500 then raise exception 'النص طويل جداً.'; end if;
 elsif k='request' then
  result:=mawatheeq_private.department_fields(p,array['requester','requesterId','neededBy','purpose','status','notes','decisionNote']);
  if length(result->>'requester') not between 1 and 200 or result->>'status' not in ('pending','ready','done','declined') then raise exception 'أكمل اسم طالب الملف وحالة الطلب.'; end if;
  perform mawatheeq_private.department_date(result->>'neededBy');
  if result->>'status'='declined' and result->>'decisionNote'='' then raise exception 'دوّن سبب الاعتذار عن الطلب.'; end if;
 else raise exception 'نوع السجل غير متاح.';
 end if;
 foreach f in array array['holderId','requesterId','locationId'] loop
  if result ? f and result->>f<>'' and result->>f !~ '^[0-9a-f-]{36}$' then raise exception 'مرجع غير صالح: %.',f; end if;
 end loop;
 return result;
end $$;

-- Fields the server adds to a movement just made: part of the same entry in the change log.
create or replace function mawatheeq_private.archive_stamp(p_id uuid,p_patch jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare m mawatheeq_private.department_records%rowtype;
begin
 update mawatheeq_private.department_records set payload=payload||p_patch where id=p_id returning * into m;
 update mawatheeq_private.department_changes set after_record=mawatheeq_private.department_json(m)
  where id=(select max(id) from mawatheeq_private.department_changes where record_id=m.id);
 return mawatheeq_private.department_json(m);
end $$;

create or replace function mawatheeq_private.archive_request(p_token text,p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid; result jsonb; item jsonb; v_out jsonb:='[]'; v_patch jsonb; v_name text; v_id uuid; v_from text; v_to text; v_text text;
 v_delivered boolean; i integer; m mawatheeq_private.department_records%rowtype; f mawatheeq_private.department_records%rowtype;
begin
 if p_action='sittings' then
  actor:=mawatheeq_private.authorize(p_token);
  perform mawatheeq_private.require_access(mawatheeq_private.has_section(actor,'archive'));
  v_from:=coalesce(p_data->>'from',''); v_to:=coalesce(p_data->>'to','');
  perform mawatheeq_private.department_date(v_from,true); perform mawatheeq_private.department_date(v_to,true);
  if v_to<v_from then raise exception 'بداية الفترة بعد نهايتها.'; end if;
  return (with own as materialized (
    -- What the case's latest sitting (or its filing) was adjourned to. The dates are narrowed first and access checked last:
    -- asked of every case, access alone took nine seconds.
    select k.id,s.e->>'followup' as day,coalesce(s.e->>'nextTime','') as at,coalesce(nullif(s.e->>'court',''),c.payload->>'court','') as court,coalesce(c.payload->>'lawyer','') as lawyer
    from mawatheeq_private.case_list k join public.mawatheeq_cases c on c.id=k.id
    cross join lateral (select e from jsonb_array_elements(case when jsonb_typeof(c.payload->'procedures')='array' then c.payload->'procedures' else '[]' end) with ordinality x(e,n)
      where e->>'kind' in ('جلسة','جلسة خبراء','قيد الدعوى') order by coalesce(e->>'date','') desc,n desc limit 1) s
    where k.workflow='' and not k.archived and exists(select 1 from unnest(k.followups) d where d between v_from and v_to) and s.e->>'followup' between v_from and v_to
   ), booked as materialized (
    select distinct on (w.payload->>'caseId',w.payload->>'dueDate') w.payload->>'caseId' as id,w.payload->>'dueDate' as day,coalesce(w.payload->>'dueTime','') as at,
     coalesce(w.payload->>'location','') as place,coalesce(w.payload->>'assigneeId','') as who
    from mawatheeq_private.work_items w where w.payload->>'kind'='hearing' and coalesce(w.payload->>'status','') not in ('cancelled','done')
     and w.payload->>'dueDate' between v_from and v_to and coalesce(w.payload->>'caseId','')<>''
    order by w.payload->>'caseId',w.payload->>'dueDate',w.updated_at desc
   ), days as materialized (
    select coalesce(o.id,b.id) as id,coalesce(o.day,b.day) as day,coalesce(nullif(b.at,''),o.at,'') as at,coalesce(nullif(o.court,''),nullif(b.place,''),c.payload->>'court','') as court,
     coalesce(c.payload->>'lawyer','') as lawyer,coalesce(b.who,'') as who
    from own o full join booked b on b.id=o.id and b.day=o.day join mawatheeq_private.case_list v on v.id=coalesce(o.id,b.id) and v.workflow='' and not v.archived join public.mawatheeq_cases c on c.id=v.id
   )
   select coalesce(jsonb_agg(jsonb_build_object('caseId',d.id,'date',d.day,'time',d.at,'court',d.court,'lawyer',d.lawyer,'assigneeId',d.who) order by d.day,d.at,d.id),'[]')
   from days d where mawatheeq_private.department_visible_with((select mawatheeq_private.access_for(actor)),actor,'archive',d.id));
 elsif p_action='confirm_handover' then
  if jsonb_typeof(p_data->'movementIds') is distinct from 'array' or jsonb_array_length(p_data->'movementIds') not between 1 and 200 then raise exception 'اختر ملفاً واحداً على الأقل.'; end if;
  for v_id in select distinct x::uuid from jsonb_array_elements_text(p_data->'movementIds') x order by 1 loop
   select * into m from mawatheeq_private.department_records where id=v_id and workspace='archive' and kind='movement';
   if m.id is null then raise exception 'اختر ملف أرشيف.'; end if;
   actor:=mawatheeq_private.archive_editor(p_token,m.subject_id);
   perform pg_advisory_xact_lock(hashtext('archive-file-'||m.subject_id::text));
   select * into f from mawatheeq_private.department_records where id=m.subject_id;
   select * into m from mawatheeq_private.department_records where id=v_id for update;
   if (mawatheeq_private.archive_state(f.id)->>'lastId')::uuid is distinct from m.id or m.payload->>'type'<>'checkout' or coalesce(m.payload->>'receipt','')<>'pending' then
    raise exception 'الملف % لم يعد بانتظار تأكيد الاستلام. أعد التحميل.',f.payload->>'number' using errcode='40001';
   end if;
   select coalesce(nullif(display_name,''),username) into v_name from mawatheeq_private.accounts where id=actor;
   v_out:=v_out||mawatheeq_private.archive_patch(m.id,jsonb_build_object('receipt','received','receivedAt',mawatheeq_private.archive_now(),'receivedBy',v_name),actor);
  end loop;
  return v_out;
 elsif p_action='dispatch' then
  if jsonb_typeof(p_data->'items')='array' then
   for item in select * from jsonb_array_elements(p_data->'items') loop
    if coalesce(item->>'fromShelf','') not in ('','sittings','cases') then raise exception 'حدد مصدر الملف: رف الجلسات أو رف القضايا.'; end if;
    perform mawatheeq_private.department_date(coalesce(item->>'sittingDate',''));
   end loop;
  end if;
  result:=mawatheeq_private.archive_request_cleared(p_token,p_action,p_data);
  v_delivered:=coalesce(p_data->>'delivered','')='true';
  for i in 0..jsonb_array_length(result->'movements')-1 loop
   item:=p_data->'items'->i; v_id:=(result->'movements'->i->>'id')::uuid; v_patch:='{}';
   if coalesce(item->>'fromShelf','')<>'' then
    v_patch:=jsonb_build_object('fromShelf',item->>'fromShelf','sittingDate',case when item->>'fromShelf'='sittings' then coalesce(item->>'sittingDate','') else '' end);
   end if;
   if v_delivered then
    select coalesce(nullif(a.display_name,''),a.username) into v_name from mawatheeq_private.department_records r join mawatheeq_private.accounts a on a.id=r.created_by where r.id=v_id;
    v_patch:=v_patch||jsonb_build_object('receipt','received','receivedAt',mawatheeq_private.archive_now(),'receivedBy',v_name);
   end if;
   if v_patch<>'{}'::jsonb then result:=jsonb_set(result,array['movements',i::text],mawatheeq_private.archive_stamp(v_id,v_patch)); end if;
  end loop;
  return result;
 elsif p_action='approve_return' then
  v_text:=btrim(coalesce(p_data->>'broughtBy',''));
  if length(v_text)>200 then raise exception 'النص طويل جداً.'; end if;
  result:=mawatheeq_private.archive_request_cleared(p_token,p_action,p_data);
  if v_text<>'' then result:=mawatheeq_private.archive_stamp((result->>'id')::uuid,jsonb_build_object('broughtBy',v_text)); end if;
  return result;
 end if;
 result:=mawatheeq_private.archive_request_cleared(p_token,p_action,p_data);
 if p_action='desk_mine' then
  return jsonb_set(result,'{holding}',(select coalesce(jsonb_agg(h||jsonb_build_object('receivedBy',coalesce(x.payload->>'receivedBy',''),'fromShelf',coalesce(x.payload->>'fromShelf',''),
    'sittingDate',coalesce(x.payload->>'sittingDate','')) order by n),'[]') from jsonb_array_elements(result->'holding') with ordinality e(h,n)
   left join mawatheeq_private.department_records x on x.id=(h->>'movementId')::uuid));
 elsif p_action='desk_journeys' then
  return jsonb_set(result,'{handouts}',(select coalesce(jsonb_agg(h||jsonb_build_object('receivedBy',coalesce(x.payload->>'receivedBy',''),'fromShelf',coalesce(x.payload->>'fromShelf',''),
    'sittingDate',coalesce(x.payload->>'sittingDate',''),'steps',(select coalesce(jsonb_agg(s||jsonb_build_object('broughtBy',coalesce(y.payload->>'broughtBy','')) order by k),'[]')
     from jsonb_array_elements(h->'steps') with ordinality q(s,k) left join mawatheeq_private.department_records y on y.id=(s->>'id')::uuid)) order by n),'[]')
   from jsonb_array_elements(result->'handouts') with ordinality e(h,n) left join mawatheeq_private.department_records x on x.id=(h->>'movementId')::uuid));
 end if;
 return result;
end $$;

revoke all on function mawatheeq_private.archive_payload(text,jsonb),mawatheeq_private.archive_stamp(uuid,jsonb),mawatheeq_private.archive_request(text,text,jsonb),mawatheeq_private.archive_request_cleared(text,text,jsonb) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
