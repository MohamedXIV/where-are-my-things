-- Durable cancellation even when the reserve response was lost or never sent.
-- Reuse the same reservation limits; never silently delete an already-ready photo.
create function app_private.photo_cancel_pending(p_actor_id uuid,p_space_id uuid,p_item_id uuid,p_photo_id uuid,p_byte_size integer,p_thumb_byte_size integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare p public.photos%rowtype;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id then raise exception 'Editor access required' using errcode='42501'; end if;
 if p_photo_id is null or p_item_id is null or p_space_id is null or p_byte_size is null or p_byte_size not between 1 and 524288 or (p_thumb_byte_size is not null and p_thumb_byte_size not between 1 and 65536) then raise exception 'Invalid photo request' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('photo-space:'||p_space_id::text,0));
 if not exists(select 1 from public.spaces s join public.space_memberships m on m.space_id=s.id join public.belongings b on b.space_id=s.id
 where s.id=p_space_id and s.deleted_at is null and m.user_id=auth.uid() and m.role in ('owner','editor') and b.id=p_item_id and b.deleted_at is null) then raise exception 'Editor access required' using errcode='42501'; end if;
 select * into p from public.photos where id=p_photo_id for update;
 if found then
  if p.space_id is distinct from p_space_id or p.belonging_id is distinct from p_item_id or p.created_by is distinct from auth.uid() or p.byte_size is distinct from p_byte_size or (p.thumb_byte_size is not null and p.thumb_byte_size is distinct from p_thumb_byte_size) then raise exception 'Photo identity mismatch' using errcode='42501'; end if;
 else
  if p_thumb_byte_size is null then perform app_private.photo_reserve(p_actor_id,p_space_id,p_item_id,p_photo_id,p_byte_size);
  else perform app_private.photo_reserve_pair(p_actor_id,p_space_id,p_item_id,p_photo_id,p_byte_size,p_thumb_byte_size); end if;
 end if;
 return app_private.photo_revoke(p_actor_id,p_space_id,p_item_id,p_photo_id,'cancel');
end $$;
create function public.photo_cancel_pending(p_actor_id uuid,p_space_id uuid,p_item_id uuid,p_photo_id uuid,p_byte_size integer,p_thumb_byte_size integer default null) returns jsonb
language sql security invoker set search_path='' as $$ select app_private.photo_cancel_pending(p_actor_id,p_space_id,p_item_id,p_photo_id,p_byte_size,p_thumb_byte_size) $$;
revoke all on function app_private.photo_cancel_pending(uuid,uuid,uuid,uuid,integer,integer),public.photo_cancel_pending(uuid,uuid,uuid,uuid,integer,integer) from public,anon,authenticated,service_role;
grant execute on function app_private.photo_cancel_pending(uuid,uuid,uuid,uuid,integer,integer),public.photo_cancel_pending(uuid,uuid,uuid,uuid,integer,integer) to authenticated;
