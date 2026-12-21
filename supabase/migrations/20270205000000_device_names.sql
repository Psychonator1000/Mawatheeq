begin;
-- Device names (owner, 21 December 2026: «let's add the device type as well … I mean iphone, samsung, etc»): the browser
-- now sends the phone's make and model where it can tell («Samsung SM-S918B · Chrome»). A device already known takes the
-- newer name on its next sign-in, so the staff cards show it without anyone signing in afresh.
do $$
declare d text := pg_get_functiondef('mawatheeq_private.device_request(text,text,jsonb)'::regprocedure);
 a1 text := $q$        returning * into d;
      end if;
      update mawatheeq_private.sessions set device_id = d.id$q$;
 b1 text := $q$        returning * into d;
      elsif btrim(coalesce(p_data->>'label', '')) <> '' and d.label is distinct from left(p_data->>'label', 120) then
        -- Device names: a known device takes the name its browser gives now.
        update mawatheeq_private.devices set label = left(p_data->>'label', 120) where id = d.id returning * into d;
      end if;
      update mawatheeq_private.sessions set device_id = d.id$q$;
begin
 if position('Device names:' in d)>0 then return; end if;
 if position(a1 in d)=0 then raise exception 'device_request is not as expected'; end if;
 execute replace(d,a1,b1);
end $$;
commit;
