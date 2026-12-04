CREATE OR REPLACE FUNCTION app_private.photo_list(p_actor_id uuid, p_space_id uuid, p_item_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor_id or not exists(
 select 1 from public.spaces s join public.space_memberships m on m.space_id=s.id join public.belongings b on b.space_id=s.id
 where s.id=p_space_id and s.deleted_at is null and m.user_id=auth.uid() and b.id=p_item_id and b.deleted_at is null
 ) then raise exception 'Space access required' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'path',p.storage_path,'byteSize',p.byte_size,'thumbPath',p.thumb_path,'thumbByteSize',p.thumb_byte_size,'canRevoke',exists(select 1 from public.space_memberships m where m.space_id=p.space_id and m.user_id=auth.uid() and (m.role='owner' or (m.role='editor' and p.created_by=auth.uid())))) order by p.created_at,p.id),'[]'::jsonb)
 from public.photos p where p.space_id=p_space_id and p.belonging_id=p_item_id and p.revoked_at is null and p.ready_at is not null);
end $function$;
