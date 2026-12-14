begin;
-- Many files sorted from another branch in one go (owner, 14 December 2026: «push an update for wafi file mover and
-- renamer», until a direct link to the office is set up): one question carries up to 100 moves of the inbox into their
-- days, copies into the case folders, names kept in «مواثيق» and renames, and the office computer does them all on its own
-- disk, each checked there as if asked alone. Each is held to the same rules here first, and only someone who may change
-- things can ask. The list waits with the question as a «write» paper does, given once to the office computer. Safe to run
-- again.
alter table mawatheeq_private.file_requests drop constraint if exists file_requests_kind_check;
alter table mawatheeq_private.file_requests add constraint file_requests_kind_check check (kind in ('list','read','rename','copy','keep','write','move','batch'));
do $$
declare d text;
 old_decl text := $q$v_to text; manage boolean;$q$;
 new_decl text := $q$v_to text; v_ops jsonb; manage boolean;$q$;
 old_size text := $q$(case when p_data->>'kind'='write' then 1500000 else 10000 end)$q$;
 new_size text := $q$(case when p_data->>'kind' in ('write','batch') then 1500000 else 10000 end)$q$;
 old_kind text := $q$not in ('list','read','rename','copy','keep','write','move') or$q$;
 new_kind text := $q$not in ('list','read','rename','copy','keep','write','move','batch') or$q$;
 old_rule text := $q$  if p_data->>'kind'='rename' then$q$;
 new_rule text := $q$  -- Or many of these at once (moves, copies, kept names, renames), each held to its own rule.
  if p_data->>'kind'='batch' then
   perform mawatheeq_private.require_access(coalesce((mawatheeq_private.access_for(actor)->>'canEdit')::boolean,false));
   if v_path<>'' or length(coalesce(p_data->>'data',''))=0 or length(p_data->>'data')>1400000 or p_data->>'data' !~ '^[A-Za-z0-9+/=]*$' then raise exception 'القائمة غير صالحة أو كبيرة جداً.'; end if;
   begin v_ops:=convert_from(decode(p_data->>'data','base64'),'UTF8')::jsonb;
   exception when others then raise exception 'القائمة غير صالحة.'; end;
   if jsonb_typeof(v_ops)<>'array' or jsonb_array_length(v_ops) not between 1 and 100 then raise exception 'القائمة غير صالحة أو كبيرة جداً.'; end if;
   if exists(select 1 from jsonb_array_elements(v_ops) o where jsonb_typeof(o)<>'object'
     or coalesce(o->>'path','')='' or o->>'path' ~ '(^|/)\.\.?(/|$)' or o->>'path' ~ '[\\:*?"<>|]' or o->>'path' ~ '[\x01-\x1f]'
     or length(btrim(coalesce(o->>'to',''))) not between 1 and 200 or o->>'to' ~ '[\\/:*?"<>|]' or o->>'to' ~ '[\x01-\x1f]' or btrim(o->>'to') ~ '^\.'
     or not ((o->>'kind'='move' and o->>'root'='inbox' and o->>'path' ~* '\.pdf$' and btrim(o->>'to') ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}$')
      or (o->>'kind'='copy' and o->>'root'='daily' and length(btrim(o->>'to'))<=150)
      or (o->>'kind'='keep' and o->>'root'='daily' and o->>'path' ~ '/')
      or (o->>'kind'='rename' and o->>'root' in ('daily','cases','orders')))) then
    raise exception 'في القائمة طلب غير مسموح من بُعد.'; end if;
  end if;
  if p_data->>'kind'='rename' then$q$;
 old_keep text := $q$if r.kind='write' then insert into mawatheeq_private.file_chunks$q$;
 new_keep text := $q$if r.kind in ('write','batch') then insert into mawatheeq_private.file_chunks$q$;
begin
 d := pg_get_functiondef('mawatheeq_private.files_request(text,text,jsonb)'::regprocedure);
 if position('في القائمة طلب غير مسموح من بُعد' in d)=0 then
  if position(old_decl in d)=0 or position(old_size in d)=0 or position(old_kind in d)=0 or position(old_rule in d)=0 or position(old_keep in d)=0 then
   raise exception 'files_request is not as expected'; end if;
  execute replace(replace(replace(replace(replace(d,old_decl,new_decl),old_size,new_size),old_kind,new_kind),old_rule,new_rule),old_keep,new_keep);
 end if;
 d := pg_get_functiondef('mawatheeq_private.files_bridge(text,text,jsonb)'::regprocedure);
 if position($q$kind in ('write','batch') and status='taken'$q$ in d)=0 then
  if position($q$kind='write' and status='taken'$q$ in d)=0 then raise exception 'files_bridge is not as expected'; end if;
  execute replace(d,$q$kind='write' and status='taken'$q$,$q$kind in ('write','batch') and status='taken'$q$);
 end if;
end $$;
notify pgrst,'reload schema';
commit;
