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
