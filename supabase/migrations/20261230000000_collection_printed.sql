begin;
-- Which collection files' papers were printed (owner, 23 November 2026: «already printed pages have their own section …
-- so that it's easier to know which files didn't print yet»). Making the papers is not printing them (the print page makes
-- every file chosen, printed or not), so a paper counts as printed when it is downloaded or sent to the printer from the
-- preview, or when someone marks it so. One mark per file and paper: when, and by whom. Safe to run again.
create table if not exists mawatheeq_private.collection_prints (
  record_id uuid not null references mawatheeq_private.department_records(id),
  kind text not null check (kind in ('claim','bundle')),
  printed_at timestamptz not null default now(),
  printed_by uuid references mawatheeq_private.accounts(id),
  primary key (record_id,kind)
);
alter table mawatheeq_private.collection_prints enable row level security;
revoke all on mawatheeq_private.collection_prints from public,anon,authenticated;

-- Marks (or, with "printed": false, clears) the papers of some files as printed: for whoever may make the papers.
create or replace function mawatheeq_private.collection_mark_printed(p_token text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=mawatheeq_private.authorize(p_token); a jsonb:=mawatheeq_private.access_for(actor); item jsonb; r mawatheeq_private.department_records%rowtype; n integer:=0;
begin
 perform mawatheeq_private.require_access(mawatheeq_private.has_section(actor,'collections') and coalesce((a->>'canExport')::boolean,false));
 if jsonb_typeof(p_data->'items')<>'array' or jsonb_array_length(p_data->'items') not between 1 and 1000 then raise exception 'اختر ملفات لتعليمها.'; end if;
 for item in select * from jsonb_array_elements(p_data->'items') loop
  if item->>'kind' not in ('claim','bundle') then raise exception 'نوع المستند غير صالح.'; end if;
  select * into r from mawatheeq_private.department_records where id=nullif(item->>'id','')::uuid;
  perform mawatheeq_private.require_access(r.id is not null and r.workspace='collections' and r.kind='file'
   and mawatheeq_private.department_visible(actor,'collections',r.case_id));
  if coalesce((p_data->>'printed')::boolean,true) then
   insert into mawatheeq_private.collection_prints(record_id,kind,printed_at,printed_by) values(r.id,item->>'kind',now(),actor)
    on conflict (record_id,kind) do update set printed_at=excluded.printed_at,printed_by=excluded.printed_by;
  else
   delete from mawatheeq_private.collection_prints where record_id=r.id and kind=item->>'kind';
  end if;
  n:=n+1;
 end loop;
 return jsonb_build_object('marked',n);
end $$;
revoke all on function mawatheeq_private.collection_mark_printed(text,jsonb) from public,anon,authenticated;

do $$
declare d text; n text;
begin
 -- The collections entry point answers «mark_printed».
 d:=pg_get_functiondef('mawatheeq_private.department_request_collections(text,text,jsonb)'::regprocedure);
 if position('collection_mark_printed' in d)=0 then
  n:=regexp_replace(d,'(\n)begin(\r?\n)',E'\\1begin\\2 if p_action=''mark_printed'' and p_data->>''workspace''=''collections'' then return mawatheeq_private.collection_mark_printed(p_token,p_data); end if;\\2');
  if n=d then raise exception 'department_request_collections is not as expected'; end if;
  execute n;
 end if;
 -- Each collection file says when its papers were printed, and by whom.
 d:=pg_get_functiondef('mawatheeq_private.department_json(mawatheeq_private.department_records)'::regprocedure);
 if position('collection_prints' in d)=0 then
  n:=replace(d,$q$'createdBy',a.username,'updatedBy',b.username)$q$,
   $q$'createdBy',a.username,'updatedBy',b.username)||case when r.workspace='collections' and r.kind='file' then jsonb_build_object('printed',
    (select coalesce(jsonb_object_agg(cp.kind,jsonb_build_object('at',cp.printed_at,'by',coalesce(nullif(u.display_name,''),u.username,''))),'{}')
      from mawatheeq_private.collection_prints cp left join mawatheeq_private.accounts u on u.id=cp.printed_by where cp.record_id=r.id)) else '{}'::jsonb end$q$);
  if n=d then raise exception 'department_json is not as expected'; end if;
  execute n;
 end if;
end $$;
notify pgrst,'reload schema';
commit;
