-- Trip commands share the inventory operation receipt log.
create unique index trip_bags_dedicated_node on public.trip_bags(container_node_id);
create function app_private.travel_snapshot(p_actor_id uuid,p_space_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id or not exists(select 1 from public.space_memberships m join public.spaces s on s.id=m.space_id where m.user_id=auth.uid() and m.space_id=p_space_id and s.deleted_at is null) then raise exception 'Space access required' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'destination',t.destination,'departureDate',t.departure_date,'returnDate',t.return_date,
 'bags',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'nodeId',b.container_node_id,'label',b.label) order by b.id),'[]'::jsonb) from public.trip_bags b where b.trip_id=t.id),
 'entries',(select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'itemId',e.belonging_id,'customName',e.custom_name,'quantity',e.quantity,'state',e.state,'bagId',e.trip_bag_id,'previousNodeId',e.previous_node_id,'version',e.version) order by e.id),'[]'::jsonb) from public.packing_entries e where e.trip_id=t.id)
 ) order by t.departure_date,t.id),'[]'::jsonb) from public.trips t where t.space_id=p_space_id and t.deleted_at is null);
end $$;
create function app_private.travel_command(p_actor_id uuid,p_space_id uuid,p_operation_id uuid,p_command jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); req jsonb; receipt public.processed_operations%rowtype; k text:=p_command->>'kind'; tid uuid:=(p_command->>'tripId')::uuid; eid uuid:=(p_command->>'entryId')::uuid; bid uuid:=(p_command->>'bagId')::uuid; nid uuid:=(p_command->>'nodeId')::uuid; iid uuid:=(p_command->>'itemId')::uuid; q integer:=(p_command->>'quantity')::integer; nm text:=btrim(p_command->>'name'); dest text:=btrim(p_command->>'destination'); depart date:=(p_command->>'departureDate')::date; ret date:=(p_command->>'returnDate')::date; e public.packing_entries%rowtype; b public.trip_bags%rowtype; item public.belongings%rowtype; source uuid; target uuid; result jsonb;
begin
 if u is null or u is distinct from p_actor_id or not exists(select 1 from public.space_memberships m join public.spaces s on s.id=m.space_id where m.user_id=u and m.space_id=p_space_id and m.role in ('owner','editor') and s.deleted_at is null) then raise exception 'Editor access required' using errcode='42501'; end if;
 if p_operation_id is null or tid is null or k is null or k not in ('trip','bag','plan','pack','unpack','skip') or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>4096 then raise exception 'Invalid trip command' using errcode='22023'; end if;
 req:=jsonb_build_array('travel',p_space_id,p_command);
 perform pg_advisory_xact_lock(hashtextextended('movement:'||p_operation_id::text,0));
 select * into receipt from public.processed_operations where operation_id=p_operation_id;
 if found then
  if receipt.space_id<>p_space_id or receipt.user_id<>u or receipt.request_payload is distinct from req then raise exception 'Operation identifier mismatch' using errcode='22023'; end if;
  return jsonb_build_object('status','already_processed');
 end if;
 perform pg_advisory_xact_lock(hashtextextended('containment:'||p_space_id::text,0));
 if k='trip' then
  if nm is null or length(nm) not between 1 and 120 or dest is null or length(dest)>120 or depart is null or (ret is not null and ret<depart) then raise exception 'Invalid trip' using errcode='22023'; end if;
  insert into public.trips(id,space_id,name,destination,departure_date,return_date,created_by) values(tid,p_space_id,nm,dest,depart,ret,u);
 else
  if not exists(select 1 from public.trips where id=tid and space_id=p_space_id and deleted_at is null and status<>'returned') then raise exception 'Trip unavailable' using errcode='22023'; end if;
  if k='bag' then
   if bid is null or nid is null or nm is null or length(nm) not between 1 and 120 then raise exception 'Invalid bag' using errcode='22023'; end if;
   insert into public.containment_nodes(id,space_id,kind,location_type,name,created_by) values(nid,p_space_id,'container','bag',nm,u);
   insert into public.trip_bags(id,space_id,trip_id,container_node_id,label) values(bid,p_space_id,tid,nid,nm);
  elsif k='plan' then
   if eid is null or q is null or q not between 1 and 1000000 then raise exception 'Invalid entry' using errcode='22023'; end if;
   if iid is null then
    if nm is null or length(nm) not between 1 and 120 then raise exception 'Invalid checklist name' using errcode='22023'; end if;
   else
    if not exists(select 1 from public.belongings where id=iid and space_id=p_space_id and deleted_at is null and not is_container and total_quantity>=q) then raise exception 'Invalid belonging' using errcode='22023'; end if;
   end if;
   insert into public.packing_entries(id,space_id,trip_id,belonging_id,custom_name,quantity) values(eid,p_space_id,tid,iid,case when iid is null then nm else null end,q);
  else
   select * into e from public.packing_entries where id=eid and space_id=p_space_id and trip_id=tid for update;
   if not found then raise exception 'Entry unavailable' using errcode='22023'; end if;
   if e.version is distinct from (p_command->>'entryVersion')::integer then return jsonb_build_object('status','conflict'); end if;
   if k='skip' then
    if e.state<>'planned' then return jsonb_build_object('status','conflict'); end if;
    update public.packing_entries set state='skipped',version=version+1,updated_at=now() where id=eid;
   else
    if k='pack' and e.state<>'planned' or k='unpack' and e.state<>'packed' then return jsonb_build_object('status','conflict'); end if;
    select * into b from public.trip_bags where id=case when k='pack' then bid else e.trip_bag_id end and trip_id=tid and space_id=p_space_id;
    if not found then raise exception 'Invalid bag' using errcode='22023'; end if;
    if k='pack' then source:=nid;target:=b.container_node_id; else source:=b.container_node_id;target:=nid; end if;
    if e.belonging_id is not null then
     select * into item from public.belongings where id=e.belonging_id and space_id=p_space_id and deleted_at is null and not is_container for update;
     if not found or item.version is distinct from (p_command->>'itemVersion')::integer then return jsonb_build_object('status','conflict'); end if;
     if exists(select 1 from public.trip_bags where container_node_id=nid) then raise exception 'Use a non-trip source or destination' using errcode='22023'; end if;
     if not exists(select 1 from public.item_allocations where belonging_id=item.id and space_id=p_space_id and node_id is not distinct from source and state=case when source is null then 'unknown' else 'stored' end and quantity>=e.quantity) then return jsonb_build_object('status','conflict'); end if;
     result:=public.move_belonging_v2(p_operation_id,p_space_id,item.id,item.version,source,case when source is null then 'unknown' else 'stored' end,null,target,case when target is null then 'unknown' else 'stored' end,null,e.quantity,'Trip '||k);
     if result->>'status'<>'ok' then return result; end if;
     -- The movement and packing change share one transaction and one receipt.
     update public.processed_operations set request_payload=req where operation_id=p_operation_id;
    end if;
    update public.packing_entries set state=case when k='pack' then 'packed' else 'unpacked' end,trip_bag_id=b.id,previous_node_id=case when k='pack' then source else e.previous_node_id end,version=version+1,updated_at=now() where id=eid;
   end if;
  end if;
  update public.trips set version=version+1,updated_at=now() where id=tid;
 end if;
 insert into public.processed_operations(operation_id,space_id,user_id,request_payload) values(p_operation_id,p_space_id,u,req) on conflict(operation_id) do nothing;
 return jsonb_build_object('status','ok');
end $$;
-- Normal inventory moves cannot invalidate a confirmed packing entry.
create or replace function app_private.inventory_move(p_actor_id uuid,p_operation_id uuid,p_space_id uuid,p_belonging_id uuid,p_expected_version integer,p_from_node_id uuid,p_from_state text,p_from_lent_to text,p_to_node_id uuid,p_to_state text,p_lent_to text,p_quantity integer,p_note text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id or not exists(select 1 from public.space_memberships m join public.spaces s on s.id=m.space_id where m.user_id=auth.uid() and m.space_id=p_space_id and m.role in ('owner','editor') and s.deleted_at is null) then raise exception 'Editor access required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('movement:'||p_operation_id::text,0));
 perform pg_advisory_xact_lock(hashtextextended('containment:'||p_space_id::text,0));
 if not exists(select 1 from public.processed_operations where operation_id=p_operation_id) and (
 exists(select 1 from public.packing_entries where space_id=p_space_id and belonging_id=p_belonging_id and state='packed')
 or exists(select 1 from public.trip_bags where space_id=p_space_id and container_node_id in (p_from_node_id,p_to_node_id))) then return jsonb_build_object('status','conflict'); end if;
 return public.move_belonging_v2(p_operation_id,p_space_id,p_belonging_id,p_expected_version,p_from_node_id,p_from_state,p_from_lent_to,p_to_node_id,p_to_state,p_lent_to,p_quantity,p_note);
end $$;
create function public.travel_command(p_actor_id uuid,p_space_id uuid,p_operation_id uuid,p_command jsonb) returns jsonb language sql security invoker set search_path='' as $$ select app_private.travel_command(p_actor_id,p_space_id,p_operation_id,p_command) $$;
create function public.workspace_snapshot(p_actor_id uuid,p_space_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$ select app_private.inventory_snapshot(p_actor_id,p_space_id)||jsonb_build_object('trips',app_private.travel_snapshot(p_actor_id,p_space_id)) $$;
revoke execute on function app_private.travel_snapshot(uuid,uuid),app_private.travel_command(uuid,uuid,uuid,jsonb),public.travel_command(uuid,uuid,uuid,jsonb),public.workspace_snapshot(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function app_private.travel_snapshot(uuid,uuid),app_private.travel_command(uuid,uuid,uuid,jsonb),public.travel_command(uuid,uuid,uuid,jsonb),public.workspace_snapshot(uuid,uuid) to authenticated;
