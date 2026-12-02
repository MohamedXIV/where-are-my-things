-- Run as administrator in an isolated development database. Fixtures always roll back.
do $test$
declare
 u uuid := gen_random_uuid(); s uuid := gen_random_uuid(); s2 uuid := gen_random_uuid();
 n1 uuid := gen_random_uuid(); n2 uuid := gen_random_uuid(); other_n uuid := gen_random_uuid();
 item uuid := gen_random_uuid(); op uuid := gen_random_uuid(); result jsonb; rejected boolean;
begin
 begin
  insert into auth.users(id,email,aud,role) values(u,'inventory-test-'||u::text||'@example.invalid','authenticated','authenticated');
  perform set_config('request.jwt.claim.sub',u::text,true);
  insert into public.spaces(id,name,created_by) values(s,'Test A',u),(s2,'Test B',u);
  insert into public.space_memberships(space_id,user_id,role) values(s,u,'owner'),(s2,u,'owner');
  insert into public.containment_nodes(id,space_id,name) values(n1,s,'Drawer'),(n2,s,'Bag'),(other_n,s2,'Other');
  insert into public.belongings(id,space_id,name,total_quantity,tracking_mode) values(item,s,'Batteries',10,'quantity');
  insert into public.item_allocations(space_id,belonging_id,node_id,quantity) values(s,item,n1,10);
  result:=public.move_belonging_v2(op,s,item,1,n1,'stored',null,n2,'stored',null,4,null);
  if result->>'status' is distinct from 'ok' then raise exception 'Split failed'; end if;
  if (select sum(quantity) from public.item_allocations where belonging_id=item)<>10 or (select quantity from public.item_allocations where belonging_id=item and node_id=n2)<>4 then raise exception 'Quantity mismatch'; end if;
  result:=public.move_belonging_v2(op,s,item,1,n1,'stored',null,n2,'stored',null,4,null);
  if result->>'status' is distinct from 'already_processed' then raise exception 'Replay failed'; end if;
  result:=public.move_belonging_v2(gen_random_uuid(),s,item,1,n1,'stored',null,n2,'stored',null,1,null);
  if result->>'status' is distinct from 'conflict' then raise exception 'Stale version accepted'; end if;
  rejected:=false;
  begin perform public.move_belonging_v2(gen_random_uuid(),s,item,2,n1,'stored',null,n2,'stored',null,99,null);
  exception when others then rejected:=true; end;
  if not rejected then raise exception 'Excess move accepted'; end if;
  rejected:=false;
  begin perform public.move_belonging_v2(gen_random_uuid(),s,item,2,null,'unknown',null,n2,'stored',null,1,null);
  exception when others then rejected:=true; end;
  if not rejected then raise exception 'Missing source accepted'; end if;
  rejected:=false;
  begin perform public.move_belonging_v2(gen_random_uuid(),s,item,2,n1,'stored',null,other_n,'stored',null,1,null);
  exception when others then rejected:=true; end;
  if not rejected then raise exception 'Cross-space move accepted'; end if;
  result:=public.move_belonging_v2(gen_random_uuid(),s,item,2,n1,'stored',null,n2,'stored',null,2,null);
  if result->>'status' is distinct from 'ok' or (select quantity from public.item_allocations where belonging_id=item and node_id=n2)<>6 then raise exception 'Merge failed'; end if;
  result:=public.move_belonging_v2(gen_random_uuid(),s,item,3,n2,'stored',null,null,'lent','Test borrower',1,null);
  if result->>'status' is distinct from 'ok' then raise exception 'Lending failed'; end if;
  result:=public.move_belonging_v2(gen_random_uuid(),s,item,4,null,'lent','Test borrower',n1,'stored',null,1,null);
  if result->>'status' is distinct from 'ok' then raise exception 'Return failed'; end if;
  if (select sum(quantity) from public.item_allocations where belonging_id=item)<>10 then raise exception 'Total changed'; end if;
  update public.containment_nodes set parent_id=n1 where id=n2;
  rejected:=false;
  begin update public.containment_nodes set parent_id=n2 where id=n1; exception when others then rejected:=true; end;
  if not rejected then raise exception 'Cycle accepted'; end if;
  rejected:=false;
  begin
   insert into public.item_allocations(space_id,belonging_id,node_id,quantity) values(s,item,other_n,1);
   set constraints all immediate;
  exception when foreign_key_violation then rejected:=true; end;
  if not rejected then raise exception 'Cross-space foreign key accepted'; end if;
  update public.space_memberships set role='viewer' where space_id=s and user_id=u;
  rejected:=false;
  begin perform public.move_belonging_v2(gen_random_uuid(),s,item,5,n1,'stored',null,n2,'stored',null,1,null);
  exception when insufficient_privilege then rejected:=true; end;
  if not rejected then raise exception 'Viewer mutation accepted'; end if;
  raise exception using errcode='ZX001',message='Rollback successful test fixtures';
 exception when sqlstate 'ZX001' then null;
 end;
end
$test$;
select 'passed' as result, 'split, merge, replay, stale version, missing source, excess quantity, cross-space move, lending, return, cycle, cross-space FK, viewer denial' as checks;
