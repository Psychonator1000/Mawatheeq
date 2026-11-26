begin;
-- The scans of «الوارد» moved into their day of «المسح اليومي» (owner, 25 November 2026: «add a button that MOVES (cuts)
-- the files with these dates of the day to their appropriate daily scan. if no file is there for the day, create one for
-- it and move all the files there»): from another branch, someone who may change things asks the office computer to move
-- one scan of the inbox into the day folder named («25-11-2026»), made when missing. Nothing else is moved from afar; a
-- scan already in that day (the automatic copy) is only taken out of the inbox. Safe to run again.
alter table mawatheeq_private.file_requests drop constraint if exists file_requests_kind_check;
alter table mawatheeq_private.file_requests add constraint file_requests_kind_check check (kind in ('list','read','rename','copy','keep','write','move'));
do $$
declare d text;
 old_kind text := $q$not in ('list','read','rename','copy','keep','write') or$q$;
 new_kind text := $q$not in ('list','read','rename','copy','keep','write','move') or$q$;
 old_rule text := $q$  if p_data->>'kind'='rename' then$q$;
 new_rule text := $q$  -- Or a scan of the inbox moved into its day of the daily scans.
  if p_data->>'kind'='move' then
   perform mawatheeq_private.require_access(coalesce((mawatheeq_private.access_for(actor)->>'canEdit')::boolean,false));
   if p_data->>'root'<>'inbox' or v_path='' then raise exception 'النقل عن بُعد من الوارد إلى المسح اليومي فقط.'; end if;
   -- Scans only: Word and Excel files of the inbox are the staff's own work and stay there (owner, 26 November 2026).
   if v_path !~* '\.pdf$' then raise exception 'تُنقل ملفات PDF فقط.'; end if;
   v_to:=btrim(coalesce(p_data->>'to',''));
   if v_to !~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}$' then raise exception 'يوم غير صالح.'; end if;
  end if;
  if p_data->>'kind'='rename' then$q$;
begin
 d := pg_get_functiondef('mawatheeq_private.files_request(text,text,jsonb)'::regprocedure);
 if position('تُنقل ملفات PDF فقط' in d)=0 then
  if position($q$'write','move') or$q$ in d)>0 then raise exception 'files_request: move without the PDF rule'; end if;
  if position(old_kind in d)=0 or position(old_rule in d)=0 then raise exception 'files_request is not as expected'; end if;
  execute replace(replace(d,old_kind,new_kind),old_rule,new_rule);
 end if;
end $$;
notify pgrst,'reload schema';
commit;
