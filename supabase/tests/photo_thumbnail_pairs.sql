-- Metadata-only test; does not upload actual Storage bytes.
do $test$
declare u uuid:=gen_random_uuid();v uuid:=gen_random_uuid();w uuid:=gen_random_uuid();s uuid;i uuid:=gen_random_uuid();p uuid:=gen_random_uuid();oldp uuid:=gen_random_uuid();r jsonb;token text;denied boolean;
begin
 begin
 insert into auth.users(id,email,aud,role,email_confirmed_at) values(u,u||'@example.invalid','authenticated','authenticated',now()),(v,v||'@example.invalid','authenticated','authenticated',now()),(w,w||'@example.invalid','authenticated','authenticated',now());
 perform set_config('request.jwt.claim.sub',u::text,true);set local role authenticated;
 s:=public.create_family_space('Photo pair test');
 perform public.inventory_create(u,s,gen_random_uuid(),i,'item','Key',null,1);
 r:=public.photo_reserve_pair(u,s,i,p,1234,321);
 if r->>'thumbPath'<>s||'/'||i||'/'||p||'.thumb.jpg' or public.photo_reserve_pair(u,s,i,p,1234,321)<>r then raise exception 'Pair reservation/replay failed';end if;
 if not app_private.photo_access(r->>'path',true) or not app_private.photo_access(r->>'thumbPath',true) or app_private.photo_access(r->>'thumbPath',false) then raise exception 'Pending pair policy failed';end if;
 if public.photo_finalize(u,s,p)->>'status'<>'missing' or jsonb_array_length(public.workspace_snapshot(u,s)->'photoPreviews')<>0 then raise exception 'Pending pair visible';end if;
 denied:=false;begin perform public.photo_reserve_pair(u,s,i,p,1234,322);exception when invalid_parameter_value then denied:=true;end;
 if not denied then raise exception 'Replay mismatch allowed';end if;
 denied:=false;begin perform public.photo_reserve_pair(u,s,i,gen_random_uuid(),1234,65537);exception when invalid_parameter_value then denied:=true;end;
 if not denied then raise exception 'Oversize thumb allowed';end if;
 perform public.photo_reserve(u,s,i,oldp,1234);
 if app_private.photo_access(s||'/'||i||'/'||oldp||'.thumb.jpg',true) then raise exception 'Unreserved thumb allowed';end if;
 token:=public.create_space_invite(s,v||'@example.invalid','viewer')->>'token';
 perform set_config('request.jwt.claim.sub',v::text,true);perform public.accept_space_invite(token);
 if app_private.photo_access(r->>'thumbPath',true) then raise exception 'Viewer upload allowed';end if;
 perform set_config('request.jwt.claim.sub',w::text,true);
 denied:=false;begin perform app_private.photo_previews(w,s);exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Outsider preview allowed';end if;
 reset role;
 -- Simulated finalized metadata; no Storage object is created.
 update public.photos set ready_at=now() where id in (p,oldp);
 set local role authenticated;perform set_config('request.jwt.claim.sub',v::text,true);
 if not app_private.photo_access(r->>'thumbPath',false) or app_private.photo_access(r->>'thumbPath',true) or jsonb_array_length(public.workspace_snapshot(v,s)->'photoPreviews')<>1 then raise exception 'Ready pair policy failed';end if;
 if not exists(select 1 from jsonb_array_elements(public.photo_list(v,s,i)) x where x->>'thumbPath'=r->>'thumbPath' and (x->>'thumbByteSize')::int=321) then raise exception 'Thumbnail list failed';end if;
 reset role;set local role anon;
 denied:=false;begin perform public.workspace_snapshot(u,s);exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Anonymous preview allowed';end if;
 reset role;raise exception using errcode='ZX001',message='Rollback fixtures';
 exception when sqlstate 'ZX001' then null;
 end;
end $test$;
select 'passed' result,'pair reserve/replay, pending access, missing finalization, pending visibility, mismatch, size, legacy path denial, viewer write denial, outsider read denial, simulated ready preview, list metadata, anon denial' checks;