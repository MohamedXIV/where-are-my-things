-- Run on isolated development database only. All fixtures roll back.
-- Tests metadata/authorization, NOT Storage HTTP uploads/downloads.
do $test$
declare u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); s uuid; other_s uuid; item uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); path text; token text; res jsonb; denied boolean;
begin
 begin
 insert into auth.users(id,email,aud,role,email_confirmed_at) values(u,u||'@example.invalid','authenticated','authenticated',now()),(v,v||'@example.invalid','authenticated','authenticated',now()),(w,w||'@example.invalid','authenticated','authenticated',now());
 perform set_config('request.jwt.claim.sub',u::text,true); set local role authenticated;
 s:=public.create_family_space('Photo test');
 other_s:=(public.account_bootstrap()->0->>'id')::uuid;
 perform public.inventory_create(u,s,gen_random_uuid(),item,'item','Synthetic item',null,1);
 res:=public.photo_reserve(u,s,item,p,1234); path:=res->>'path';
 if path<>s::text||'/'||item::text||'/'||p::text||'.jpg' or (res->>'ready')::boolean then raise exception 'Reservation failed'; end if;
 if public.photo_reserve(u,s,item,p,1234)<>res then raise exception 'Reservation replay failed'; end if;
 if not app_private.photo_access(path,true) or app_private.photo_access(path,false) then raise exception 'Pending policy failed'; end if;
 if app_private.photo_access(path||'extra',true) then raise exception 'Unreserved path allowed'; end if;
 if public.photo_finalize(u,s,p)->>'status'<>'missing' then raise exception 'Missing file finalized'; end if;
 if jsonb_array_length(public.photo_list(u,s,item))<>0 then raise exception 'Pending photo visible'; end if;
 denied:=false; begin perform public.photo_reserve(u,s,item,p,1235); exception when invalid_parameter_value then denied:=true; end;
 if not denied then raise exception 'Changed reservation accepted'; end if;
 denied:=false; begin perform public.photo_reserve(u,s,item,gen_random_uuid(),524289); exception when invalid_parameter_value then denied:=true; end;
 if not denied then raise exception 'Oversized photo accepted'; end if;
 denied:=false; begin perform public.photo_reserve(u,other_s,item,gen_random_uuid(),100); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Cross-space reservation allowed'; end if;
 token:=public.create_space_invite(s,v||'@example.invalid','viewer')->>'token';
 perform set_config('request.jwt.claim.sub',v::text,true); perform public.accept_space_invite(token);
 if app_private.photo_access(path,true) then raise exception 'Viewer upload allowed'; end if;
 denied:=false; begin perform public.photo_reserve(v,s,item,gen_random_uuid(),100); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Viewer reserve allowed'; end if;
 perform set_config('request.jwt.claim.sub',w::text,true);
 if app_private.photo_access(path,true) or app_private.photo_access(path,false) then raise exception 'Outsider access'; end if;
 denied:=false; begin perform public.photo_list(w,s,item); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Outsider list allowed'; end if;
 denied:=false; begin perform public.photo_list(u,s,item); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Actor mismatch allowed'; end if;
 reset role;
 -- Simulate finalized metadata without creating a Storage object.
 update public.photos set ready_at=now() where id=p;
 set local role authenticated; perform set_config('request.jwt.claim.sub',v::text,true);
 if not app_private.photo_access(path,false) or app_private.photo_access(path,true) or jsonb_array_length(public.photo_list(v,s,item))<>1 then raise exception 'Viewer ready read failed'; end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if app_private.photo_access(path,true) or not app_private.photo_access(path,false) then raise exception 'Finalized file not immutable'; end if;
 reset role; set local role anon;
 denied:=false; begin perform public.photo_list(u,s,item); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Anon access'; end if;
 reset role;
 raise exception using errcode='ZX001',message='Rollback fixtures';
 exception when sqlstate 'ZX001' then null;
 end;
end $test$;
select 'passed' result,'reservation, replay, pending permissions, arbitrary path denial, missing-file rejection, pending visibility, replay mismatch, size bound, cross-space denial, viewer upload denial, viewer reservation denial, outsider access denial, outsider list denial, actor mismatch, ready viewer read (simulated), immutable ready path, anon denial' checks;
