-- «تعديل وحذف الجلسات والإجراءات»: a separate admin power for changing or removing sessions and procedure-log
-- entries already recorded in a case. Adding new ones stays with whoever can edit the case.
-- Until now this was tied to «إعدادات المكتب»; the accounts holding that power keep it so nothing is lost,
-- and the owner grants or removes it per person in «فريق المكتب».
do $$
declare d text;
begin
 d := pg_get_functiondef('mawatheeq_private.admin_powers(uuid)'::regprocedure);
 if position('"chat","tickets"]''::jsonb' in d)>0 then
  execute replace(d,'"chat","tickets"]''::jsonb','"chat","tickets","records"]''::jsonb');
 elsif position('"records"' in d)=0 then raise exception 'admin_powers is not as expected';
 end if;
 d := pg_get_functiondef('mawatheeq_private.save_access_powers(uuid,jsonb,integer)'::regprocedure);
 if position($q$jsonb_array_length(v_powers)>6$q$ in d)>0 and position($q$('staff','reviews','settings','backup','chat','tickets')$q$ in d)>0 then
  execute replace(replace(d,$q$jsonb_array_length(v_powers)>6$q$,$q$jsonb_array_length(v_powers)>7$q$),
   $q$('staff','reviews','settings','backup','chat','tickets')$q$,$q$('staff','reviews','settings','backup','chat','tickets','records')$q$);
 elsif position($q$'tickets','records')$q$ in d)=0 then raise exception 'save_access_powers is not as expected';
 end if;
end $$;

update mawatheeq_private.member_access
   set permissions=jsonb_set(permissions,'{adminPowers}',permissions->'adminPowers'||'["records"]'::jsonb)
 where permissions->'adminPowers' ? 'settings' and not permissions->'adminPowers' ? 'records';
