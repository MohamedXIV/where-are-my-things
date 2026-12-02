alter table public.photos add column thumb_byte_size integer check(thumb_byte_size between 1 and 65536);
create unique index photos_thumb_path_unique on public.photos(thumb_path) where thumb_path is not null;
create function app_private.photo_reserve_pair(p_actor_id uuid,p_space_id uuid,p_item_id uuid,p_photo_id uuid,p_byte_size integer,p_thumb_byte_size integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare res jsonb; p public.photos%rowtype; thumb text;
begin
 if p_thumb_byte_size is null or p_thumb_byte_size not between 1 and 65536 then raise exception 'Invalid thumbnail size' using errcode='22023'; end if;
 res:=app_private.photo_reserve(p_actor_id,p_space_id,p_item_id,p_photo_id,p_byte_size);
 select * into p from public.photos where id=p_photo_id for update;
 thumb:=p_space_id::text||'/'||p_item_id::text||'/'||p_photo_id::text||'.thumb.jpg';
 if p.thumb_byte_size is null then
  if p.ready_at is not null then raise exception 'Legacy photo is already finalized' using errcode='22023'; end if;
  update public.photos set thumb_path=thumb,thumb_byte_size=p_thumb_byte_size where id=p_photo_id;
 elsif p.thumb_byte_size is distinct from p_thumb_byte_size or p.thumb_path is distinct from thumb then raise exception 'Thumbnail identifier mismatch' using errcode='22023';
 end if;
 return res||jsonb_build_object('thumbPath',thumb);
end $$;
CREATE OR REPLACE FUNCTION app_private.photo_access(p_path text, p_write boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.photos p
 join public.spaces s on s.id=p.space_id and s.deleted_at is null
 join public.belongings b on b.id=p.belonging_id and b.space_id=p.space_id and b.deleted_at is null
 join public.space_memberships m on m.space_id=s.id and m.user_id=auth.uid()
 where (p.storage_path=p_path or (p.thumb_byte_size is not null and p.thumb_path=p_path)) and (
  (not p_write and p.ready_at is not null) or
  (p_write and p.ready_at is null and p.created_by=auth.uid() and m.role in ('owner','editor'))
 ))
$function$;
CREATE OR REPLACE FUNCTION app_private.photo_finalize(p_actor_id uuid, p_space_id uuid, p_photo_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 if p.thumb_byte_size is not null then
 select * into obj from storage.objects where bucket_id='space-photos' and name=p.thumb_path;
 if not found then return jsonb_build_object('status','missing'); end if;
 if obj.metadata->>'mimetype' is distinct from 'image/jpeg' or obj.metadata->>'size' is distinct from p.thumb_byte_size::text then raise exception 'Thumbnail metadata mismatch' using errcode='22023'; end if;
 end if;
 update public.photos set ready_at=now() where id=p.id;
 return jsonb_build_object('status','ready');
end $function$;
CREATE OR REPLACE FUNCTION app_private.photo_list(p_actor_id uuid, p_space_id uuid, p_item_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id or not exists(
 select 1 from public.spaces s join public.space_memberships m on m.space_id=s.id join public.belongings b on b.space_id=s.id
 where s.id=p_space_id and s.deleted_at is null and m.user_id=auth.uid() and b.id=p_item_id and b.deleted_at is null
 ) then raise exception 'Space access required' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'path',p.storage_path,'byteSize',p.byte_size,'thumbPath',p.thumb_path,'thumbByteSize',p.thumb_byte_size) order by p.created_at,p.id),'[]'::jsonb)
 from public.photos p where p.space_id=p_space_id and p.belonging_id=p_item_id and p.ready_at is not null);
end $function$;
create function app_private.photo_previews(p_actor_id uuid,p_space_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id or not exists(select 1 from public.space_memberships m join public.spaces s on s.id=m.space_id where m.user_id=auth.uid() and m.space_id=p_space_id and s.deleted_at is null) then raise exception 'Space access required' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('itemId',p.belonging_id,'path',p.thumb_path,'photoId',p.id) order by p.belonging_id),'[]'::jsonb) from (select distinct on (p.belonging_id) p.belonging_id,p.thumb_path,p.id from public.photos p join public.belongings b on b.id=p.belonging_id and b.space_id=p.space_id and b.deleted_at is null where p.space_id=p_space_id and p.ready_at is not null and p.thumb_byte_size is not null order by p.belonging_id,p.is_primary desc,p.created_at,p.id) p);
end $$;
create function public.photo_reserve_pair(p_actor_id uuid,p_space_id uuid,p_item_id uuid,p_photo_id uuid,p_byte_size integer,p_thumb_byte_size integer) returns jsonb language sql security invoker set search_path='' as $$ select app_private.photo_reserve_pair(p_actor_id,p_space_id,p_item_id,p_photo_id,p_byte_size,p_thumb_byte_size) $$;
create or replace function public.workspace_snapshot(p_actor_id uuid,p_space_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$ select app_private.inventory_snapshot(p_actor_id,p_space_id)||jsonb_build_object('trips',app_private.travel_snapshot(p_actor_id,p_space_id),'photoPreviews',app_private.photo_previews(p_actor_id,p_space_id)) $$;
revoke execute on function app_private.photo_reserve_pair(uuid,uuid,uuid,uuid,integer,integer),public.photo_reserve_pair(uuid,uuid,uuid,uuid,integer,integer),app_private.photo_previews(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function app_private.photo_reserve_pair(uuid,uuid,uuid,uuid,integer,integer),public.photo_reserve_pair(uuid,uuid,uuid,uuid,integer,integer),app_private.photo_previews(uuid,uuid) to authenticated;
