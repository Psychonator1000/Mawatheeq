-- «توزيع الرول» by each lead for their own people (the office's owner, 31 December 2026: «only the lawyer who has people
-- under them can choose these people, so a boss lawyer … can choose only lawyers and can't see the rest. only admins like
-- me can see all»). Whoever has lawyers, advisers or administrators under them in the office's chart opens the page with
-- the day's sittings and with the columns of those people alone; the names of anyone else are not sent, only that somebody
-- has the place, and it stays as it is. The owners, and whoever they gave «توزيع الرول», go on with everyone.
--   * the page shows every sitting of the day: one of a case that is not theirs to open comes with what a roll says of it
--     (the code, the parties, the place and the last decision), never the file;
--   * a lead's names are kept in their own columns only, so the suggestions in the others stay for whoever gives them.

begin;
-- What a person does on the roll, the main job first; lib/roll-distribution.ts reads the jobs the same way.
create or replace function mawatheeq_private.roll_jobs(p jsonb) returns jsonb language sql immutable set search_path='' as $$
 select case when jsonb_typeof(p->'jobRoles')='array' and jsonb_array_length(p->'jobRoles')>0 then p->'jobRoles'
  when coalesce(p->>'jobRole','')<>'' then jsonb_build_array(p->>'jobRole')
  when p->>'accountKind' in ('lawyer','counsel') then jsonb_build_array(p->>'accountKind') else '[]'::jsonb end $$;
create or replace function mawatheeq_private.roll_slots(p jsonb) returns text[] language sql immutable set search_path='' as $$
 with j as (select mawatheeq_private.roll_jobs(p) jobs),
 s as (select case when x.v in ('lawyer','traineeLawyer') then 'lawyer' when x.v='counsel' then 'counsel'
    when x.v in ('sessionsClerk','representative','officeAdmin','courier','executionClerk','secretary','dataEntry') then 'clerk' end slot,min(x.n) n
   from j,jsonb_array_elements_text(j.jobs) with ordinality x(v,n) group by 1)
 select case when jobs='[]'::jsonb and jsonb_typeof(p->'lawyerNames')='array' and jsonb_array_length(p->'lawyerNames')>0 then array['lawyer']
  else coalesce((select array_agg(s.slot order by s.n) from s where s.slot is not null),'{}'::text[]) end from j $$;

-- The people a lead gives sittings to: everyone under them in the chart who has a place on the roll, and themself in it.
create or replace function mawatheeq_private.roll_team(p_actor uuid) returns table(user_id uuid,slots text[]) language sql stable set search_path='' as $$
 with below as (select u.id,mawatheeq_private.roll_slots(x.permissions) s from mawatheeq_private.team_below(p_actor) b join mawatheeq_private.accounts u on u.id=b.user_id and u.enabled
   join public.mawatheeq_members m on m.user_id=u.id left join mawatheeq_private.member_access x on x.user_id=u.id
   where u.id<>p_actor and coalesce(x.permissions->>'accountKind','')<>'client' and not exists(select 1 from mawatheeq_private.connection_keys k where k.account_id=u.id)),
 cols as (select distinct unnest(s) c from below)
 select b.id,b.s from below b where cardinality(b.s)>0
 union all select p_actor,o.s from (select array(select v from unnest(mawatheeq_private.roll_slots(x.permissions)) with ordinality q(v,n) where v in (select c from cols) order by n) s
   from mawatheeq_private.member_access x where x.user_id=p_actor) o where cardinality(o.s)>0;
$$;

create or replace function mawatheeq_private.roll_request(p_token text,p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
 language plpgsql security definer set search_path to '' as $$
declare actor uuid; v_from date; v_to date; v_date text; r jsonb; w mawatheeq_private.work_items; c public.mawatheeq_cases; item jsonb; v_id uuid; v_ref text;
 v_who text; v_saved integer:=0; v_full boolean; v_team text[]; v_cols text[]; v_names text[]; v_before text[]; v_slot text; v_key text; v_now text; v_new text; v_holder text; v_all boolean; v_hands boolean;
begin
 actor:=mawatheeq_private.authorize(p_token);
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>500000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 v_full:=coalesce(mawatheeq_private.admin_powers(actor) ? 'roll',false);
 if not v_full then
  select array_agg(t.user_id::text),array(select x from unnest(array['lawyer','counsel','clerk']) with ordinality q(x,n) where exists(select 1 from mawatheeq_private.roll_team(actor) y where x=any(y.slots)) order by n)
   into v_team,v_cols from mawatheeq_private.roll_team(actor) t;
 end if;
 perform mawatheeq_private.require_access((v_full or v_team is not null) and mawatheeq_private.can_read_cases(actor));
 -- A lead names people whether or not they may edit cases: nothing of a case changes here. Given «توزيع الرول» as well, they
 -- go on doing so, for everyone; whoever has the permission alone and reads only, reads.
 v_hands:=v_team is not null or coalesce((mawatheeq_private.access_for(actor)->>'canEdit')::boolean,false) or exists(select 1 from mawatheeq_private.roll_team(actor));
 if p_action='roll_days' then
  begin v_from:=(p_data->>'from')::date; v_to:=(p_data->>'to')::date;
  exception when others then raise exception 'نطاق التاريخ غير صالح.' using errcode='22023'; end;
  if v_from is null or v_to is null or v_to<v_from or v_to-v_from>100 then raise exception 'نطاق التاريخ غير صالح.' using errcode='22023'; end if;
  v_all:=mawatheeq_private.access_for(actor)->>'caseScope'='all';
  -- The names a case's own lawyer is told by, for the people this account gives sittings to.
  if not v_full then select array_agg(distinct mawatheeq_private.normalized(n)) into v_names from mawatheeq_private.accounts u left join mawatheeq_private.member_access x on x.user_id=u.id
   cross join lateral (select u.display_name n union all select jsonb_array_elements_text(case when jsonb_typeof(x.permissions->'lawyerNames')='array' then x.permissions->'lawyerNames' else '[]'::jsonb end)) y
   where u.id::text=any(v_team) and coalesce(n,'')<>''; end if;
  return jsonb_build_object(
   'mayEdit',v_hands,
   'people',(select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'name',coalesce(nullif(u.display_name,''),u.username),'owner',m.role='owner','jobs',mawatheeq_private.roll_jobs(x.permissions),
      'lawyerNames',case when jsonb_typeof(x.permissions->'lawyerNames')='array' then x.permissions->'lawyerNames' else '[]'::jsonb end) order by coalesce(nullif(u.display_name,''),u.username)),'[]')
     from mawatheeq_private.accounts u join public.mawatheeq_members m on m.user_id=u.id left join mawatheeq_private.member_access x on x.user_id=u.id
     where u.enabled and (v_full or u.id::text=any(v_team)) and coalesce(x.permissions->>'accountKind','')<>'client' and not exists(select 1 from mawatheeq_private.connection_keys k where k.account_id=u.id)),
   -- Somebody else's name on a place is only «*»; whoever was to attend before the names were given says which place they have.
   'hearings',(select coalesce(jsonb_agg((h.payload-'checklist'-'completionNote'-'remindDays')||jsonb_build_object('id',h.id,'revision',h.revision)
       ||case when v_full then '{}'::jsonb else coalesce((select jsonb_object_agg(k,case when coalesce(h.payload->>k,'')='' or h.payload->>k=any(v_team) then coalesce(h.payload->>k,'') else '*' end) from unnest(array['lawyerId','counselId','clerkId']) k where h.payload ? k),'{}'::jsonb)
        ||case when coalesce(h.payload->>'assigneeId','')='' or h.payload->>'assigneeId'=any(v_team) then '{}'::jsonb
          else jsonb_build_object('assigneeId','*'||coalesce((select (mawatheeq_private.roll_slots(x.permissions))[1] from mawatheeq_private.member_access x where x.user_id::text=h.payload->>'assigneeId'),'')) end end
       order by h.payload->>'dueDate',h.created_at),'[]')
     from mawatheeq_private.work_items h where h.payload->>'kind'='hearing' and h.payload->>'dueDate' between v_from::text and v_to::text and coalesce(h.payload->>'status','')<>'cancelled'),
   -- What a roll says of the sittings whose files are not theirs to open.
   'cases',case when v_all then '[]'::jsonb else (select coalesce(jsonb_agg(jsonb_build_object('id',k.id,'archived',false,'told',true)
       ||coalesce((select jsonb_object_agg(f,k.payload->f) from unnest(array['code','autoNumber','caseNumber','client','clientGroup','clientEntityName','opponent','role','subject','court','type','stage']) f where k.payload ? f),'{}'::jsonb)
       ||jsonb_build_object('lawyer',case when v_full or mawatheeq_private.normalized(k.payload->>'lawyer')=any(v_names) then coalesce(k.payload->>'lawyer','') else '' end,
         'lawyer2',case when v_full or mawatheeq_private.normalized(k.payload->>'lawyer2')=any(v_names) then coalesce(k.payload->>'lawyer2','') else '' end,
         'procedures',(select coalesce(jsonb_agg(jsonb_build_object('id',e.v->>'id','date',coalesce(e.v->>'date',''),'kind',e.v->>'kind','venue',coalesce(e.v->>'venue',''),'court',coalesce(e.v->>'court',''),'followup',coalesce(e.v->>'followup',''),'nextTime',coalesce(e.v->>'nextTime',''),
            'decision',left(coalesce(nullif(e.v->>'decision',''),split_part(coalesce(e.v->>'text',''),' — ',1)),200),'text','','expert',coalesce(e.v->>'expert',''),'expertFloor',coalesce(e.v->>'expertFloor',''),'expertOffice',coalesce(e.v->>'expertOffice','')) order by e.d,e.n),'[]')
           from (select v,n,coalesce(v->>'date','') d from jsonb_array_elements(case when jsonb_typeof(k.payload->'procedures')='array' then k.payload->'procedures' else '[]'::jsonb end) with ordinality q(v,n)
            where v->>'kind' in ('جلسة','جلسة خبراء','قيد الدعوى') order by coalesce(v->>'date','') desc,n desc limit 4) e))),'[]')
     from public.mawatheeq_cases k where not k.archived and coalesce(k.payload->>'workflow','') not in ('consultation','study')
      and k.id in (select h.payload->>'caseId' from mawatheeq_private.work_items h where h.payload->>'kind'='hearing' and h.payload->>'dueDate' between v_from::text and v_to::text and coalesce(h.payload->>'status','')<>'cancelled'
       union select l.id from mawatheeq_private.case_list l where not l.archived and exists(select 1 from unnest(l.followups) d where d between v_from::text and v_to::text))
      and not mawatheeq_private.can_case(actor,k.id)) end)
   ||case when v_full then '{}'::jsonb else jsonb_build_object('slots',to_jsonb(v_cols)) end;
 end if;
 perform mawatheeq_private.require_access(v_hands);
 v_date:=p_data->>'date';
 if coalesce(v_date,'') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'اختر يوم الجلسات.'; end if;
 perform v_date::date;
 if jsonb_typeof(p_data->'rows') is distinct from 'array' or jsonb_array_length(p_data->'rows') not between 1 and 400 then raise exception 'لا جلسات لحفظ توزيعها.'; end if;
 -- One distribution at a time, so two of them never create the same hearing twice nor wait for each other.
 perform pg_advisory_xact_lock(hashtext('mawatheeq-roll-names'));
 for r in select value from jsonb_array_elements(p_data->'rows') order by value->>'workId',value->>'caseId' loop
  select * into c from public.mawatheeq_cases where id=r->>'caseId';
  perform mawatheeq_private.require_access(c.id is not null);
  v_ref:=coalesce(nullif(c.payload->>'code',''),c.payload->>'autoNumber','');
  if c.archived then raise exception 'القضية % في الأرشيف. أعد فتح الصفحة.',v_ref using errcode='40001'; end if;
  v_id:=nullif(r->>'workId','')::uuid; w:=null;
  if v_id is null then
   if exists(select 1 from mawatheeq_private.work_items h where h.payload->>'kind'='hearing' and h.payload->>'caseId'=c.id and h.payload->>'dueDate'=v_date and coalesce(h.payload->>'status','')<>'cancelled') then
    raise exception 'تغيّرت جلسة القضية % منذ فتحت الصفحة. راجعها ثم اعتمد التوزيع.',v_ref using errcode='40001'; end if;
   if not exists(select 1 from mawatheeq_private.case_entries(c.payload) e where e->>'followup'=v_date) then raise exception 'لا جلسة للقضية % في هذا اليوم.',v_ref using errcode='40001'; end if;
   v_id:=gen_random_uuid();
   item:=jsonb_build_object('id',v_id,'caseId',c.id,'title',left(coalesce(nullif(btrim(r->>'title'),''),'جلسة '||v_ref),200),'kind','hearing','dueDate',v_date,
    'dueTime',case when r->>'dueTime' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then r->>'dueTime' else '' end,'assigneeId','','priority','normal','status','open',
    'location',left(coalesce(r->>'location',''),500),'notes','','completionNote','','remindDays',1,'checklist','[]'::jsonb);
  else
   perform pg_advisory_xact_lock(hashtext('office-work-'||v_id::text));
   select * into w from mawatheeq_private.work_items where id=v_id for update;
   if w.id is null or w.revision is distinct from (r->>'revision')::integer or w.payload->>'caseId' is distinct from c.id or w.payload->>'dueDate' is distinct from v_date
    or w.payload->>'kind'<>'hearing' or w.payload->>'status'='cancelled' then
    raise exception 'تغيّرت جلسة القضية % منذ فتحت الصفحة. راجعها ثم اعتمد التوزيع.',v_ref using errcode='40001'; end if;
   item:=w.payload;
  end if;
  v_before:=array[coalesce(item->>'lawyerId',''),coalesce(item->>'counselId','')];
  -- For a lead: the place of whoever was to attend before any name was given, when they are not one of their people.
  v_holder:=case when v_full or coalesce(item->>'assigneeId','')='' or item->>'assigneeId'=any(v_team) or item->>'assigneeId'=any(v_before) then ''
   else coalesce((select (mawatheeq_private.roll_slots(x.permissions))[1] from mawatheeq_private.member_access x where x.user_id::text=item->>'assigneeId'),'') end;
  foreach v_slot in array array['lawyer','counsel','clerk'] loop
   v_key:=v_slot||'Id'; continue when not r ? v_key;
   v_now:=coalesce(item->>v_key,''); v_new:=coalesce(r->>v_key,'');
   if v_full then
    if v_new<>'' and not exists(select 1 from mawatheeq_private.accounts u join public.mawatheeq_members m on m.user_id=u.id left join mawatheeq_private.member_access x on x.user_id=u.id
      where u.id::text=v_new and u.enabled and coalesce(x.permissions->>'accountKind','')<>'client') then raise exception 'اختر موظفاً فعالاً للجلسة %.',v_ref; end if;
   else
    perform mawatheeq_private.require_access(v_slot=any(v_cols));
    -- Somebody else has the place: theirs to keep.
    if (v_now<>'' and not v_now=any(v_team)) or (not item ? v_key and v_holder=v_slot and not (v_slot='counsel' and coalesce(r->>'lead','')<>'counsel')) then
     if v_new not in ('*',v_now) or v_new='' then raise exception 'للجلسة % اسم من خارج فريقك. أعد فتح الصفحة.',v_ref using errcode='40001'; end if;
     continue;
    end if;
    if v_new<>'' and not exists(select 1 from mawatheeq_private.roll_team(actor) t where t.user_id::text=v_new and v_slot=any(t.slots)) then
     raise exception 'اختر للجلسة % من فريقك.',v_ref using errcode='42501'; end if;
   end if;
   item:=item||jsonb_build_object(v_key,v_new);
  end loop;
  -- Who attends: the lawyer at a court, the adviser before experts and in investigations; the other one when that is all there is.
  v_who:=case when r->>'lead'='counsel' then coalesce(nullif(item->>'counselId',''),item->>'lawyerId','') else coalesce(nullif(item->>'lawyerId',''),item->>'counselId','') end;
  -- Nobody chosen: whoever had it before keeps it, unless it was this page that gave it to them. A lead's name does not
  -- take the sitting from whoever outside their people already has the place that attends it.
  if (v_who='' and not coalesce(item->>'assigneeId','')=any(v_before)) or (v_holder<>'' and v_holder=coalesce(nullif(r->>'lead',''),'lawyer')) then v_who:=coalesce(item->>'assigneeId',''); end if;
  item:=item||jsonb_build_object('assigneeId',v_who);
  if w.payload is distinct from item then perform mawatheeq_private.put_work(item,actor,actor); v_saved:=v_saved+1; end if;
 end loop;
 return jsonb_build_object('saved',v_saved);
end $$;

-- An account that leads people on the roll is told so with its own permissions, so its menu has the page.
do $$
declare d text; o text;
begin
 d:=pg_get_functiondef('mawatheeq_private.local_request_access(text,text,jsonb)'::regprocedure);
 if position('leadsRoll' in d)=0 then
  o:=$q$ when 'access' then return a;$q$;
  if position(o in d)=0 then raise exception 'local_request_access is not as expected'; end if;
  execute replace(d,o,$q$ when 'access' then return a||case when mawatheeq_private.can_read_cases(actor) and exists(select 1 from mawatheeq_private.roll_team(actor)) then '{"leadsRoll":true}'::jsonb else '{}'::jsonb end;$q$);
 end if;
end $$;

revoke all on function mawatheeq_private.roll_jobs(jsonb),mawatheeq_private.roll_slots(jsonb),mawatheeq_private.roll_team(uuid),mawatheeq_private.roll_request(text,text,jsonb) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
