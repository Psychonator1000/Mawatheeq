begin;
-- «السيد» or «السيدة» (owner, 23 November 2026: «Mr and Mrs is a must in the app everywhere»): a collection file keeps
-- whether its opposite party is a man or a woman («defendantGender»: m, f or empty for not chosen, then guessed from
-- the name), and so does each further party («gender»); the papers word themselves after it. Safe to run again.
do $$
declare d text;
 old_list text:=$q$'orderAuto','sourceReference','notes']);$q$;
 new_list text:=$q$'orderAuto','sourceReference','notes','defendantGender']);
  if result->>'defendantGender' not in ('','m','f') then raise exception 'اختر «ذكر» أو «أنثى» للخصم.'; end if;$q$;
 old_party text:=$q$array['id','name','civilId','job','nationality','address','phone','clientEntityId']);$q$;
 new_party text:=$q$array['id','name','civilId','job','nationality','address','phone','clientEntityId','gender']);
   if e->>'gender' not in ('','m','f') then raise exception 'اختر «ذكر» أو «أنثى» لكل طرف.'; end if;$q$;
begin
 d:=pg_get_functiondef('mawatheeq_private.department_payload_base(text,text,jsonb)'::regprocedure);
 if position(old_list in d)>0 then execute replace(d,old_list,new_list);
 elsif position($q$'defendantGender'$q$ in d)=0 then raise exception 'department_payload_base is not as expected';
 end if;
 d:=pg_get_functiondef('mawatheeq_private.department_payload(text,text,jsonb)'::regprocedure);
 if position(old_party in d)>0 then execute replace(d,old_party,new_party);
 elsif position($q$'clientEntityId','gender'$q$ in d)=0 then raise exception 'department_payload is not as expected';
 end if;
end $$;
notify pgrst,'reload schema';
commit;
