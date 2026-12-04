-- Candidate only. Generate a migration in the disposable CI stack; never apply to hosted automatically.
-- Keep privileged functions private and public wrappers invoker-only.
create function app_private.assert_container_editor(p_actor_id uuid,p_space_id uuid) returns void
language plpgsql set search_path='' as $$
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id then
  raise exception 'Editor access required' using errcode='42501';
 end if;
 perform 1 from public.space_memberships m join public.spaces s on s.id=m.space_id
 where m.user_id=auth.uid() and m.space_id=p_space_id and m.role in ('owner','editor') and s.deleted_at is null
 for share of m,s;
 if not found then raise exception 'Editor access required' using errcode='42501'; end if;
end $$;
revoke all on function app_private.assert_container_editor(uuid,uuid) from public,anon,authenticated;

create function app_private.inventory_create_container(p_actor_id uuid,p_space_id uuid,p_operation_id uuid,p_item_id uuid,p_container_node_id uuid,p_name text,p_parent_id uuid,p_type text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare receipt public.processed_operations%rowtype; req jsonb; clean text:=btrim(p_name);
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id then raise exception 'Editor access required' using errcode='42501'; end if;
 if p_operation_id is null or p_item_id is null or p_container_node_id is null or p_item_id=p_container_node_id
 or clean is null or length(clean) not between 1 and 120 or p_parent_id is null or p_type is null or p_type not in ('box','bag')
 then raise exception 'Invalid container input' using errcode='22023'; end if;
 req:=jsonb_build_array('inventory_create_container',p_space_id,p_item_id,p_container_node_id,clean,p_parent_id,p_type);
 perform pg_advisory_xact_lock(hashtextextended('movement:'||p_operation_id::text,0));
 perform pg_advisory_xact_lock(hashtextextended('containment:'||p_space_id::text,0));
 perform app_private.assert_container_editor(p_actor_id,p_space_id);
 select * into receipt from public.processed_operations where operation_id=p_operation_id;
 if found then
  if receipt.space_id<>p_space_id or receipt.user_id<>auth.uid() or receipt.request_payload is distinct from req then raise exception 'Operation identifier mismatch' using errcode='22023'; end if;
  return jsonb_build_object('status','already_processed');
 end if;
 if exists(select 1 from public.trips where space_id=p_space_id and deleted_at is null) then return jsonb_build_object('status','conflict'); end if;
 if not exists(select 1 from public.containment_nodes where id=p_parent_id and space_id=p_space_id and deleted_at is null) then raise exception 'Invalid container parent' using errcode='22023'; end if;
 insert into public.containment_nodes(id,space_id,parent_id,name,kind,location_type,is_reusable_bag,created_by)
 values(p_container_node_id,p_space_id,p_parent_id,clean,'container',p_type,p_type='bag',auth.uid());
 insert into public.belongings(id,space_id,name,total_quantity,tracking_mode,is_container,container_node_id,created_by)
 values(p_item_id,p_space_id,clean,1,'individual',true,p_container_node_id,auth.uid());
 insert into public.item_allocations(space_id,belonging_id,node_id,state,quantity) values(p_space_id,p_item_id,p_parent_id,'stored',1);
 insert into public.movement_history(space_id,belonging_id,node_id,to_node_id,from_state,to_state,quantity,moved_by,note,operation_id)
 values(p_space_id,p_item_id,p_container_node_id,p_parent_id,'unknown','stored',1,auth.uid(),'Added to inventory',p_operation_id);
 insert into public.processed_operations(operation_id,space_id,user_id,request_payload) values(p_operation_id,p_space_id,auth.uid(),req);
 return jsonb_build_object('status','ok');
end $$;

create function app_private.inventory_move_container(p_actor_id uuid,p_space_id uuid,p_operation_id uuid,p_item_id uuid,p_expected_version integer,p_container_node_id uuid,p_expected_node_version integer,p_allocation_id uuid,p_from_node_id uuid,p_to_node_id uuid) returns jsonb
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
 if exists(select 1 from public.trips where space_id=p_space_id and deleted_at is null) then return jsonb_build_object('status','conflict'); end if;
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

create function public.inventory_create_container(p_actor_id uuid,p_space_id uuid,p_operation_id uuid,p_item_id uuid,p_container_node_id uuid,p_name text,p_parent_id uuid,p_type text) returns jsonb
language sql security invoker set search_path='' as $$ select app_private.inventory_create_container(p_actor_id,p_space_id,p_operation_id,p_item_id,p_container_node_id,p_name,p_parent_id,p_type) $$;
create function public.inventory_move_container(p_actor_id uuid,p_space_id uuid,p_operation_id uuid,p_item_id uuid,p_expected_version integer,p_container_node_id uuid,p_expected_node_version integer,p_allocation_id uuid,p_from_node_id uuid,p_to_node_id uuid) returns jsonb
language sql security invoker set search_path='' as $$ select app_private.inventory_move_container(p_actor_id,p_space_id,p_operation_id,p_item_id,p_expected_version,p_container_node_id,p_expected_node_version,p_allocation_id,p_from_node_id,p_to_node_id) $$;
revoke all on function app_private.inventory_create_container(uuid,uuid,uuid,uuid,uuid,text,uuid,text),public.inventory_create_container(uuid,uuid,uuid,uuid,uuid,text,uuid,text) from public,anon,authenticated;
revoke all on function app_private.inventory_move_container(uuid,uuid,uuid,uuid,integer,uuid,integer,uuid,uuid,uuid),public.inventory_move_container(uuid,uuid,uuid,uuid,integer,uuid,integer,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function app_private.inventory_create_container(uuid,uuid,uuid,uuid,uuid,text,uuid,text),public.inventory_create_container(uuid,uuid,uuid,uuid,uuid,text,uuid,text) to authenticated;
grant execute on function app_private.inventory_move_container(uuid,uuid,uuid,uuid,integer,uuid,integer,uuid,uuid,uuid),public.inventory_move_container(uuid,uuid,uuid,uuid,integer,uuid,integer,uuid,uuid,uuid) to authenticated;

-- Legacy ordinary move endpoint: keep old receipts replayable, but require the new
-- identity-aware endpoint for a new physical-container movement.
create or replace function app_private.inventory_move(p_actor_id uuid,p_operation_id uuid,p_space_id uuid,p_belonging_id uuid,p_expected_version integer,p_from_node_id uuid,p_from_state text,p_from_lent_to text,p_to_node_id uuid,p_to_state text,p_lent_to text,p_quantity integer,p_note text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id or not exists(select 1 from public.space_memberships m join public.spaces s on s.id=m.space_id where m.user_id=auth.uid() and m.space_id=p_space_id and m.role in ('owner','editor') and s.deleted_at is null) then raise exception 'Editor access required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('movement:'||p_operation_id::text,0));
 perform pg_advisory_xact_lock(hashtextextended('containment:'||p_space_id::text,0));
 if not exists(select 1 from public.processed_operations where operation_id=p_operation_id) and (
 exists(select 1 from public.belongings where space_id=p_space_id and id=p_belonging_id and is_container)
 or exists(select 1 from public.packing_entries where space_id=p_space_id and belonging_id=p_belonging_id and state='packed')
 or exists(select 1 from public.trip_bags where space_id=p_space_id and container_node_id in (p_from_node_id,p_to_node_id))) then return jsonb_build_object('status','conflict'); end if;
 return public.move_belonging_v2(p_operation_id,p_space_id,p_belonging_id,p_expected_version,p_from_node_id,p_from_state,p_from_lent_to,p_to_node_id,p_to_state,p_lent_to,p_quantity,p_note);
end $$;

-- Add only a nullable identity to the existing read model; old clients strip it.
create or replace function app_private.inventory_snapshot(p_actor_id uuid,p_space_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or u is distinct from p_actor_id or not exists(
  select 1 from public.space_memberships m join public.spaces s on s.id=m.space_id
  where m.user_id=u and m.space_id=p_space_id and s.deleted_at is null
 ) then raise exception 'Space access required' using errcode='42501'; end if;
 return jsonb_build_object(
 'nodes',(select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'name',n.name,'parentId',n.parent_id,'kind',n.kind,'version',n.version) order by n.created_at,n.id),'[]'::jsonb) from public.containment_nodes n where n.space_id=p_space_id and n.deleted_at is null),
 'items',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'version',b.version,'quantity',b.total_quantity,'isContainer',b.is_container,'containerNodeId',b.container_node_id,'nameAr',b.name_ar,'description',b.description,'category',b.category,'tags',b.tags,'color',b.color,'trackingMode',b.tracking_mode,'unit',b.unit,'ownerLabel',b.owner_label,'notes',b.notes,'allocations',(
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'nodeId',a.node_id,'state',a.state,'lentTo',a.lent_to,'quantity',a.quantity) order by a.id),'[]'::jsonb) from public.item_allocations a where a.space_id=p_space_id and a.belonging_id=b.id
 )) order by b.created_at,b.id),'[]'::jsonb) from public.belongings b where b.space_id=p_space_id and b.deleted_at is null)
 );
end $$;
