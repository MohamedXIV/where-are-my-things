-- Narrow inventory alpha API: direct tables and Storage stay locked.
create function app_private.inventory_snapshot(p_actor_id uuid,p_space_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or u is distinct from p_actor_id or not exists(
  select 1 from public.space_memberships m join public.spaces s on s.id=m.space_id
  where m.user_id=u and m.space_id=p_space_id and s.deleted_at is null
 ) then raise exception 'Space access required' using errcode='42501'; end if;
 return jsonb_build_object(
 'nodes',(select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'name',n.name,'parentId',n.parent_id,'kind',n.kind,'version',n.version) order by n.created_at,n.id),'[]'::jsonb) from public.containment_nodes n where n.space_id=p_space_id and n.deleted_at is null),
 'items',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'version',b.version,'quantity',b.total_quantity,'isContainer',b.is_container,'allocations',(
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'nodeId',a.node_id,'state',a.state,'lentTo',a.lent_to,'quantity',a.quantity) order by a.id),'[]'::jsonb) from public.item_allocations a where a.space_id=p_space_id and a.belonging_id=b.id
 )) order by b.created_at,b.id),'[]'::jsonb) from public.belongings b where b.space_id=p_space_id and b.deleted_at is null)
 );
end $$;

create function app_private.inventory_create(p_actor_id uuid,p_space_id uuid,p_operation_id uuid,p_entity_id uuid,p_kind text,p_name text,p_node_id uuid,p_quantity integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); receipt public.processed_operations%rowtype; req jsonb; normalized text:=btrim(p_name);
begin
 if u is null or u is distinct from p_actor_id or not exists(
  select 1 from public.space_memberships m join public.spaces s on s.id=m.space_id
  where m.user_id=u and m.space_id=p_space_id and m.role in ('owner','editor') and s.deleted_at is null
 ) then raise exception 'Editor access required' using errcode='42501'; end if;
 if p_operation_id is null or p_entity_id is null or p_kind is null or p_kind not in ('node','item') or normalized is null or length(normalized) not between 1 and 120
 or p_quantity is null or p_quantity<1 or p_quantity>1000000 or (p_kind='node' and p_quantity<>1)
 then raise exception 'Invalid inventory input' using errcode='22023'; end if;
 req:=jsonb_build_array('inventory_create',p_space_id,p_entity_id,p_kind,normalized,p_node_id,p_quantity);
 perform pg_advisory_xact_lock(hashtextextended('movement:'||p_operation_id::text,0));
 select * into receipt from public.processed_operations where operation_id=p_operation_id;
 if found then
  if receipt.space_id<>p_space_id or receipt.user_id<>u or receipt.request_payload is distinct from req then raise exception 'Operation identifier mismatch' using errcode='22023'; end if;
  return jsonb_build_object('status','already_processed');
 end if;
 perform pg_advisory_xact_lock(hashtextextended('containment:'||p_space_id::text,0));
 if p_node_id is not null and not exists(select 1 from public.containment_nodes where id=p_node_id and space_id=p_space_id and deleted_at is null) then raise exception 'Invalid location' using errcode='22023'; end if;
 if p_kind='node' then
  insert into public.containment_nodes(id,space_id,parent_id,name,kind,location_type,created_by) values(p_entity_id,p_space_id,p_node_id,normalized,'location','other',u);
 else
  insert into public.belongings(id,space_id,name,total_quantity,tracking_mode,created_by) values(p_entity_id,p_space_id,normalized,p_quantity,case when p_quantity=1 then 'individual' else 'quantity' end,u);
  insert into public.item_allocations(space_id,belonging_id,node_id,state,quantity) values(p_space_id,p_entity_id,p_node_id,case when p_node_id is null then 'unknown' else 'stored' end,p_quantity);
  insert into public.movement_history(space_id,belonging_id,to_node_id,from_state,to_state,quantity,moved_by,note,operation_id) values(p_space_id,p_entity_id,p_node_id,'unknown',case when p_node_id is null then 'unknown' else 'stored' end,p_quantity,u,'Added to inventory',p_operation_id);
 end if;
 insert into public.processed_operations(operation_id,space_id,user_id,request_payload) values(p_operation_id,p_space_id,u,req);
 return jsonb_build_object('status','ok');
end $$;

create function app_private.inventory_move(p_actor_id uuid,p_operation_id uuid,p_space_id uuid,p_belonging_id uuid,p_expected_version integer,p_from_node_id uuid,p_from_state text,p_from_lent_to text,p_to_node_id uuid,p_to_state text,p_lent_to text,p_quantity integer,p_note text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id or not exists(
 select 1 from public.space_memberships m join public.spaces s on s.id=m.space_id where m.user_id=auth.uid() and m.space_id=p_space_id and m.role in ('owner','editor') and s.deleted_at is null
 ) then raise exception 'Editor access required' using errcode='42501'; end if;
 return public.move_belonging_v2(p_operation_id,p_space_id,p_belonging_id,p_expected_version,p_from_node_id,p_from_state,p_from_lent_to,p_to_node_id,p_to_state,p_lent_to,p_quantity,p_note);
end $$;

create function public.inventory_snapshot(p_actor_id uuid,p_space_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select app_private.inventory_snapshot(p_actor_id,p_space_id); $$;
revoke execute on function public.inventory_snapshot(uuid,uuid),app_private.inventory_snapshot(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.inventory_snapshot(uuid,uuid),app_private.inventory_snapshot(uuid,uuid) to authenticated;
create function public.inventory_create(p_actor_id uuid,p_space_id uuid,p_operation_id uuid,p_entity_id uuid,p_kind text,p_name text,p_node_id uuid,p_quantity integer) returns jsonb language sql security invoker set search_path='' as $$ select app_private.inventory_create(p_actor_id,p_space_id,p_operation_id,p_entity_id,p_kind,p_name,p_node_id,p_quantity); $$;
revoke execute on function public.inventory_create(uuid,uuid,uuid,uuid,text,text,uuid,integer),app_private.inventory_create(uuid,uuid,uuid,uuid,text,text,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.inventory_create(uuid,uuid,uuid,uuid,text,text,uuid,integer),app_private.inventory_create(uuid,uuid,uuid,uuid,text,text,uuid,integer) to authenticated;
create function public.inventory_move(p_actor_id uuid,p_operation_id uuid,p_space_id uuid,p_belonging_id uuid,p_expected_version integer,p_from_node_id uuid,p_from_state text,p_from_lent_to text,p_to_node_id uuid,p_to_state text,p_lent_to text,p_quantity integer,p_note text) returns jsonb language sql security invoker set search_path='' as $$ select app_private.inventory_move(p_actor_id,p_operation_id,p_space_id,p_belonging_id,p_expected_version,p_from_node_id,p_from_state,p_from_lent_to,p_to_node_id,p_to_state,p_lent_to,p_quantity,p_note); $$;
revoke execute on function public.inventory_move(uuid,uuid,uuid,uuid,integer,uuid,text,text,uuid,text,text,integer,text),app_private.inventory_move(uuid,uuid,uuid,uuid,integer,uuid,text,text,uuid,text,text,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.inventory_move(uuid,uuid,uuid,uuid,integer,uuid,text,text,uuid,text,text,integer,text),app_private.inventory_move(uuid,uuid,uuid,uuid,integer,uuid,text,text,uuid,text,text,integer,text) to authenticated;
