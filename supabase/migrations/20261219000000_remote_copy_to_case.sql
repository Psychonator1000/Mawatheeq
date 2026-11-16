begin;
-- A named scan of the day put in its case's folder from another branch (owner, 16 November 2026: «does pressing save put
-- a copy in the case file?»): someone who may change things asks the office computer to copy a file of «المسح اليومي»
-- into the case folder of a code, under the same name; the office computer makes the folder when the person chose to.
-- Nothing else is written from afar, and the question stays as the record. Safe to run again.
alter table mawatheeq_private.file_requests drop constraint if exists file_requests_kind_check;
alter table mawatheeq_private.file_requests add constraint file_requests_kind_check check (kind in ('list','read','rename','copy'));
do $$
declare fn regprocedure; d text;
 old_kind text := $q$not in ('list','read','rename') or$q$;
 new_kind text := $q$not in ('list','read','rename','copy') or$q$;
 old_rule text := $q$  if p_data->>'kind'='rename' then$q$;
 new_rule text := $q$  -- Or a scan of the day copied into a case's folder (the code is the folder's name).
  if p_data->>'kind'='copy' then
   perform mawatheeq_private.require_access(coalesce((mawatheeq_private.access_for(actor)->>'canEdit')::boolean,false));
   if p_data->>'root'<>'daily' then raise exception 'النسخ عن بُعد من المسح اليومي إلى ملفات القضايا فقط.'; end if;
   v_to:=btrim(coalesce(p_data->>'to',''));
   if v_path='' or length(v_to) not between 1 and 150 or v_to ~ '[\\/:*?"<>|]' or v_to ~ '[\x01-\x1f]' or v_to ~ '^\.' then raise exception 'كود غير صالح.'; end if;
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
