-- Keep client access closed; harden data relationships and movement semantics.
alter table public.containment_nodes add constraint containment_nodes_space_id_id_key unique (space_id,id);
alter table public.belongings add constraint belongings_space_id_id_key unique (space_id,id);
alter table public.trips add constraint trips_space_id_id_key unique (space_id,id);
alter table public.trip_bags add constraint trip_bags_space_id_id_key unique (space_id,id);
alter table public.containment_nodes add constraint containment_nodes_parent_id_same_space foreign key (space_id,parent_id) references public.containment_nodes(space_id,id) deferrable initially deferred;
alter table public.belongings add constraint belongings_container_node_id_same_space foreign key (space_id,container_node_id) references public.containment_nodes(space_id,id) deferrable initially deferred;
alter table public.item_allocations add constraint item_allocations_belonging_id_same_space foreign key (space_id,belonging_id) references public.belongings(space_id,id) deferrable initially deferred;
alter table public.item_allocations add constraint item_allocations_node_id_same_space foreign key (space_id,node_id) references public.containment_nodes(space_id,id) deferrable initially deferred;
alter table public.photos add constraint photos_belonging_id_same_space foreign key (space_id,belonging_id) references public.belongings(space_id,id) deferrable initially deferred;
alter table public.photos add constraint photos_node_id_same_space foreign key (space_id,node_id) references public.containment_nodes(space_id,id) deferrable initially deferred;
alter table public.movement_history add constraint movement_history_belonging_id_same_space foreign key (space_id,belonging_id) references public.belongings(space_id,id) deferrable initially deferred;
alter table public.movement_history add constraint movement_history_node_id_same_space foreign key (space_id,node_id) references public.containment_nodes(space_id,id) deferrable initially deferred;
alter table public.movement_history add constraint movement_history_from_node_id_same_space foreign key (space_id,from_node_id) references public.containment_nodes(space_id,id) deferrable initially deferred;
alter table public.movement_history add constraint movement_history_to_node_id_same_space foreign key (space_id,to_node_id) references public.containment_nodes(space_id,id) deferrable initially deferred;
alter table public.trip_bags add constraint trip_bags_trip_id_same_space foreign key (space_id,trip_id) references public.trips(space_id,id) deferrable initially deferred;
alter table public.trip_bags add constraint trip_bags_container_node_id_same_space foreign key (space_id,container_node_id) references public.containment_nodes(space_id,id) deferrable initially deferred;
alter table public.packing_entries add constraint packing_entries_trip_id_same_space foreign key (space_id,trip_id) references public.trips(space_id,id) deferrable initially deferred;
alter table public.packing_entries add constraint packing_entries_belonging_id_same_space foreign key (space_id,belonging_id) references public.belongings(space_id,id) deferrable initially deferred;
alter table public.packing_entries add constraint packing_entries_trip_bag_id_same_space foreign key (space_id,trip_bag_id) references public.trip_bags(space_id,id) deferrable initially deferred;
alter table public.packing_entries add constraint packing_entries_previous_node_id_same_space foreign key (space_id,previous_node_id) references public.containment_nodes(space_id,id) deferrable initially deferred;
alter table public.trip_bags add constraint trip_bags_trip_id_id_key unique(trip_id,id);
alter table public.packing_entries add constraint packing_entries_bag_same_trip foreign key(trip_id,trip_bag_id) references public.trip_bags(trip_id,id) deferrable initially deferred;
alter table public.item_allocations add constraint allocations_state_location_check check (
 (state='stored' and node_id is not null and lent_to is null) or
 (state='unknown' and node_id is null and lent_to is null) or
 (state='lent' and node_id is null and lent_to is not null and length(btrim(lent_to))>0)
);
alter table public.item_allocations add constraint allocations_bucket_key unique nulls not distinct(belonging_id,node_id,state,lent_to);
alter table public.processed_operations add column request_payload jsonb;
alter function public.prevent_containment_cycle() set search_path = '';
create or replace function public.prevent_containment_cycle() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.space_id is distinct from old.space_id then
    raise exception 'Containment space cannot change';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('containment:' || new.space_id::text,0));
  if new.parent_id is null then return new; end if;
  if not exists(select 1 from public.containment_nodes where id=new.parent_id and space_id=new.space_id and deleted_at is null) then
    raise exception 'Invalid parent location';
  end if;
  if exists(
    with recursive ancestors as (
      select id,parent_id from public.containment_nodes where id=new.parent_id and space_id=new.space_id
      union
      select n.id,n.parent_id from public.containment_nodes n join ancestors a on a.parent_id=n.id where n.space_id=new.space_id
    ) select 1 from ancestors where id=new.id
  ) then raise exception 'Circular containment hierarchy is not allowed'; end if;
  return new;
end;
$$;
-- Include space_id changes in the existing trigger.
drop trigger trg_prevent_containment_cycle on public.containment_nodes;
create trigger trg_prevent_containment_cycle before insert or update of parent_id,space_id on public.containment_nodes for each row execute function public.prevent_containment_cycle();

create or replace function public.move_belonging_v2(
 p_operation_id uuid, p_space_id uuid, p_belonging_id uuid, p_expected_version integer,
 p_from_node_id uuid, p_from_state text, p_from_lent_to text,
 p_to_node_id uuid, p_to_state text, p_lent_to text, p_quantity integer, p_note text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
 v_user uuid := auth.uid();
 v_item public.belongings%rowtype;
 v_source public.item_allocations%rowtype;
 v_receipt public.processed_operations%rowtype;
 v_request jsonb;
 v_total bigint;
 v_target_lent text := case when p_to_state='lent' then nullif(btrim(p_lent_to),'') else null end;
begin
 if v_user is null or not public.has_space_role(p_space_id,array['owner','editor']) then raise exception 'Unauthorized space mutation' using errcode='42501'; end if;
 if p_operation_id is null or p_expected_version is null or p_quantity is null or p_quantity<=0
 or p_from_state is null or p_from_state not in ('stored','unknown','lent')
 or p_to_state is null or p_to_state not in ('stored','unknown','lent') then raise exception 'Invalid movement input' using errcode='22023'; end if;
 if (p_from_state='stored') <> (p_from_node_id is not null) or (p_to_state='stored') <> (p_to_node_id is not null)
 or (p_from_state='lent') <> (nullif(btrim(p_from_lent_to),'') is not null)
 or (p_to_state='lent' and v_target_lent is null) then raise exception 'Invalid movement state' using errcode='22023'; end if;
 v_request := jsonb_build_array(p_space_id,p_belonging_id,p_expected_version,p_from_node_id,p_from_state,nullif(btrim(p_from_lent_to),''),p_to_node_id,p_to_state,v_target_lent,p_quantity,p_note);
 perform pg_advisory_xact_lock(hashtextextended('movement:' || p_operation_id::text,0));
 select * into v_receipt from public.processed_operations where operation_id=p_operation_id;
 if found then
   if v_receipt.space_id<>p_space_id or v_receipt.user_id<>v_user or v_receipt.request_payload is distinct from v_request then raise exception 'Operation identifier mismatch' using errcode='22023'; end if;
   return jsonb_build_object('status','already_processed');
 end if;
 perform pg_advisory_xact_lock(hashtextextended('containment:' || p_space_id::text,0));
 select * into v_item from public.belongings where id=p_belonging_id and space_id=p_space_id and deleted_at is null for update;
 if not found then raise exception 'Belonging not found'; end if;
 if v_item.version<>p_expected_version then return jsonb_build_object('status','conflict'); end if;
 if p_to_node_id is not null and not exists(select 1 from public.containment_nodes where id=p_to_node_id and space_id=p_space_id and deleted_at is null) then raise exception 'Invalid destination'; end if;
 select coalesce(sum(quantity),0) into v_total from public.item_allocations where belonging_id=p_belonging_id and space_id=p_space_id;
 if v_total<>v_item.total_quantity then raise exception 'Allocation total mismatch'; end if;
 select * into v_source from public.item_allocations
  where belonging_id=p_belonging_id and space_id=p_space_id and node_id is not distinct from p_from_node_id
   and state=p_from_state and lent_to is not distinct from nullif(btrim(p_from_lent_to),'') for update;
 if not found or v_source.quantity<p_quantity then raise exception 'Insufficient source allocation'; end if;
 if v_item.is_container then
   if v_item.container_node_id is null or v_item.total_quantity<>1 or p_quantity<>1 then raise exception 'Invalid container allocation'; end if;
   update public.containment_nodes set parent_id=p_to_node_id,version=version+1,updated_at=now()
     where id=v_item.container_node_id and space_id=p_space_id and kind='container' and deleted_at is null;
   if not found then raise exception 'Invalid container'; end if;
 end if;
 if v_source.quantity=p_quantity then delete from public.item_allocations where id=v_source.id;
 else update public.item_allocations set quantity=quantity-p_quantity,updated_at=now() where id=v_source.id; end if;
 insert into public.item_allocations(space_id,belonging_id,node_id,state,lent_to,quantity)
 values(p_space_id,p_belonging_id,p_to_node_id,p_to_state,v_target_lent,p_quantity)
 on conflict on constraint allocations_bucket_key do update set quantity=public.item_allocations.quantity+excluded.quantity,updated_at=now();
 insert into public.movement_history(space_id,belonging_id,node_id,from_node_id,to_node_id,from_state,to_state,lent_to,quantity,moved_by,note,operation_id)
 values(p_space_id,p_belonging_id,v_item.container_node_id,p_from_node_id,p_to_node_id,p_from_state,p_to_state,v_target_lent,p_quantity,v_user,p_note,p_operation_id);
 update public.belongings set version=version+1,updated_at=now() where id=p_belonging_id;
 insert into public.processed_operations(operation_id,space_id,user_id,request_payload) values(p_operation_id,p_space_id,v_user,v_request);
 return jsonb_build_object('status','ok','version',v_item.version+1);
end;
$$;
revoke execute on function public.move_belonging_v2(uuid,uuid,uuid,integer,uuid,text,text,uuid,text,text,integer,text) from public,anon,authenticated,service_role;
revoke execute on function public.move_belonging_atomic(uuid,uuid,uuid,uuid,uuid,text,text,integer,text) from public,anon,authenticated,service_role;
revoke execute on function public.prevent_containment_cycle() from public,anon,authenticated;
