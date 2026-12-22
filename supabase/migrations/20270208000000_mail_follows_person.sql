-- A person's own mailbox shows in the mail page of every section they work in (owner, 23 December 2026: «why must I tell
-- what branch?»). A shared mailbox still belongs to its section, and what colleagues may see of a personal one is still
-- decided in its section by the administrator.
begin;
create or replace function mawatheeq_private.mail_rights(p_user uuid,p_account uuid) returns text[]
language plpgsql stable security definer set search_path='' as $$
declare a mawatheeq_private.mail_accounts%rowtype; v mawatheeq_private.mail_visibility%rowtype; r text[]:='{}';
begin
 select * into a from mawatheeq_private.mail_accounts where id=p_account;
 if a.id is null then return r; end if;
 -- One's own mailbox follows the person: any section with mail that they can open is enough.
 if a.owner_id=p_user then
  return case when exists(select 1 from unnest(array['legal','secretary','collections','accounting','hr','archive']) w where mawatheeq_private.mail_can_open(p_user,w)) then array['inbox','sent','send'] else r end;
 end if;
 if not mawatheeq_private.mail_can_open(p_user,a.workspace) then return r; end if;
 if mawatheeq_private.mail_is_owner(p_user) then return array['inbox','sent','send']; end if;
 if a.owner_id is null then
  return array['inbox','sent']||case when coalesce((mawatheeq_private.access_for(p_user)->>'canEdit')::boolean,false) then array['send'] else '{}'::text[] end;
 end if;
 select * into v from mawatheeq_private.mail_visibility where user_id=p_user and workspace=a.workspace;
 if v.see_inbox then r:=r||'inbox'::text; end if;
 if v.see_sent then r:=r||'sent'::text; end if;
 if v.can_send then r:=r||'send'::text; end if;
 return r;
end $$;

create or replace function mawatheeq_private.mail_request(p_token text,p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r jsonb; actor uuid; v_ws text; v_folder text; v_q text; v_limit integer;
begin
 if p_action='list' then
  actor:=mawatheeq_private.authorize(p_token);
  perform set_config('request.jwt.claim.sub',actor::text,true);
  v_ws:=p_data->>'workspace'; v_folder:=coalesce(nullif(p_data->>'folder',''),'inbox');
  v_q:=nullif(btrim(coalesce(p_data->>'q','')),'');
  if v_q is not null then v_q:='%'||replace(replace(replace(left(v_q,200),'\','\\'),'%','\%'),'_','\_')||'%'; end if;
  v_limit:=least(greatest(coalesce((p_data->>'limit')::integer,50),1),200);
  perform mawatheeq_private.require_access(v_ws is not null and mawatheeq_private.mail_can_open(actor,v_ws));
  return (with acc as (
    select ac.id,mawatheeq_private.mail_rights(actor,ac.id) rights from mawatheeq_private.mail_accounts ac
    where (ac.workspace=v_ws or ac.owner_id=actor) and (coalesce(p_data->>'accountId','')='' or ac.id=(p_data->>'accountId')::uuid)),
   pick as (
    select mm,mm.sent_at s,mm.id i from mawatheeq_private.mail_messages mm join acc on acc.id=mm.account_id
    where (v_folder='all' or mm.folder=v_folder) and mm.folder=any(acc.rights)
     and (v_q is null or mm.subject ilike v_q or mm.from_addr ilike v_q or mm.from_name ilike v_q or mm.snippet ilike v_q or mm.to_list::text ilike v_q)
     and (coalesce(p_data->>'filter','')='' or (p_data->>'filter'='unread' and mm.folder='inbox' and not mm.initial and not exists(select 1 from mawatheeq_private.mail_reads rr where rr.message_id=mm.id and rr.user_id=actor))
       or (p_data->>'filter'='open' and mm.folder='inbox' and mm.state='open') or (p_data->>'filter'='mine' and mm.assigned_to=actor))
     and (coalesce(p_data->>'before','')='' or mm.sent_at<(p_data->>'before')::timestamptz)
    order by mm.sent_at desc,mm.id limit v_limit)
   select coalesce(jsonb_agg(mawatheeq_private.mail_summary_json(pick.mm,actor) order by pick.s desc,pick.i),'[]') from pick);
 end if;
 r:=mawatheeq_private.mail_request_core(p_token,p_action,p_data);
 -- The core checked the rights; only what this person could open or mark is queued.
 if p_action='get' and r->>'folder'='inbox' then
  perform mawatheeq_private.mail_queue_seen(array[(r->>'id')::uuid],true);
 elsif p_action='mark' then
  perform mawatheeq_private.mail_queue_seen(array(select (y#>>'{}')::uuid from jsonb_array_elements(p_data->'ids') y
   where exists(select 1 from mawatheeq_private.mail_messages mm where mm.id=(y#>>'{}')::uuid and 'inbox'=any(mawatheeq_private.mail_rights(mawatheeq_private.authorize(p_token),mm.account_id)))),
   coalesce((p_data->>'read')::boolean,true));
 end if;
 return r;
end $$;
commit;
