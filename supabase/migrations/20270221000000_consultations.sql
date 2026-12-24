begin;
-- «الاستشارات» in «الاستقبال» (owner, 24 December 2026): the register of legal consultations the office kept in a
-- sheet, with its columns and its printed form. The numbers go on after the sheet's last, 449; a number may also be
-- typed, and no two consultations share one. Safe to run again.
create table if not exists mawatheeq_private.consultations (
 id uuid primary key default gen_random_uuid(),
 number integer not null unique check (number between 1 and 999999),
 client_name text not null check (length(btrim(client_name)) between 1 and 200),
 received_on date,
 subject text not null check (length(btrim(subject)) between 1 and 2000),
 kind text not null default '' check (kind in ('','contracts','drafting','labour','opinion')),
 received_via text not null default '' check (length(received_via)<=160),
 assignee text not null default '' check (length(assignee)<=120),
 second_assignee text not null default '' check (length(second_assignee)<=120),
 assignee_replied_on date,
 assignee_replied_via text not null default '' check (length(assignee_replied_via)<=160),
 client_replied_on date,
 client_replied_via text not null default '' check (length(client_replied_via)<=160),
 minutes integer check (minutes between 0 and 60000),
 second_minutes integer check (second_minutes between 0 and 60000),
 follow_on date,
 closed boolean not null default false,
 notes text not null default '' check (length(notes)<=4000),
 box text not null default '' check (length(box)<=40),
 revision integer not null default 1,
 created_by uuid references mawatheeq_private.accounts(id),
 created_at timestamptz not null default now(),
 updated_by uuid references mawatheeq_private.accounts(id),
 updated_at timestamptz not null default now()
);
alter table mawatheeq_private.consultations enable row level security;
revoke all on mawatheeq_private.consultations from public,anon,authenticated;

create or replace function mawatheeq_private.consultation_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid; desk boolean; edit boolean; v jsonb; r mawatheeq_private.consultations%rowtype; n mawatheeq_private.consultations%rowtype; k text;
begin
 actor:=mawatheeq_private.authorize(p_token);
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>40000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 desk:=mawatheeq_private.has_section(actor,'reception');
 edit:=desk and coalesce((mawatheeq_private.access_for(actor)->>'canEdit')::boolean,false);
 case p_action
 when 'list' then
  perform mawatheeq_private.require_access(desk);
  return jsonb_build_object('canEdit',edit,'next',(select greatest(coalesce(max(number),0),449)+1 from mawatheeq_private.consultations),
   'rows',coalesce((select jsonb_agg(to_jsonb(c)-'created_by'-'updated_by'-'created_at'-'updated_at' order by c.number desc) from mawatheeq_private.consultations c),'[]'),
   'people',coalesce((select jsonb_agg(x.name order by x.name) from (select distinct coalesce(nullif(a.display_name,''),a.username) name from mawatheeq_private.accounts a where a.enabled) x),'[]'));
 when 'save' then
  perform mawatheeq_private.require_access(edit);
  v:=p_data->'consultation'; if jsonb_typeof(v) is distinct from 'object' then raise exception 'بيانات الاستشارة غير صالحة.'; end if;
  -- One at a time, so two people saving together never take the same number.
  perform pg_advisory_xact_lock(hashtext('consultations'));
  -- Texts are trimmed; an empty date or time is none.
  foreach k in array array['client_name','subject','received_via','assignee','second_assignee','assignee_replied_via','client_replied_via','notes','box'] loop
   v:=jsonb_set(v,array[k],to_jsonb(btrim(coalesce(v->>k,'')))); end loop;
  foreach k in array array['received_on','assignee_replied_on','client_replied_on','follow_on','minutes','second_minutes','number'] loop
   if coalesce(v->>k,'')='' then v:=v-k; end if; end loop;
  if v->>'client_name'='' then raise exception 'اكتب اسم العميل.'; end if;
  if v->>'subject'='' then raise exception 'اكتب موضوع الاستشارة.'; end if;
  n:=jsonb_populate_record(null::mawatheeq_private.consultations,v);
  if n.client_replied_on<n.received_on or n.assignee_replied_on<n.received_on then raise exception 'تاريخ الرد قبل تاريخ ورود الاستشارة.'; end if;
  if n.second_assignee='' then n.second_minutes:=null; end if;
  if n.id is not null then select * into r from mawatheeq_private.consultations where id=n.id for update; end if;
  if n.id is not null and r.id is null and coalesce(n.revision,0)>0 then raise exception 'حُذفت هذه الاستشارة. حدّث الصفحة.' using errcode='PT409'; end if;
  if r.id is not null and r.revision is distinct from n.revision then raise exception 'عُدّلت هذه الاستشارة من جهاز آخر. حدّث الصفحة.' using errcode='PT409'; end if;
  n.number:=coalesce(n.number,r.number,(select greatest(coalesce(max(number),0),449)+1 from mawatheeq_private.consultations));
  if exists(select 1 from mawatheeq_private.consultations where number=n.number and id is distinct from r.id) then raise exception 'الرقم % مستخدم لاستشارة أخرى.',n.number; end if;
  if r.id is null then
   insert into mawatheeq_private.consultations(id,number,client_name,received_on,subject,kind,received_via,assignee,second_assignee,assignee_replied_on,assignee_replied_via,client_replied_on,client_replied_via,minutes,second_minutes,follow_on,closed,notes,box,created_by,updated_by)
    values(coalesce(n.id,gen_random_uuid()),n.number,n.client_name,n.received_on,n.subject,coalesce(n.kind,''),n.received_via,n.assignee,n.second_assignee,n.assignee_replied_on,n.assignee_replied_via,n.client_replied_on,n.client_replied_via,n.minutes,n.second_minutes,n.follow_on,coalesce(n.closed,false),n.notes,n.box,actor,actor)
    returning * into r;
  else
   update mawatheeq_private.consultations set number=n.number,client_name=n.client_name,received_on=n.received_on,subject=n.subject,kind=coalesce(n.kind,''),received_via=n.received_via,assignee=n.assignee,second_assignee=n.second_assignee,
    assignee_replied_on=n.assignee_replied_on,assignee_replied_via=n.assignee_replied_via,client_replied_on=n.client_replied_on,client_replied_via=n.client_replied_via,minutes=n.minutes,second_minutes=n.second_minutes,
    follow_on=n.follow_on,closed=coalesce(n.closed,false),notes=n.notes,box=n.box,revision=revision+1,updated_by=actor,updated_at=now() where id=r.id returning * into r;
  end if;
  return to_jsonb(r)-'created_by'-'updated_by'-'created_at'-'updated_at';
 when 'delete' then
  perform mawatheeq_private.require_access(edit);
  delete from mawatheeq_private.consultations where id=nullif(p_data->>'id','')::uuid and revision=(p_data->>'revision')::integer returning * into r;
  if r.id is null then raise exception 'عُدّلت هذه الاستشارة من جهاز آخر. حدّث الصفحة.' using errcode='PT409'; end if;
  insert into public.mawatheeq_audit(actor,record_id,action) values(actor,r.id::text,'consultation_deleted');
  return '{}';
 else raise exception 'العملية المطلوبة غير متاحة.';
 end case;
end $$;
create or replace function public.mawatheeq_consultation_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql set search_path='' as $$
begin
 return mawatheeq_private.consultation_request(p_token,p_action,p_data);
exception when serialization_failure or deadlock_detected then
 raise exception '%', sqlerrm using errcode='PT409';
end $$;
revoke all on function mawatheeq_private.consultation_request(text,text,jsonb),public.mawatheeq_consultation_request(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.mawatheeq_consultation_request(text,text,jsonb),mawatheeq_private.consultation_request(text,text,jsonb) to anon,authenticated;
notify pgrst,'reload schema';
commit;
