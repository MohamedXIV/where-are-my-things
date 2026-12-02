-- Preserve original inventory_create RPC and legacy receipts.
create function app_private.capture_item(p_actor_id uuid,p_space_id uuid,p_operation_id uuid,p_entity_id uuid,p_name text,p_node_id uuid,p_quantity integer,p_metadata jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); receipt public.processed_operations%rowtype; req jsonb; result jsonb; field_name text; field_value jsonb; tag jsonb; clean_tags text[]; mode text;
begin
 if u is null or u is distinct from p_actor_id or not exists(select 1 from public.space_memberships m join public.spaces s on s.id=m.space_id where m.user_id=u and m.space_id=p_space_id and m.role in ('owner','editor') and s.deleted_at is null) then raise exception 'Editor access required' using errcode='42501'; end if;
 if p_operation_id is null or p_entity_id is null or p_metadata is null or jsonb_typeof(p_metadata)<>'object' or octet_length(p_metadata::text)>24000 then raise exception 'Invalid metadata' using errcode='22023'; end if;
 for field_name,field_value in select * from jsonb_each(p_metadata) loop
  if field_name not in ('nameAr','description','category','tags','color','trackingMode','unit','ownerLabel','notes') then raise exception 'Unknown metadata field' using errcode='22023'; end if;
  if field_name='tags' then
   if jsonb_typeof(field_value)<>'array' then raise exception 'Invalid tags' using errcode='22023'; end if;
   if jsonb_array_length(field_value)>40 then raise exception 'Invalid tags' using errcode='22023'; end if;
   for tag in select * from jsonb_array_elements(field_value) loop
    if jsonb_typeof(tag)<>'string' or length(btrim(tag#>>'{}')) not between 1 and 60 then raise exception 'Invalid tag' using errcode='22023'; end if;
   end loop;
  elsif jsonb_typeof(field_value) not in ('string','null') or length(field_value#>>'{}')>(case when field_name in ('description','notes') then 2000 else 120 end) then raise exception 'Invalid metadata field' using errcode='22023'; end if;
 end loop;
 if coalesce(p_metadata->>'category','other') not in ('keys','electronics','documents','clothes','travel','tools','kitchen','health','books','other') then raise exception 'Invalid category' using errcode='22023'; end if;
 mode:=coalesce(p_metadata->>'trackingMode',case when p_quantity=1 then 'individual' else 'quantity' end);
 if mode not in ('individual','quantity') or (mode='individual' and p_quantity<>1) then raise exception 'Invalid tracking mode' using errcode='22023'; end if;
 select coalesce(array_agg(distinct btrim(x) order by btrim(x)),'{}'::text[]) into clean_tags from jsonb_array_elements_text(coalesce(p_metadata->'tags','[]'::jsonb)) x;
 req:=jsonb_build_array('capture_item',p_space_id,p_entity_id,btrim(p_name),p_node_id,p_quantity,p_metadata);
 perform pg_advisory_xact_lock(hashtextextended('movement:'||p_operation_id::text,0));
 select * into receipt from public.processed_operations where operation_id=p_operation_id;
 if found then
  if receipt.space_id<>p_space_id or receipt.user_id<>u or receipt.request_payload is distinct from req then raise exception 'Operation identifier mismatch' using errcode='22023'; end if;
  return jsonb_build_object('status','already_processed');
 end if;
 result:=app_private.inventory_create(p_actor_id,p_space_id,p_operation_id,p_entity_id,'item',p_name,p_node_id,p_quantity);
 if result->>'status'<>'ok' then return result; end if;
 update public.belongings set name_ar=nullif(btrim(p_metadata->>'nameAr'),''),description=nullif(btrim(p_metadata->>'description'),''),category=coalesce(p_metadata->>'category','other'),tags=clean_tags,color=nullif(btrim(p_metadata->>'color'),''),tracking_mode=mode,unit=case when mode='quantity' then nullif(btrim(p_metadata->>'unit'),'') else null end,owner_label=nullif(btrim(p_metadata->>'ownerLabel'),''),notes=nullif(btrim(p_metadata->>'notes'),'') where id=p_entity_id and space_id=p_space_id;
 update public.processed_operations set request_payload=req where operation_id=p_operation_id;
 return result;
end $$;
create function public.capture_item(p_actor_id uuid,p_space_id uuid,p_operation_id uuid,p_entity_id uuid,p_name text,p_node_id uuid,p_quantity integer,p_metadata jsonb) returns jsonb language sql security invoker set search_path='' as $$ select app_private.capture_item(p_actor_id,p_space_id,p_operation_id,p_entity_id,p_name,p_node_id,p_quantity,p_metadata) $$;
revoke execute on function app_private.capture_item(uuid,uuid,uuid,uuid,text,uuid,integer,jsonb),public.capture_item(uuid,uuid,uuid,uuid,text,uuid,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function app_private.capture_item(uuid,uuid,uuid,uuid,text,uuid,integer,jsonb),public.capture_item(uuid,uuid,uuid,uuid,text,uuid,integer,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION app_private.inventory_snapshot(p_actor_id uuid, p_space_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid();
begin
 if u is null or u is distinct from p_actor_id or not exists(
  select 1 from public.space_memberships m join public.spaces s on s.id=m.space_id
  where m.user_id=u and m.space_id=p_space_id and s.deleted_at is null
 ) then raise exception 'Space access required' using errcode='42501'; end if;
 return jsonb_build_object(
 'nodes',(select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'name',n.name,'parentId',n.parent_id,'kind',n.kind,'version',n.version) order by n.created_at,n.id),'[]'::jsonb) from public.containment_nodes n where n.space_id=p_space_id and n.deleted_at is null),
 'items',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'version',b.version,'quantity',b.total_quantity,'isContainer',b.is_container,'nameAr',b.name_ar,'description',b.description,'category',b.category,'tags',b.tags,'color',b.color,'trackingMode',b.tracking_mode,'unit',b.unit,'ownerLabel',b.owner_label,'notes',b.notes,'allocations',(
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'nodeId',a.node_id,'state',a.state,'lentTo',a.lent_to,'quantity',a.quantity) order by a.id),'[]'::jsonb) from public.item_allocations a where a.space_id=p_space_id and a.belonging_id=b.id
 )) order by b.created_at,b.id),'[]'::jsonb) from public.belongings b where b.space_id=p_space_id and b.deleted_at is null)
 );
end $function$;
