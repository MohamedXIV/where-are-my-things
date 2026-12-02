-- Immutable, reservation-bound JPEG uploads for the cloud alpha.
update storage.buckets set public=false,file_size_limit=524288,allowed_mime_types=array['image/jpeg'] where id='space-photos';
alter table public.photos add column ready_at timestamptz, add column byte_size integer check(byte_size between 1 and 524288);
create unique index photos_storage_path_unique on public.photos(storage_path);
create index photos_space_belonging_idx on public.photos(space_id,belonging_id);

create function app_private.photo_access(p_path text,p_write boolean) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.photos p
 join public.spaces s on s.id=p.space_id and s.deleted_at is null
 join public.belongings b on b.id=p.belonging_id and b.space_id=p.space_id and b.deleted_at is null
 join public.space_memberships m on m.space_id=s.id and m.user_id=auth.uid()
 where p.storage_path=p_path and (
  (not p_write and p.ready_at is not null) or
  (p_write and p.ready_at is null and p.created_by=auth.uid() and m.role in ('owner','editor'))
 ))
$$;
revoke execute on function app_private.photo_access(text,boolean) from public,anon,authenticated,service_role;
grant execute on function app_private.photo_access(text,boolean) to authenticated;
create policy space_photos_ready_read on storage.objects for select to authenticated
 using(bucket_id='space-photos' and app_private.photo_access(name,false));
create policy space_photos_reserved_insert on storage.objects for insert to authenticated
 with check(bucket_id='space-photos' and app_private.photo_access(name,true));

create function app_private.photo_reserve(p_actor_id uuid,p_space_id uuid,p_item_id uuid,p_photo_id uuid,p_byte_size integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); existing public.photos%rowtype; path text;
begin
 if u is null or u is distinct from p_actor_id or not exists(
 select 1 from public.spaces s join public.space_memberships m on m.space_id=s.id
 join public.belongings b on b.space_id=s.id where s.id=p_space_id and s.deleted_at is null and m.user_id=u and m.role in ('owner','editor') and b.id=p_item_id and b.deleted_at is null
 ) then raise exception 'Editor access required' using errcode='42501'; end if;
 if p_photo_id is null or p_byte_size is null or p_byte_size not between 1 and 524288 then raise exception 'Invalid photo' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('photo-space:'||p_space_id::text,0));
 path:=p_space_id::text||'/'||p_item_id::text||'/'||p_photo_id::text||'.jpg';
 select * into existing from public.photos where id=p_photo_id;
 if found then
  if existing.space_id<>p_space_id or existing.belonging_id is distinct from p_item_id or existing.created_by is distinct from u or existing.byte_size is distinct from p_byte_size or existing.storage_path<>path then raise exception 'Photo identifier mismatch' using errcode='22023'; end if;
  return jsonb_build_object('path',path,'ready',existing.ready_at is not null);
 end if;
 if (select count(*) from public.photos where space_id=p_space_id)>=500 or (select count(*) from public.photos where belonging_id=p_item_id)>=8 then raise exception 'Photo limit reached' using errcode='22023'; end if;
 insert into public.photos(id,space_id,belonging_id,storage_path,created_by,byte_size) values(p_photo_id,p_space_id,p_item_id,path,u,p_byte_size);
 return jsonb_build_object('path',path,'ready',false);
end $$;

create function app_private.photo_finalize(p_actor_id uuid,p_space_id uuid,p_photo_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare p public.photos%rowtype; obj storage.objects%rowtype;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into p from public.photos where id=p_photo_id and space_id=p_space_id and created_by=auth.uid() for update;
 if not found or not exists(select 1 from public.spaces s join public.space_memberships m on m.space_id=s.id join public.belongings b on b.space_id=s.id
 where s.id=p_space_id and s.deleted_at is null and m.user_id=auth.uid() and m.role in ('owner','editor') and b.id=p.belonging_id and b.deleted_at is null) then raise exception 'Editor access required' using errcode='42501'; end if;
 if p.ready_at is not null then return jsonb_build_object('status','ready'); end if;
 select * into obj from storage.objects where bucket_id='space-photos' and name=p.storage_path;
 if not found then return jsonb_build_object('status','missing'); end if;
 if obj.metadata->>'mimetype' is distinct from 'image/jpeg' or obj.metadata->>'size' is distinct from p.byte_size::text then raise exception 'Uploaded file metadata mismatch' using errcode='22023'; end if;
 update public.photos set ready_at=now() where id=p.id;
 return jsonb_build_object('status','ready');
end $$;

create function app_private.photo_list(p_actor_id uuid,p_space_id uuid,p_item_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id or not exists(
 select 1 from public.spaces s join public.space_memberships m on m.space_id=s.id join public.belongings b on b.space_id=s.id
 where s.id=p_space_id and s.deleted_at is null and m.user_id=auth.uid() and b.id=p_item_id and b.deleted_at is null
 ) then raise exception 'Space access required' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'path',p.storage_path,'byteSize',p.byte_size) order by p.created_at,p.id),'[]'::jsonb)
 from public.photos p where p.space_id=p_space_id and p.belonging_id=p_item_id and p.ready_at is not null);
end $$;

create function public.photo_reserve(p_actor_id uuid,p_space_id uuid,p_item_id uuid,p_photo_id uuid,p_byte_size integer) returns jsonb language sql security invoker set search_path='' as $$ select app_private.photo_reserve(p_actor_id,p_space_id,p_item_id,p_photo_id,p_byte_size); $$;
revoke execute on function public.photo_reserve(uuid,uuid,uuid,uuid,integer),app_private.photo_reserve(uuid,uuid,uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.photo_reserve(uuid,uuid,uuid,uuid,integer),app_private.photo_reserve(uuid,uuid,uuid,uuid,integer) to authenticated;
create function public.photo_finalize(p_actor_id uuid,p_space_id uuid,p_photo_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select app_private.photo_finalize(p_actor_id,p_space_id,p_photo_id); $$;
revoke execute on function public.photo_finalize(uuid,uuid,uuid),app_private.photo_finalize(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.photo_finalize(uuid,uuid,uuid),app_private.photo_finalize(uuid,uuid,uuid) to authenticated;
create function public.photo_list(p_actor_id uuid,p_space_id uuid,p_item_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select app_private.photo_list(p_actor_id,p_space_id,p_item_id); $$;
revoke execute on function public.photo_list(uuid,uuid,uuid),app_private.photo_list(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.photo_list(uuid,uuid,uuid),app_private.photo_list(uuid,uuid,uuid) to authenticated;
