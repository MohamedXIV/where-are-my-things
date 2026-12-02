-- Account-only API. Inventory, Storage and sync remain locked.
create schema app_private;
revoke all on schema app_private from public, anon, authenticated;
grant usage on schema app_private to authenticated;
create unique index spaces_one_personal_per_creator on public.spaces(created_by) where is_personal and deleted_at is null;

create function app_private.account_spaces() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); result jsonb;
begin
 if u is null or not exists(select 1 from auth.users where id=u) then raise exception 'Authentication required' using errcode='42501'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'nameAr',s.name_ar,'isPersonal',s.is_personal,'role',m.role,'members',(
  select coalesce(jsonb_agg(jsonb_build_object('id',sm.id,'userId',sm.user_id,'displayName',sm.display_name,'role',sm.role) order by sm.created_at,sm.id),'[]'::jsonb)
  from public.space_memberships sm where sm.space_id=s.id
 )) order by s.is_personal desc,s.created_at,s.id),'[]'::jsonb) into result
 from public.spaces s join public.space_memberships m on m.space_id=s.id where m.user_id=u and s.deleted_at is null;
 return result;
end $$;

create function app_private.account_bootstrap() returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); sid uuid; label text;
begin
 if u is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select left(coalesce(nullif(btrim(raw_user_meta_data->>'full_name'),''),'Member'),100) into label from auth.users where id=u;
 if not found then raise exception 'Authentication required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('account:'||u::text,0));
 insert into public.profiles(id,display_name) values(u,label) on conflict(id) do nothing;
 select id into sid from public.spaces where created_by=u and is_personal and deleted_at is null;
 if sid is null then
   insert into public.spaces(name,name_ar,is_personal,created_by) values('My things','أشيائي',true,u) returning id into sid;
 end if;
 insert into public.space_memberships(space_id,user_id,role,display_name) values(sid,u,'owner',label) on conflict(space_id,user_id) do nothing;
 return app_private.account_spaces();
end $$;

create function app_private.create_family_space(p_name text) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); sid uuid; label text;
begin
 if u is null or not exists(select 1 from auth.users where id=u) then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_name is null or length(btrim(p_name)) not between 1 and 100 then raise exception 'Invalid space name' using errcode='22023'; end if;
 perform app_private.account_bootstrap();
 select display_name into label from public.profiles where id=u;
 insert into public.spaces(name,is_personal,created_by) values(btrim(p_name),false,u) returning id into sid;
 insert into public.space_memberships(space_id,user_id,role,display_name) values(sid,u,'owner',label);
 return sid;
end $$;

create function app_private.create_space_invite(p_space_id uuid,p_email text,p_role text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); token text; expiry timestamptz; email_normalized text:=lower(btrim(p_email));
begin
 if u is null or not exists(select 1 from public.spaces s join public.space_memberships m on m.space_id=s.id where s.id=p_space_id and not s.is_personal and s.deleted_at is null and m.user_id=u and m.role='owner') then raise exception 'Owner access required' using errcode='42501'; end if;
 if p_role is null or p_role not in ('editor','viewer') or email_normalized is null or length(email_normalized)>254 or email_normalized !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Invalid invitation' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('invite:'||p_space_id::text||':'||email_normalized,0));
 if exists(select 1 from public.space_memberships m join auth.users a on a.id=m.user_id where m.space_id=p_space_id and lower(a.email)=email_normalized) then raise exception 'Already a member' using errcode='22023'; end if;
 -- Reissuing expires any prior pending invitation to that address.
 update public.space_invitations set expires_at=now() where space_id=p_space_id and lower(invited_email)=email_normalized and accepted_at is null and expires_at>now();
 token:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 insert into public.space_invitations(space_id,invited_email,role,token_hash,invited_by) values(p_space_id,email_normalized,p_role,encode(sha256(convert_to(token,'UTF8')),'hex'),u) returning expires_at into expiry;
 return jsonb_build_object('token',token,'expiresAt',expiry);
end $$;

create function app_private.accept_space_invite(p_token text) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); email_normalized text; label text; inv public.space_invitations%rowtype;
begin
 if u is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select lower(email) into email_normalized from auth.users where id=u and email_confirmed_at is not null;
 if email_normalized is null then raise exception 'Verified email required' using errcode='42501'; end if;
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise exception 'Invalid or expired invitation' using errcode='22023'; end if;
 select * into inv from public.space_invitations where token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') for update;
 if not found or inv.accepted_at is not null or inv.expires_at<=now() or lower(inv.invited_email)<>email_normalized or not exists(select 1 from public.spaces where id=inv.space_id and not is_personal and deleted_at is null) then raise exception 'Invalid or expired invitation' using errcode='22023'; end if;
 perform app_private.account_bootstrap();
 select display_name into label from public.profiles where id=u;
 insert into public.space_memberships(space_id,user_id,role,display_name) values(inv.space_id,u,inv.role,label) on conflict(space_id,user_id) do nothing;
 update public.space_invitations set accepted_at=now() where id=inv.id;
 return inv.space_id;
end $$;

-- Only owners can change shared-space editor/viewer roles. Ownership transfer is deliberately out of scope.
create function app_private.set_family_member_role(p_space_id uuid,p_user_id uuid,p_role text) returns void
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not exists(select 1 from public.spaces s join public.space_memberships m on m.space_id=s.id where s.id=p_space_id and not s.is_personal and s.deleted_at is null and m.user_id=u and m.role='owner') then raise exception 'Owner access required' using errcode='42501'; end if;
 if p_role is null or p_role not in ('editor','viewer') then raise exception 'Invalid member role' using errcode='22023'; end if;
 update public.space_memberships set role=p_role where space_id=p_space_id and user_id=p_user_id and role<>'owner';
 if not found then raise exception 'Member not found or protected owner' using errcode='22023'; end if;
end $$;

create function public.account_spaces() returns jsonb language sql security invoker set search_path='' as $$ select app_private.account_spaces(); $$;
revoke execute on function app_private.account_spaces(),public.account_spaces() from public,anon,authenticated,service_role;
grant execute on function app_private.account_spaces(),public.account_spaces() to authenticated;
create function public.account_bootstrap() returns jsonb language sql security invoker set search_path='' as $$ select app_private.account_bootstrap(); $$;
revoke execute on function app_private.account_bootstrap(),public.account_bootstrap() from public,anon,authenticated,service_role;
grant execute on function app_private.account_bootstrap(),public.account_bootstrap() to authenticated;
create function public.create_family_space(p_name text) returns uuid language sql security invoker set search_path='' as $$ select app_private.create_family_space(p_name); $$;
revoke execute on function app_private.create_family_space(text),public.create_family_space(text) from public,anon,authenticated,service_role;
grant execute on function app_private.create_family_space(text),public.create_family_space(text) to authenticated;
create function public.create_space_invite(p_space_id uuid,p_email text,p_role text) returns jsonb language sql security invoker set search_path='' as $$ select app_private.create_space_invite(p_space_id,p_email,p_role); $$;
revoke execute on function app_private.create_space_invite(uuid,text,text),public.create_space_invite(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function app_private.create_space_invite(uuid,text,text),public.create_space_invite(uuid,text,text) to authenticated;
create function public.accept_space_invite(p_token text) returns uuid language sql security invoker set search_path='' as $$ select app_private.accept_space_invite(p_token); $$;
revoke execute on function app_private.accept_space_invite(text),public.accept_space_invite(text) from public,anon,authenticated,service_role;
grant execute on function app_private.accept_space_invite(text),public.accept_space_invite(text) to authenticated;
create function public.set_family_member_role(p_space_id uuid,p_user_id uuid,p_role text) returns void language sql security invoker set search_path='' as $$ select app_private.set_family_member_role(p_space_id,p_user_id,p_role); $$;
revoke execute on function app_private.set_family_member_role(uuid,uuid,text),public.set_family_member_role(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function app_private.set_family_member_role(uuid,uuid,text),public.set_family_member_role(uuid,uuid,text) to authenticated;
