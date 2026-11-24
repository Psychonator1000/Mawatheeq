begin;
-- Mawatheeq's names beside the office's own (owner, 24 November 2026: «we use our codes but people still use their own …
-- the app makes a subfolder with our code and still pushes the codes to the case files»): from another branch, someone who
-- may change things asks the office computer to keep a copy of a day's scan, under Mawatheeq's name, in that day's
-- «مواثيق» folder; the scan itself is left as the office named it. Nothing else is written from afar, and the question
-- stays as the record. Safe to run again.
alter table mawatheeq_private.file_requests drop constraint if exists file_requests_kind_check;
alter table mawatheeq_private.file_requests add constraint file_requests_kind_check check (kind in ('list','read','rename','copy','keep'));
do $$
declare fn regprocedure; d text;
 old_kind text := $q$not in ('list','read','rename','copy') or$q$;
 new_kind text := $q$not in ('list','read','rename','copy','keep') or$q$;
 old_rule text := $q$  if p_data->>'kind'='rename' then$q$;
 new_rule text := $q$  -- Or a scan of the day kept under Mawatheeq's name in that day's «مواثيق» folder (the name is the copy's).
  if p_data->>'kind'='keep' then
   perform mawatheeq_private.require_access(coalesce((mawatheeq_private.access_for(actor)->>'canEdit')::boolean,false));
   if p_data->>'root'<>'daily' or v_path !~ '/' then raise exception 'الحفظ باسم مواثيق في المسح اليومي فقط.'; end if;
   v_to:=btrim(coalesce(p_data->>'to',''));
   if length(v_to) not between 1 and 200 or v_to ~ '[\\/:*?"<>|]' or v_to ~ '[\x01-\x1f]' or v_to ~ '^\.' then raise exception 'اسم غير صالح.'; end if;
  end if;
  if p_data->>'kind'='rename' then$q$;
begin
 fn := 'mawatheeq_private.files_request(text,text,jsonb)'::regprocedure;
 d := pg_get_functiondef(fn);
 if position(new_kind in d)>0 then return; end if;
 if position(old_kind in d)=0 or position(old_rule in d)=0 then raise exception 'files_request is not as expected'; end if;
 execute replace(replace(d,old_kind,new_kind),old_rule,new_rule);
end $$;
notify pgrst,'reload schema';
commit;
