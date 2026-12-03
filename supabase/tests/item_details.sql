-- Rollback-only integration check on development database.
do $test$
declare u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); s uuid; n uuid:=gen_random_uuid(); i uuid:=gen_random_uuid(); op uuid:=gen_random_uuid(); d jsonb:='{"name":"Spare key","nameAr":"مفتاح","description":"Updated","category":"keys","tags":["spare","red","spare"],"color":null,"unit":null,"ownerLabel":"Family","notes":null}'; snap jsonb; token text; denied boolean;
begin
 begin
 insert into auth.users(id,email,aud,role,email_confirmed_at) values(u,u||'@example.invalid','authenticated','authenticated',now()),(v,v||'@example.invalid','authenticated','authenticated',now()),(w,w||'@example.invalid','authenticated','authenticated',now());
 perform set_config('request.jwt.claim.sub',u::text,true); set local role authenticated;
 s:=public.create_family_space('Details test');
 perform public.inventory_create(u,s,gen_random_uuid(),n,'node','Drawer',null,1);
 perform public.capture_item(u,s,gen_random_uuid(),i,'Key',n,2,'{"color":"red","category":"keys","trackingMode":"quantity"}');
 if public.edit_item_details(u,s,op,i,1,d)->>'status'<>'ok' then raise exception 'Edit failed'; end if;
 if public.edit_item_details(u,s,op,i,1,d)->>'status'<>'already_processed' then raise exception 'Replay failed'; end if;
 if public.edit_item_details(u,s,gen_random_uuid(),i,1,d)->>'status'<>'conflict' then raise exception 'Stale edit accepted'; end if;
 snap:=public.workspace_snapshot(u,s);
 if not exists(select 1 from jsonb_array_elements(snap->'items') x where x->>'id'=i::text and x->>'name'='Spare key' and x->>'nameAr'='مفتاح' and x->>'color' is null and x->'tags'='["red","spare"]'::jsonb and (x->>'version')::int=2 and (x->>'quantity')::int=2 and x->>'trackingMode'='quantity' and (x->'allocations'->0->>'quantity')::int=2 and x->'allocations'->0->>'nodeId'=n::text) then raise exception 'Edit changed inventory or metadata mismatch'; end if;
 denied:=false; begin perform public.edit_item_details(u,s,op,i,1,d||'{"name":"Different"}'); exception when invalid_parameter_value then denied:=true; end;
 if not denied then raise exception 'Replay mismatch allowed'; end if;
 denied:=false; begin perform public.edit_item_details(u,s,gen_random_uuid(),i,2,d||'{"quantity":999}'); exception when invalid_parameter_value then denied:=true; end;
 if not denied then raise exception 'Quantity mutation allowed'; end if;
 denied:=false; begin perform public.edit_item_details(u,s,gen_random_uuid(),i,2,d-'notes'); exception when invalid_parameter_value then denied:=true; end;
 if not denied then raise exception 'Incomplete patch allowed'; end if;
 if jsonb_array_length(public.item_movement_history(u,s,i))<>1 then raise exception 'Edit polluted movement history'; end if;
 if public.inventory_move(u,gen_random_uuid(),s,i,1,n,'stored',null,null,'unknown',null,1,null)->>'status'<>'conflict' then raise exception 'Stale move allowed'; end if;
 if public.inventory_move(u,gen_random_uuid(),s,i,2,n,'stored',null,null,'unknown',null,1,null)->>'status'<>'ok' then raise exception 'Move failed'; end if;
 if jsonb_array_length(public.item_movement_history(u,s,i))<>2 then raise exception 'History missing move'; end if;
 token:=public.create_space_invite(s,v||'@example.invalid','viewer')->>'token';
 perform set_config('request.jwt.claim.sub',v::text,true); perform public.accept_space_invite(token);
 if jsonb_array_length(public.item_movement_history(v,s,i))<>2 then raise exception 'Viewer history failed'; end if;
 denied:=false; begin perform public.edit_item_details(v,s,gen_random_uuid(),i,3,d); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Viewer write allowed'; end if;
 perform set_config('request.jwt.claim.sub',w::text,true);
 denied:=false; begin perform public.item_movement_history(w,s,i); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Outsider history allowed'; end if;
 denied:=false; begin perform public.edit_item_details(w,s,gen_random_uuid(),i,3,d); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Outsider write allowed'; end if;
 reset role; set local role anon;
 denied:=false; begin perform public.item_movement_history(u,s,i); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Anonymous history allowed'; end if;
 reset role; raise exception using errcode='ZX001',message='Rollback fixtures';
 exception when sqlstate 'ZX001' then null;
 end;
end $test$;
select 'passed' result,'edit, replay, stale edit, preserved allocations and metadata, mismatched replay, forbidden quantity, incomplete payload, history unchanged, stale move, valid move, history includes move, viewer read, viewer write denial, outsider read/write denial, anon denial' checks;