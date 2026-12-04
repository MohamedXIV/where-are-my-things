-- Disposable CI candidate: ordinary inventory movement is distinct from packing.
-- Called only by existing authorized private RPCs under their containment advisory lock.
create function app_private.trip_movement_blocked(p_space_id uuid,p_item_id uuid,p_container_id uuid,p_from uuid,p_to uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 with recursive
 live_trips as (select id from public.trips where space_id=p_space_id and deleted_at is null),
 entries as (select e.* from public.packing_entries e join live_trips t on t.id=e.trip_id where e.space_id=p_space_id),
 nodes as (select id,parent_id,kind from public.containment_nodes where space_id=p_space_id and deleted_at is null),
 rooted(id) as (select id from nodes where parent_id is null union select n.id from nodes n join rooted r on n.parent_id=r.id),
 bags as (select b.container_node_id id from public.trip_bags b join live_trips t on t.id=b.trip_id where b.space_id=p_space_id),
 linked as (select distinct b.id,b.container_node_id from entries e join public.belongings b on b.id=e.belonging_id where b.space_id=p_space_id and b.deleted_at is null),
 roots as (select id from bags union select container_node_id from linked where container_node_id is not null),
 blocked_nodes(id) as (
  select id from roots
  union select n.id from nodes n join blocked_nodes b on n.parent_id=b.id
 ),
 anchors as (
  select id from roots
  union select previous_node_id from entries where previous_node_id is not null
  union select a.node_id from public.item_allocations a join linked l on l.id=a.belonging_id where a.space_id=p_space_id and a.node_id is not null
 ),
 ancestors(id) as (
  select id from anchors
  union select n.parent_id from nodes n join ancestors a on a.id=n.id where n.parent_id is not null
 )
 select exists(select 1 from entries e where e.belonging_id=p_item_id)
 or exists(select 1 from blocked_nodes b where b.id in (p_from,p_to,p_container_id))
 or exists(select 1 from entries e where e.previous_node_id in (p_from,p_to))
 or exists(select 1 from ancestors a where a.id=p_container_id)
 or exists(select 1 from public.item_allocations a where a.space_id=p_space_id and a.belonging_id=p_item_id and
 (a.node_id in (select id from blocked_nodes) or a.node_id in (select previous_node_id from entries)))
 or exists(select 1 from entries e where e.belonging_id is not null and not exists(select 1 from linked l where l.id=e.belonging_id))
 or exists(select 1 from bags b where not exists(select 1 from nodes n where n.id=b.id and n.kind='container'))
 or exists(select 1 from ancestors a where not exists(select 1 from rooted r where r.id=a.id));
$$;
revoke all on function app_private.trip_movement_blocked(uuid,uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;

create or replace function app_private.inventory_move_container(p_actor_id uuid,p_space_id uuid,p_operation_id uuid,p_item_id uuid,p_expected_version integer,p_container_node_id uuid,p_expected_node_version integer,p_allocation_id uuid,p_from_node_id uuid,p_to_node_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare receipt public.processed_operations%rowtype; req jsonb; item public.belongings%rowtype; c public.containment_nodes%rowtype; result jsonb; chain_valid boolean;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id then raise exception 'Editor access required' using errcode='42501'; end if;
 if p_operation_id is null or p_item_id is null or p_container_node_id is null or p_allocation_id is null or p_expected_version is null or p_expected_node_version is null
 or p_expected_version<1 or p_expected_node_version<1 or p_from_node_id is null or p_to_node_id is null or p_from_node_id=p_to_node_id
 then raise exception 'Invalid container move input' using errcode='22023'; end if;
 req:=jsonb_build_array('inventory_move_container',p_space_id,p_item_id,p_expected_version,p_container_node_id,p_expected_node_version,p_allocation_id,p_from_node_id,p_to_node_id);
 perform pg_advisory_xact_lock(hashtextextended('movement:'||p_operation_id::text,0));
 perform pg_advisory_xact_lock(hashtextextended('containment:'||p_space_id::text,0));
 perform app_private.assert_container_editor(p_actor_id,p_space_id);
 select * into receipt from public.processed_operations where operation_id=p_operation_id;
 if found then
  if receipt.space_id<>p_space_id or receipt.user_id<>auth.uid() or receipt.request_payload is distinct from req then raise exception 'Operation identifier mismatch' using errcode='22023'; end if;
  return jsonb_build_object('status','already_processed');
 end if;
 select * into item from public.belongings where id=p_item_id and space_id=p_space_id and deleted_at is null for update;
 if not found or not item.is_container or item.container_node_id is distinct from p_container_node_id or item.total_quantity<>1 then raise exception 'Invalid container' using errcode='22023'; end if;
 select * into c from public.containment_nodes where id=p_container_node_id and space_id=p_space_id and deleted_at is null and kind='container' for update;
 if not found then raise exception 'Invalid container' using errcode='22023'; end if;
 if item.version<>p_expected_version or c.version<>p_expected_node_version or c.parent_id is distinct from p_from_node_id then return jsonb_build_object('status','conflict'); end if;
 if (select count(*) from public.belongings where space_id=p_space_id and container_node_id=c.id and deleted_at is null)<>1
 or (select count(*) from public.item_allocations where space_id=p_space_id and belonging_id=item.id)<>1
 or not exists(select 1 from public.item_allocations where space_id=p_space_id and belonging_id=item.id and id=p_allocation_id and node_id=p_from_node_id and state='stored' and quantity=1)
 then return jsonb_build_object('status','conflict'); end if;
 if app_private.trip_movement_blocked(p_space_id,p_item_id,p_container_node_id,p_from_node_id,p_to_node_id) then return jsonb_build_object('status','conflict'); end if;
 -- UNION terminates even for damaged cyclic data. Require both ancestry paths to reach a live root.
 with recursive source_chain(id,parent_id) as (
  select n.id,n.parent_id from public.containment_nodes n where n.id=c.id and n.space_id=p_space_id and n.deleted_at is null
  union select n.id,n.parent_id from source_chain a join public.containment_nodes n on n.id=a.parent_id where n.space_id=p_space_id and n.deleted_at is null
 ), target_chain(id,parent_id) as (
  select n.id,n.parent_id from public.containment_nodes n where n.id=p_to_node_id and n.space_id=p_space_id and n.deleted_at is null
  union select n.id,n.parent_id from target_chain a join public.containment_nodes n on n.id=a.parent_id where n.space_id=p_space_id and n.deleted_at is null
 )
 select exists(select 1 from source_chain where parent_id is null) and exists(select 1 from target_chain where parent_id is null)
 and not exists(select 1 from target_chain where id=c.id) into chain_valid;
 if not chain_valid then return jsonb_build_object('status','conflict'); end if;
 if exists(
  with recursive subtree(id) as (
   select c.id union select n.id from subtree a join public.containment_nodes n on n.parent_id=a.id where n.space_id=p_space_id and n.deleted_at is null
  )
  select 1 from app_private.spatial_documents d cross join lateral jsonb_array_elements(d.document->'zones') z join subtree t on z->>'locationId'=t.id::text where d.space_id=p_space_id
 ) then return jsonb_build_object('status','conflict'); end if;
 result:=public.move_belonging_v2(p_operation_id,p_space_id,p_item_id,p_expected_version,p_from_node_id,'stored',null,p_to_node_id,'stored',null,1,null);
 if result->>'status'='ok' then update public.processed_operations set request_payload=req where operation_id=p_operation_id; end if;
 return result;
end $$;


create or replace function app_private.inventory_relocate_container(p_actor_id uuid,p_space_id uuid,p_operation_id uuid,p_item_id uuid,p_expected_version integer,p_container_node_id uuid,p_expected_node_version integer,p_allocation_id uuid,p_from_node_id uuid,p_document_id text,p_expected_revision integer,p_destination_zone_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare receipt public.processed_operations%rowtype; req jsonb; item public.belongings%rowtype; c public.containment_nodes%rowtype; result jsonb; chain_valid boolean; p_to_node_id uuid; current_doc jsonb; next_doc jsonb; own_zone jsonb; destination jsonb; furniture jsonb; room jsonb; fid text; center_x double precision; center_z double precision; half_x double precision; half_z double precision; angle double precision; extent_x double precision; extent_z double precision; idx integer;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id then raise exception 'Editor access required' using errcode='42501'; end if;
 if p_operation_id is null or p_item_id is null or p_container_node_id is null or p_allocation_id is null or p_expected_version is null or p_expected_node_version is null
 or p_expected_version<1 or p_expected_node_version<1 or p_from_node_id is null or p_document_id is null or p_expected_revision is null or p_expected_revision<1 or p_destination_zone_id is null
 then raise exception 'Invalid container move input' using errcode='22023'; end if;
 req:=jsonb_build_array('inventory_relocate_container',p_space_id,p_item_id,p_expected_version,p_container_node_id,p_expected_node_version,p_allocation_id,p_from_node_id,p_document_id,p_expected_revision,p_destination_zone_id);
 perform pg_advisory_xact_lock(hashtextextended('movement:'||p_operation_id::text,0));
 perform pg_advisory_xact_lock(hashtextextended('containment:'||p_space_id::text,0));
 perform app_private.assert_container_editor(p_actor_id,p_space_id);
 select * into receipt from public.processed_operations where operation_id=p_operation_id;
 if found then
  if receipt.space_id<>p_space_id or receipt.user_id<>auth.uid() or receipt.request_payload is distinct from req then raise exception 'Operation identifier mismatch' using errcode='22023'; end if;
  return jsonb_build_object('status','already_processed');
 end if;
 select * into item from public.belongings where id=p_item_id and space_id=p_space_id and deleted_at is null for update;
 if not found or not item.is_container or item.container_node_id is distinct from p_container_node_id or item.total_quantity<>1 then raise exception 'Invalid container' using errcode='22023'; end if;
 select * into c from public.containment_nodes where id=p_container_node_id and space_id=p_space_id and deleted_at is null and kind='container' for update;
 if not found then raise exception 'Invalid container' using errcode='22023'; end if;
 if item.version<>p_expected_version or c.version<>p_expected_node_version or c.parent_id is distinct from p_from_node_id then return jsonb_build_object('status','conflict'); end if;
 if (select count(*) from public.belongings where space_id=p_space_id and container_node_id=c.id and deleted_at is null)<>1
 or (select count(*) from public.item_allocations where space_id=p_space_id and belonging_id=item.id)<>1
 or not exists(select 1 from public.item_allocations where space_id=p_space_id and belonging_id=item.id and id=p_allocation_id and node_id=p_from_node_id and state='stored' and quantity=1)
 then return jsonb_build_object('status','conflict'); end if;
 

 -- Only derive the replacement document on the server. No arbitrary document patch is accepted.
 select document into current_doc from app_private.spatial_documents where space_id=p_space_id for update;
 if current_doc is null or current_doc->>'id' is distinct from p_document_id or (current_doc->>'revision')::integer is distinct from p_expected_revision then return jsonb_build_object('status','conflict'); end if;
 if (select count(*) from jsonb_array_elements(current_doc->'zones') z where z->>'locationId'=c.id::text)<>1 then return jsonb_build_object('status','conflict'); end if;
 select z into own_zone from jsonb_array_elements(current_doc->'zones') z where z->>'locationId'=c.id::text;
 if own_zone->'anchor'->>'kind'<>'furniture' then return jsonb_build_object('status','conflict'); end if;
 fid:=own_zone->'anchor'->>'furnitureId';
 select f,(ord-1)::integer into furniture,idx from jsonb_array_elements(current_doc->'furniture') with ordinality a(f,ord) where f->>'id'=fid;
 if furniture is null or furniture->>'templateId' not in ('box-v1','suitcase-v1','backpack-v1') then return jsonb_build_object('status','conflict'); end if;
 select z into destination from jsonb_array_elements(current_doc->'zones') z where z->>'id'=p_destination_zone_id;
 if destination is null or destination->'anchor'->>'kind'<>'room' or destination->>'kind'<>'ground' or destination->>'locationId' is null or (destination->'position'->>'y')::numeric<>0 then return jsonb_build_object('status','conflict'); end if;
 select n.id into p_to_node_id from public.containment_nodes n where n.id::text=destination->>'locationId' and n.space_id=p_space_id and n.deleted_at is null and n.kind='location';
 if p_to_node_id is null or p_to_node_id=p_from_node_id or (select count(*) from jsonb_array_elements(current_doc->'zones') z where z->>'locationId'=p_to_node_id::text)<>1 then return jsonb_build_object('status','conflict'); end if;
 if app_private.trip_movement_blocked(p_space_id,p_item_id,p_container_node_id,p_from_node_id,p_to_node_id) then return jsonb_build_object('status','conflict'); end if;
 select r into room from jsonb_array_elements(current_doc->'rooms') r where r->>'id'=destination->'anchor'->>'roomId';
 if room is null then return jsonb_build_object('status','conflict'); end if;
 center_x:=(destination->'position'->>'x')::double precision; center_z:=(destination->'position'->>'z')::double precision;
 half_x:=(furniture->'dimensions'->>'width')::double precision/2; half_z:=(furniture->'dimensions'->>'depth')::double precision/2;
 angle:=radians((furniture->>'yawDegrees')::double precision);
 extent_x:=abs(cos(angle))*half_x+abs(sin(angle))*half_z; extent_z:=abs(sin(angle))*half_x+abs(cos(angle))*half_z;
 if center_x-extent_x < -1e-8 or center_z-extent_z < -1e-8
 or center_x+extent_x > (room->'dimensions'->>'width')::double precision+1e-8 or center_z+extent_z > (room->'dimensions'->>'depth')::double precision+1e-8
 or (furniture->'dimensions'->>'height')::numeric>(room->'dimensions'->>'height')::numeric then return jsonb_build_object('status','conflict'); end if;
 next_doc:=jsonb_set(jsonb_set(current_doc,array['furniture',idx::text],furniture||jsonb_build_object('roomId',room->>'id','position',destination->'position')),array['revision'],to_jsonb(p_expected_revision::bigint+1));
 -- UNION terminates even for damaged cyclic data. Require both ancestry paths to reach a live root.
 with recursive source_chain(id,parent_id) as (
  select n.id,n.parent_id from public.containment_nodes n where n.id=c.id and n.space_id=p_space_id and n.deleted_at is null
  union select n.id,n.parent_id from source_chain a join public.containment_nodes n on n.id=a.parent_id where n.space_id=p_space_id and n.deleted_at is null
 ), target_chain(id,parent_id) as (
  select n.id,n.parent_id from public.containment_nodes n where n.id=p_to_node_id and n.space_id=p_space_id and n.deleted_at is null
  union select n.id,n.parent_id from target_chain a join public.containment_nodes n on n.id=a.parent_id where n.space_id=p_space_id and n.deleted_at is null
 )
 select exists(select 1 from source_chain where parent_id is null) and exists(select 1 from target_chain where parent_id is null)
 and not exists(select 1 from target_chain where id=c.id) into chain_valid;
 if not chain_valid then return jsonb_build_object('status','conflict'); end if;
 if exists(
  with recursive subtree(id) as (
   select c.id union select n.id from subtree a join public.containment_nodes n on n.parent_id=a.id where n.space_id=p_space_id and n.deleted_at is null
  )
  select 1 from jsonb_array_elements(current_doc->'zones') z
  where z->>'locationId' is not null and
   (coalesce(z->'anchor'->>'kind'='furniture' and z->'anchor'->>'furnitureId'=fid,false)
    is distinct from exists(select 1 from subtree t where t.id::text=z->>'locationId'))
 ) then return jsonb_build_object('status','conflict'); end if;
 result:=public.move_belonging_v2(p_operation_id,p_space_id,p_item_id,p_expected_version,p_from_node_id,'stored',null,p_to_node_id,'stored',null,1,null);
 if result->>'status'='ok' then
  perform app_private.save_spatial_document(p_actor_id,p_space_id,p_expected_revision,next_doc);
  update public.processed_operations set request_payload=req where operation_id=p_operation_id;
 end if;
 return result;
end $$;


create or replace function app_private.inventory_move(p_actor_id uuid,p_operation_id uuid,p_space_id uuid,p_belonging_id uuid,p_expected_version integer,p_from_node_id uuid,p_from_state text,p_from_lent_to text,p_to_node_id uuid,p_to_state text,p_lent_to text,p_quantity integer,p_note text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id or not exists(select 1 from public.space_memberships m join public.spaces s on s.id=m.space_id where m.user_id=auth.uid() and m.space_id=p_space_id and m.role in ('owner','editor') and s.deleted_at is null) then raise exception 'Editor access required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('movement:'||p_operation_id::text,0));
 perform pg_advisory_xact_lock(hashtextextended('containment:'||p_space_id::text,0));
 if not exists(select 1 from public.processed_operations where operation_id=p_operation_id) and (
 exists(select 1 from public.belongings where space_id=p_space_id and id=p_belonging_id and is_container)
 or app_private.trip_movement_blocked(p_space_id,p_belonging_id,null,p_from_node_id,p_to_node_id)) then return jsonb_build_object('status','conflict'); end if;
 return public.move_belonging_v2(p_operation_id,p_space_id,p_belonging_id,p_expected_version,p_from_node_id,p_from_state,p_from_lent_to,p_to_node_id,p_to_state,p_lent_to,p_quantity,p_note);
end $$;

