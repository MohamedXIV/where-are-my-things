-- Ordinary-item soft deletion, not physical erasure or a container cascade.
-- Lock ordering: operation -> containment -> photo-space. The photo reserve path
-- rechecks the item's liveness after obtaining its photo-space lock.
create function app_private.inventory_delete_item(p_actor_id uuid,p_space_id uuid,p_operation_id uuid,p_item_id uuid,p_expected_version integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); receipt public.processed_operations%rowtype; req jsonb; item public.belongings%rowtype;
begin
 if u is null or u is distinct from p_actor_id then raise exception 'Editor access required' using errcode='42501'; end if;
 if p_space_id is null or p_operation_id is null or p_item_id is null or p_expected_version is null or p_expected_version<1 then raise exception 'Invalid deletion request' using errcode='22023'; end if;
 req:=jsonb_build_array('inventory_delete_item',p_space_id,p_item_id,p_expected_version);
 perform pg_advisory_xact_lock(hashtextextended('movement:'||p_operation_id::text,0));
 perform pg_advisory_xact_lock(hashtextextended('containment:'||p_space_id::text,0));
 perform pg_advisory_xact_lock(hashtextextended('photo-space:'||p_space_id::text,0));
 -- Recheck and lock authorization before exposing receipt or touching data.
 perform 1 from public.space_memberships m join public.spaces s on s.id=m.space_id where m.user_id=u and m.space_id=p_space_id and m.role in ('owner','editor') and s.deleted_at is null for share of m,s;
 if not found then raise exception 'Editor access required' using errcode='42501'; end if;
 select * into receipt from public.processed_operations where operation_id=p_operation_id;
 if found then
  if receipt.space_id is distinct from p_space_id or receipt.user_id is distinct from u or receipt.request_payload is distinct from req then raise exception 'Operation identifier mismatch' using errcode='22023'; end if;
  return jsonb_build_object('status','already_processed');
 end if;
 select * into item from public.belongings where id=p_item_id and space_id=p_space_id and deleted_at is null for update;
 if not found or item.version<>p_expected_version or item.is_container or item.container_node_id is not null then return jsonb_build_object('status','conflict'); end if;
 if app_private.trip_movement_blocked(p_space_id,p_item_id,null,null,null)
 or exists(select 1 from public.item_allocations a where a.space_id=p_space_id and a.belonging_id=p_item_id and a.state='lent')
 or exists(select 1 from public.packing_templates t where t.space_id=p_space_id and (case when jsonb_typeof(t.items)='array' then exists(select 1 from jsonb_array_elements(t.items) e where e->>'belongingId'=p_item_id::text or e->>'itemId'=p_item_id::text or e->>'belonging_id'=p_item_id::text) else true end))
 then return jsonb_build_object('status','conflict'); end if;
 update public.belongings set deleted_at=now(),version=version+1,updated_at=now() where id=item.id and space_id=p_space_id;
 update public.photos set revoked_at=now(),revoked_by=u where space_id=p_space_id and belonging_id=item.id and revoked_at is null;
 insert into public.processed_operations(operation_id,space_id,user_id,request_payload) values(p_operation_id,p_space_id,u,req);
 return jsonb_build_object('status','ok');
end $$;
create function public.inventory_delete_item(p_actor_id uuid,p_space_id uuid,p_operation_id uuid,p_item_id uuid,p_expected_version integer) returns jsonb
language sql security invoker set search_path='' as $$ select app_private.inventory_delete_item(p_actor_id,p_space_id,p_operation_id,p_item_id,p_expected_version) $$;
revoke all on function app_private.inventory_delete_item(uuid,uuid,uuid,uuid,integer),public.inventory_delete_item(uuid,uuid,uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function app_private.inventory_delete_item(uuid,uuid,uuid,uuid,integer),public.inventory_delete_item(uuid,uuid,uuid,uuid,integer) to authenticated;

create or replace function app_private.photo_reserve(p_actor_id uuid,p_space_id uuid,p_item_id uuid,p_photo_id uuid,p_byte_size integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); existing public.photos%rowtype; path text;
begin
 if u is null or u is distinct from p_actor_id or not exists(
 select 1 from public.spaces s join public.space_memberships m on m.space_id=s.id
 join public.belongings b on b.space_id=s.id where s.id=p_space_id and s.deleted_at is null and m.user_id=u and m.role in ('owner','editor') and b.id=p_item_id and b.deleted_at is null
 ) then raise exception 'Editor access required' using errcode='42501'; end if;
 if p_photo_id is null or p_byte_size is null or p_byte_size not between 1 and 524288 then raise exception 'Invalid photo' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('photo-space:'||p_space_id::text,0));
 -- A concurrent deletion may have committed while waiting for this lock.
 if not exists(select 1 from public.spaces s join public.space_memberships m on m.space_id=s.id join public.belongings b on b.space_id=s.id where s.id=p_space_id and s.deleted_at is null and m.user_id=u and m.role in ('owner','editor') and b.id=p_item_id and b.deleted_at is null) then raise exception 'Editor access required' using errcode='42501'; end if;
 path:=p_space_id::text||'/'||p_item_id::text||'/'||p_photo_id::text||'.jpg';
 select * into existing from public.photos where id=p_photo_id;
 if found then
  if existing.space_id<>p_space_id or existing.belonging_id is distinct from p_item_id or existing.created_by is distinct from u or existing.byte_size is distinct from p_byte_size or existing.storage_path<>path then raise exception 'Photo identifier mismatch' using errcode='22023'; end if;
  if existing.revoked_at is not null then raise exception 'Photo revoked' using errcode='22023'; end if;
  return jsonb_build_object('path',path,'ready',existing.ready_at is not null);
 end if;
 if (select count(*) from public.photos where space_id=p_space_id)>=500 or (select count(*) from public.photos where belonging_id=p_item_id)>=8 then raise exception 'Photo limit reached' using errcode='22023'; end if;
 insert into public.photos(id,space_id,belonging_id,storage_path,created_by,byte_size) values(p_photo_id,p_space_id,p_item_id,path,u,p_byte_size);
 return jsonb_build_object('path',path,'ready',false);
end $$;

