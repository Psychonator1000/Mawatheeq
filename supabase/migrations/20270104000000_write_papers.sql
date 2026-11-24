begin;
-- The papers of a delivery of payment orders saved in its own folder (owner, 24 November 2026: «I need this button to
-- also save automatically as subfolders inside the main folder … if it got printed again then ask to either overwrite or
-- skip the already made files»): from another branch, someone who may change things sends a Word paper made by the app
-- to the office computer, which writes it into a folder of «أوامر الأداء» («…/حافظة/…docx», «…/صحيفة دعوى/…docx»),
-- replacing one of that name or leaving it, as the person chose. The paper travels with the question (one piece, at most
-- about a megabyte) and is cleared when the office computer takes it; nothing else is written from afar. Safe to run again.
alter table mawatheeq_private.file_requests drop constraint if exists file_requests_kind_check;
alter table mawatheeq_private.file_requests add constraint file_requests_kind_check check (kind in ('list','read','rename','copy','keep','write'));
do $$
declare d text;
 old_size text := $q$length(p_data::text)>10000$q$;
 new_size text := $q$length(p_data::text)>(case when p_data->>'kind'='write' then 1500000 else 10000 end)$q$;
 old_kind text := $q$not in ('list','read','rename','copy','keep') or$q$;
 new_kind text := $q$not in ('list','read','rename','copy','keep','write') or$q$;
 old_rule text := $q$  if p_data->>'kind'='rename' then$q$;
 new_rule text := $q$  -- Or a Word paper written into a folder of the payment orders («replace» or «skip» one of that name).
  if p_data->>'kind'='write' then
   perform mawatheeq_private.require_access(coalesce((mawatheeq_private.access_for(actor)->>'canEdit')::boolean,false));
   if p_data->>'root'<>'orders' or v_path !~ '/' or v_path !~* '\.docx$' then raise exception 'حفظ أوراق Word في مجلدات أوامر الأداء فقط.'; end if;
   v_to:=coalesce(p_data->>'to','');
   if v_to not in ('replace','skip') then raise exception 'اختر الاستبدال أو التخطي.'; end if;
   if length(coalesce(p_data->>'data',''))=0 or length(p_data->>'data')>1400000 or p_data->>'data' !~ '^[A-Za-z0-9+/=]*$' then raise exception 'الملف غير صالح أو كبير جداً.'; end if;
  end if;
  if p_data->>'kind'='rename' then$q$;
 old_back text := $q$  return jsonb_build_object('id',r.id);
 when 'poll'$q$;
 new_back text := $q$  -- The paper itself, waiting for the office computer with the question.
  if r.kind='write' then insert into mawatheeq_private.file_chunks(request_id,n,data) values(r.id,0,p_data->>'data'); end if;
  return jsonb_build_object('id',r.id);
 when 'poll'$q$;
 old_bridge text := $q$ when 'chunk','done','fail' then$q$;
 new_bridge text := $q$ -- The paper of a «write» question, given once to the office computer that took it, then cleared.
 when 'upload' then
  select * into r from mawatheeq_private.file_requests where id=nullif(p_data->>'id','')::uuid and bridge_id=b.id and kind='write' and status='taken' for update;
  if r.id is null then raise exception 'الطلب غير موجود أو انتهى.'; end if;
  taken:=jsonb_build_object('data',(select data from mawatheeq_private.file_chunks where request_id=r.id and n=0));
  delete from mawatheeq_private.file_chunks where request_id=r.id;
  return taken;
 when 'chunk','done','fail' then$q$;
begin
 d := pg_get_functiondef('mawatheeq_private.files_request(text,text,jsonb)'::regprocedure);
 if position(new_kind in d)=0 then
  if position(old_size in d)=0 or position(old_kind in d)=0 or position(old_rule in d)=0 or position(old_back in d)=0 then raise exception 'files_request is not as expected'; end if;
  execute replace(replace(replace(replace(d,old_size,new_size),old_kind,new_kind),old_rule,new_rule),old_back,new_back);
 end if;
 d := pg_get_functiondef('mawatheeq_private.files_bridge(text,text,jsonb)'::regprocedure);
 if position($q$when 'upload' then$q$ in d)=0 then
  if position(old_bridge in d)=0 then raise exception 'files_bridge is not as expected'; end if;
  execute replace(d,old_bridge,new_bridge);
 end if;
end $$;
notify pgrst,'reload schema';
commit;
