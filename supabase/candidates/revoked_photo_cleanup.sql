-- Only service-role maintenance may enumerate revoked objects. No general deletion policy.
-- Keep tombstones: an upload admitted before revocation could finish late and must be
-- rediscovered on a later sweep. Do not release quota on the first successful removal.
grant select (id,space_id,belonging_id,storage_path,thumb_path,revoked_at) on public.photos to service_role;
create function public.revoked_photo_cleanup_batch(p_limit integer default 50)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('photoId',p.id,'spaceId',p.space_id,'itemId',p.belonging_id,'paths',p.paths) order by p.revoked_at,p.id),'[]'::jsonb)
 from (
  select p.id,p.space_id,p.belonging_id,p.revoked_at, array_agg(o.name order by o.name) paths
  from public.photos p join storage.objects o on o.bucket_id='space-photos' and (
   (o.name=p.storage_path and p.storage_path=p.space_id::text||'/'||p.belonging_id::text||'/'||p.id::text||'.jpg')
   or (o.name=p.thumb_path and p.thumb_path=p.space_id::text||'/'||p.belonging_id::text||'/'||p.id::text||'.thumb.jpg')
  )
  where current_user='service_role' and p.revoked_at is not null and p.belonging_id is not null
  group by p.id,p.space_id,p.belonging_id,p.revoked_at order by p.revoked_at,p.id
  limit least(100,greatest(1,coalesce(p_limit,50)))
 ) p
$$;
revoke all on function public.revoked_photo_cleanup_batch(integer) from public,anon,authenticated,service_role;
grant execute on function public.revoked_photo_cleanup_batch(integer) to service_role;
