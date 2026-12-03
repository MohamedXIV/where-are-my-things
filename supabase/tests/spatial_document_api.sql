begin;
do $test$
declare
 owner_id uuid:=gen_random_uuid(); editor_id uuid:=gen_random_uuid(); viewer_id uuid:=gen_random_uuid(); outsider_id uuid:=gen_random_uuid();
 space uuid:=gen_random_uuid(); other_space uuid:=gen_random_uuid(); node uuid:=gen_random_uuid(); foreign_node uuid:=gen_random_uuid();
 d jsonb; next_doc jsonb; bad jsonb; count_pass int:=0;
begin
 insert into auth.users(id,email) values(owner_id,owner_id||'@example.invalid'),(editor_id,editor_id||'@example.invalid'),(viewer_id,viewer_id||'@example.invalid'),(outsider_id,outsider_id||'@example.invalid');
 insert into public.spaces(id,name,created_by) values(space,'Spatial test',owner_id),(other_space,'Foreign spatial test',outsider_id);
 insert into public.space_memberships(space_id,user_id,role) values(space,owner_id,'owner'),(space,editor_id,'editor'),(space,viewer_id,'viewer'),(other_space,outsider_id,'owner') on conflict do nothing;
 insert into public.containment_nodes(id,space_id,name,created_by) values(node,space,'Test drawer',owner_id),(foreign_node,other_space,'Foreign drawer',outsider_id);
 d:=jsonb_build_object('schemaVersion',1,'id','layout','spaceId',space::text,'revision',1,'name','Test layout',
 'rooms',jsonb_build_array(jsonb_build_object('id','room','name','Bedroom','origin','{"x":0,"z":0}'::jsonb,'dimensions','{"width":4,"depth":3,"height":2.7}'::jsonb)),
 'furniture',jsonb_build_array(jsonb_build_object('id','desk','name','Desk','roomId','room','templateId','desk-v1','position','{"x":2,"y":0,"z":1}'::jsonb,'dimensions','{"width":1,"depth":0.5,"height":0.8}'::jsonb,'yawDegrees',0)),
 'zones',jsonb_build_array(jsonb_build_object('id','zone','name','Drawer','kind','interior','anchor','{"kind":"furniture","furnitureId":"desk"}'::jsonb,'position','{"x":0,"y":0.4,"z":0}'::jsonb,'locationId',node::text)));
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 if public.read_spatial_document(owner_id,space) is not null then raise exception 'Expected empty document'; end if;count_pass:=count_pass+1;
 if public.save_spatial_document(owner_id,space,null,d) is distinct from d then raise exception 'Initial save mismatch'; end if;count_pass:=count_pass+1;
 if public.save_spatial_document(owner_id,space,null,d) is distinct from d then raise exception 'Retry mismatch'; end if;count_pass:=count_pass+1;
 begin perform public.save_spatial_document(owner_id,space,0,d);raise exception 'Invalid initial retry accepted';exception when serialization_failure then count_pass:=count_pass+1;end;
 begin perform public.read_spatial_document(editor_id,space);raise exception 'Spoof accepted';exception when insufficient_privilege then count_pass:=count_pass+1;end;
 begin perform public.read_spatial_document(owner_id,other_space);raise exception 'Foreign workspace read';exception when insufficient_privilege then count_pass:=count_pass+1;end;
 begin perform public.save_spatial_document(owner_id,other_space,null,d);raise exception 'Foreign workspace write';exception when insufficient_privilege then count_pass:=count_pass+1;end;
 begin perform document from app_private.spatial_documents;raise exception 'Direct table read accepted';exception when insufficient_privilege then count_pass:=count_pass+1;end;
 next_doc:=jsonb_set(d,'{revision}','2');
 perform set_config('request.jwt.claim.sub',viewer_id::text,true);
 if public.read_spatial_document(viewer_id,space) is distinct from d then raise exception 'Viewer read mismatch';end if;count_pass:=count_pass+1;
 begin perform public.save_spatial_document(viewer_id,space,1,next_doc);raise exception 'Viewer write accepted';exception when insufficient_privilege then count_pass:=count_pass+1;end;
 perform set_config('request.jwt.claim.sub',editor_id::text,true);
 if public.save_spatial_document(editor_id,space,1,next_doc) is distinct from next_doc then raise exception 'Editor save mismatch';end if;count_pass:=count_pass+1;
 begin perform public.save_spatial_document(editor_id,space,1,jsonb_set(next_doc,'{name}','"Conflicting edit"'));raise exception 'Stale write accepted';exception when serialization_failure then count_pass:=count_pass+1;end;
 d:=jsonb_set(next_doc,'{revision}','3');
 bad:=jsonb_set(d,'{zones,0,locationId}',to_jsonb(foreign_node::text));
 begin perform public.save_spatial_document(editor_id,space,2,bad);raise exception 'Foreign binding accepted';exception when invalid_parameter_value then count_pass:=count_pass+1;end;
 bad:=jsonb_set(d,'{zones}','[]');
 begin perform public.save_spatial_document(editor_id,space,2,bad);raise exception 'Bound zone removed';exception when invalid_parameter_value then count_pass:=count_pass+1;end;
 bad:=jsonb_set(d,'{zones,0,anchor,furnitureId}','"missing"');
 begin perform public.save_spatial_document(editor_id,space,2,bad);raise exception 'Missing anchor accepted';exception when invalid_parameter_value then count_pass:=count_pass+1;end;
 bad:=jsonb_set(d,'{furniture,0,id}','"room"');
 begin perform public.save_spatial_document(editor_id,space,2,bad);raise exception 'Duplicate ID accepted';exception when invalid_parameter_value then count_pass:=count_pass+1;end;
 bad:=jsonb_set(d,'{rooms,0,dimensions,width}','-1');
 begin perform public.save_spatial_document(editor_id,space,2,bad);raise exception 'Invalid dimension accepted';exception when invalid_parameter_value then count_pass:=count_pass+1;end;
 bad:=jsonb_set(d,'{revision}','"invalid"');
 begin perform public.save_spatial_document(editor_id,space,2,bad);raise exception 'Invalid revision accepted';exception when invalid_parameter_value then count_pass:=count_pass+1;end;
 bad:=d||'{"unexpected":true}'::jsonb;
 begin perform public.save_spatial_document(editor_id,space,2,bad);raise exception 'Unknown field accepted';exception when invalid_parameter_value then count_pass:=count_pass+1;end;
 if public.read_spatial_document(editor_id,space) is distinct from next_doc then raise exception 'Failed writes changed data';end if;count_pass:=count_pass+1;
 execute 'reset role';
 update public.containment_nodes set deleted_at=now() where id=node;
 execute 'set local role authenticated';
 if public.save_spatial_document(editor_id,space,2,d) is distinct from d then raise exception 'Unchanged stale binding lost';end if;count_pass:=count_pass+1;
 next_doc:=jsonb_set(jsonb_set(d,'{revision}','4'),'{zones,0,locationId}','null');
 if public.save_spatial_document(editor_id,space,3,next_doc) is distinct from next_doc then raise exception 'Explicit unbind rejected';end if;count_pass:=count_pass+1;
 execute 'reset role';
 delete from public.space_memberships where space_id=space and user_id=editor_id;
 execute 'set local role authenticated';
 begin perform public.read_spatial_document(editor_id,space);raise exception 'Revoked read accepted';exception when insufficient_privilege then count_pass:=count_pass+1;end;
 begin perform public.save_spatial_document(editor_id,space,4,jsonb_set(next_doc,'{revision}','5'));raise exception 'Revoked write accepted';exception when insufficient_privilege then count_pass:=count_pass+1;end;
 execute 'reset role';
 if count_pass<>24 then raise exception 'Unexpected test count %',count_pass;end if;
 perform set_config('app.spatial_test_passes',count_pass::text,true);
end $test$;
select current_setting('app.spatial_test_passes')::int as passed;
rollback;
