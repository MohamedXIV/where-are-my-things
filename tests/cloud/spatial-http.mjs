import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

const base=new URL(process.env.SPATIAL_TEST_URL??'http://127.0.0.1:54321');
// Never run fixture creation against a linked or hosted project.
assert.equal(base.protocol,'http:');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
assert.equal(base.port,'54321');
assert.equal(base.pathname,'/');
const anon=process.env.SPATIAL_TEST_ANON_KEY,service=process.env.SPATIAL_TEST_SERVICE_KEY;
assert.ok(anon&&service,'Local stack credentials required');
let passed=0;
async function request(path,{key=anon,token,body,method='POST',headers={}}={}){
 const response=await fetch(new URL(path,base),{method,headers:{apikey:key,...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(20000)});
 const raw=await response.text();
 let data;try{data=JSON.parse(raw);}catch{data=null;}
 return {status:response.status,ok:response.ok,data};
}
function ok(r,label){assert.ok(r.ok,label+' HTTP '+r.status+' '+(r.data?.code??''));return r.data;}
function denied(r,label,code='42501'){assert.equal(r.ok,false,label);assert.equal(r.data?.code,code,label);passed++;}
function checked(condition,label){assert.ok(condition,label);passed++;}
async function user(role){
 const email=role+'-'+randomUUID()+'@example.com',password=randomUUID()+'!Aa9';
 const created=ok(await request('/auth/v1/admin/users',{key:service,token:service,body:{email,password,email_confirm:true}}),'Create local test identity');
 const auth=ok(await request('/auth/v1/token?grant_type=password',{body:{email,password}}),'Sign in');
 assert.equal(auth.user.id,created.id);
 return {id:auth.user.id,email,token:auth.access_token};
}
const rpc=(actor,name,body)=>request('/rest/v1/rpc/'+name,{token:actor?.token,body});
const actorArgs=(actor,space)=>({p_actor_id:actor.id,p_space_id:space});
const read=(actor,space)=>rpc(actor,'read_spatial_document',actorArgs(actor,space));
const save=(actor,space,expected,doc)=>rpc(actor,'save_spatial_document',{...actorArgs(actor,space),p_expected_revision:expected,p_document:doc});
const owner=await user('owner'),editor=await user('editor'),viewer=await user('viewer'),outsider=await user('outsider');
const space=ok(await rpc(owner,'create_family_space',{p_name:'HTTP smoke home'}),'Create family');
const foreign=ok(await rpc(outsider,'create_family_space',{p_name:'Other home'}),'Create foreign family');
for(const [member,role] of [[editor,'editor'],[viewer,'viewer']]){
 const invite=ok(await rpc(owner,'create_space_invite',{p_space_id:space,p_email:member.email,p_role:role}),'Invite '+role);
 assert.equal(ok(await rpc(member,'accept_space_invite',{p_token:invite.token}),'Accept '+role),space);
}
const node=randomUUID(),foreignNode=randomUUID();
for(const [who,s,id] of [[owner,space,node],[outsider,foreign,foreignNode]]){
 ok(await rpc(who,'inventory_create',{...actorArgs(who,s),p_operation_id:randomUUID(),p_entity_id:id,p_kind:'node',p_name:'Test drawer',p_node_id:null,p_quantity:1}),'Create drawer');
}
const d={schemaVersion:1,id:randomUUID(),spaceId:space,revision:1,name:'HTTP home',rooms:[{id:'room',name:'Bedroom',origin:{x:0,z:0},dimensions:{width:4,depth:3,height:2.7}}],furniture:[{id:'desk',name:'Desk',roomId:'room',templateId:'desk-v1',position:{x:2,y:0,z:1},dimensions:{width:1,depth:0.5,height:0.8},yawDegrees:0}],zones:[{id:'zone',name:'Drawer',kind:'interior',anchor:{kind:'furniture',furnitureId:'desk'},position:{x:0,y:0.4,z:0},locationId:node}]};
checked(ok(await read(owner,space),'Initial read')===null,'Initial read must be null');
checked(JSON.stringify(ok(await save(owner,space,null,d),'Owner save').id)===JSON.stringify(d.id),'Save ID');
checked(ok(await save(owner,space,null,d),'Retry').revision===1,'Idempotent retry');
checked(ok(await read(viewer,space),'Viewer read').zones[0].locationId===node,'Viewer linked zone');
denied(await save(viewer,space,1,{...d,revision:2}),'Viewer write');
denied(await read(outsider,space),'Foreign read');
denied(await save(outsider,space,1,{...d,revision:2}),'Foreign write');
denied(await rpc(editor,'read_spatial_document',{p_actor_id:owner.id,p_space_id:space}),'Spoof actor');
const anonymous=await rpc(null,'read_spatial_document',actorArgs(owner,space));
checked(!anonymous.ok,'Anonymous read must fail');
const direct=await request('/rest/v1/spatial_documents?select=*',{token:owner.token,method:'GET',headers:{'Accept-Profile':'app_private'}});
checked(!direct.ok,'Private table must not be exposed');
const invalid={...d,revision:2,zones:[{...d.zones[0],locationId:foreignNode}]};
denied(await save(editor,space,1,invalid),'Foreign binding','22023');
denied(await save(editor,space,1,{...d,revision:2,zones:[]}),'Silent bound-zone removal','22023');
const writes=await Promise.all([
 save(owner,space,1,{...d,revision:2,name:'Owner edit'}),
 save(editor,space,1,{...d,revision:2,name:'Editor edit'})
]);
checked(writes.filter(r=>r.ok).length===1,'Exactly one competing save succeeds');
const loser=writes.find(r=>!r.ok);
denied(loser,'Competing stale save','40001');
const current=ok(await read(viewer,space),'Read winner');
checked(current.revision===2&&['Owner edit','Editor edit'].includes(current.name),'Viewer sees acknowledged winner');
const edited={...current,revision:3,name:'Editor confirmed edit'};
checked(ok(await save(editor,space,2,edited),'Editor save').revision===3,'Editor can write');
ok(await rpc(owner,'set_family_member_role',{p_space_id:space,p_user_id:editor.id,p_role:'viewer'}),'Downgrade editor');
denied(await save(editor,space,3,{...edited,revision:4}),'Existing token cannot write after role downgrade');
checked(ok(await read(editor,space),'Downgraded viewer read').revision===3,'Downgraded viewer reads');
checked(ok(await read(owner,space),'Final read').name===edited.name,'Denied writes did not change document');
console.log('PASS: '+passed+' authenticated HTTP spatial checks, including competing writes and live role downgrade');

// Real binary storage checks. All identities, files and requests remain in the disposable local stack.
const beforePhotos=passed;
const jpeg=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAIAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAP/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/ALAFCv/Z','base64');
const item=randomUUID(),photoId=randomUUID();
ok(await rpc(owner,'inventory_create',{...actorArgs(owner,space),p_operation_id:randomUUID(),p_entity_id:item,p_kind:'item',p_name:'Synthetic test item',p_node_id:node,p_quantity:1}),'Create photo fixture item');
const reserveArgs=who=>({...actorArgs(who,space),p_item_id:item,p_photo_id:photoId,p_byte_size:jpeg.length,p_thumb_byte_size:jpeg.length});
const finalize=who=>rpc(who,'photo_finalize',{...actorArgs(who,space),p_photo_id:photoId});
const list=who=>rpc(who,'photo_list',{...actorArgs(who,space),p_item_id:item});
const objectPath=space+'/'+item+'/'+photoId+'.jpg';
const thumbPath=space+'/'+item+'/'+photoId+'.thumb.jpg';
async function object(who,path,method='GET',body,headers={}){
 const suffix=method==='GET'?'authenticated/':'';
 return fetch(new URL('/storage/v1/object/'+suffix+'space-photos/'+path,base),{
  method,headers:{apikey:anon,...(who?{Authorization:'Bearer '+who.token}:{}),...(body?{'Content-Type':'image/jpeg','x-upsert':'false'}:{}),...headers},body,signal:AbortSignal.timeout(20000)
 });
}
async function refused(response,label){
 checked([400,401,403,404].includes(response.status),label+' HTTP '+response.status);
 await response.arrayBuffer();
}
denied(await rpc(viewer,'photo_reserve_pair',reserveArgs(viewer)),'Viewer reserve');
denied(await rpc(outsider,'photo_reserve_pair',reserveArgs(outsider)),'Outsider reserve');
await refused(await object(owner,objectPath,'POST',jpeg),'Unreserved upload');
const pair=ok(await rpc(owner,'photo_reserve_pair',reserveArgs(owner)),'Reserve image pair');
checked(pair.path===objectPath&&pair.thumbPath===thumbPath,'Reserved exact paths');
checked(ok(await finalize(owner),'Finalize missing bytes').status==='missing','Missing bytes not ready');
await refused(await object(viewer,objectPath,'POST',jpeg),'Viewer upload');
await refused(await object(outsider,objectPath,'POST',jpeg),'Outsider upload');
await refused(await object(null,objectPath,'POST',jpeg),'Anonymous upload');
const mainUpload=await object(owner,objectPath,'POST',jpeg);
checked(mainUpload.ok,'Authorized original upload HTTP '+mainUpload.status);
await mainUpload.arrayBuffer();
await refused(await object(owner,objectPath),'Unfinalized original hidden even from owner');
checked(ok(await finalize(owner),'Finalize missing thumbnail').status==='missing','Partial upload not ready');
checked(ok(await list(owner),'Pending photo list').length===0,'Pending photo absent from list');
const thumbUpload=await object(owner,thumbPath,'POST',jpeg);
checked(thumbUpload.ok,'Authorized thumbnail upload HTTP '+thumbUpload.status);
await thumbUpload.arrayBuffer();
checked(ok(await finalize(owner),'Finalize photo pair').status==='ready','Complete pair finalized');
checked(ok(await finalize(owner),'Replay finalize').status==='ready','Finalization idempotent');
for(const who of [owner,viewer,editor]){
 for(const path of [objectPath,thumbPath]){
  const response=await object(who,path);
  checked(response.ok,'Member download HTTP '+response.status);
  checked(Buffer.from(await response.arrayBuffer()).equals(jpeg),'Downloaded bytes equal uploaded fixture');
 }
}
await refused(await object(outsider,objectPath),'Foreign original read');
await refused(await object(outsider,thumbPath),'Foreign thumbnail read');
await refused(await object(null,objectPath),'Anonymous read');
const publicRead=await fetch(new URL('/storage/v1/object/public/space-photos/'+objectPath,base));
await refused(publicRead,'Public URL must not serve private image');
denied(await list(outsider),'Foreign photo list');
checked(ok(await list(viewer),'Viewer photo list').some(p=>p.id===photoId&&p.path===objectPath),'Viewer sees finalized metadata');
await refused(await object(owner,objectPath,'POST',jpeg,{'x-upsert':'true'}),'Ready object overwrite');
const unchanged=await object(owner,objectPath);
checked(unchanged.ok&&Buffer.from(await unchanged.arrayBuffer()).equals(jpeg),'Denied overwrite preserves original bytes');
ok(await rpc(owner,'set_family_member_role',{p_space_id:space,p_user_id:editor.id,p_role:'editor'}),'Restore editor for storage test');
const pendingId=randomUUID();
const pending=ok(await rpc(editor,'photo_reserve',{...actorArgs(editor,space),p_item_id:item,p_photo_id:pendingId,p_byte_size:jpeg.length}),'Reserve as editor');
ok(await rpc(owner,'set_family_member_role',{p_space_id:space,p_user_id:editor.id,p_role:'viewer'}),'Downgrade before upload');
await refused(await object(editor,pending.path,'POST',jpeg),'Existing token cannot upload after downgrade');
denied(await rpc(editor,'photo_finalize',{...actorArgs(editor,space),p_photo_id:pendingId}),'Downgraded finalize');
console.log('PASS: '+(passed-beforePhotos)+' private binary Storage checks, including exact bytes and live role downgrade');

const beforeRevoke=passed;
const revokeArgs=(who,id,mode)=>({...actorArgs(who,space),p_item_id:item,p_photo_id:id,p_mode:mode});
const revokePhoto=(who,id,mode)=>rpc(who,'photo_revoke',revokeArgs(who,id,mode));
denied(await revokePhoto(viewer,photoId,'delete'),'Viewer delete denied');
denied(await revokePhoto(outsider,photoId,'delete'),'Foreign delete denied');
checked(!(await rpc(null,'photo_revoke',revokeArgs(owner,photoId,'delete'))).ok,'Anonymous delete denied');
checked(ok(await revokePhoto(owner,photoId,'cancel'),'Cancel finalized').status==='conflict','Cancel never removes ready photo');
checked(ok(await revokePhoto(owner,pendingId,'cancel'),'Cancel pending as owner').status==='revoked','Owner can cancel downgraded editor reservation');
checked(ok(await revokePhoto(owner,pendingId,'cancel'),'Retry cancel').status==='revoked','Cancel replay idempotent');
ok(await rpc(owner,'set_family_member_role',{p_space_id:space,p_user_id:editor.id,p_role:'editor'}),'Restore editor');
await refused(await object(editor,pending.path,'POST',jpeg),'Revoked reservation cannot upload');
denied(await rpc(editor,'photo_reserve',{...actorArgs(editor,space),p_item_id:item,p_photo_id:pendingId,p_byte_size:jpeg.length}),'Revoked reservation cannot reopen','22023');
denied(await rpc(editor,'photo_finalize',{...actorArgs(editor,space),p_photo_id:pendingId}),'Revoked reservation cannot finalize','22023');
denied(await revokePhoto(editor,photoId,'delete'),'Editor cannot delete another actor photo');
checked(ok(await revokePhoto(owner,photoId,'delete'),'Revoke ready pair').status==='revoked','Ready pair revoked');
checked(ok(await revokePhoto(owner,photoId,'delete'),'Retry revoke').status==='revoked','Revoke replay idempotent');
for(const who of [owner,editor,viewer])for(const path of [objectPath,thumbPath])await refused(await object(who,path),'Revoked pair inaccessible');
checked(ok(await list(owner),'Revoked list').length===0,'Revoked pair omitted');
const previewsAfter=ok(await rpc(owner,'workspace_snapshot',actorArgs(owner,space)),'Revoked preview snapshot');
checked(!previewsAfter.photoPreviews.some(p=>p.photoId===photoId),'Revoked preview omitted');
denied(await rpc(owner,'photo_reserve_pair',reserveArgs(owner)),'Revoked ready path never reused','22023');
denied(await finalize(owner),'Revoked ready receipt cannot finalize','22023');
// The privileged Storage API (not DELETE FROM storage.objects) must eventually remove these bytes.
const retained=await object({token:service},objectPath,'GET',undefined,{apikey:service});
checked(retained.ok&&Buffer.from(await retained.arrayBuffer()).equals(jpeg),'Revocation is not physical erasure');
console.log('PASS: '+(passed-beforeRevoke)+' private photo revocation checks; physical cleanup remains separate');

const beforeCleanup=passed;
const cleanupList=(who,limit=50)=>request('/rest/v1/rpc/revoked_photo_cleanup_batch',{key:who?.key??anon,token:who?.token,body:{p_limit:limit}});
for(const who of [owner,editor,viewer,outsider,null])checked(!(await cleanupList(who)).ok,'Ordinary users cannot enumerate cleanup paths');
const serviceActor={key:service,token:service};
const manifest=ok(await cleanupList(serviceActor),'Cleanup manifest');
checked(manifest.length===1&&manifest[0].photoId===photoId&&manifest[0].paths.length===2,'Only revoked existing pair selected');
const {cleanRevokedPhotos}=await import('../../scripts/clean-revoked-photos.mjs');
let removed=0;
const cleanupPorts={
 list:async limit=>ok(await cleanupList(serviceActor,limit),'Load cleanup batch'),
 remove:async paths=>{
  const response=await request('/storage/v1/object/space-photos',{key:service,token:service,method:'DELETE',body:{prefixes:paths}});
  ok(response,'Remove revoked objects via Storage API');removed+=paths.length;
 }
};
const cleaned=await cleanRevokedPhotos(cleanupPorts);
checked(cleaned.requestedPaths===2&&removed===2,'Cleanup requests exact pair');
checked(ok(await cleanupList(serviceActor),'After cleanup manifest').length===0,'Deleted objects no longer listed');
checked((await cleanRevokedPhotos(cleanupPorts)).requestedPaths===0&&removed===2,'Empty repeat performs no deletion');
for(const path of [objectPath,thumbPath])await refused(await object({token:service},path,'GET',undefined,{apikey:service}),'Deleted bytes absent even for service role');
denied(await rpc(owner,'photo_reserve_pair',reserveArgs(owner)),'Cleanup does not release revoked identity','22023');
await assert.rejects(()=>cleanRevokedPhotos({list:async()=>[{photoId,spaceId:space,itemId:item,paths:['arbitrary.jpg']}],remove:async()=>{throw Error('must not remove');}}),/Invalid cleanup path/);
console.log('PASS: '+(passed-beforeCleanup)+' service-only physical photo cleanup checks');

const beforeCancel=passed;
const cancelledBeforeReserve=randomUUID();
const cancelArgs=(who,id)=>({...actorArgs(who,space),p_item_id:item,p_photo_id:id,p_byte_size:jpeg.length,p_thumb_byte_size:jpeg.length});
const cancelPending=(who,id)=>rpc(who,'photo_cancel_pending',cancelArgs(who,id));
denied(await cancelPending(viewer,cancelledBeforeReserve),'Viewer cancellation denied');
denied(await cancelPending(outsider,cancelledBeforeReserve),'Foreign cancellation denied');
checked(ok(await cancelPending(owner,cancelledBeforeReserve),'Cancel before reserve').status==='revoked','Absent reservation receives tombstone');
checked(ok(await cancelPending(owner,cancelledBeforeReserve),'Cancel retry').status==='revoked','Lost cancellation response is retryable');
denied(await rpc(owner,'photo_reserve_pair',cancelArgs(owner,cancelledBeforeReserve)),'Late reservation cannot resurrect','22023');
await refused(await object(owner,space+'/'+item+'/'+cancelledBeforeReserve+'.jpg','POST',jpeg),'Cancelled upload denied');
const partialId=randomUUID(),partialPair=ok(await rpc(owner,'photo_reserve_pair',cancelArgs(owner,partialId)),'Reserve partial pair');
const partialUpload=await object(owner,partialPair.path,'POST',jpeg);checked(partialUpload.ok,'Partial bytes uploaded');await partialUpload.arrayBuffer();
checked(ok(await cancelPending(owner,partialId),'Cancel partial').status==='revoked','Partial upload revoked');
denied(await rpc(owner,'photo_finalize',{...actorArgs(owner,space),p_photo_id:partialId}),'Partial cancellation prevents finalize','22023');
const readyId=randomUUID(),readyPair=ok(await rpc(owner,'photo_reserve_pair',cancelArgs(owner,readyId)),'Reserve competing ready pair');
for(const path of [readyPair.path,readyPair.thumbPath]){const response=await object(owner,path,'POST',jpeg);checked(response.ok,'Ready fixture uploaded');await response.arrayBuffer();}
checked(ok(await rpc(owner,'photo_finalize',{...actorArgs(owner,space),p_photo_id:readyId}),'Finalize competing ready pair').status==='ready','Ready fixture finalized');
checked(ok(await cancelPending(owner,readyId),'Cancel already ready').status==='conflict','Cancellation never deletes ready photo');
checked(ok(await list(owner),'Ready photo remains listed').some(p=>p.id===readyId),'Already ready preserved');
console.log('PASS: '+(passed-beforeCancel)+' pending photo cancellation checks');




const beforeOpenings=passed;
const previous=ok(await read(owner,space),'Read old document');
checked(!Object.hasOwn(previous,'openings'),'Old shape unchanged');
const door={id:'door-a',name:'Synthetic door',roomId:'room',kind:'door',wall:'minZ',offset:0.2,width:0.8,height:2,sill:0};
const win={id:'window-a',name:'Synthetic window',roomId:'room',kind:'window',wall:'minZ',offset:1.4,width:0.8,height:0.7,sill:0.9};
const candidate={...previous,revision:previous.revision+1,openings:[door,win]};
for(const [label,openings] of [
 ['Null openings',null],['Wrong type',{}],['Unknown room',[{...door,roomId:'foreign'}]],
 ['Duplicate global id',[{...door,id:'zone'}]],['Duplicate opening id',[door,{...win,id:door.id}]],
 ['Door sill',[{...door,sill:0.1}]],['Wall bounds',[{...door,offset:3.9}]],
 ['Height bounds',[{...win,sill:2.5}]],['Overlap',[door,{...win,offset:0.5}]],
 ['Unknown wall',[{...door,wall:'north'}]],['Invalid number',[{...door,width:'1'}]],
 ['Unexpected property',[{...door,secret:true}]],
 ['Room count limit',Array.from({length:17},(_,i)=>({...door,id:'many-'+i,offset:i*0.2,width:0.1}))],
 ['Document count limit',Array.from({length:401},(_,i)=>({...door,id:'many-'+i}))]
]){
 denied(await save(owner,space,previous.revision,{...candidate,openings}),label,'22023');
}
denied(await save(viewer,space,previous.revision,candidate),'Viewer opening write');
denied(await save(outsider,space,previous.revision,candidate),'Outsider opening write');
checked(ok(await save(owner,space,previous.revision,candidate),'Owner openings save').openings.length===2,'Save openings');
checked(ok(await save(owner,space,previous.revision,candidate),'Exact replay').revision===candidate.revision,'Opening replay');
checked(ok(await read(viewer,space),'Viewer opening read').openings[1].id===win.id,'Viewer authorized read');
const oldClient={...candidate,revision:candidate.revision+1};delete oldClient.openings;
denied(await save(owner,space,candidate.revision,oldClient),'Legacy omission','22023');
denied(await save(owner,space,candidate.revision,{...candidate,revision:candidate.revision+1,rooms:[{...candidate.rooms[0],dimensions:{width:1,depth:3,height:2.7}}]}),'Room shrink','22023');
const cleared={...candidate,revision:candidate.revision+1,openings:[]};
checked(ok(await save(owner,space,candidate.revision,cleared),'Explicit removal').openings.length===0,'Explicit empty array permitted');
checked(ok(await read(owner,space),'Read final').zones[0].locationId===node,'Storage binding unchanged');
console.log('PASS: '+(passed-beforeOpenings)+' wall opening HTTP checks, including legacy omission protection');

const beforeCustomization=passed;
const baseFurniture=ok(await read(owner,space),'Read existing layout');
const piece={...baseFurniture.furniture[0],id:'adjustable-unit',templateId:'drawer-unit-v1',name:'Synthetic drawers',customization:{count:4,palette:'sage'}};
const slot=(i,locationId=null)=>({id:'adjustable-slot-'+i,name:'Drawer '+i,kind:'interior',anchor:{kind:'furniture',furnitureId:piece.id},position:{x:0,y:(i-0.5)/4,z:0.2},templateSlot:'drawer-'+i,locationId});
const configured={...baseFurniture,revision:baseFurniture.revision+1,furniture:[...baseFurniture.furniture,piece],zones:[...baseFurniture.zones,slot(1),slot(2),slot(3),slot(4,node)]};
for(const [label,customization] of [['Null',null],['Array',[]],['Unknown property',{texture:'remote'}],['Invalid palette',{palette:'blue'}],['Invalid count',{count:0}],['Excess count',{count:9}],['Fractional count',{count:2.5}],['String count',{count:'4'}],['Null palette',{palette:null}],['Count inconsistent with slot',{count:3}]]){
 denied(await save(owner,space,baseFurniture.revision,{...configured,furniture:[...baseFurniture.furniture,{...piece,customization}]}),label,'22023');
}
denied(await save(owner,space,baseFurniture.revision,{...configured,furniture:[...baseFurniture.furniture,{...piece,templateId:'desk-v1'}]}),'Unsupported subdivision','22023');
denied(await save(viewer,space,baseFurniture.revision,configured),'Viewer customization');
denied(await save(outsider,space,baseFurniture.revision,configured),'Outsider customization');
checked(ok(await save(owner,space,baseFurniture.revision,configured),'Save customization').furniture.at(-1).customization.count===4,'Count persisted');
checked(ok(await save(owner,space,baseFurniture.revision,configured),'Exact customization replay').revision===configured.revision,'Idempotent replay');
checked(ok(await read(viewer,space),'Viewer read').furniture.at(-1).customization.palette==='sage','Viewer palette');
const reduced={...configured,revision:configured.revision+1,furniture:[...baseFurniture.furniture,{...piece,customization:{count:3,palette:'sage'}}],zones:configured.zones.filter(z=>z.id!=='adjustable-slot-4')};
denied(await save(owner,space,configured.revision,reduced),'Bound compartment removal','22023');
const omitted={...piece};delete omitted.customization;
denied(await save(owner,space,configured.revision,{...configured,revision:configured.revision+1,furniture:[...baseFurniture.furniture,omitted]}),'Legacy customization omission','22023');
denied(await save(owner,space,configured.revision,{...reduced,zones:[...reduced.zones,{...slot(4,node),templateSlot:'renamed-slot'}]}),'Bound generated slot relabel','22023');
const unbound={...configured,revision:configured.revision+1,zones:configured.zones.map(z=>z.id==='adjustable-slot-4'?{...z,locationId:null}:z)};
checked(ok(await save(owner,space,configured.revision,unbound),'Explicit unbind').zones.find(z=>z.id==='adjustable-slot-4').locationId===null,'Unbind acknowledged');
checked(ok(await save(owner,space,unbound.revision,{...reduced,revision:unbound.revision+1}),'Reduce after unbind').furniture.at(-1).customization.count===3,'Reduced count');
const last=ok(await read(owner,space),'Final customized layout');
checked(last.zones.find(z=>z.id==='zone').locationId===node&&!last.zones.some(z=>z.id==='adjustable-slot-4'),'Original binding intact');
console.log('PASS: '+(passed-beforeCustomization)+' furniture customization HTTP checks, including bound-slot protection');

const beforeContainers=passed;
const outer=randomUUID(),outerNode=randomUUID(),inner=randomUUID(),innerNode=randomUUID(),content=randomUUID(),target=randomUUID(),altTarget=randomUUID();
const createContainer=(who,params)=>rpc(who,'inventory_create_container',{...actorArgs(who,space),...params});
const moveContainer=(who,params)=>rpc(who,'inventory_move_container',{...actorArgs(who,space),...params});
const snapshotOf=who=>rpc(who,'workspace_snapshot',actorArgs(who,space));
for(const id of [target,altTarget])ok(await rpc(owner,'inventory_create',{...actorArgs(owner,space),p_operation_id:randomUUID(),p_entity_id:id,p_kind:'node',p_name:'Container target',p_node_id:null,p_quantity:1}),'Create target');
const outerArgs={p_operation_id:randomUUID(),p_item_id:outer,p_container_node_id:outerNode,p_name:'Synthetic box',p_parent_id:node,p_type:'box'};
denied(await createContainer(viewer,outerArgs),'Viewer create container');
denied(await createContainer(outsider,outerArgs),'Foreign create container');
denied(await createContainer(owner,{...outerArgs,p_parent_id:foreignNode}),'Foreign parent','22023');
denied(await createContainer(owner,{...outerArgs,p_type:'invalid'}),'Invalid type','22023');
checked(!(await rpc(null,'inventory_create_container',{...actorArgs(owner,space),...outerArgs})).ok,'Anonymous create denied');
checked(ok(await createContainer(owner,outerArgs),'Create box').status==='ok','Box created');
checked(ok(await createContainer(owner,outerArgs),'Replay box creation').status==='already_processed','Create exact replay');
denied(await createContainer(owner,{...outerArgs,p_name:'Different'}),'Reused create operation','22023');
checked(ok(await createContainer(owner,{p_operation_id:randomUUID(),p_item_id:inner,p_container_node_id:innerNode,p_name:'Synthetic nested bag',p_parent_id:outerNode,p_type:'bag'}),'Create nested bag').status==='ok','Nested bag created');
ok(await rpc(owner,'inventory_create',{...actorArgs(owner,space),p_operation_id:randomUUID(),p_entity_id:content,p_kind:'item',p_name:'Nested contents',p_node_id:innerNode,p_quantity:5}),'Create contents');
const before=ok(await snapshotOf(owner),'Initial container snapshot');
const box=before.items.find(i=>i.id===outer);
checked(box.isContainer&&box.containerNodeId===outerNode&&box.quantity===1,'Snapshot linked container identity');
checked(before.nodes.find(n=>n.id===outerNode).parentId===node,'Parent agrees with allocation');
checked(ok(await snapshotOf(viewer),'Viewer snapshot').items.find(i=>i.id===outer).containerNodeId===outerNode,'Authorized viewer reads identity');
const moveArgs={p_operation_id:randomUUID(),p_item_id:outer,p_expected_version:box.version,p_container_node_id:outerNode,p_expected_node_version:before.nodes.find(n=>n.id===outerNode).version,p_allocation_id:box.allocations[0].id,p_from_node_id:node,p_to_node_id:target};
denied(await moveContainer(viewer,moveArgs),'Viewer move container');
denied(await moveContainer(outsider,moveArgs),'Foreign move container');
checked(!(await rpc(null,'inventory_move_container',{...actorArgs(owner,space),...moveArgs})).ok,'Anonymous move denied');
denied(await moveContainer(owner,{...moveArgs,p_container_node_id:innerNode}),'Wrong container identity','22023');
for(const [label,patch] of [['Self',{p_to_node_id:outerNode}],['Descendant',{p_to_node_id:innerNode}],['Foreign destination',{p_to_node_id:foreignNode}],['Stale node',{p_expected_node_version:99}],['Stale item',{p_expected_version:99}],['Wrong allocation',{p_allocation_id:randomUUID()}]]){
 checked(ok(await moveContainer(owner,{...moveArgs,...patch}),label).status==='conflict',label+' rejected');
}
checked(ok(await rpc(owner,'inventory_move',{...actorArgs(owner,space),p_operation_id:randomUUID(),p_belonging_id:outer,p_expected_version:box.version,p_from_node_id:node,p_from_state:'stored',p_from_lent_to:null,p_to_node_id:target,p_to_state:'stored',p_lent_to:null,p_quantity:1,p_note:null}),'Legacy move').status==='conflict','Legacy path cannot bypass container guard');
const fixedZone={id:'container-bound-test',name:'Bound nested bag',kind:'movable',anchor:{kind:'room',roomId:'room'},position:{x:1,y:0,z:1},locationId:innerNode};
const fixed={...last,revision:last.revision+1,zones:[...last.zones,fixedZone]};
ok(await save(owner,space,last.revision,fixed),'Bind nested container');
checked(ok(await moveContainer(owner,moveArgs),'Protected subtree').status==='conflict','Reject spatially anchored descendant');
ok(await save(owner,space,fixed.revision,{...fixed,revision:fixed.revision+1,zones:fixed.zones.map(z=>z.id===fixedZone.id?{...z,locationId:null}:z)}),'Explicit unbind nested marker');
ok(await rpc(owner,'set_family_member_role',{p_space_id:space,p_user_id:editor.id,p_role:'editor'}),'Restore editor');
const competingArgs={...moveArgs,p_operation_id:randomUUID(),p_to_node_id:altTarget};
const outcomes=await Promise.all([moveContainer(owner,moveArgs),moveContainer(editor,competingArgs)]);
const receipts=outcomes.map((r,i)=>ok(r,'Competing container move '+i).status);
checked(receipts.filter(r=>r==='ok').length===1&&receipts.filter(r=>r==='conflict').length===1,'Exactly one competing move wins');
const winner=receipts[0]==='ok'?{who:owner,args:moveArgs}:{who:editor,args:competingArgs};
checked(ok(await moveContainer(winner.who,winner.args),'Replay winner').status==='already_processed','Exact replay after version change');
denied(await moveContainer(winner.who,{...winner.args,p_expected_node_version:99}),'Operation payload mismatch','22023');
const after=ok(await snapshotOf(owner),'After move'),moved=after.items.find(i=>i.id===outer),movedNode=after.nodes.find(n=>n.id===outerNode);
checked(movedNode.parentId===winner.args.p_to_node_id&&movedNode.version===moveArgs.p_expected_node_version+1,'Container node moved once');
checked(moved.version===box.version+1&&moved.allocations.length===1&&moved.allocations[0].nodeId===movedNode.parentId&&moved.allocations[0].quantity===1,'Item allocation agrees with moved node');
for(const id of [inner,content])checked(JSON.stringify(after.items.find(i=>i.id===id))===JSON.stringify(before.items.find(i=>i.id===id)),'Descendant item unchanged');
checked(JSON.stringify(after.nodes.find(n=>n.id===innerNode))===JSON.stringify(before.nodes.find(n=>n.id===innerNode)),'Nested node unchanged');
ok(await rpc(owner,'set_family_member_role',{p_space_id:space,p_user_id:editor.id,p_role:'viewer'}),'Downgrade editor');
const backArgs={...moveArgs,p_operation_id:randomUUID(),p_expected_version:moved.version,p_expected_node_version:movedNode.version,p_allocation_id:moved.allocations[0].id,p_from_node_id:movedNode.parentId,p_to_node_id:node};
denied(await moveContainer(editor,backArgs),'Live role downgrade');

const beforeRelocationChecks=passed;
const reloc=(who,args)=>rpc(who,'inventory_relocate_container',{...actorArgs(who,space),...args});
const oldLayout=ok(await read(owner,space),'Before relocation layout');
const secondRoom={id:'relocation-room',name:'Other room',origin:{x:8,z:0},dimensions:{width:4,depth:4,height:3}};
const portable={id:'portable-box',name:'Portable box',templateId:'box-v1',roomId:'room',position:{x:1,y:0,z:1},dimensions:{width:0.5,depth:0.35,height:0.3},yawDegrees:30};
const fixtureLayout={...oldLayout,revision:oldLayout.revision+1,rooms:[...oldLayout.rooms,secondRoom],furniture:[...oldLayout.furniture,portable],zones:[...oldLayout.zones,
 {id:'portable-inside',name:'Inside box',kind:'interior',anchor:{kind:'furniture',furnitureId:portable.id},position:{x:0,y:0.15,z:0},locationId:outerNode},
 {id:'relocation-floor',name:'Ground',kind:'ground',anchor:{kind:'room',roomId:secondRoom.id},position:{x:2,y:0,z:2},locationId:node},
 {id:'relocation-edge',name:'Edge',kind:'ground',anchor:{kind:'room',roomId:secondRoom.id},position:{x:0,y:0,z:0},locationId:altTarget===movedNode.parentId?target:altTarget}
]};
// The original drawer is already bound; use a fresh, uniquely bound floor node.
const floorNode=randomUUID();
ok(await rpc(owner,'inventory_create',{...actorArgs(owner,space),p_operation_id:randomUUID(),p_entity_id:floorNode,p_kind:'node',p_name:'Relocation floor',p_node_id:null,p_quantity:1}),'Create floor node');
fixtureLayout.zones.find(z=>z.id==='relocation-floor').locationId=floorNode;
const persistedFixture=ok(await save(owner,space,oldLayout.revision,fixtureLayout),'Author portable model');
const relocationArgs={p_operation_id:randomUUID(),p_item_id:outer,p_expected_version:moved.version,p_container_node_id:outerNode,p_expected_node_version:movedNode.version,p_allocation_id:moved.allocations[0].id,p_from_node_id:movedNode.parentId,p_document_id:fixtureLayout.id,p_expected_revision:fixtureLayout.revision,p_destination_zone_id:'relocation-floor'};
const preRelocation=ok(await snapshotOf(owner),'Relocation baseline');
denied(await reloc(viewer,relocationArgs),'Viewer relocation');
denied(await reloc(outsider,relocationArgs),'Outsider relocation');
denied(await reloc(editor,relocationArgs),'Downgraded relocation');
checked(!(await rpc(null,'inventory_relocate_container',{...actorArgs(owner,space),...relocationArgs})).ok,'Anon relocation rejected');
for(const [label,patch] of [['Stale layout',{p_expected_revision:1}],['Foreign document',{p_document_id:'foreign'}],['Stale item',{p_expected_version:99}],['Stale node',{p_expected_node_version:99}],['Wrong allocation',{p_allocation_id:randomUUID()}],['Missing zone',{p_destination_zone_id:'missing'}],['Edge overflow',{p_destination_zone_id:'relocation-edge'}],['Self',{p_destination_zone_id:'portable-inside'}]]){
 checked(ok(await reloc(owner,{...relocationArgs,...patch}),label).status==='conflict',label+' rejected');
}
checked(JSON.stringify(ok(await snapshotOf(owner),'Rejected relocation snapshot'))===JSON.stringify(preRelocation),'Rejected relocation keeps inventory');
checked(JSON.stringify(ok(await read(owner,space),'Rejected relocation layout'))===JSON.stringify(persistedFixture),'Rejected relocation keeps layout');
checked(ok(await moveContainer(owner,backArgs),'Ordinary bound move').status==='conflict','Ordinary movement cannot bypass relocation');
checked(ok(await reloc(owner,relocationArgs),'Relocate box').status==='ok','Atomic relocation accepted');
const newLayout=ok(await read(owner,space),'Relocated layout'),newSnapshot=ok(await snapshotOf(owner),'Relocated inventory');
const newBox=newSnapshot.items.find(v=>v.id===outer),newNode=newSnapshot.nodes.find(v=>v.id===outerNode);
checked(newLayout.revision===fixtureLayout.revision+1,'Layout revision increments once');
checked(newLayout.furniture.find(f=>f.id===portable.id).roomId===secondRoom.id,'Model changes room');
checked(JSON.stringify(newLayout.furniture.find(f=>f.id===portable.id).position)===JSON.stringify(newLayout.zones.find(z=>z.id==='relocation-floor').position),'Model moves to exact marker');
checked(JSON.stringify(newLayout.zones)===JSON.stringify(persistedFixture.zones),'Zone bindings unchanged');
checked(newNode.parentId===floorNode&&newBox.allocations[0].nodeId===floorNode&&newBox.version===moved.version+1&&newNode.version===movedNode.version+1,'Physical location and versions updated together');
for(const id of [inner,content])checked(JSON.stringify(newSnapshot.items.find(v=>v.id===id))===JSON.stringify(preRelocation.items.find(v=>v.id===id)),'Nested content unchanged');
checked(ok(await reloc(owner,relocationArgs),'Replay relocation').status==='already_processed','Replay idempotent');
denied(await reloc(owner,{...relocationArgs,p_destination_zone_id:'relocation-edge'}),'Receipt mismatch','22023');
checked(JSON.stringify(ok(await read(owner,space),'Replay layout'))===JSON.stringify(newLayout),'Replay does not change layout');
// Race the same source/document revision with independent operation IDs.
const returnZone={id:'relocation-return',name:'Return floor',kind:'ground',anchor:{kind:'room',roomId:'room'},position:{x:2,y:0,z:2},locationId:movedNode.parentId};
const withReturn={...newLayout,revision:newLayout.revision+1,zones:[...newLayout.zones,returnZone]};
ok(await save(owner,space,newLayout.revision,withReturn),'Add return ground marker');
ok(await rpc(owner,'set_family_member_role',{p_space_id:space,p_user_id:editor.id,p_role:'editor'}),'Restore editor for relocation race');
const raceArgs={...relocationArgs,p_operation_id:randomUUID(),p_expected_version:newBox.version,p_expected_node_version:newNode.version,p_allocation_id:newBox.allocations[0].id,p_from_node_id:floorNode,p_expected_revision:withReturn.revision,p_destination_zone_id:returnZone.id};
const raceOutcomes=await Promise.all([reloc(owner,raceArgs),reloc(editor,{...raceArgs,p_operation_id:randomUUID()})]);
const raceStatuses=raceOutcomes.map((r,i)=>ok(r,'Relocation race '+i).status);
checked(raceStatuses.filter(x=>x==='ok').length===1&&raceStatuses.filter(x=>x==='conflict').length===1,'Exactly one competing relocation wins');
const racedLayout=ok(await read(owner,space),'After relocation race'),racedSnapshot=ok(await snapshotOf(owner),'After relocation race');
const racedBox=racedSnapshot.items.find(i=>i.id===outer),racedNode=racedSnapshot.nodes.find(n=>n.id===outerNode);
checked(racedLayout.revision===withReturn.revision+1&&racedLayout.furniture.find(f=>f.id===portable.id).roomId==='room','Race advances one layout revision');
checked(racedNode.parentId===movedNode.parentId&&racedBox.allocations[0].nodeId===racedNode.parentId,'Race preserves matching physical location');
console.log('PASS: '+(passed-beforeRelocationChecks)+' atomic cloud relocation HTTP checks');
// Create independent movable container before adding a trip (creation stays conservatively gated).
const freeItem=randomUUID(),freeNode=randomUUID();
ok(await rpc(owner,'inventory_create_container',{...actorArgs(owner,space),p_operation_id:randomUUID(),p_item_id:freeItem,p_container_node_id:freeNode,p_name:'Unrelated box',p_parent_id:floorNode,p_type:'box'}),'Create unrelated box');
const travelId=randomUUID();
const tripCommand=c=>rpc(owner,'travel_command',{...actorArgs(owner,space),p_operation_id:randomUUID(),p_command:{tripId:travelId,...c}});
ok(await tripCommand({kind:'trip',name:'Synthetic trip',destination:'Test city',departureDate:'2027-01-01',returnDate:null}),'Create trip fixture');
ok(await tripCommand({kind:'plan',entryId:randomUUID(),itemId:content,quantity:1}),'Plan nested content');
const travelBefore=ok(await snapshotOf(owner),'Trip scoped baseline');
const freeBox=travelBefore.items.find(i=>i.id===freeItem),freeBoxNode=travelBefore.nodes.find(n=>n.id===freeNode);
const freeMove={p_operation_id:randomUUID(),p_item_id:freeItem,p_expected_version:freeBox.version,p_container_node_id:freeNode,p_expected_node_version:freeBoxNode.version,p_allocation_id:freeBox.allocations[0].id,p_from_node_id:floorNode,p_to_node_id:node};
checked(ok(await moveContainer(owner,freeMove),'Unrelated move with trip').status==='ok','Unrelated move allowed');
const protectedReloc={...raceArgs,p_operation_id:randomUUID(),p_expected_version:racedBox.version,p_expected_node_version:racedNode.version,p_allocation_id:racedBox.allocations[0].id,p_from_node_id:racedNode.parentId,p_expected_revision:racedLayout.revision,p_destination_zone_id:'relocation-floor'};
const protectedBefore=ok(await snapshotOf(owner),'Protected trip baseline');
checked(ok(await reloc(owner,protectedReloc),'Trip-linked ancestor relocation').status==='conflict','Planned nested content protects ancestor relocation');
checked(JSON.stringify(ok(await snapshotOf(owner),'Protected snapshot'))===JSON.stringify(protectedBefore),'Protected relocation leaves inventory unchanged');
checked(JSON.stringify(ok(await read(owner,space),'Protected layout'))===JSON.stringify(racedLayout),'Protected relocation leaves layout unchanged');
console.log('PASS: scoped cloud trip movement permits unrelated box, protects ancestor relocation and retains data');
checked(ok(await moveContainer(owner,{...backArgs,p_expected_version:racedBox.version,p_expected_node_version:racedNode.version,p_allocation_id:racedBox.allocations[0].id,p_from_node_id:racedNode.parentId,p_to_node_id:floorNode}),'Trip protected').status==='conflict','Container movement blocked in trip workspace');
console.log('PASS: container and relocation HTTP checks, nested contents, replay, concurrency and protected subtree; total '+(passed-beforeContainers));


// Ordinary deletion is an idempotent, versioned command. Test against real binary Storage.
const beforeDelete=passed;
const deleteItem=(who,id,version,op=randomUUID())=>rpc(who,'inventory_delete_item',{...actorArgs(who,space),p_operation_id:op,p_item_id:id,p_expected_version:version});
const deleteFixture=randomUUID();
ok(await rpc(owner,'inventory_create',{...actorArgs(owner,space),p_operation_id:randomUUID(),p_entity_id:deleteFixture,p_kind:'item',p_name:'Deletion fixture',p_node_id:floorNode,p_quantity:2}),'Create deletion fixture');
const deletePhotoId=randomUUID(),deletePhotoArgs={...actorArgs(owner,space),p_item_id:deleteFixture,p_photo_id:deletePhotoId,p_byte_size:jpeg.length,p_thumb_byte_size:jpeg.length};
const deletePair=ok(await rpc(owner,'photo_reserve_pair',deletePhotoArgs),'Reserve deletion pair');
for(const path of [deletePair.path,deletePair.thumbPath]){const response=await object(owner,path,'POST',jpeg);checked(response.ok,'Deletion fixture image uploaded');await response.arrayBuffer();}
checked(ok(await rpc(owner,'photo_finalize',{...actorArgs(owner,space),p_photo_id:deletePhotoId}),'Finalize deletion pair').status==='ready','Deletion pair ready');
const pendingDeletePhotoId=randomUUID();
const pendingDeletePair=ok(await rpc(owner,'photo_reserve_pair',{...deletePhotoArgs,p_photo_id:pendingDeletePhotoId}),'Reserve unfinished deletion pair');
const pendingDeleteUpload=await object(owner,pendingDeletePair.path,'POST',jpeg);checked(pendingDeleteUpload.ok,'Unfinished photo uploaded');await pendingDeleteUpload.arrayBuffer();
const beforeProtectedDelete=ok(await snapshotOf(owner),'Deletion baseline');
denied(await deleteItem(viewer,deleteFixture,1),'Viewer delete denied');
denied(await deleteItem(outsider,deleteFixture,1),'Outsider delete denied');
checked(!(await rpc(null,'inventory_delete_item',{...actorArgs(owner,space),p_operation_id:randomUUID(),p_item_id:deleteFixture,p_expected_version:1})).ok,'Anonymous delete denied');
checked(ok(await deleteItem(owner,content,protectedBefore.items.find(i=>i.id===content).version),'Trip item deletion').status==='conflict','Trip-linked item protected');
checked(ok(await deleteItem(owner,outer,racedBox.version),'Container deletion').status==='conflict','Container identity protected');
checked(ok(await deleteItem(owner,deleteFixture,999),'Stale deletion').status==='conflict','Version protected');
checked(JSON.stringify(ok(await snapshotOf(owner),'Rejected deletes'))===JSON.stringify(beforeProtectedDelete),'Rejected deletes preserve snapshot');
const deleteOp=randomUUID();
checked(ok(await deleteItem(editor,deleteFixture,1,deleteOp),'Editor deletion').status==='ok','Editor may delete ordinary unprotected item');
checked(ok(await deleteItem(editor,deleteFixture,1,deleteOp),'Exact deletion retry').status==='already_processed','Deletion receipt idempotent');
denied(await deleteItem(editor,deleteFixture,2,deleteOp),'Receipt mismatch','22023');
checked(ok(await deleteItem(owner,deleteFixture,1),'Competing delete').status==='conflict','New delete after deletion conflicts');
const afterOrdinaryDelete=ok(await snapshotOf(owner),'After deletion');
checked(!afterOrdinaryDelete.items.some(i=>i.id===deleteFixture),'Deleted item absent from snapshot');
checked(JSON.stringify(afterOrdinaryDelete.nodes)===JSON.stringify(beforeProtectedDelete.nodes)&&JSON.stringify(afterOrdinaryDelete.trips)===JSON.stringify(beforeProtectedDelete.trips),'Hierarchy and trips unchanged');
checked(!afterOrdinaryDelete.photoPreviews.some(p=>p.itemId===deleteFixture),'Deleted previews absent');
for(const who of [owner,editor,viewer])for(const path of [deletePair.path,deletePair.thumbPath,pendingDeletePair.path])await refused(await object(who,path),'Deleted item image inaccessible');
denied(await rpc(owner,'photo_reserve_pair',{...deletePhotoArgs,p_photo_id:randomUUID()}),'Cannot reserve after deletion');
denied(await rpc(owner,'photo_finalize',{...actorArgs(owner,space),p_photo_id:pendingDeletePhotoId}),'Cannot finalize after deletion');
const cleanupAfterDelete=ok(await cleanupList(serviceActor),'Deleted item cleanup manifest');
checked(cleanupAfterDelete.some(p=>p.photoId===deletePhotoId&&p.paths.length===2)&&cleanupAfterDelete.some(p=>p.photoId===pendingDeletePhotoId&&p.paths.length===1),'Ready and unfinished photos queued for cleanup');
const lentFixture=randomUUID();
ok(await rpc(owner,'inventory_create',{...actorArgs(owner,space),p_operation_id:randomUUID(),p_entity_id:lentFixture,p_kind:'item',p_name:'Lent deletion fixture',p_node_id:floorNode,p_quantity:1}),'Create lent fixture');
const lend=await rpc(owner,'inventory_move',{...actorArgs(owner,space),p_operation_id:randomUUID(),p_belonging_id:lentFixture,p_expected_version:1,p_from_node_id:floorNode,p_from_state:'stored',p_from_lent_to:null,p_to_node_id:null,p_to_state:'lent',p_lent_to:'Synthetic borrower',p_quantity:1,p_note:null});
checked(ok(lend,'Lend fixture').status==='ok','Lent fixture moved');
checked(ok(await deleteItem(owner,lentFixture,2),'Lent deletion').status==='conflict','Lent item protected');
console.log('PASS: '+(passed-beforeDelete)+' guarded cloud ordinary deletion checks');
