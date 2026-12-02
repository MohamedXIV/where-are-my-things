-- Rollback-only SQL regression; run on a development project as administrator.
do $test$
declare u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); s uuid; n uuid:=gen_random_uuid(); i uuid:=gen_random_uuid(); op uuid:=gen_random_uuid(); old_i uuid:=gen_random_uuid(); old_op uuid:=gen_random_uuid(); m jsonb:='{"nameAr":"مفتاح","category":"keys","tags":["red","red","spare"],"color":"red","description":"Spare house key","trackingMode":"quantity","unit":"pcs","ownerLabel":"Family","notes":"Keep safe"}'; snap jsonb; token text; denied boolean;
begin
 begin
 insert into auth.users(id,email,aud,role,email_confirmed_at) values(u,u||'@example.invalid','authenticated','authenticated',now()),(v,v||'@example.invalid','authenticated','authenticated',now()),(w,w||'@example.invalid','authenticated','authenticated',now());
 perform set_config('request.jwt.claim.sub',u::text,true); set local role authenticated;
 s:=public.create_family_space('Capture test');
 perform public.inventory_create(u,s,gen_random_uuid(),n,'node','Drawer',null,1);
 if public.capture_item(u,s,op,i,'Key',n,2,m)->>'status'<>'ok' then raise exception 'Capture failed'; end if;
 if public.capture_item(u,s,op,i,'Key',n,2,m)->>'status'<>'already_processed' then raise exception 'Replay failed'; end if;
 snap:=public.workspace_snapshot(u,s);
 if not exists(select 1 from jsonb_array_elements(snap->'items') x where x->>'id'=i::text and x->>'category'='keys' and x->>'nameAr'='مفتاح' and x->>'description'='Spare house key' and x->>'color'='red' and x->>'ownerLabel'='Family' and x->>'notes'='Keep safe' and x->>'unit'='pcs' and x->>'trackingMode'='quantity' and x->'tags'='["red","spare"]'::jsonb and (x->'allocations'->0->>'quantity')::int=2) then raise exception 'Metadata mismatch'; end if;
 denied:=false; begin perform public.capture_item(u,s,op,i,'Key',n,2,m||'{"color":"blue"}'); exception when invalid_parameter_value then denied:=true; end;
 if not denied then raise exception 'Receipt mismatch allowed'; end if;
 denied:=false; begin perform public.capture_item(u,s,gen_random_uuid(),gen_random_uuid(),'Bad',n,2,'{"trackingMode":"individual"}'); exception when invalid_parameter_value then denied:=true; end;
 if not denied then raise exception 'Bad quantity accepted'; end if;
 denied:=false; begin perform public.capture_item(u,s,gen_random_uuid(),gen_random_uuid(),'Bad',n,1,'{"tags":[123]}'); exception when invalid_parameter_value then denied:=true; end;
 if not denied then raise exception 'Bad tag accepted'; end if;
 denied:=false; begin perform public.capture_item(u,s,gen_random_uuid(),gen_random_uuid(),'Bad',n,1,'{"category":"bogus"}'); exception when invalid_parameter_value then denied:=true; end;
 if not denied then raise exception 'Bad category accepted'; end if;
 denied:=false; begin perform public.capture_item(u,s,gen_random_uuid(),gen_random_uuid(),'Bad',n,1,'{"spaceId":"evil"}'); exception when invalid_parameter_value then denied:=true; end;
 if not denied then raise exception 'Unknown field accepted'; end if;
 if public.inventory_create(u,s,old_op,old_i,'item','Old',null,1)->>'status'<>'ok' or public.inventory_create(u,s,old_op,old_i,'item','Old',null,1)->>'status'<>'already_processed' then raise exception 'Legacy create broken'; end if;
 token:=public.create_space_invite(s,v||'@example.invalid','viewer')->>'token';
 perform set_config('request.jwt.claim.sub',v::text,true); perform public.accept_space_invite(token);
 if jsonb_array_length(public.workspace_snapshot(v,s)->'items')<>2 then raise exception 'Viewer read failed'; end if;
 denied:=false; begin perform public.capture_item(v,s,gen_random_uuid(),gen_random_uuid(),'No',null,1,'{}'); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Viewer write allowed'; end if;
 perform set_config('request.jwt.claim.sub',w::text,true);
 denied:=false; begin perform public.workspace_snapshot(w,s); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Outsider read allowed'; end if;
 reset role; set local role anon;
 denied:=false; begin perform public.capture_item(u,s,gen_random_uuid(),gen_random_uuid(),'No',null,1,'{}'); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Anonymous write allowed'; end if;
 reset role; raise exception using errcode='ZX001',message='Rollback fixtures';
 exception when sqlstate 'ZX001' then null;
 end;
end $test$;
select 'passed' result,'capture, replay, metadata and quantities, receipt mismatch, invalid tracking, invalid tag, invalid category, unknown field, legacy create/replay, viewer read, viewer write denial, outsider denial, anon denial' checks;