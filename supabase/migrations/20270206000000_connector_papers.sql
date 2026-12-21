begin;
-- The connector writes the papers too (owner, 21 December 2026: «oh no no you must write. how else is it gonna be fully
-- automatic»): a key that makes collection files also makes their documents bundle and claim, as the files page does, and
-- saves them in the delivery's own «حافظة» and «صحيفة دعوى» folders through the office computer. Only those: a Word
-- paper (.docx) into one of those two folders under the payment orders; nothing else is ever written, moved or removed.
-- Making a paper is what the app calls an export, so these keys' accounts may export (within the connector's own
-- requests only: a key never signs in to the app).
update mawatheeq_private.member_access m set permissions=m.permissions||'{"canExport":true}'::jsonb, revision=m.revision+1
 from mawatheeq_private.connection_keys k
 where k.account_id=m.user_id and 'collections.write'=any(k.scopes) and coalesce((m.permissions->>'canExport')::boolean,false) is false;
do $$
declare d text := pg_get_functiondef('mawatheeq_private.connection_request(text,text,jsonb)'::regprocedure);
 a1 text := $q$'canEdit','collections.write'=any(v_scopes),'canExport',false)$q$;
 b1 text := $q$'canEdit','collections.write'=any(v_scopes),'canExport','collections.write'=any(v_scopes))$q$;
begin
 if position(b1 in d)>0 then return; end if;
 if position(a1 in d)=0 then raise exception 'connection_request is not as expected'; end if;
 execute replace(d,a1,b1);
end $$;

create or replace function mawatheeq_private.connect(p_action text, p_data jsonb default '{}', p_key text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_key text; k mawatheeq_private.connection_keys%rowtype; v_token text; v_out jsonb; v_rec jsonb; v_call text; v_by text;
begin
 v_key:=coalesce(nullif(p_key,''),nullif(btrim(coalesce((nullif(current_setting('request.headers',true),'')::jsonb)->>'x-mawatheeq-key','')),''));
 if v_key is null or v_key !~ '^mwk_[a-f0-9]{64}$' then raise exception 'مفتاح الربط غير صالح.' using errcode='28000'; end if;
 select * into k from mawatheeq_private.connection_keys where key_hash=extensions.digest(v_key,'sha256') and revoked_at is null;
 if k.id is null then raise exception 'مفتاح الربط غير صالح أو أُوقف.' using errcode='28000'; end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>(case when p_data->'data'->>'kind'='write' then 1500000 else 200000 end) then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 update mawatheeq_private.connection_keys set last_used_at=clock_timestamp() where id=k.id;
 select coalesce(nullif(a.display_name,''),a.username) into v_by from mawatheeq_private.accounts a where a.id=k.created_by;
 if p_action='whoami' then return jsonb_build_object('name',k.name,'scopes',to_jsonb(k.scopes),'for',v_by); end if;
 -- A session for this request alone, as the key's account.
 v_token:=encode(extensions.gen_random_bytes(32),'hex');
 insert into mawatheeq_private.sessions(token_hash,user_id,expires_at,away) values(extensions.digest(v_token,'sha256'),k.account_id,clock_timestamp()+interval '2 minutes',false);
 begin
  case p_action
  when 'files' then
   if not 'files.read'=any(k.scopes) then raise exception 'لا يملك المفتاح قراءة الملفات.' using errcode='42501'; end if;
   v_call:=coalesce(p_data->>'call','');
   if v_call not in ('bridges','ask','poll','chunk','finish') then raise exception 'طلب غير صالح.'; end if;
   if v_call='ask' and coalesce(p_data->'data'->>'kind','') not in ('list','read','write') then raise exception 'المفتاح يقرأ فقط.' using errcode='42501'; end if;
   -- A paper only: a Word file into a delivery's «حافظة» or «صحيفة دعوى» folder under the payment orders.
   if v_call='ask' and p_data->'data'->>'kind'='write' and (not 'collections.write'=any(k.scopes) or p_data->'data'->>'root' is distinct from 'orders'
     or coalesce(p_data->'data'->>'path','') !~ '^[^/]+(/[^/]+)*/(حافظة|صحيفة دعوى)/[^/]+\.docx$') then
    raise exception 'المفتاح يحفظ الحافظة والصحيفة في مجلداتهما فقط.' using errcode='42501';
   end if;
   v_out:=mawatheeq_private.files_request(v_token, v_call, coalesce(p_data->'data','{}'::jsonb));
  when 'collections.files' then
   if not 'collections.write'=any(k.scopes) then raise exception 'لا يملك المفتاح ملفات التحصيل.' using errcode='42501'; end if;
   v_out:=jsonb_build_object(
    'files',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'revision',r.revision,'archived',r.archived,'payload',r.payload,'updatedAt',r.updated_at)) from mawatheeq_private.department_records r where r.workspace='collections' and r.kind='file'),'[]'::jsonb),
    'clients',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',coalesce(c.payload->>'name',''))) from mawatheeq_private.client_entities c where c.merged_into is null),'[]'::jsonb));
  when 'collections.save' then
   if not 'collections.write'=any(k.scopes) then raise exception 'لا يملك المفتاح ملفات التحصيل.' using errcode='42501'; end if;
   v_rec:=p_data->'record';
   if jsonb_typeof(v_rec) is distinct from 'object' or jsonb_typeof(v_rec->'payload') is distinct from 'object' then raise exception 'بيانات الملف غير صالحة.'; end if;
   -- A collection file only, never archived or moved from here; a new one says who asked for it.
   if coalesce((v_rec->>'revision')::integer,0)=0 and btrim(coalesce(v_rec->'payload'->>'notes',''))='' then
    v_rec:=jsonb_set(v_rec,'{payload,notes}',to_jsonb('أُنشئ بمفتاح الربط «'||k.name||'»'||coalesce(' بطلب من '||v_by,'')||'.'));
   end if;
   v_out:=mawatheeq_private.department_request(v_token,'save_record',jsonb_build_object('workspace','collections','record',
    jsonb_build_object('id',coalesce(nullif(v_rec->>'id',''),gen_random_uuid()::text),'workspace','collections','kind','file','caseId','','subjectId','',
     'payload',v_rec->'payload','revision',coalesce((v_rec->>'revision')::integer,0),'archived',false)));
   -- The delivery the order came in (its folder under the payment orders), where its papers are saved.
   if btrim(coalesce(p_data->>'delivery',''))<>'' and v_out ? 'id' then
    perform mawatheeq_private.collection_set_delivery(v_token,jsonb_build_object('workspace','collections','items',jsonb_build_array(v_out->>'id'),'delivery',p_data->>'delivery'));
   end if;
  when 'collections.generate' then
   -- A file's paper (bundle or claim), its data as the app's own «الحافظة والصحيفة» uses it.
   if not 'collections.write'=any(k.scopes) then raise exception 'لا يملك المفتاح ملفات التحصيل.' using errcode='42501'; end if;
   v_out:=mawatheeq_private.department_request(v_token,'generate',jsonb_build_object('workspace','collections','id',p_data->>'id','revision',p_data->'revision',
    'kind',p_data->>'kind','outputId',gen_random_uuid()));
  else raise exception 'العملية المطلوبة غير متاحة.';
  end case;
 exception when others then
  delete from mawatheeq_private.sessions where token_hash=extensions.digest(v_token,'sha256');
  raise;
 end;
 delete from mawatheeq_private.sessions where token_hash=extensions.digest(v_token,'sha256');
 return v_out;
end $$;
create or replace function public.mawatheeq_connect(p_action text, p_data jsonb default '{}', p_key text default null) returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  return mawatheeq_private.connect(p_action, p_data, p_key);
exception when serialization_failure or deadlock_detected then
  raise exception '%', sqlerrm using errcode = 'PT409';
end $$;
notify pgrst,'reload schema';
commit;
