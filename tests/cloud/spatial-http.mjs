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
