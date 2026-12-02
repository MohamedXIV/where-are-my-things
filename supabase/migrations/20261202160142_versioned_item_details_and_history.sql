-- Metadata-only edits share the inventory version and operation receipt.
create function app_private.edit_item_details(p_actor_id uuid,p_space_id uuid,p_operation_id uuid,p_item_id uuid,p_version integer,p_details jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); receipt public.processed_operations%rowtype; req jsonb; item public.belongings%rowtype; k text; v jsonb; tag jsonb; clean_tags text[];
begin
 if u is null or u is distinct from p_actor_id or not exists(select 1 from public.space_memberships m join public.spaces s on s.id=m.space_id where m.user_id=u and m.space_id=p_space_id and m.role in ('owner','editor') and s.deleted_at is null) then raise exception 'Editor access required' using errcode='42501'; end if;
 if p_operation_id is null or p_item_id is null or p_version is null or p_version<1 or p_details is null or jsonb_typeof(p_details)<>'object' or octet_length(p_details::text)>24000 then raise exception 'Invalid details' using errcode='22023'; end if;
 for k,v in select * from jsonb_each(p_details) loop
  if k not in ('name','nameAr','description','category','tags','color','unit','ownerLabel','notes') then raise exception 'Unknown detail' using errcode='22023'; end if;
  if k='tags' then
   if jsonb_typeof(v)<>'array' then raise exception 'Invalid tags' using errcode='22023'; end if;
   if jsonb_array_length(v)>40 then raise exception 'Too many tags' using errcode='22023'; end if;
   for tag in select * from jsonb_array_elements(v) loop
    if jsonb_typeof(tag)<>'string' or length(btrim(tag#>>'{}')) not between 1 and 60 then raise exception 'Invalid tag' using errcode='22023'; end if;
   end loop;
  elsif jsonb_typeof(v) not in ('string','null') or length(v#>>'{}')>(case when k in ('description','notes') then 2000 else 120 end) then raise exception 'Invalid detail' using errcode='22023'; end if;
 end loop;
 if not (p_details ?& array['name','nameAr','description','category','tags','color','unit','ownerLabel','notes']) or coalesce(length(btrim(p_details->>'name')),0) not between 1 and 120 or coalesce(p_details->>'category','') not in ('keys','electronics','documents','clothes','travel','tools','kitchen','health','books','other') then raise exception 'Invalid required details' using errcode='22023'; end if;
 select coalesce(array_agg(distinct btrim(x) order by btrim(x)),'{}'::text[]) into clean_tags from jsonb_array_elements_text(p_details->'tags') x;
 req:=jsonb_build_array('edit_item_details',p_space_id,p_item_id,p_version,p_details);
 perform pg_advisory_xact_lock(hashtextextended('movement:'||p_operation_id::text,0));
 select * into receipt from public.processed_operations where operation_id=p_operation_id;
 if found then
  if receipt.space_id<>p_space_id or receipt.user_id<>u or receipt.request_payload is distinct from req then raise exception 'Operation identifier mismatch' using errcode='22023'; end if;
  return jsonb_build_object('status','already_processed');
 end if;
 perform pg_advisory_xact_lock(hashtextextended('containment:'||p_space_id::text,0));
 select * into item from public.belongings where id=p_item_id and space_id=p_space_id and deleted_at is null for update;
 if not found then return jsonb_build_object('status','conflict'); end if;
 if item.version<>p_version or item.is_container then return jsonb_build_object('status','conflict'); end if;
 update public.belongings set name=btrim(p_details->>'name'),name_ar=nullif(btrim(p_details->>'nameAr'),''),description=nullif(btrim(p_details->>'description'),''),category=p_details->>'category',tags=clean_tags,color=nullif(btrim(p_details->>'color'),''),unit=nullif(btrim(p_details->>'unit'),''),owner_label=nullif(btrim(p_details->>'ownerLabel'),''),notes=nullif(btrim(p_details->>'notes'),''),version=version+1,updated_at=now() where id=p_item_id and space_id=p_space_id;
 insert into public.processed_operations(operation_id,space_id,user_id,request_payload) values(p_operation_id,p_space_id,u,req);
 return jsonb_build_object('status','ok');
end $$;
create function app_private.item_movement_history(p_actor_id uuid,p_space_id uuid,p_item_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id or not exists(select 1 from public.space_memberships m join public.spaces s on s.id=m.space_id join public.belongings b on b.space_id=s.id where m.user_id=auth.uid() and s.id=p_space_id and s.deleted_at is null and b.id=p_item_id and b.deleted_at is null) then raise exception 'Item access required' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'fromNodeId',h.from_node_id,'toNodeId',h.to_node_id,'fromState',h.from_state,'toState',h.to_state,'lentTo',h.lent_to,'quantity',h.quantity,'movedByName',coalesce(nullif(h.moved_by_name,''),(select m.display_name from public.space_memberships m where m.space_id=p_space_id and m.user_id=h.moved_by)),'note',h.note,'movedAt',h.moved_at) order by h.moved_at desc,h.id desc),'[]'::jsonb) from (select * from public.movement_history where space_id=p_space_id and belonging_id=p_item_id order by moved_at desc,id desc limit 100) h);
end $$;
create function public.edit_item_details(p_actor_id uuid,p_space_id uuid,p_operation_id uuid,p_item_id uuid,p_version integer,p_details jsonb) returns jsonb language sql security invoker set search_path='' as $$ select app_private.edit_item_details(p_actor_id,p_space_id,p_operation_id,p_item_id,p_version,p_details) $$;
create function public.item_movement_history(p_actor_id uuid,p_space_id uuid,p_item_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$ select app_private.item_movement_history(p_actor_id,p_space_id,p_item_id) $$;
revoke execute on function app_private.edit_item_details(uuid,uuid,uuid,uuid,integer,jsonb),public.edit_item_details(uuid,uuid,uuid,uuid,integer,jsonb),app_private.item_movement_history(uuid,uuid,uuid),public.item_movement_history(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function app_private.edit_item_details(uuid,uuid,uuid,uuid,integer,jsonb),public.edit_item_details(uuid,uuid,uuid,uuid,integer,jsonb),app_private.item_movement_history(uuid,uuid,uuid),public.item_movement_history(uuid,uuid,uuid) to authenticated;
