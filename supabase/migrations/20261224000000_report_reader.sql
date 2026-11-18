begin;
-- Whom a daily report goes to (owner, 18 November 2026: «realistically speaking we gotta refer to one person here»):
-- the nearest person above the account in «الهيكل الوظيفي», through any sections between them. The day page names him
-- on its send button (by the display name set for him; none set, the button names nobody). Nobody above (the top of the chart) leaves it to the office's administration. Safe to run again.
create or replace function mawatheeq_private.team_lead(p_user uuid) returns uuid
language plpgsql stable set search_path='' as $$
declare kind text:='u'; node uuid:=p_user; l mawatheeq_private.team_lines%rowtype; a mawatheeq_private.team_areas%rowtype; n integer:=0;
begin
 while n<80 loop
  n:=n+1;
  if kind='u' then
   select * into l from mawatheeq_private.team_lines where user_id=node;
   if l.user_id is null then return null; end if;
   if l.manager_id is not null then return l.manager_id; end if;
   if l.area_id is null then return null; end if;
   kind:='a'; node:=l.area_id;
  else
   select * into a from mawatheeq_private.team_areas where id=node;
   if a.id is null then return null; end if;
   if a.parent_user is not null then return a.parent_user; end if;
   if a.parent_area is null then return null; end if;
   node:=a.parent_area;
  end if;
 end loop;
 return null;
end $$;
revoke all on function mawatheeq_private.team_lead(uuid) from public,anon,authenticated;

do $$
declare d text;
begin
 d := pg_get_functiondef('mawatheeq_private.daily_request(text,text,jsonb)'::regprocedure);
 if position($q$'canManage',manager,$q$ in d)>0 and position($q$'lead',$q$ in d)=0 then
  execute replace(d,$q$'canManage',manager,$q$,
   $q$'canManage',manager,'lead',(select case when x.l is null then null else jsonb_build_object('id',x.l,'name',coalesce((select display_name from mawatheeq_private.accounts where id=x.l),'')) end from (select mawatheeq_private.team_lead(actor) l) x),$q$);
 elsif position($q$'lead',$q$ in d)=0 then raise exception 'daily_request is not as expected';
 end if;
end $$;
notify pgrst,'reload schema';
commit;
