-- Candidate: generated into disposable CI migration; never apply to hosted before rollout review.
create or replace function app_private.validate_spatial_document(p_space_id uuid, d jsonb)
returns void language plpgsql set search_path='' as $$
declare r jsonb; a jsonb; ids text[]; room_ids text[]; furniture_ids text[]; opening_room jsonb; config jsonb; zone_furniture jsonb; slot_number text; slot_prefix text;
begin
 if d is null or octet_length(d::text)>2000000 or
 (app_private.spatial_shape(d,array['schemaVersion','id','spaceId','revision','name','rooms','furniture','zones'],array['nameAr','openings'])
 and app_private.spatial_labels(d) and d->'schemaVersion'='1'::jsonb
 and d->'spaceId'=to_jsonb(p_space_id::text)
 and app_private.spatial_number(d->'revision',1,2147483647)
 and (case when jsonb_typeof(d->'revision')='number' then trunc((d->>'revision')::numeric)=(d->>'revision')::numeric else false end)
 and jsonb_typeof(d->'rooms')='array' and jsonb_typeof(d->'furniture')='array'
 and jsonb_typeof(d->'zones')='array') is not true
 then raise exception 'Invalid spatial document' using errcode='22023'; end if;
 if jsonb_array_length(d->'rooms')>100 or jsonb_array_length(d->'furniture')>2000 or jsonb_array_length(d->'zones')>10000
 then raise exception 'Spatial document exceeds limits' using errcode='22023'; end if;
 for r in select value from jsonb_array_elements(d->'rooms') loop
  if (app_private.spatial_shape(r,array['id','name','origin','dimensions'],array['nameAr','kind'])
   and app_private.spatial_labels(r) and app_private.spatial_point(r->'origin',true)
   and app_private.spatial_dimensions(r->'dimensions')
   and (not r?'kind' or r->>'kind' in ('room','corridor'))) is not true
  then raise exception 'Invalid room' using errcode='22023'; end if;
 end loop;
 select coalesce(array_agg(value->>'id'),'{}') into room_ids from jsonb_array_elements(d->'rooms');
 for r in select value from jsonb_array_elements(d->'furniture') loop
  if (app_private.spatial_shape(r,array['id','name','roomId','templateId','position','dimensions','yawDegrees'],array['nameAr','customization'])
   and app_private.spatial_labels(r) and app_private.spatial_string(r->'roomId',160) and r->>'roomId'=any(room_ids)
   and app_private.spatial_string(r->'templateId',160) and app_private.spatial_point(r->'position',false)
   and app_private.spatial_dimensions(r->'dimensions') and app_private.spatial_number(r->'yawDegrees',-180,180)) is not true
  then raise exception 'Invalid furniture' using errcode='22023'; end if;
  if r?'customization' then
   config:=r->'customization';
   if (app_private.spatial_shape(config,array[]::text[],array['palette','count'])
    and (not config?'palette' or (jsonb_typeof(config->'palette')='string' and config->>'palette' in ('natural','walnut','white','sage','slate')))
    and (not config?'count' or (
     r->>'templateId' in ('nightstand-v1','drawer-unit-v1','wardrobe-v1','shelf-v1','cabinet-v1')
     and app_private.spatial_number(config->'count',1,8)
     and case when jsonb_typeof(config->'count')='number' then trunc((config->>'count')::numeric)=(config->>'count')::numeric else false end
    ))) is not true
   then raise exception 'Invalid furniture customization' using errcode='22023'; end if;
  end if;
 end loop;
 select coalesce(array_agg(value->>'id'),'{}') into furniture_ids from jsonb_array_elements(d->'furniture');
 for r in select value from jsonb_array_elements(d->'zones') loop
  a:=r->'anchor';
  if (app_private.spatial_shape(r,array['id','name','kind','anchor','position','locationId'],array['nameAr','templateSlot'])
   and app_private.spatial_labels(r) and r->>'kind' in ('surface','interior','underneath','ground','hanging','movable')
   and app_private.spatial_point(r->'position',false)
   and (r->'locationId'='null'::jsonb or app_private.spatial_string(r->'locationId',160))
   and ((a->>'kind'='room' and app_private.spatial_shape(a,array['kind','roomId']) and app_private.spatial_string(a->'roomId',160) and a->>'roomId'=any(room_ids))
   or (a->>'kind'='furniture' and app_private.spatial_shape(a,array['kind','furnitureId']) and app_private.spatial_string(a->'furnitureId',160) and a->>'furnitureId'=any(furniture_ids)))
   and (not r?'templateSlot' or (a->>'kind'='furniture' and app_private.spatial_string(r->'templateSlot',160)))) is not true
  then raise exception 'Invalid storage zone' using errcode='22023'; end if;
  if r?'templateSlot' then
   select value into zone_furniture from jsonb_array_elements(d->'furniture') where value->>'id'=a->>'furnitureId';
   if zone_furniture->'customization'?'count' then
    slot_prefix:=case when zone_furniture->>'templateId' in ('nightstand-v1','drawer-unit-v1') then 'drawer' else 'shelf' end;
    slot_number:=substring(r->>'templateSlot' from ('^'||slot_prefix||'-([1-9][0-9]*)
 if d?'openings' then
  if jsonb_typeof(d->'openings') is distinct from 'array' then raise exception 'Invalid openings array' using errcode='22023'; end if;
  if jsonb_array_length(d->'openings')>400 then raise exception 'Too many openings' using errcode='22023'; end if;
  for r in select value from jsonb_array_elements(d->'openings') loop
   if (app_private.spatial_shape(r,array['id','name','roomId','kind','wall','offset','width','height','sill'],array['nameAr'])
    and app_private.spatial_labels(r)
    and app_private.spatial_string(r->'roomId',160) and r->>'roomId'=any(room_ids)
    and r->>'kind' in ('door','window') and r->>'wall' in ('minX','maxX','minZ','maxZ')
    and app_private.spatial_number(r->'offset',0,100) and app_private.spatial_number(r->'width',0.01,100)
    and app_private.spatial_number(r->'height',0.01,100) and app_private.spatial_number(r->'sill',0,100)
    and (r->>'kind'<>'door' or r->'sill'='0'::jsonb)) is not true
   then raise exception 'Invalid wall opening' using errcode='22023'; end if;
   select value into opening_room from jsonb_array_elements(d->'rooms') where value->>'id'=r->>'roomId';
   if (r->>'offset')::numeric+(r->>'width')::numeric>
     (opening_room->'dimensions'->>case when r->>'wall' in ('minX','maxX') then 'depth' else 'width' end)::numeric+0.000000001
    or (r->>'sill')::numeric+(r->>'height')::numeric>(opening_room->'dimensions'->>'height')::numeric+0.000000001
   then raise exception 'Opening exceeds wall bounds' using errcode='22023'; end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(d->'openings') o group by o->>'roomId' having count(*)>16)
   or exists(select 1 from jsonb_array_elements(d->'openings') with ordinality a(o,i)
    join jsonb_array_elements(d->'openings') with ordinality b(o,i) on a.i<b.i and a.o->>'roomId'=b.o->>'roomId' and a.o->>'wall'=b.o->>'wall'
    where (a.o->>'offset')::numeric<(b.o->>'offset')::numeric+(b.o->>'width')::numeric-0.000000001
    and (b.o->>'offset')::numeric<(a.o->>'offset')::numeric+(a.o->>'width')::numeric-0.000000001)
  then raise exception 'Overlapping or excessive room openings' using errcode='22023'; end if;
 end if;
 if exists(select 1 from (select d->>'id' as id union all select unnest(room_ids) union all select unnest(furniture_ids) union all select value->>'id' from jsonb_array_elements(d->'zones') union all select value->>'id' from jsonb_array_elements(coalesce(d->'openings','[]'::jsonb))) as all_ids group by id having count(*)>1)
 or exists(select 1 from jsonb_array_elements(d->'zones') z where z?'templateSlot' group by z->'anchor'->>'furnitureId',z->>'templateSlot' having count(*)>1)
 then raise exception 'Duplicate spatial identifier or slot' using errcode='22023'; end if;
end $$;

create or replace function app_private.save_spatial_document(p_actor_id uuid,p_space_id uuid,p_expected_revision integer,p_document jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare previous jsonb; v_revision integer;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id
 then raise exception 'Editor access required' using errcode='42501'; end if;
 -- Lock membership and active space during the write; serialize with inventory location mutations.
 perform pg_advisory_xact_lock(hashtextextended('containment:'||p_space_id::text,0));
 perform 1 from public.space_memberships m join public.spaces s on s.id=m.space_id
 where m.space_id=p_space_id and m.user_id=auth.uid() and m.role in ('owner','editor') and s.deleted_at is null
 for share of m,s;
 if not found then raise exception 'Editor access required' using errcode='42501'; end if;
 perform app_private.validate_spatial_document(p_space_id,p_document);
 v_revision:=(p_document->>'revision')::integer;
 select document into previous from app_private.spatial_documents where space_id=p_space_id for update;
 -- Lost response: exact same current document is a safe replay; never overwrite a later revision.
 if previous=p_document and ((p_expected_revision is null and v_revision=1) or (v_revision>1 and p_expected_revision=v_revision-1))
 then return previous; end if;
 if previous is null then
  if p_expected_revision is not null or v_revision<>1 then raise exception 'Spatial revision conflict' using errcode='40001'; end if;
 else
  if p_expected_revision is distinct from (previous->>'revision')::integer or v_revision::bigint<>(previous->>'revision')::bigint+1 or previous->>'id'<>p_document->>'id'
  then raise exception 'Spatial revision conflict' using errcode='40001'; end if;
  -- Old clients must not erase authored openings by omitting the new field.
  if previous?'openings' and not p_document?'openings' then raise exception 'Opening-aware client required' using errcode='22023'; end if;
  if exists(select 1 from jsonb_array_elements(previous->'furniture') old
    join jsonb_array_elements(p_document->'furniture') new on old->>'id'=new->>'id'
    where old?'customization' and not new?'customization')
  then raise exception 'Customization-aware client required' using errcode='22023'; end if;
  if exists(select 1 from jsonb_array_elements(previous->'zones') old
    join jsonb_array_elements(p_document->'zones') new on old->>'id'=new->>'id'
    where old?'templateSlot' and old->'locationId'<>'null'::jsonb
    and (old->'anchor' is distinct from new->'anchor' or old->'templateSlot' is distinct from new->'templateSlot'))
  then raise exception 'Bound generated slot identity cannot change' using errcode='22023'; end if;
  if exists(select 1 from jsonb_array_elements(previous->'zones') old where old->'locationId'<>'null'::jsonb and not exists(select 1 from jsonb_array_elements(p_document->'zones') z where z->>'id'=old->>'id'))
  then raise exception 'Bound zone removal requires explicit unbinding' using errcode='22023'; end if;
 end if;
 if exists(select 1 from jsonb_array_elements(p_document->'zones') z where z->'locationId'<>'null'::jsonb
  and not exists(select 1 from jsonb_array_elements(coalesce(previous->'zones','[]'::jsonb)) old where old->>'id'=z->>'id' and old->>'locationId'=z->>'locationId')
  and not exists(select 1 from public.containment_nodes n where n.id::text=z->>'locationId' and n.space_id=p_space_id and n.deleted_at is null))
 then raise exception 'Invalid storage binding' using errcode='22023'; end if;
 insert into app_private.spatial_documents(space_id,document,updated_by) values(p_space_id,p_document,auth.uid())
 on conflict(space_id) do update set document=excluded.document,updated_by=excluded.updated_by,updated_at=now();
 return p_document;
end $$;


revoke all on function app_private.validate_spatial_document(uuid,jsonb) from public,anon,authenticated;
revoke all on function app_private.save_spatial_document(uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function app_private.save_spatial_document(uuid,uuid,integer,jsonb) to authenticated;
));
    if slot_number is not null and slot_number::numeric>(zone_furniture->'customization'->>'count')::numeric
    then raise exception 'Subdivision slot exceeds configured count' using errcode='22023'; end if;
   end if;
  end if;
 end loop;
 if d?'openings' then
  if jsonb_typeof(d->'openings') is distinct from 'array' then raise exception 'Invalid openings array' using errcode='22023'; end if;
  if jsonb_array_length(d->'openings')>400 then raise exception 'Too many openings' using errcode='22023'; end if;
  for r in select value from jsonb_array_elements(d->'openings') loop
   if (app_private.spatial_shape(r,array['id','name','roomId','kind','wall','offset','width','height','sill'],array['nameAr'])
    and app_private.spatial_labels(r)
    and app_private.spatial_string(r->'roomId',160) and r->>'roomId'=any(room_ids)
    and r->>'kind' in ('door','window') and r->>'wall' in ('minX','maxX','minZ','maxZ')
    and app_private.spatial_number(r->'offset',0,100) and app_private.spatial_number(r->'width',0.01,100)
    and app_private.spatial_number(r->'height',0.01,100) and app_private.spatial_number(r->'sill',0,100)
    and (r->>'kind'<>'door' or r->'sill'='0'::jsonb)) is not true
   then raise exception 'Invalid wall opening' using errcode='22023'; end if;
   select value into opening_room from jsonb_array_elements(d->'rooms') where value->>'id'=r->>'roomId';
   if (r->>'offset')::numeric+(r->>'width')::numeric>
     (opening_room->'dimensions'->>case when r->>'wall' in ('minX','maxX') then 'depth' else 'width' end)::numeric+0.000000001
    or (r->>'sill')::numeric+(r->>'height')::numeric>(opening_room->'dimensions'->>'height')::numeric+0.000000001
   then raise exception 'Opening exceeds wall bounds' using errcode='22023'; end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(d->'openings') o group by o->>'roomId' having count(*)>16)
   or exists(select 1 from jsonb_array_elements(d->'openings') with ordinality a(o,i)
    join jsonb_array_elements(d->'openings') with ordinality b(o,i) on a.i<b.i and a.o->>'roomId'=b.o->>'roomId' and a.o->>'wall'=b.o->>'wall'
    where (a.o->>'offset')::numeric<(b.o->>'offset')::numeric+(b.o->>'width')::numeric-0.000000001
    and (b.o->>'offset')::numeric<(a.o->>'offset')::numeric+(a.o->>'width')::numeric-0.000000001)
  then raise exception 'Overlapping or excessive room openings' using errcode='22023'; end if;
 end if;
 if exists(select 1 from (select d->>'id' as id union all select unnest(room_ids) union all select unnest(furniture_ids) union all select value->>'id' from jsonb_array_elements(d->'zones') union all select value->>'id' from jsonb_array_elements(coalesce(d->'openings','[]'::jsonb))) as all_ids group by id having count(*)>1)
 or exists(select 1 from jsonb_array_elements(d->'zones') z where z?'templateSlot' group by z->'anchor'->>'furnitureId',z->>'templateSlot' having count(*)>1)
 then raise exception 'Duplicate spatial identifier or slot' using errcode='22023'; end if;
end $$;

create or replace function app_private.save_spatial_document(p_actor_id uuid,p_space_id uuid,p_expected_revision integer,p_document jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare previous jsonb; v_revision integer;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id
 then raise exception 'Editor access required' using errcode='42501'; end if;
 -- Lock membership and active space during the write; serialize with inventory location mutations.
 perform pg_advisory_xact_lock(hashtextextended('containment:'||p_space_id::text,0));
 perform 1 from public.space_memberships m join public.spaces s on s.id=m.space_id
 where m.space_id=p_space_id and m.user_id=auth.uid() and m.role in ('owner','editor') and s.deleted_at is null
 for share of m,s;
 if not found then raise exception 'Editor access required' using errcode='42501'; end if;
 perform app_private.validate_spatial_document(p_space_id,p_document);
 v_revision:=(p_document->>'revision')::integer;
 select document into previous from app_private.spatial_documents where space_id=p_space_id for update;
 -- Lost response: exact same current document is a safe replay; never overwrite a later revision.
 if previous=p_document and ((p_expected_revision is null and v_revision=1) or (v_revision>1 and p_expected_revision=v_revision-1))
 then return previous; end if;
 if previous is null then
  if p_expected_revision is not null or v_revision<>1 then raise exception 'Spatial revision conflict' using errcode='40001'; end if;
 else
  if p_expected_revision is distinct from (previous->>'revision')::integer or v_revision::bigint<>(previous->>'revision')::bigint+1 or previous->>'id'<>p_document->>'id'
  then raise exception 'Spatial revision conflict' using errcode='40001'; end if;
  -- Old clients must not erase authored openings by omitting the new field.
  if previous?'openings' and not p_document?'openings' then raise exception 'Opening-aware client required' using errcode='22023'; end if;
  if exists(select 1 from jsonb_array_elements(previous->'zones') old where old->'locationId'<>'null'::jsonb and not exists(select 1 from jsonb_array_elements(p_document->'zones') z where z->>'id'=old->>'id'))
  then raise exception 'Bound zone removal requires explicit unbinding' using errcode='22023'; end if;
 end if;
 if exists(select 1 from jsonb_array_elements(p_document->'zones') z where z->'locationId'<>'null'::jsonb
  and not exists(select 1 from jsonb_array_elements(coalesce(previous->'zones','[]'::jsonb)) old where old->>'id'=z->>'id' and old->>'locationId'=z->>'locationId')
  and not exists(select 1 from public.containment_nodes n where n.id::text=z->>'locationId' and n.space_id=p_space_id and n.deleted_at is null))
 then raise exception 'Invalid storage binding' using errcode='22023'; end if;
 insert into app_private.spatial_documents(space_id,document,updated_by) values(p_space_id,p_document,auth.uid())
 on conflict(space_id) do update set document=excluded.document,updated_by=excluded.updated_by,updated_at=now();
 return p_document;
end $$;


revoke all on function app_private.validate_spatial_document(uuid,jsonb) from public,anon,authenticated;
revoke all on function app_private.save_spatial_document(uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function app_private.save_spatial_document(uuid,uuid,integer,jsonb) to authenticated;
