begin;
-- Task tools (owner, 12 December 2026, after the office's management asked for a work-management program's features):
-- each task can remind its person some days before it is due, carry a checklist whose ticked share is its progress, and
-- hold its own attachments.

-- 1. The save keeps the reminder (0 to 30 days before; 1 when not given) and the checklist (30 lines at most).
do $$
declare d text := pg_get_functiondef('mawatheeq_private.office_request_impl(text,text,jsonb)'::regprocedure);
  a1 text := $q$perform pg_advisory_xact_lock(hashtext('office-work-'||v_id::text));$q$;
  b1 text := $q$if coalesce(item->>'remindDays','1') !~ '^([0-9]|[12][0-9]|30)$' then raise exception 'راجع موعد التذكير.'; end if;
    if item ? 'checklist' and (jsonb_typeof(item->'checklist')<>'array' or jsonb_array_length(item->'checklist')>30 or exists(select 1 from jsonb_array_elements(item->'checklist') ci
      where jsonb_typeof(ci)<>'object' or length(btrim(coalesce(ci->>'text',''))) not between 1 and 200 or coalesce(ci->>'done','') not in ('true','false'))) then raise exception 'راجع بنود قائمة المهمة.'; end if;
    perform pg_advisory_xact_lock(hashtext('office-work-'||v_id::text));$q$;
  a2 text := $q$'completionNote',coalesce(item->>'completionNote',''));$q$;
  b2 text := $q$'completionNote',coalesce(item->>'completionNote',''),'remindDays',coalesce((item->>'remindDays')::integer,1),
      'checklist',coalesce((select jsonb_agg(jsonb_build_object('id',left(coalesce(ci->>'id',''),40),'text',btrim(ci->>'text'),'done',(ci->>'done')::boolean))
        from jsonb_array_elements(case when jsonb_typeof(item->'checklist')='array' then item->'checklist' else '[]'::jsonb end) ci),'[]'::jsonb));$q$;
begin
  if position('remindDays' in d) > 0 then return; end if;
  if position(a1 in d) = 0 or position(a2 in d) = 0 then raise exception 'task tools: save not found'; end if;
  execute replace(replace(d, a1, b1), a2, b2);
end $$;

-- 2. Attachments on a task: five megabytes each, ten to a task, the same kinds as on requests.
create table if not exists mawatheeq_private.work_files (
 path text primary key,
 work_id uuid not null references mawatheeq_private.work_items(id) on delete cascade,
 uploader uuid not null references mawatheeq_private.accounts(id),
 name text not null, size integer not null, mime text not null,
 created_at timestamptz not null default clock_timestamp()
);
create index if not exists work_files_work on mawatheeq_private.work_files(work_id);
alter table mawatheeq_private.work_files enable row level security;
revoke all on mawatheeq_private.work_files from public, anon, authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('mawatheeq-work','mawatheeq-work',false,5242880,array['image/jpeg','image/png','image/webp','image/gif','application/pdf','text/plain',
 'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/msword','application/vnd.ms-excel'])
on conflict(id) do nothing;

/** A task's files, as the task window lists them. */
create or replace function mawatheeq_private.work_files_json(p_work uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('path',f.path,'name',f.name,'size',f.size,'mime',f.mime,'createdAt',f.created_at,
    'by',coalesce(nullif(a.display_name,''),a.username),'uploaderId',f.uploader) order by f.created_at),'[]'::jsonb)
  from mawatheeq_private.work_files f left join mawatheeq_private.accounts a on a.id=f.uploader where f.work_id=p_work;
$$;

create or replace function mawatheeq_private.office_work_json(w mawatheeq_private.work_items) returns jsonb
language sql stable set search_path='' as $$
 select w.payload||jsonb_build_object('id',w.id,'revision',w.revision,'createdBy',a.username,'updatedBy',b.username,
   'createdAt',w.created_at,'updatedAt',w.updated_at,'completedAt',w.completed_at,'files',mawatheeq_private.work_files_json(w.id))
 from mawatheeq_private.accounts a,mawatheeq_private.accounts b where a.id=w.created_by and b.id=w.updated_by;
$$;

/**
 * A task's files: anyone who can see the task opens them; whoever can change tasks adds them, and removes their own
 * (the office's owner removes any). The file server asks here before every upload, download or delete.
 */
create or replace function mawatheeq_private.work_file_request(p_token text, p_action text, p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid; a jsonb; w mawatheeq_private.work_items%rowtype; f mawatheeq_private.work_files%rowtype; v_path text; owner boolean;
begin
 actor:=mawatheeq_private.authorize(p_token); a:=mawatheeq_private.access_for(actor); owner:=mawatheeq_private.is_owner();
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>4000 then raise exception 'الطلب غير صالح.'; end if;
 perform mawatheeq_private.require_access(mawatheeq_private.can_access_work(actor));
 if p_action in ('file_download','file_forget','file_delete') then
  select * into f from mawatheeq_private.work_files where path=p_data->>'path';
  perform mawatheeq_private.require_access(f.path is not null);
  select * into w from mawatheeq_private.work_items where id=f.work_id;
 else
  select * into w from mawatheeq_private.work_items where id=nullif(p_data->>'workId','')::uuid;
 end if;
 perform mawatheeq_private.require_access(w.id is not null and (mawatheeq_private.can_work_payload(actor,w.payload) or (coalesce(w.payload->>'caseId','')='' and w.created_by=actor)));
 case p_action
 when 'file_list' then
  return mawatheeq_private.work_files_json(w.id);
 when 'file_upload' then
  perform mawatheeq_private.require_access((a->>'canEdit')::boolean);
  if coalesce((p_data->>'size')::integer,0) not between 1 and 5242880 then raise exception 'حجم الملف يجب ألا يتجاوز 5 ميغابايت.'; end if;
  if coalesce(p_data->>'mime','') not in ('image/jpeg','image/png','image/webp','image/gif','application/pdf','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
   'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/msword','application/vnd.ms-excel') then raise exception 'نوع الملف غير مدعوم. الصور وPDF وWord وExcel فقط.'; end if;
  if (select count(*) from mawatheeq_private.work_files where work_id=w.id)>=10 then raise exception 'عشرة مرفقات على الأكثر لكل مهمة.'; end if;
  v_path:='work/'||w.id::text||'/'||gen_random_uuid()::text;
  insert into mawatheeq_private.work_files(path,work_id,uploader,name,size,mime) values(v_path,w.id,actor,left(coalesce(nullif(btrim(p_data->>'name'),''),'ملف'),160),(p_data->>'size')::integer,p_data->>'mime');
  return jsonb_build_object('path',v_path,'name',left(coalesce(nullif(btrim(p_data->>'name'),''),'ملف'),160),'caseId',nullif(w.payload->>'caseId',''));
 when 'file_download' then
  return jsonb_build_object('path',f.path,'name',f.name,'caseId',nullif(w.payload->>'caseId',''));
 -- An upload the browser could not finish is forgotten, so it does not count against the ten.
 when 'file_forget' then
  perform mawatheeq_private.require_access(f.uploader=actor);
  delete from mawatheeq_private.work_files where path=f.path;
  return jsonb_build_object('path',f.path);
 when 'file_delete' then
  perform mawatheeq_private.require_access((a->>'canEdit')::boolean and (f.uploader=actor or owner));
  delete from mawatheeq_private.work_files where path=f.path;
  return jsonb_build_object('path',f.path,'name',f.name,'caseId',nullif(w.payload->>'caseId',''));
 else raise exception 'العملية المطلوبة غير متاحة.';
 end case;
end $$;
create or replace function public.mawatheeq_work_file_request(p_token text, p_action text, p_data jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  return mawatheeq_private.work_file_request(p_token, p_action, p_data);
exception when serialization_failure or deadlock_detected then
  raise exception '%', sqlerrm using errcode = 'PT409';
end $$;
revoke all on function mawatheeq_private.work_file_request(text,text,jsonb), public.mawatheeq_work_file_request(text,text,jsonb), mawatheeq_private.work_files_json(uuid) from public;
grant execute on function mawatheeq_private.work_file_request(text,text,jsonb), public.mawatheeq_work_file_request(text,text,jsonb) to anon, authenticated, service_role;
grant execute on function mawatheeq_private.work_files_json(uuid) to anon, authenticated, service_role;
notify pgrst,'reload schema';
commit;
