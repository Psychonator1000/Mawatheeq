begin;
-- Payment orders renamed from afar too (owner, 23 November 2026: «add renaming on files workspace in awamer al adaa»):
-- a file in a company's folder of «أوامر الأداء» takes another name in its own folder, as in the day's scans and the
-- cases' folders; nothing else moves. Safe to run again.
do $$
declare d text; old_rule text:=$q$if p_data->>'root' not in ('daily','cases') then raise exception 'إعادة التسمية عن بُعد في المسح اليومي وملفات القضايا فقط.'; end if;$q$;
 new_rule text:=$q$if p_data->>'root' not in ('daily','cases','orders') then raise exception 'إعادة التسمية عن بُعد في المسح اليومي وملفات القضايا وأوامر الأداء فقط.'; end if;$q$;
begin
 d:=pg_get_functiondef('mawatheeq_private.files_request(text,text,jsonb)'::regprocedure);
 if position(old_rule in d)>0 then execute replace(d,old_rule,new_rule);
 elsif position(new_rule in d)=0 then raise exception 'files_request is not as expected';
 end if;
end $$;
notify pgrst,'reload schema';
commit;
