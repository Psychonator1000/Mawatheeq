begin;
-- «تحضير الملفات» and the handover of work are the office's own (owner, 26 December 2026): a client account is refused
-- there as it is in documents, discussions, chat, mail and the departments. The function came after those and was left
-- without the refusal, so a client account could read the draft papers of its own case and the names of the staff.
create or replace function public.mawatheeq_paper_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql set search_path='' as $$
begin
 perform mawatheeq_private.refuse_client(p_token);
 return mawatheeq_private.paper_request(p_token,p_action,p_data);
exception when serialization_failure or deadlock_detected then
 raise exception '%', sqlerrm using errcode='PT409';
end $$;
notify pgrst,'reload schema';
commit;
