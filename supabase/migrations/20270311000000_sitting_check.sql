-- «مطابقة الجلسات» (the office's boss, 30 December 2026, a handwritten note: «يتم المطابقة والمراجعة بعد 3 أيام عمل من قسم
-- المتابعة لما تم في الجلسات، وفي حالة وجود خلل يتم التنبيه على محدث الخلل بعدم تكراره»): three working days after a sitting,
-- what the case says of it is held against the court. What the court's own roll brought is the court's word already; what
-- a person entered is shown beside the date the roll gives next, and matched or marked wrong. A mistake is corrected in the
-- case and whoever entered it is told, once, until they say they read it.
--   * a new right, «مطابقة الجلسات», given to nobody: the owners have it, and give it to whom they choose;
--   * the mistakes of each person are read by whoever holds the right, and by that person alone.

begin;
create table if not exists mawatheeq_private.sitting_checks (
 id uuid primary key default gen_random_uuid(),
 case_id text not null references public.mawatheeq_cases(id) on delete cascade,
 day date not null, venue text not null check (venue in ('court','experts')),
 state text not null check (state in ('ok','wrong')), kind text not null default '' check (kind in ('','date','decision','missing','other')),
 -- What the case said when it was looked at, what the court said, and whether the case was put right.
 recorded jsonb not null default '{}', court jsonb not null default '{}', fixed boolean not null default false,
 note text not null default '' check (length(note)<=500),
 user_id uuid references mawatheeq_private.accounts(id) on delete set null,
 by_user uuid references mawatheeq_private.accounts(id) on delete set null,
 at timestamptz not null default clock_timestamp(), seen_at timestamptz, unique(case_id,day,venue));
create index if not exists sitting_checks_unread on mawatheeq_private.sitting_checks(user_id) where state='wrong' and seen_at is null;
create index if not exists sitting_checks_wrong on mawatheeq_private.sitting_checks(at) where state='wrong';
alter table mawatheeq_private.sitting_checks enable row level security;
revoke all on mawatheeq_private.sitting_checks from public,anon,authenticated;

create or replace function mawatheeq_private.at_experts(p_kind text,p_words text) returns text language sql immutable set search_path='' as $$
 select case when coalesce(p_kind,'')='جلسة خبراء' or coalesce(p_words,'') like '%خبراء%' then 'experts' else 'court' end $$;

-- Every sitting of some days with what the case says of it, who was to attend, and the next date the court's roll gives.
create or replace function mawatheeq_private.sitting_rows(p_user uuid,p_from date,p_to date) returns jsonb
 language sql stable set search_path='' as $$
 with files as materialized (
  select c.id,c.payload p from public.mawatheeq_cases c where not c.archived and coalesce(c.payload->>'workflow','') not in ('consultation','study')
 ), said as materialized (
  select f.id cid,x.e,(x.e->>'date') d,mawatheeq_private.at_experts(x.e->>'kind',x.e->>'venue') v,x.n
  from files f cross join lateral (select e,row_number() over () n from mawatheeq_private.case_entries(f.p) e) x
  where x.e->>'kind' in ('جلسة','جلسة خبراء') and x.e->>'date' between p_from::text and p_to::text
 ), hearing as materialized (
  select w.id,w.payload p,w.payload->>'caseId' cid,w.payload->>'dueDate' d,(w.created_at at time zone 'Asia/Kuwait')::date made,
   mawatheeq_private.at_experts('',concat_ws(' ',w.payload->>'title',w.payload->>'location')) v
  from mawatheeq_private.work_items w where w.payload->>'kind'='hearing' and coalesce(w.payload->>'status','')<>'cancelled' and coalesce(w.payload->>'caseId','')<>'' and w.payload->>'dueDate'>=p_from::text
 ), booked as (
  select h.*,count(*) over (partition by h.cid,h.d) many,max(h.v) over (partition by h.cid,h.d)<>min(h.v) over (partition by h.cid,h.d) both_places
  from hearing h where h.d<=p_to::text
 ), awaited as (
  -- A day the case itself waits for: what its sitting before that day was adjourned to, with no row on the calendar.
  select f.id cid,l.d,mawatheeq_private.at_experts(e.e->>'kind',case when e.e->>'decision' like 'إحالة إلى إدارة الخبراء%' then 'خبراء' else e.e->>'venue' end) v,e.e
  from files f join mawatheeq_private.case_list c on c.id=f.id cross join lateral (select distinct x d from unnest(c.followups) x where x between p_from::text and p_to::text) l
   cross join lateral (select y.e from (select e,row_number() over () n from mawatheeq_private.case_entries(f.p) e) y where (y.e->>'kind' in ('جلسة','جلسة خبراء') or y.e->>'kind'='قيد الدعوى') and coalesce(y.e->>'date','')<l.d
     order by coalesce(y.e->>'date','') desc,y.n desc limit 1) e
  where e.e->>'followup'=l.d
 ), keys as (
  select distinct cid,d,v from said
  union select b.cid,b.d,b.v from booked b join files f on f.id=b.cid where not exists(select 1 from said s where s.cid=b.cid and s.d=b.d and (s.v=b.v or not b.both_places))
  union select a.cid,a.d,a.v from awaited a where not exists(select 1 from said s where s.cid=a.cid and s.d=a.d) and not exists(select 1 from booked b where b.cid=a.cid and b.d=a.d)
 ), next as (
  -- What the roll gave after the sitting. A row it had before that day is another appointment, not this one's result; and
  -- once the case has been before the court again, the next date is that later sitting's.
  select distinct on (k.cid,k.d,k.v) k.cid,k.d,k.v,h.d nd,btrim(coalesce((regexp_match(h.p->>'notes','(?:الغرض|القرار السابق):\s*([^·]+)'))[1],'')) said
  from keys k join hearing h on h.cid=k.cid and h.d>k.d and h.made>=k.d::date and h.p->>'notes' like 'من رول%'
  where not exists(select 1 from hearing o where o.cid=k.cid and o.d>k.d and o.d<h.d and o.d<=(now() at time zone 'Asia/Kuwait')::date::text)
   and not exists(select 1 from files f cross join lateral mawatheeq_private.case_entries(f.p) e where f.id=k.cid and e->>'kind' in ('جلسة','جلسة خبراء') and e->>'date'>k.d and e->>'date'<h.d)
  order by k.cid,k.d,k.v,h.d
 )
 select coalesce(jsonb_agg(jsonb_build_object('caseId',k.cid,'day',k.d,'venue',k.v,'code',coalesce(nullif(f.p->>'code',''),f.p->>'autoNumber',''),
   'client',coalesce(nullif(f.p->>'clientEntityName',''),f.p->>'client',''),'opponent',coalesce(f.p->>'opponent',''),
   'court',coalesce(nullif(b.p->>'location',''),nullif(s.e->>'court',''),a.e->>'court',f.p->>'court',''),'time',coalesce(b.p->>'dueTime',''),
   'entry',case when s.e is not null then jsonb_build_object('id',s.e->>'id','decision',coalesce(s.e->>'decision',''),'text',coalesce(s.e->>'text',''),'next',coalesce(s.e->>'followup',''),'by',coalesce(s.e->>'recordedBy',''),'source',coalesce(s.e->>'source',''),'state','in')
     when h.entry is not null then jsonb_build_object('id',h.entry->>'id','decision',coalesce(h.entry->>'decision',''),'text',coalesce(h.entry->>'text',''),'next',coalesce(h.entry->>'followup',''),'by',coalesce(h.entry->>'recordedBy',''),'source','','state','waiting')
     when r.line is not null then jsonb_build_object('id','','decision','','text',coalesce(r.line->>'result',''),'next','','by',r.name,'source','','state','waiting')
     when k.v='court' and (f.p->>'date'=k.d or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(f.p->'stages')='array' then f.p->'stages' else '[]' end) g where g->>'date'=k.d))
      then jsonb_build_object('id','','decision','صدور الحكم','text',coalesce(nullif(f.p->>'outcome',''),''),'next','','by','','source','','state','judged')
     when b.p->>'status' in ('done','not_done') then jsonb_build_object('id','','decision','','text',coalesce(nullif(b.p->>'completionNote',''),case when b.p->>'status'='not_done' then 'لم تُعقد' else '' end),'next','','by',coalesce((select coalesce(nullif(u.display_name,''),u.username) from mawatheeq_private.work_items w join mawatheeq_private.accounts u on u.id=w.updated_by where w.id=b.id),''),'source','','state','closed') end,
   'attend',coalesce(nullif(b.p->>'assigneeId',''),nullif(b.p->>'lawyerId',''),nullif(b.p->>'counselId',''),''),'clerk',coalesce(b.p->>'clerkId',''),'lawyer',coalesce(f.p->>'lawyer',''),
   'next',case when n.nd is not null then jsonb_build_object('date',n.nd,'said',n.said) end,
   'check',case when x.id is not null then jsonb_build_object('id',x.id,'state',x.state,'kind',x.kind,'note',x.note,'userId',coalesce(x.user_id::text,''),'fixed',x.fixed,'at',x.at,'seen',x.seen_at,'by',coalesce((select coalesce(nullif(u.display_name,''),u.username) from mawatheeq_private.accounts u where u.id=x.by_user),'')) end)
  order by k.d desc,k.cid,k.v),'[]')
 from keys k join files f on f.id=k.cid
  left join lateral (select * from said s where s.cid=k.cid and s.d=k.d and s.v=k.v order by s.n desc limit 1) s on true
  left join lateral (select * from booked b where b.cid=k.cid and b.d=k.d and (b.v=k.v or not b.both_places) order by (b.p->>'status' in ('done','not_done')),b.many limit 1) b on true
  left join lateral (select a.e from awaited a where a.cid=k.cid and a.d=k.d and a.v=k.v limit 1) a on true
  left join lateral (select h.entry from mawatheeq_private.held_sittings h where s.e is null and h.case_id=k.cid and h.state='waiting' and h.entry->>'date'=k.d order by h.created_at desc limit 1) h on true
  left join lateral (select l.value line,coalesce(nullif(u.display_name,''),u.username) name from mawatheeq_private.daily_reports q join mawatheeq_private.accounts u on u.id=q.user_id
    cross join lateral jsonb_array_elements(case when jsonb_typeof(q.payload->'hearings')='array' then q.payload->'hearings' else '[]' end) l
    where s.e is null and h.entry is null and q.report_date=k.d::date and q.confirm_state='waiting' and (l.value->>'caseId'=k.cid or starts_with(coalesce(l.value->>'key',''),'h:'||k.cid||':')) limit 1) r on true
  left join next n on n.cid=k.cid and n.d=k.d and n.v=k.v
  left join mawatheeq_private.sitting_checks x on x.case_id=k.cid and x.day=k.d::date and x.venue=k.v
 where mawatheeq_private.can_case(p_user,k.cid) $$;

-- One mistake as its person, and whoever checks, read it.
create or replace function mawatheeq_private.sitting_mistake(x mawatheeq_private.sitting_checks) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',x.id,'caseId',x.case_id,'day',x.day,'kind',x.kind,'note',x.note,'fixed',x.fixed,'at',x.at,'seen',x.seen_at,'userId',coalesce(x.user_id::text,''),
  'code',coalesce(nullif(c.payload->>'code',''),c.payload->>'autoNumber',''),'client',coalesce(nullif(c.payload->>'clientEntityName',''),c.payload->>'client',''),'opponent',coalesce(c.payload->>'opponent',''))
 from public.mawatheeq_cases c where c.id=x.case_id $$;
-- What this person was told and has not said they read.
create or replace function mawatheeq_private.my_mistakes(p_user uuid) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(mawatheeq_private.sitting_mistake(x) order by x.at),'[]') from mawatheeq_private.sitting_checks x where x.user_id=p_user and x.state='wrong' and x.seen_at is null $$;

-- A sitting put right where it stands: in the log, or in a degree closed since.
create or replace function mawatheeq_private.sitting_fixed(p jsonb,p_id text,p_entry jsonb) returns jsonb language sql immutable set search_path='' as $$
 select case when exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p->'procedures')='array' then p->'procedures' else '[]' end) e where e->>'id'=p_id)
  then p||jsonb_build_object('procedures',(select jsonb_agg(case when e.value->>'id'=p_id then p_entry else e.value end order by e.ordinality) from jsonb_array_elements(p->'procedures') with ordinality e))
  else p||jsonb_build_object('stages',(select jsonb_agg(case when jsonb_typeof(s.value->'procedures')='array' and exists(select 1 from jsonb_array_elements(s.value->'procedures') e where e->>'id'=p_id)
    then s.value||jsonb_build_object('procedures',(select jsonb_agg(case when e.value->>'id'=p_id then p_entry else e.value end order by e.ordinality) from jsonb_array_elements(s.value->'procedures') with ordinality e)) else s.value end order by s.ordinality)
    from jsonb_array_elements(p->'stages') with ordinality s)) end $$;

create or replace function mawatheeq_private.check_request(p_token text,p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare actor uuid; v_from date; v_to date; v_day date; v_venue text; v_state text; v_kind text; v_note text; v_who uuid; v_name text; v_next text; v_old text; c record; e jsonb; n jsonb; w jsonb; x mawatheeq_private.sitting_checks; v_fixed boolean:=false;
begin
 actor:=mawatheeq_private.authorize(p_token);
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>30000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 if p_action='check_seen' then
  -- One's own word that it was read; someone looking through another's account says nothing in their place.
  if not exists(select 1 from mawatheeq_private.sessions s where s.token_hash=extensions.digest(p_token,'sha256') and s.impersonated_by is not null) then
   update mawatheeq_private.sitting_checks set seen_at=clock_timestamp() where id=(p_data->>'id')::uuid and user_id=actor and state='wrong' and seen_at is null; end if;
  return jsonb_build_object('checks',mawatheeq_private.my_mistakes(actor));
 end if;
 perform mawatheeq_private.require_access(coalesce(mawatheeq_private.admin_powers(actor) ? 'check',false) and mawatheeq_private.can_read_cases(actor));
 if p_action='check_days' then
  begin v_from:=(p_data->>'from')::date; v_to:=(p_data->>'to')::date; exception when others then raise exception 'نطاق التاريخ غير صالح.' using errcode='22023'; end;
  if v_from is null or v_to is null or v_to<v_from or v_to-v_from>31 then raise exception 'نطاق التاريخ غير صالح.' using errcode='22023'; end if;
  return jsonb_build_object('rows',mawatheeq_private.sitting_rows(actor,v_from,v_to),'since',(select min(m.day) from mawatheeq_private.sitting_checks m),
   'people',(select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'name',coalesce(nullif(u.display_name,''),u.username),'login',u.username,'lawyerNames',case when jsonb_typeof(a.permissions->'lawyerNames')='array' then a.permissions->'lawyerNames' else '[]'::jsonb end) order by coalesce(nullif(u.display_name,''),u.username)),'[]')
     from mawatheeq_private.accounts u join public.mawatheeq_members m on m.user_id=u.id left join mawatheeq_private.member_access a on a.user_id=u.id
     where u.enabled and coalesce(a.permissions->>'accountKind','')<>'client' and not exists(select 1 from mawatheeq_private.connection_keys k where k.account_id=u.id)),
   'mistakes',(select coalesce(jsonb_agg(mawatheeq_private.sitting_mistake(m) order by m.at desc),'[]') from mawatheeq_private.sitting_checks m
     where m.state='wrong' and m.user_id is not null and m.at>=(date_trunc('month',now() at time zone 'Asia/Kuwait') at time zone 'Asia/Kuwait') and mawatheeq_private.can_case(actor,m.case_id)));
 end if;
 perform mawatheeq_private.require_access((mawatheeq_private.access_for(actor)->>'canEdit')::boolean);
 if p_action='check_undo' then
  select * into x from mawatheeq_private.sitting_checks where id=(p_data->>'id')::uuid for update;
  if x.id is null then return '{}'::jsonb; end if;
  perform mawatheeq_private.require_access(mawatheeq_private.can_case(actor,x.case_id));
  if x.seen_at is not null then raise exception 'اطّلع صاحبها على التنبيه، فلا يُسحب.'; end if;
  delete from mawatheeq_private.sitting_checks where id=x.id;
  return jsonb_build_object('fixed',x.fixed);
 end if;
 if p_action<>'check_save' then raise exception 'العملية المطلوبة غير متاحة.'; end if;

 v_venue:=p_data->>'venue'; v_state:=p_data->>'state'; v_kind:=coalesce(p_data->>'kind',''); v_note:=btrim(coalesce(p_data->>'note',''));
 if coalesce(p_data->>'day','') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(v_venue,'') not in ('court','experts') or coalesce(v_state,'') not in ('ok','wrong') then raise exception 'الطلب غير صالح.'; end if;
 v_day:=(p_data->>'day')::date;
 if v_day>=(now() at time zone 'Asia/Kuwait')::date then raise exception 'لم يمضِ يوم هذه الجلسة بعد.'; end if;
 if v_state='wrong' and v_kind not in ('date','decision','missing','other') then raise exception 'اختر الخلل.'; end if;
 v_who:=nullif(p_data->>'userId','')::uuid;
 if v_state='wrong' and v_who is not null then
  if v_note='' then raise exception 'اكتب نص التنبيه.'; end if;
  if not exists(select 1 from mawatheeq_private.accounts u join public.mawatheeq_members m on m.user_id=u.id left join mawatheeq_private.member_access a on a.user_id=u.id
    where u.id=v_who and u.enabled and coalesce(a.permissions->>'accountKind','')<>'client') then raise exception 'اختر موظفاً فعالاً.'; end if;
 end if;
 -- The case's own log says who put it right, and the right covers a degree closed since.
 perform set_config('request.jwt.claim.sub',actor::text,true); perform set_config('mawatheeq.power','check',true);
 perform pg_advisory_xact_lock(hashtext('mawatheeq-case-writes'));
 select t.payload,t.revision,t.archived into c from public.mawatheeq_cases t where t.id=p_data->>'caseId';
 perform mawatheeq_private.require_access(c.payload is not null and mawatheeq_private.can_case(actor,p_data->>'caseId'));
 if c.archived then raise exception 'القضية في الأرشيف. أعد فتح الصفحة.' using errcode='40001'; end if;
 select * into x from mawatheeq_private.sitting_checks where case_id=p_data->>'caseId' and day=v_day and venue=v_venue for update;
 if x.id is not null and x.id::text is distinct from p_data->>'checkId' then raise exception 'روجعت هذه الجلسة قبل قليل. أعد فتح الصفحة.' using errcode='40001'; end if;
 if x.seen_at is not null then raise exception 'اطّلع صاحبها على التنبيه، فلا يُغيّر.'; end if;
 -- What was looked at is what the case still says.
 if coalesce(p_data->'recorded'->>'id','')<>'' then
  select t into e from mawatheeq_private.case_entries(c.payload) t where t->>'id'=p_data->'recorded'->>'id' and t->>'date'=v_day::text limit 1;
  if e is null or coalesce(e->>'decision','')<>coalesce(p_data->'recorded'->>'decision','') or coalesce(e->>'text','')<>coalesce(p_data->'recorded'->>'text','') or coalesce(e->>'followup','')<>coalesce(p_data->'recorded'->>'next','') then
   raise exception 'تغيّرت نتيجة هذه الجلسة منذ فتحت الصفحة. راجعها من جديد.' using errcode='40001'; end if;
 elsif exists(select 1 from mawatheeq_private.case_entries(c.payload) t where t->>'date'=v_day::text and t->>'kind'=case when v_venue='experts' then 'جلسة خبراء' else 'جلسة' end) then
  raise exception 'سُجلت نتيجة هذه الجلسة منذ فتحت الصفحة. راجعها من جديد.' using errcode='40001';
 end if;

 if v_state='wrong' and jsonb_typeof(p_data->'fix')='object' then
  n:=p_data->'fix'; v_next:=coalesce(n->>'followup',''); v_old:=coalesce(e->>'followup','');
  if e is null and btrim(coalesce(n->>'text',''))='' and btrim(coalesce(n->>'decision',''))='' then raise exception 'اختر القرار الصحيح.'; end if;
  if v_next<>'' and (v_next !~ '^\d{4}-\d{2}-\d{2}$' or v_next::date<=v_day) then raise exception 'الموعد الصحيح بعد يوم الجلسة.'; end if;
  select coalesce(nullif(u.display_name,''),u.username) into v_name from mawatheeq_private.accounts u where u.id=actor;
  if e is not null then
   n:=e||jsonb_build_object('decision',left(coalesce(n->>'decision',''),200),'text',left(coalesce(n->>'text',''),4000),'followup',v_next,'nextTime',case when v_next=v_old then coalesce(e->>'nextTime','') else '' end);
   if n is distinct from e then
    perform mawatheeq_private.mawatheeq_save_case(mawatheeq_private.sitting_fixed(c.payload,e->>'id',n)||jsonb_build_object('revision',c.revision)); v_fixed:=true;
    -- The next hearing the wrong date had put on the calendar goes to the right one; what came from the roll stays the roll's.
    if v_old<>'' and v_old<>v_next then
     for w in select i.payload from mawatheeq_private.work_items i where i.payload->>'kind'='hearing' and i.payload->>'caseId'=p_data->>'caseId' and i.payload->>'dueDate'=v_old and i.payload->>'status' not in ('done','not_done','cancelled') and coalesce(i.payload->>'notes','') not like 'من رول%' loop
      perform mawatheeq_private.put_work(case when v_next='' or exists(select 1 from mawatheeq_private.work_items o where o.payload->>'kind'='hearing' and o.payload->>'caseId'=p_data->>'caseId' and o.payload->>'dueDate'=v_next and o.payload->>'status'<>'cancelled')
       then w||jsonb_build_object('status','cancelled','completionNote','صُحّح موعد الجلسة') else w||jsonb_build_object('dueDate',v_next,'dueTime','') end,actor,actor);
     end loop;
    end if;
   end if;
  else
   n:=jsonb_build_object('id',gen_random_uuid(),'date',v_day::text,'kind',case when v_venue='experts' then 'جلسة خبراء' else 'جلسة' end,'venue',case when v_venue='experts' then 'إدارة الخبراء' else 'المحكمة' end,
    'court',left(coalesce(n->>'court',''),500),'decision',left(coalesce(n->>'decision',''),200),'text',left(coalesce(n->>'text',''),4000),'followup',v_next,'nextTime','','recordedBy',v_name,'source','مطابقة الجلسات');
   perform mawatheeq_private.mawatheeq_save_case(c.payload||jsonb_build_object('procedures',(case when jsonb_typeof(c.payload->'procedures')='array' then c.payload->'procedures' else '[]'::jsonb end)||jsonb_build_array(n),'revision',c.revision));
   perform mawatheeq_private.close_day_row(p_data->>'caseId',n,actor,actor); v_fixed:=true;
  end if;
 end if;
 insert into mawatheeq_private.sitting_checks(case_id,day,venue,state,kind,recorded,court,fixed,note,user_id,by_user)
  values(p_data->>'caseId',v_day,v_venue,v_state,case when v_state='wrong' then v_kind else '' end,
   jsonb_build_object('decision',left(coalesce(p_data->'recorded'->>'decision',''),200),'text',left(coalesce(p_data->'recorded'->>'text',''),1000),'next',left(coalesce(p_data->'recorded'->>'next',''),10)),
   jsonb_build_object('date',left(coalesce(p_data->'court'->>'date',''),10),'said',left(coalesce(p_data->'court'->>'said',''),300)),v_fixed,case when v_state='wrong' and v_who is not null then left(v_note,500) else '' end,case when v_state='wrong' then v_who end,actor)
  on conflict(case_id,day,venue) do update set state=excluded.state,kind=excluded.kind,recorded=excluded.recorded,court=excluded.court,fixed=mawatheeq_private.sitting_checks.fixed or excluded.fixed,note=excluded.note,user_id=excluded.user_id,by_user=excluded.by_user,at=clock_timestamp(),seen_at=null
  returning * into x;
 return jsonb_build_object('id',x.id,'fixed',x.fixed);
end $$;

do $$
declare d text; o text;
begin
 -- The right: the owners', and whoever they give it to.
 d:=pg_get_functiondef('mawatheeq_private.admin_powers(uuid)'::regprocedure);
 if position('"records","roll"]''::jsonb' in d)>0 then execute replace(d,'"records","roll"]''::jsonb','"records","roll","check"]''::jsonb');
 elsif position('"check"' in d)=0 then raise exception 'admin_powers is not as expected'; end if;
 d:=pg_get_functiondef('mawatheeq_private.save_access_powers(uuid,jsonb,integer)'::regprocedure);
 if position($q$jsonb_array_length(v_powers)>8$q$ in d)>0 and position($q$'records','roll')$q$ in d)>0 then
  execute replace(replace(d,$q$jsonb_array_length(v_powers)>8$q$,$q$jsonb_array_length(v_powers)>9$q$),$q$'records','roll')$q$,$q$'records','roll','check')$q$);
 elsif position($q$'roll','check')$q$ in d)=0 then raise exception 'save_access_powers is not as expected'; end if;
 d:=pg_get_functiondef('mawatheeq_private.office_request(text,text,jsonb)'::regprocedure);
 if position('check_request' in d)=0 then
  o:=$q$ if p_action in ('roll_days','roll_save') then return mawatheeq_private.roll_request(p_token,p_action,p_data); end if;$q$;
  if position(o in d)=0 then raise exception 'office_request is not as expected'; end if;
  execute replace(d,o,o||$q$
 if p_action in ('check_days','check_save','check_undo','check_seen') then return mawatheeq_private.check_request(p_token,p_action,p_data); end if;$q$);
 end if;
 -- Told with the app's own «still here», as what waits to be confirmed is.
 d:=pg_get_functiondef('mawatheeq_private.daily_request(text,text,jsonb)'::regprocedure);
 if position('my_mistakes' in d)=0 then
  o:=$q$from mawatheeq_private.held_sittings h where h.user_id=actor and h.state<>'confirmed'),
   'returned',(select coalesce(jsonb_agg(x.report_date order by x.report_date),'[]') from mawatheeq_private.daily_reports x where x.user_id=actor and x.confirm_state='returned'));$q$;
  if position(o in d)=0 then raise exception 'daily_request is not as expected'; end if;
  execute replace(d,o,replace(o,$q$'returned',(select$q$,$q$'checks',mawatheeq_private.my_mistakes(actor),'returned',(select$q$));
 end if;
end $$;
revoke all on function mawatheeq_private.at_experts(text,text),mawatheeq_private.sitting_rows(uuid,date,date),mawatheeq_private.sitting_mistake(mawatheeq_private.sitting_checks),mawatheeq_private.my_mistakes(uuid),
 mawatheeq_private.sitting_fixed(jsonb,text,jsonb),mawatheeq_private.check_request(text,text,jsonb) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
