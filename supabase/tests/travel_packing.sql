-- Rollback-only travel command integration test; run as admin on development DB.
do $test$
declare u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); s uuid; n uuid:=gen_random_uuid(); item uuid:=gen_random_uuid(); t uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); bn uuid:=gen_random_uuid(); e uuid:=gen_random_uuid(); tmp uuid:=gen_random_uuid(); op uuid:=gen_random_uuid(); cmd jsonb; token text; snap jsonb; denied boolean;
begin
 begin
 insert into auth.users(id,email,aud,role,email_confirmed_at) values(u,u||'@example.invalid','authenticated','authenticated',now()),(v,v||'@example.invalid','authenticated','authenticated',now()),(w,w||'@example.invalid','authenticated','authenticated',now());
 perform set_config('request.jwt.claim.sub',u::text,true); set local role authenticated;
 s:=public.create_family_space('Travel test');
 perform public.inventory_create(u,s,gen_random_uuid(),n,'node','Drawer',null,1);
 perform public.inventory_create(u,s,gen_random_uuid(),item,'item','Batteries',n,10);
 perform public.travel_command(u,s,gen_random_uuid(),jsonb_build_object('kind','trip','tripId',t,'name','Holiday','destination','Alexandria','departureDate','2027-01-01'));
 perform public.travel_command(u,s,gen_random_uuid(),jsonb_build_object('kind','bag','tripId',t,'bagId',b,'nodeId',bn,'name','Suitcase'));
 perform public.travel_command(u,s,gen_random_uuid(),jsonb_build_object('kind','plan','tripId',t,'entryId',e,'itemId',item,'quantity',4));
 snap:=public.workspace_snapshot(u,s);
 if (snap->'items'->0->'allocations'->0->>'quantity')::int<>10 or snap->'trips'->0->'entries'->0->>'state'<>'planned' then raise exception 'Planning changed inventory'; end if;
 cmd:=jsonb_build_object('kind','pack','tripId',t,'entryId',e,'entryVersion',1,'itemVersion',1,'bagId',b,'nodeId',n);
 if public.travel_command(u,s,op,cmd)->>'status'<>'ok' then raise exception 'Pack failed'; end if;
 if public.travel_command(u,s,op,cmd)->>'status'<>'already_processed' then raise exception 'Pack replay failed'; end if;
 if public.travel_command(u,s,gen_random_uuid(),cmd)->>'status'<>'conflict' then raise exception 'Duplicate pack allowed'; end if;
 snap:=public.workspace_snapshot(u,s);
 if (select sum((a->>'quantity')::int) from jsonb_array_elements(snap->'items'->0->'allocations') a)<>10 or not exists(select 1 from jsonb_array_elements(snap->'items'->0->'allocations') a where a->>'nodeId'=bn::text and (a->>'quantity')::int=4) then raise exception 'Packed quantities wrong'; end if;
 if public.inventory_move(u,gen_random_uuid(),s,item,2,bn,'stored',null,n,'stored',null,1,null)->>'status'<>'conflict' then raise exception 'Generic move bypass'; end if;
 cmd:=jsonb_build_object('kind','unpack','tripId',t,'entryId',e,'entryVersion',2,'itemVersion',1,'nodeId',n);
 if public.travel_command(u,s,gen_random_uuid(),cmd)->>'status'<>'conflict' then raise exception 'Stale unpack accepted'; end if;
 cmd:=jsonb_set(cmd,'{itemVersion}','2'::jsonb);
 if public.travel_command(u,s,gen_random_uuid(),cmd)->>'status'<>'ok' then raise exception 'Unpack failed'; end if;
 snap:=public.workspace_snapshot(u,s);
 if (snap->'items'->0->'allocations'->0->>'quantity')::int<>10 or snap->'trips'->0->'entries'->0->>'state'<>'unpacked' then raise exception 'Unpack mismatch'; end if;
 perform public.travel_command(u,s,gen_random_uuid(),jsonb_build_object('kind','plan','tripId',t,'entryId',tmp,'name','Buy sunscreen','quantity',1));
 perform public.travel_command(u,s,gen_random_uuid(),jsonb_build_object('kind','skip','tripId',t,'entryId',tmp,'entryVersion',1));
 snap:=public.workspace_snapshot(u,s);
 if jsonb_array_length(snap->'items')<>1 or not exists(select 1 from jsonb_array_elements(snap->'trips'->0->'entries') a where a->>'id'=tmp::text and a->>'state'='skipped') then raise exception 'Temporary skip failed'; end if;
 token:=public.create_space_invite(s,v||'@example.invalid','viewer')->>'token';
 perform set_config('request.jwt.claim.sub',v::text,true); perform public.accept_space_invite(token);
 if jsonb_array_length(public.workspace_snapshot(v,s)->'trips')<>1 then raise exception 'Viewer read failed'; end if;
 denied:=false; begin perform public.travel_command(v,s,gen_random_uuid(),cmd); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Viewer write allowed'; end if;
 perform set_config('request.jwt.claim.sub',w::text,true);
 denied:=false; begin perform public.workspace_snapshot(w,s); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Outsider read allowed'; end if;
 reset role; set local role anon;
 denied:=false; begin perform public.workspace_snapshot(w,s); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Anonymous read allowed'; end if;
 reset role;
 raise exception using errcode='ZX001',message='Rollback fixtures';
 exception when sqlstate 'ZX001' then null;
 end;
end $test$;
select 'passed' result,'plan without move, pack, replay, duplicate conflict, conserved quantity, generic move denial, stale unpack, unpack, custom skip, viewer read, viewer write denial, outsider denial, anon denial' checks;
