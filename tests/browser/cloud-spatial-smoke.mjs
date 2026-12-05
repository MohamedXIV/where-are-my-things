import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {join} from 'node:path';

const {chromium}=createRequire(join(process.env.SMOKE_NODE_MODULES,'package.json'))('playwright');
const api=new URL(process.env.SPATIAL_TEST_URL);
const base=new URL(process.env.SMOKE_BASE_URL??'http://127.0.0.1:4173');
assert.equal(api.origin,'http://127.0.0.1:54321');
assert.equal(base.origin,'http://127.0.0.1:4173');
const anon=process.env.SPATIAL_TEST_ANON_KEY,service=process.env.SPATIAL_TEST_SERVICE_KEY;
assert.ok(anon&&service);
async function request(path,body,token,key=anon){
 const r=await fetch(new URL(path,api),{method:'POST',headers:{apikey:key,...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
 const data=await r.json();assert.ok(r.ok,path+' HTTP '+r.status+' '+(data?.code??''));return data;
}
async function user(role){
 const email='browser-'+role+'-'+randomUUID()+'@example.com',password=randomUUID()+'!Aa9';
 await request('/auth/v1/admin/users',{email,password,email_confirm:true},service,service);
 const session=await request('/auth/v1/token?grant_type=password',{email,password});
 return {id:session.user.id,email,session:{...session,expires_at:Math.floor(Date.now()/1000)+session.expires_in}};
}
const rpc=(u,name,args)=>request('/rest/v1/rpc/'+name,args,u.session.access_token);
const args=(u,space)=>({p_actor_id:u.id,p_space_id:space});
const owner=await user('owner'),editor=await user('editor'),viewer=await user('viewer');
const space=await rpc(owner,'create_family_space',{p_name:'Browser smoke family'});
for(const [u,role] of [[editor,'editor'],[viewer,'viewer']]){
 const invite=await rpc(owner,'create_space_invite',{p_space_id:space,p_email:u.email,p_role:role});
 await rpc(u,'accept_space_invite',{p_token:invite.token});
}
const node=randomUUID(),item=randomUUID(),destination=randomUUID();
for(const [id,kind,name,parent] of [[node,'node','Browser drawer',null],[item,'item','Browser passport',node],[destination,'node','Browser shelf',null]]){
 await rpc(owner,'inventory_create',{...args(owner,space),p_operation_id:randomUUID(),p_entity_id:id,p_kind:kind,p_name:name,p_node_id:parent,p_quantity:1});
}
const read=()=>rpc(owner,'read_spatial_document',args(owner,space));
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errors=[];
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const ready=p=>p.getByText('Shared layout — server-acknowledged saves.',{exact:true}).waitFor();
async function open(u){
 const context=await browser.newContext({locale:'en-US',viewport:{width:1440,height:960},serviceWorkers:'block',
 storageState:{cookies:[],origins:[{origin:base.origin,localStorage:[{name:'sb-'+api.hostname.split('.')[0]+'-auth-token',value:JSON.stringify(u.session)}]}]}});
 const page=await context.newPage();page.setDefaultTimeout(25000);page.on('pageerror',e=>{errors.push(e.message);console.log('Browser exception: '+e.message);});
 await page.goto(base.origin+'/locations');
 await page.locator('#desktop-space-select').selectOption(space);
 await ready(page);
 await page.locator('strong').filter({hasText:/^Browser drawer$/}).waitFor();
 return {context,page};
}
async function revision(n){
 for(let i=0;i<50;i++){const doc=await read();if(doc?.revision===n)return doc;await new Promise(r=>setTimeout(r,100));}
 throw Error('Expected server revision '+n);
}
try{
 const a=await open(owner),p=a.page;
 await button(p,'Create layout').click();await revision(1);
 await button(p,'Add Room').click();await p.locator('input[name="name"]').fill('Browser bedroom');
 await button(p,'Save').click();await revision(2);await ready(p);
 assert.equal(await p.getByRole('heading',{name:'Shared spatial layout',exact:true}).count(),1,'exactly one workspace after room save');
 await p.getByLabel('Furniture template').waitFor().catch(async e=>{console.log('Room-save UI: '+(await p.locator('body').innerText()).slice(0,4000));console.log('Browser exceptions: '+JSON.stringify(errors));throw e;});
 await p.getByLabel('Furniture template').selectOption('nightstand-v1');
 await button(p,'Add Furniture').click();await p.locator('input[name="name"]').fill('Browser nightstand');
 await button(p,'Save').click();let doc=await revision(3);
 const furniture=doc.furniture[0],zone=doc.zones.find(z=>z.templateSlot==='drawer-1');
 assert.ok(zone);
 await p.getByLabel('Edit',{exact:true}).selectOption(zone.id);await button(p,'Edit').click();
 await p.locator('select[name="locationId"]').selectOption(node);await button(p,'Save').click();
 doc=await revision(4);assert.equal(doc.zones.find(z=>z.id===zone.id).locationId,node);
 console.log('PASS: owner created and bound cloud layout through production UI');
 const b=await open(editor),q=b.page;
 await button(q,'Build mode').click();await q.getByLabel('Edit',{exact:true}).selectOption(furniture.id);await button(q,'Edit').click();
 await q.locator('input[name="yaw"]').fill('30');
 await button(q,'Save').click();doc=await revision(5);assert.equal(doc.furniture[0].yawDegrees,30);
 await button(p,'Refresh layout').click();await ready(p);
 await p.getByLabel('Edit',{exact:true}).selectOption(furniture.id);await button(p,'Edit').click();
 assert.equal(await p.locator('input[name="yaw"]').inputValue(),'30');
 // Force a competing acknowledged server revision without replacing the open browser draft.
 await rpc(editor,'save_spatial_document',{...args(editor,space),p_expected_revision:5,p_document:{...doc,revision:6,name:'Competing edit'}});
 await p.locator('input[name="yaw"]').fill('60');await button(p,'Save').click();
 await p.getByText('Layout changed. Reopen the editor.',{exact:true}).waitFor();
 assert.equal(await button(p,'Save').isEnabled(),false);assert.equal((await read()).revision,6);
 await button(p,'Cancel').click();
 await button(p,'Keep server layout and archive draft').click();
 await ready(p);
 await p.getByRole('button',{name:'Download archived drafts (1)',exact:true}).waitFor();
 console.log('PASS: second account edit, pull refresh, stale draft conflict and retained archive');
 // A confirmed online session may stage one edit offline. Never modify the server until replay.
 await a.context.setOffline(true);
 await p.getByText('Offline. One layout edit can be saved on this device after loading the layout.',{exact:true}).waitFor();
 await p.getByLabel('Edit',{exact:true}).selectOption(furniture.id);await button(p,'Edit').click();
 await p.locator('input[name="yaw"]').fill('45');await button(p,'Save').click();
 await button(p,'Download draft copy').waitFor();
 assert.equal(await button(p,'Add Room').isEnabled(),false);
 assert.equal((await read()).revision,6);
 await a.context.setOffline(false);
 doc=await revision(7);assert.equal(doc.furniture[0].yawDegrees,45);
 await ready(p);
 console.log('PASS: durable offline stage and automatic reconnect replay');
 await a.context.setOffline(true);
 await p.getByText('Offline. One layout edit can be saved on this device after loading the layout.',{exact:true}).waitFor();
 await p.getByLabel('Edit',{exact:true}).selectOption(furniture.id);await button(p,'Edit').click();
 await p.locator('input[name="yaw"]').fill('75');await button(p,'Save').click();
 await button(p,'Download draft copy').waitFor();
 assert.equal((await read()).revision,7);
 // Close the page before any reconnect; only IndexedDB can retain the pending edit.
 await p.close();
 await a.context.setOffline(false);
 const restarted=await a.context.newPage();restarted.setDefaultTimeout(25000);
 restarted.on('pageerror',e=>errors.push(e.message));
 await restarted.goto(base.origin+'/locations');
 await restarted.locator('#desktop-space-select').selectOption(space);
 doc=await revision(8);assert.equal(doc.furniture[0].yawDegrees,75);
 await ready(restarted);
 await restarted.getByRole('button',{name:'Download archived drafts (1)',exact:true}).waitFor();
 console.log('PASS: pending edit survives page closure and replays after fresh authorization');
 // Seed an old durable draft whose new binding is no longer available. This is a
 // localhost-only fixture, not a production write bypass. The actual RPC rejects it.
 const invalid={id:randomUUID(),actorId:owner.id,spaceId:space,expectedRevision:8,createdAt:new Date().toISOString(),
  document:{...doc,revision:9,zones:doc.zones.map(z=>z.id===zone.id?{...z,locationId:randomUUID()}:z)}};
 const dbName='ayn-ashyai-cloud-v1:'+encodeURIComponent(api.origin)+':'+encodeURIComponent(owner.id);
 await restarted.evaluate(({dbName,invalid})=>new Promise((resolve,reject)=>{
  const req=indexedDB.open(dbName);
  req.onerror=()=>reject(req.error);
  req.onsuccess=()=>{
   const db=req.result,tx=db.transaction('spatialDrafts','readwrite');
   tx.objectStore('spatialDrafts').add(invalid);
   tx.oncomplete=()=>{db.close();resolve();};
   tx.onerror=()=>{db.close();reject(tx.error);};
   tx.onabort=()=>{db.close();reject(tx.error);};
  };
 }),{dbName,invalid});
 const response=restarted.waitForResponse(r=>r.url().endsWith('/rest/v1/rpc/save_spatial_document'));
 await button(restarted,'Refresh layout').click();
 assert.equal((await (await response).json()).code,'22023');
 const rejected=restarted.getByRole('status').filter({hasText:'The server rejected this edit.'});
 await rejected.waitFor();
 assert.equal((await read()).revision,8);
 let replayAttempts=0;
 restarted.on('request',r=>{if(r.url().endsWith('/rest/v1/rpc/save_spatial_document'))replayAttempts++;});
 await restarted.reload();
 await restarted.locator('#desktop-space-select').selectOption(space);
 await rejected.waitFor();
 assert.equal(replayAttempts,0,'rejected draft must not automatically replay after restart');
 await button(restarted,'Keep server layout and archive draft').click();
 await ready(restarted);
 await button(restarted,'Download archived drafts (2)').waitFor();
 assert.equal((await read()).revision,8);
 await button(restarted,'Build mode').click();
 await restarted.getByLabel('Edit',{exact:true}).selectOption(furniture.id);
 await button(restarted,'Edit').click();
 await restarted.locator('input[name="yaw"]').fill('90');await button(restarted,'Save').click();
 doc=await revision(9);assert.equal(doc.furniture[0].yawDegrees,90);
 console.log('PASS: real server validation rejection survives restart, archive preserves draft and editing resumes');
 const c=await open(viewer),v=c.page;
 assert.equal(await button(v,'Build mode').count(),0);
 await v.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Search',exact:true}).click();
 await v.getByRole('searchbox').fill('passport');
 await v.getByRole('link',{name:/Show on layout:.*Browser drawer/}).click();
 await v.getByText(/Located belonging:.*Browser passport/).waitFor();
 const panel=v.getByRole('region',{name:'Inventory panels'}).getByRole('article',{name:/Browser drawer/});
 await panel.getByText(/Browser passport/).waitFor();
 assert.ok(await panel.locator('.ring-accent').count());
 await button(v,'3D').click();
 await v.locator('canvas[aria-label="3D workspace"]').scrollIntoViewIfNeeded();
 await v.locator('canvas[data-render-state="ready"]').waitFor();
 const viewerReveal=v.locator('canvas[data-render-state="ready"][data-compartment-reveal="'+zone.id+'"]');
 await viewerReveal.waitFor();
 await button(v,'Docked panels').click();
 await button(v,'Close compartment preview').click();
 await viewerReveal.waitFor({state:'detached'});
 await v.locator('[aria-label="Linked storage zones"] button[data-spatial-drop-zone="'+zone.id+'"]').click();
 await viewerReveal.waitFor();
 assert.equal((await read()).revision,9);
 await panel.waitFor();await button(v,'2D').click();await panel.waitFor();
 await v.locator('[data-compartment-zone="'+zone.id+'"]').waitFor();
 console.log('PASS: read-only viewer compartment reveal and close without server mutation');
 assert.equal(await button(v,'Build mode').count(),0);
 console.log('PASS: viewer search, exact storage panel, WebGL and renderer switch');
 await v.locator('#desktop-space-select').selectOption({index:0});
 await ready(v);
 await v.locator('strong').filter({hasText:/^Browser drawer$/}).waitFor({state:'detached'});
 assert.equal(await v.getByText(/Located belonging:.*Browser passport/).count(),0);
 assert.equal(await v.locator('svg[aria-label="2D floor plan"]').count(),0);
 assert.equal(await v.locator('[data-compartment-zone]').count(),0);
 console.log('PASS: workspace switch clears previous layout, search intent and inventory window');
 // A second storage location is linked to a distinct room marker. The drop
 // must open confirmation, not change the allocation before approval.
 const targetZone=randomUUID();
 await rpc(owner,'save_spatial_document',{...args(owner,space),p_expected_revision:9,p_document:{...doc,revision:10,zones:[...doc.zones,{id:targetZone,name:'Drop shelf',kind:'ground',anchor:{kind:'room',roomId:doc.rooms[0].id},position:{x:2,y:0,z:2},locationId:destination}]}});
 await restarted.setViewportSize({width:1440,height:2600});
 await button(restarted,'Refresh layout').click();await ready(restarted);
 await button(restarted,'Inventory mode').click();
 await button(restarted,'Docked panels').click();
 const panelsOwner=restarted.getByRole('region',{name:'Inventory panels'});
 await panelsOwner.getByLabel('Choose location',{exact:true}).selectOption(node);
 await button(restarted,'Open').click();
 const sourcePanel=panelsOwner.getByRole('article',{name:'Browser drawer'});
 const handle=sourcePanel.getByRole('button',{name:'Drag or choose destination: Browser passport'});
 const marker=restarted.locator('svg[aria-label="2D floor plan"] [data-spatial-drop-zone="'+targetZone+'"]');
 await handle.scrollIntoViewIfNeeded();await marker.scrollIntoViewIfNeeded();
 const start=await handle.boundingBox(),end=await marker.boundingBox();assert.ok(start&&end);
 const startX=start.x+start.width/2,startY=start.y+start.height/2,endX=end.x+end.width/2,endY=end.y+end.height/2;
 const hit=(x,y)=>restarted.evaluate(({x,y})=>{const el=document.elementFromPoint(x,y);return {tag:el?.tagName,zone:el?.closest('[data-spatial-drop-zone]')?.getAttribute('data-spatial-drop-zone'),label:el?.closest('button')?.getAttribute('aria-label'),width:innerWidth,height:innerHeight};},{x,y});
 assert.equal((await hit(startX,startY)).label,'Drag or choose destination: Browser passport','source must be visible and hit-testable');
 assert.equal((await hit(endX,endY)).zone,targetZone,'destination must be visible and hit-testable');
 await restarted.mouse.move(start.x+start.width/2,start.y+start.height/2);
 await restarted.mouse.down();
 await restarted.mouse.move(start.x+start.width/2+12,start.y+start.height/2,{steps:3});
 await restarted.mouse.move(end.x+end.width/2,end.y+end.height/2,{steps:20});
 try{
  await restarted.locator('[data-world-drop-over="true"]').waitFor({timeout:5000});
 }catch(error){console.log('World drop pointer diagnostic:',await hit(endX,endY));throw error;}
 finally{await restarted.mouse.up();}
 await button(restarted,'Confirm move').waitFor();
 assert.equal(await panelsOwner.getByLabel('Destination',{exact:true}).inputValue(),destination);
 const inventory=()=>rpc(owner,'workspace_snapshot',args(owner,space));
 const stored=async()=> (await inventory()).items.find(i=>i.id===item).allocations;
 assert.equal((await stored())[0].nodeId,node);
 await button(restarted,'Confirm move').click();
 let moved=false;
 for(let i=0;i<50;i++){const allocations=await stored();if(allocations.some(a=>a.nodeId===destination&&a.quantity===1)){assert.equal(allocations.reduce((sum,a)=>sum+a.quantity,0),1);moved=true;break;}await new Promise(r=>setTimeout(r,100));}
 assert.equal(moved,true,'confirmed world transfer must reach server');
 console.log('PASS: real 2D marker drag opens quantity confirmation and preserves server allocation integrity');
 // Narrow layout retains the desktop window session; only presentation changes.
 await restarted.setViewportSize({width:390,height:844});
 await panelsOwner.getByLabel('Choose location',{exact:true}).selectOption(destination);
 await button(restarted,'Open').click();
 const switcher=panelsOwner.getByRole('group',{name:'Open inventory windows'});
 const shelf=panelsOwner.getByRole('article',{name:'Browser shelf'});
 await shelf.getByText('Browser passport',{exact:true}).waitFor();
 await sourcePanel.waitFor({state:'detached'});
 await switcher.getByRole('button',{name:'Show inventory panel: Browser drawer'}).click();
 await sourcePanel.waitFor();await shelf.waitFor({state:'detached'});
 await button(restarted,'Compare two').click();
 await shelf.waitFor();await sourcePanel.waitFor();
 await button(restarted,'Single panel').click();
 await shelf.waitFor({state:'detached'});
 await switcher.getByRole('button',{name:'Show inventory panel: Browser shelf'}).click();
 await shelf.waitFor();await sourcePanel.waitFor({state:'detached'});
 await shelf.getByRole('button',{name:'Drag or choose destination: Browser passport'}).click();
 await panelsOwner.getByLabel('Destination',{exact:true}).selectOption(node);
 assert.equal((await stored())[0].nodeId,destination);
 await button(restarted,'Confirm move').click();
 let returned=false;
 for(let i=0;i<50;i++){const allocations=await stored();if(allocations.some(a=>a.nodeId===node&&a.quantity===1)){assert.equal(allocations.reduce((sum,a)=>sum+a.quantity,0),1);returned=true;break;}await new Promise(r=>setTimeout(r,100));}
 assert.equal(returned,true,'mobile chooser must transfer to another open but hidden panel');
 // Actual canvas drag: identify rendered teal marker pixels in a composited
 // screenshot, then use pointer events. No scene internals or test-only picker.
 await restarted.setViewportSize({width:1440,height:2600});
 await restarted.getByLabel('Room',{exact:true}).selectOption(doc.rooms[0].id);
 await button(restarted,'3D').click();
 const canvas=restarted.locator('canvas[aria-label="3D workspace"][data-render-state="ready"]');
 await canvas.waitFor();
 await button(restarted,'Top view').click();
 await canvas.scrollIntoViewIfNeeded();
 await handle.scrollIntoViewIfNeeded();
 await restarted.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
 const canvasBounds=await canvas.boundingBox(),sourceBounds=await handle.boundingBox();
 assert.ok(canvasBounds&&sourceBounds);
 const png=await canvas.screenshot();
 const candidates=await restarted.evaluate(async data=>{
  const image=new Image();image.src='data:image/png;base64,'+data;await image.decode();
  const bitmap=document.createElement('canvas');bitmap.width=image.naturalWidth;bitmap.height=image.naturalHeight;
  const ctx=bitmap.getContext('2d');ctx.drawImage(image,0,0);
  const {width:w,height:h}=bitmap,pixels=ctx.getImageData(0,0,w,h).data;
  const mask=new Uint8Array(w*h);
  for(let i=0;i<mask.length;i++){const r=pixels[4*i],g=pixels[4*i+1],b=pixels[4*i+2];if(g>r+35&&b>r+35&&g>60&&Math.abs(g-b)<65)mask[i]=1;}
  const found=[];
  for(let i=0;i<mask.length;i++){
   if(mask[i]!==1)continue;
   const queue=[i];mask[i]=2;let sx=0,sy=0;
   for(let j=0;j<queue.length;j++){
    const v=queue[j],x=v%w,y=Math.floor(v/w);sx+=x;sy+=y;
    for(const next of [x>0?v-1:-1,x+1<w?v+1:-1,y>0?v-w:-1,y+1<h?v+w:-1]){
     if(next>=0&&mask[next]===1){mask[next]=2;queue.push(next);}
    }
   }
   if(queue.length>=5){const x=sx/queue.length,y=sy/queue.length;let nearest=queue[0],distance=Infinity;for(const v of queue){const dx=v%w-x,dy=Math.floor(v/w)-y,d=dx*dx+dy*dy;if(d<distance){nearest=v;distance=d;}}found.push({x:(nearest%w+0.5)/w,y:(Math.floor(nearest/w)+0.5)/h,size:queue.length});}
  }
  return found.sort((a,b)=>b.size-a.size).slice(0,20);
 },png.toString('base64'));
 assert.ok(candidates.length,'rendered authorized marker pixels must be visible');
 const currentCanvas=await canvas.boundingBox(),currentHandle=await handle.boundingBox();
 assert.ok(currentCanvas&&currentHandle);
 const sx=currentHandle.x+currentHandle.width/2,sy=currentHandle.y+currentHandle.height/2;
 assert.equal((await hit(sx,sy)).label,'Drag or choose destination: Browser passport');
 await restarted.mouse.move(sx,sy);await restarted.mouse.down();
 let accepted=false;
 try{
  await restarted.mouse.move(sx+12,sy,{steps:3});
  for(const candidate of candidates){
   const x=currentCanvas.x+candidate.x*currentCanvas.width,y=currentCanvas.y+candidate.y*currentCanvas.height;
   if((await hit(x,y)).tag!=='CANVAS')continue;
   await restarted.mouse.move(x,y,{steps:12});
   try{await restarted.locator('[data-world-drop-over="true"]').waitFor({timeout:700});accepted=true;break;}catch{}
  }
  assert.equal(accepted,true,'real canvas ray must resolve the linked destination');
 }finally{await restarted.mouse.up();}
 await button(restarted,'Confirm move').waitFor();
 assert.equal(await panelsOwner.getByLabel('Destination',{exact:true}).inputValue(),destination);
 assert.equal((await stored())[0].nodeId,node);
 await button(restarted,'Confirm move').click();
 for(let i=0;i<100;i++){if((await stored())[0].nodeId===destination)break;await new Promise(r=>setTimeout(r,100));}
 assert.equal((await stored())[0].nodeId,destination);
 await shelf.getByText('Browser passport',{exact:true}).waitFor();
 await shelf.getByRole('button',{name:'Drag or choose destination: Browser passport'}).click();
 await panelsOwner.getByLabel('Destination',{exact:true}).selectOption(node);
 await button(restarted,'Confirm move').click();
 for(let i=0;i<100;i++){if((await stored())[0].nodeId===node)break;await new Promise(r=>setTimeout(r,100));}
 assert.equal((await stored())[0].nodeId,node);
 await button(restarted,'2D').click();
 console.log('PASS: actual WebGL canvas ray drop opens confirmation, server moves exact allocation and returns it');

 await restarted.setViewportSize({width:1440,height:1100});
 await button(restarted,'Refresh layout').click();await ready(restarted);
 await button(restarted,'Build mode').click();
 await button(restarted,'Add opening').click();
 await restarted.getByLabel('Opening name',{exact:true}).fill('Cloud door');
 await restarted.getByLabel('Offset along wall (m)').fill('0.2');
 await button(restarted,'Save opening').click();
 doc=await revision(11);assert.equal(doc.openings[0].name,'Cloud door');
 await ready(restarted);
 await button(restarted,'Add opening').click();
 await restarted.getByLabel('Opening type').selectOption('window');
 await restarted.getByLabel('Opening name',{exact:true}).fill('Cloud window');
 await restarted.getByLabel('Offset along wall (m)').fill('1.5');
 await restarted.getByLabel('Opening height (m)').fill('0.7');
 await restarted.context().setOffline(true);
 await restarted.getByText('Offline. One layout edit can be saved on this device after loading the layout.',{exact:true}).waitFor();
 await button(restarted,'Save opening').click();
 await button(restarted,'Download draft copy').waitFor();
 assert.equal((await read()).revision,11);
 await restarted.context().setOffline(false);
 doc=await revision(12);
 assert.equal(doc.openings.length,2);assert.equal(doc.zones.find(z=>z.id===zone.id).locationId,node);
 await ready(restarted);
 await v.locator('#desktop-space-select').selectOption(space);await ready(v);
 await v.getByLabel('Room',{exact:true}).selectOption(doc.rooms[0].id);
 await v.locator('svg[aria-label="2D floor plan"] [data-spatial-opening]').first().waitFor();
 assert.equal(await v.locator('svg[aria-label="2D floor plan"] [data-spatial-opening]').count(),2);
 assert.equal(await button(v,'Add opening').count(),0);
 await button(restarted,'Inventory mode').click();
 await restarted.setViewportSize({width:390,height:844});
 console.log('PASS: cloud opening editor, offline replay, viewer read-only geometry and stable binding');
 // Real cloud customization: keep the existing linked slot, stage new geometry offline.
 await restarted.setViewportSize({width:1440,height:1100});
 await button(restarted,'Build mode').click();
 await restarted.getByLabel('Furniture to customize',{exact:true}).selectOption(furniture.id);
 await button(restarted,'Customize').click();
 await restarted.getByLabel('Furniture palette').selectOption('sage');
 await restarted.getByLabel('Subdivision count (drawers)',{exact:true}).fill('4');
 await restarted.context().setOffline(true);
 await restarted.getByText('Offline. One layout edit can be saved on this device after loading the layout.',{exact:true}).waitFor();
 await button(restarted,'Save customization').click();
 await button(restarted,'Download draft copy').waitFor();
 assert.equal((await read()).revision,12);
 await restarted.context().setOffline(false);
 doc=await revision(13);await ready(restarted);
 assert.deepEqual(doc.furniture.find(f=>f.id===furniture.id).customization,{palette:'sage',count:4});
 const fourth=doc.zones.find(z=>z.templateSlot==='drawer-4');
 assert.ok(fourth);assert.equal(fourth.locationId,null);
 assert.equal(doc.zones.find(z=>z.id===zone.id).locationId,node);
 await restarted.getByLabel('Edit',{exact:true}).selectOption(fourth.id);
 await button(restarted,'Edit').click();
 await restarted.locator('select[name="locationId"]').selectOption(destination);
 await button(restarted,'Save').click();await revision(14);await ready(restarted);
 await button(restarted,'Customize').click();
 await restarted.getByLabel('Subdivision count (drawers)',{exact:true}).fill('3');
 await button(restarted,'Save customization').click();
 await restarted.getByText('Could not customize. Check the count and unbind compartments to be removed first.',{exact:true}).waitFor();
 assert.equal((await read()).revision,14);
 await button(restarted,'Cancel customization').click();
 await restarted.getByLabel('Edit',{exact:true}).selectOption(fourth.id);await button(restarted,'Edit').click();
 await restarted.locator('select[name="locationId"]').selectOption('');
 await button(restarted,'Save').click();await revision(15);await ready(restarted);
 await button(restarted,'Customize').click();
 await restarted.getByLabel('Subdivision count (drawers)',{exact:true}).fill('3');
 await button(restarted,'Save customization').click();
 doc=await revision(16);await ready(restarted);
 assert.equal(doc.furniture.find(f=>f.id===furniture.id).customization.count,3);
 assert.ok(!doc.zones.some(z=>z.id===fourth.id));
 assert.equal(doc.zones.find(z=>z.id===zone.id).locationId,node);
 await button(v,'Refresh layout').click();await ready(v);
 await v.locator('svg[aria-label="2D floor plan"] polygon[fill="#9cae95"]').first().waitFor();
 assert.equal(await button(v,'Customize').count(),0);
 await button(restarted,'Inventory mode').click();
 await restarted.setViewportSize({width:390,height:844});
 console.log('PASS: cloud customization offline replay, explicit unbind before reduction, viewer palette and stable storage identity');
 // Hold a real authenticated read response, commit a newer server revision, then
 // send reconnect signals while the old response is still in flight.
 await restarted.setViewportSize({width:1440,height:1100});
 let releaseRead,arrivedRead;
 const held=new Promise(resolve=>{releaseRead=resolve;});
 const arrived=new Promise(resolve=>{arrivedRead=resolve;});
 let reads=0;
 const routePattern='**/rest/v1/rpc/read_spatial_document';
 const holdFirst=async route=>{
  reads++;
  if(reads!==1){await route.continue();return;}
  const response=await route.fetch();
  arrivedRead();
  await held;
  await route.fulfill({response});
 };
 await restarted.route(routePattern,holdFirst);
 try{
  await button(restarted,'Refresh layout').click();
  await Promise.race([arrived,new Promise((_,reject)=>setTimeout(()=>reject(Error('read not intercepted')),15000))]);
  await rpc(owner,'save_spatial_document',{...args(owner,space),p_expected_revision:16,p_document:{...doc,revision:17,rooms:doc.rooms.map((r,i)=>i===0?{...r,name:'Reconnect refresh fixture'}:r)}});
  await restarted.evaluate(()=>{for(let i=0;i<3;i++)window.dispatchEvent(new Event('online'));});
  releaseRead();
  await restarted.getByRole('option',{name:'Reconnect refresh fixture',exact:true}).first().waitFor({state:'attached'});
  await ready(restarted);
  assert.equal(reads,2,'busy reconnect signals must coalesce into one fresh read');
 }finally{releaseRead();await restarted.unroute(routePattern,holdFirst);}
 console.log('PASS: coalesced reconnect refresh reads newer layout after held response');
 // Actual owner creation, nested contents, offline move and confirmed viewer state.
 {
  const waitInventory=async predicate=>{
   for(let i=0;i<100;i++){const state=await inventory();if(predicate(state))return state;await new Promise(r=>setTimeout(r,100));}
   throw Error('Expected container inventory state');
  };
  const createBox=async(name,parent,type)=>{
   await restarted.getByLabel('Container name',{exact:true}).fill(name);
   await restarted.getByLabel('Container location',{exact:true}).selectOption(parent);
   await restarted.getByLabel('Container type',{exact:true}).selectOption(type);
   await button(restarted,'Save container').click();
   const state=await waitInventory(s=>s.items.some(i=>i.name===name));
   const created=state.items.find(i=>i.name===name);
   await restarted.getByLabel('Container location',{exact:true}).locator('option[value="'+created.containerNodeId+'"]').waitFor({state:'attached'});
   return created;
  };
  const outer=await createBox('Browser storage box',node,'box');
  const inner=await createBox('Browser nested bag',outer.containerNodeId,'bag');
  const nestedId=randomUUID();
  await rpc(owner,'inventory_create',{...args(owner,space),p_operation_id:randomUUID(),p_entity_id:nestedId,p_kind:'item',p_name:'Nested sweaters',p_node_id:inner.containerNodeId,p_quantity:5});
  await button(restarted,'Sync / refresh').click();
  await panelsOwner.getByLabel('Choose location').selectOption(node);await button(restarted,'Open').click();
  const boxHandle=sourcePanel.getByRole('button',{name:'Drag or choose destination: Browser storage box'});
  await boxHandle.waitFor();
  await panelsOwner.getByLabel('Choose location').selectOption(outer.containerNodeId);await button(restarted,'Open').click();
  const outerPanel=panelsOwner.getByRole('article',{name:/Browser storage box$/});
  await outerPanel.getByRole('button',{name:'Open contents',exact:true}).click();
  const innerPanel=panelsOwner.getByRole('article',{name:/Browser nested bag$/});
  await innerPanel.getByText('Nested sweaters',{exact:true}).waitFor();
  await panelsOwner.getByLabel('Choose location').selectOption(destination);await button(restarted,'Open').click();
  const before=await inventory();
  await restarted.context().setOffline(true);
  await restarted.getByText('Offline. One layout edit can be saved on this device after loading the layout.',{exact:true}).waitFor();
  await boxHandle.click();
  const choices=panelsOwner.getByLabel('Destination',{exact:true});
  assert.equal(await choices.locator('option[value="'+outer.containerNodeId+'"]').count(),0);
  assert.equal(await choices.locator('option[value="'+inner.containerNodeId+'"]').count(),0);
  await choices.selectOption(destination);
  assert.equal(await panelsOwner.getByLabel('Quantity to move').count(),0);
  await button(restarted,'Confirm move').click();
  await restarted.getByText(/Local changes awaiting confirmation/).waitFor();
  assert.deepEqual(await inventory(),before,'offline container command must not mutate server');
  await sourcePanel.getByText('Browser storage box',{exact:true}).waitFor();
  await restarted.context().setOffline(false);
  const after=await waitInventory(s=>s.nodes.some(n=>n.id===outer.containerNodeId&&n.parentId===destination));
  const movedBox=after.items.find(i=>i.id===outer.id);
  assert.equal(movedBox.allocations[0].nodeId,destination);
  assert.equal(movedBox.version,outer.version+1);
  for(const id of [inner.id,nestedId])assert.deepEqual(after.items.find(i=>i.id===id),before.items.find(i=>i.id===id));
  assert.deepEqual(after.nodes.find(n=>n.id===inner.containerNodeId),before.nodes.find(n=>n.id===inner.containerNodeId));
  await shelf.getByText('Browser storage box',{exact:true}).waitFor();
  await innerPanel.getByText('Nested sweaters',{exact:true}).waitFor();
  assert.match(await innerPanel.getAttribute('aria-label'),/Browser shelf.*Browser storage box.*Browser nested bag/);
  await button(v,'Sync / refresh').click();
  await v.getByRole('region',{name:'Inventory panels'}).getByLabel('Choose location').selectOption(destination);await button(v,'Open').click();
  await v.getByRole('article',{name:'Browser shelf'}).getByText('Browser storage box',{exact:true}).waitFor();
  assert.equal(await button(v,'Save container').count(),0);
  assert.equal(await v.getByRole('button',{name:'Drag or choose destination: Browser storage box'}).count(),0);
  assert.equal((await read()).revision,17,'container inventory movement must not edit layout');
  console.log('PASS: cloud container creation, nested contents, offline queue replay, unchanged descendants and viewer read-only');

  // Explicit ground marker and portable model fixture, using the real authenticated layout RPC.
  const floorId=randomUUID();
  await rpc(owner,'inventory_create',{...args(owner,space),p_operation_id:randomUUID(),p_entity_id:floorId,p_kind:'node',p_name:'Browser relocation floor',p_node_id:null,p_quantity:1});
  const old=await read();
  const room={id:'relocation-room',name:'Relocation room',origin:{x:6,z:0},dimensions:{width:4,depth:4,height:3}};
  const portable={id:'portable-browser-box',name:'Portable browser box',roomId:old.rooms[0].id,templateId:'box-v1',position:{x:1,y:0,z:1},dimensions:{width:0.5,depth:0.35,height:0.3},yawDegrees:30};
  const authored=await rpc(owner,'save_spatial_document',{...args(owner,space),p_expected_revision:old.revision,p_document:{...old,revision:old.revision+1,rooms:[...old.rooms,room],furniture:[...old.furniture,portable],zones:[...old.zones,
   {id:'portable-browser-inside',name:'Inside box',kind:'interior',anchor:{kind:'furniture',furnitureId:portable.id},position:{x:0,y:0.15,z:0},locationId:outer.containerNodeId},
   {id:'portable-browser-floor',name:'Relocation ground',kind:'ground',anchor:{kind:'room',roomId:room.id},position:{x:2,y:0,z:2},locationId:floorId}
  ]}});
  await restarted.setViewportSize({width:1440,height:1100});
  await button(restarted,'Sync / refresh').click();
  await restarted.getByLabel('Container location',{exact:true}).locator('option[value="'+floorId+'"]').waitFor({state:'attached'});
  await button(restarted,'Refresh layout').click();await ready(restarted);
  await restarted.getByLabel('Relocation container').selectOption(outer.id);
  await restarted.getByLabel('Relocation destination').selectOption('portable-browser-floor');
  const pre=await inventory();
  await restarted.context().setOffline(true);
  await restarted.getByText('Offline. One layout edit can be saved on this device after loading the layout.',{exact:true}).waitFor();
  await button(restarted,'Review relocation').click();
  await button(restarted,'Cancel relocation').click();
  assert.deepEqual(await inventory(),pre);
  assert.deepEqual(await read(),authored);
  await button(restarted,'Review relocation').click();
  await button(restarted,'Confirm relocation').click();
  await restarted.getByText(/Local changes awaiting confirmation/).waitFor();
  assert.deepEqual(await inventory(),pre,'offline relocation must not mutate server inventory');
  assert.deepEqual(await read(),authored,'offline relocation must not mutate server layout');
  await shelf.getByText('Browser storage box',{exact:true}).waitFor();
  await restarted.context().setOffline(false);
  const finalDoc=await revision(authored.revision+1);
  const finalInventory=await waitInventory(s=>s.nodes.some(n=>n.id===outer.containerNodeId&&n.parentId===floorId));
  assert.equal(finalDoc.furniture.find(f=>f.id===portable.id).roomId,room.id);
  assert.deepEqual(finalDoc.furniture.find(f=>f.id===portable.id).position,{x:2,y:0,z:2});
  assert.deepEqual(finalDoc.zones,authored.zones);
  assert.equal(finalInventory.items.find(i=>i.id===outer.id).allocations[0].nodeId,floorId);
  for(const id of [inner.id,nestedId])assert.deepEqual(finalInventory.items.find(i=>i.id===id),pre.items.find(i=>i.id===id));
  await ready(restarted);
  await restarted.getByRole('option',{name:'Relocation room',exact:true}).first().waitFor({state:'attached'});
  await restarted.getByText(/Local changes awaiting confirmation/).waitFor({state:'detached'});
  await button(v,'Sync / refresh').click();await button(v,'Refresh layout').click();await ready(v);
  assert.equal(await v.getByLabel('Relocation container').count(),0);
  console.log('PASS: actual cloud relocation UI, cancel, offline durable command, reconnect and confirmed model/inventory, viewer read-only');
  // Existing unrelated box can move even with a trip; planned nested content protects the portable ancestor.
  const unrelatedItem=randomUUID(),unrelatedNode=randomUUID();
  await rpc(owner,'inventory_create_container',{...args(owner,space),p_operation_id:randomUUID(),p_item_id:unrelatedItem,p_container_node_id:unrelatedNode,p_name:'Trip-independent box',p_parent_id:destination,p_type:'box'});
  const tripId=randomUUID();
  const tripCommand=command=>rpc(owner,'travel_command',{...args(owner,space),p_operation_id:randomUUID(),p_command:{tripId,...command}});
  assert.equal((await tripCommand({kind:'trip',name:'Browser trip',destination:'Away',departureDate:'2027-01-01',returnDate:null})).status,'ok');
  assert.equal((await tripCommand({kind:'plan',entryId:randomUUID(),itemId:nestedId,quantity:1})).status,'ok');
  await button(restarted,'Sync / refresh').click();
  await shelf.getByText('Trip-independent box',{exact:true}).waitFor();
  assert.equal(await restarted.getByLabel('Relocation container').locator('option[value="'+outer.id+'"]').count(),0);
  const baselineTrip=await inventory();
  await shelf.getByRole('button',{name:'Drag or choose destination: Trip-independent box'}).click();
  await panelsOwner.getByLabel('Destination',{exact:true}).selectOption(node);
  await button(restarted,'Confirm move').click();
  const tripMoved=await waitInventory(s=>s.nodes.some(n=>n.id===unrelatedNode&&n.parentId===node));
  assert.deepEqual(tripMoved.trips,baselineTrip.trips);
  assert.deepEqual(tripMoved.items.find(i=>i.id===nestedId),baselineTrip.items.find(i=>i.id===nestedId));
  assert.deepEqual(await read(),finalDoc);
  assert.equal(await button(restarted,'Save container').isDisabled(),true);
  console.log('PASS: cloud trip-scoped UI permits unrelated container and hides protected relocation');

 }

 // Finalized photo removal uses real authenticated bytes and the explicit confirmation UI.
 const photoId=randomUUID(),jpeg=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAIAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAP/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/ALAFCv/Z','base64');
 const pair=await rpc(owner,'photo_reserve_pair',{...args(owner,space),p_item_id:item,p_photo_id:photoId,p_byte_size:jpeg.length,p_thumb_byte_size:jpeg.length});
 for(const path of [pair.path,pair.thumbPath]){
  const response=await fetch(new URL('/storage/v1/object/space-photos/'+path,api),{method:'POST',headers:{apikey:anon,Authorization:'Bearer '+owner.session.access_token,'Content-Type':'image/jpeg','x-upsert':'false'},body:jpeg});assert.ok(response.ok,'Fixture upload '+response.status);await response.arrayBuffer();
 }
 assert.equal((await rpc(owner,'photo_finalize',{...args(owner,space),p_photo_id:photoId})).status,'ready');
 const photoList=u=>rpc(u,'photo_list',{...args(u,space),p_item_id:item});
 await v.goto(base.origin+'/items/'+item);await v.locator('#desktop-space-select').selectOption(space);await v.getByRole('button',{name:'View photo 1',exact:true}).waitFor();
 assert.equal(await button(v,'Remove photo').count(),0);
 await restarted.goto(base.origin+'/items/'+item);await restarted.locator('#desktop-space-select').selectOption(space);await button(restarted,'Remove photo').waitFor();
 await button(restarted,'Remove photo').click();await button(restarted,'Cancel removal').click();
 assert.equal((await photoList(owner)).length,1,'cancel confirmation does not revoke');
 await button(restarted,'Remove photo').click();await button(restarted,'Confirm photo removal').click();
 await restarted.getByText('No photos',{exact:true}).waitFor();assert.equal((await photoList(owner)).length,0);
 await button(v,'Refresh photos').click();await v.getByText('No photos',{exact:true}).waitFor();
 // Queue a real browser-generated image while offline, cancel before replay, then reconnect.
 await restarted.context().setOffline(true);
 const imageBytes=await restarted.evaluate(()=>{const c=document.createElement('canvas');c.width=32;c.height=32;const ctx=c.getContext('2d');ctx.fillStyle='red';ctx.fillRect(0,0,32,32);return c.toDataURL('image/png').split(',')[1];});
 await restarted.getByLabel('Select image (JPEG, PNG or other supported format)').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(imageBytes,'base64')});
 await button(restarted,'Cancel photo upload').waitFor();
 await button(restarted,'Cancel photo upload').click();await button(restarted,'Confirm upload cancellation').click();
 await restarted.getByText('Upload cancellation awaiting sync',{exact:true}).waitFor();
 assert.equal((await photoList(owner)).length,0);
 await restarted.context().setOffline(false);
 await restarted.getByText('Upload cancellation awaiting sync',{exact:true}).waitFor({state:'detached'});
 await restarted.getByText(/Local changes awaiting confirmation/).waitFor({state:'detached'});
 assert.equal((await photoList(owner)).length,0,'cancelled queued photo was not uploaded');
 console.log('PASS: durable offline photo cancellation and reconnect without uploading');

 // Server-confirmed deletion: local durable intent does not hide the item before acknowledgment.
 const deletionId=randomUUID();
 await rpc(owner,'inventory_create',{...args(owner,space),p_operation_id:randomUUID(),p_entity_id:deletionId,p_kind:'item',p_name:'Browser deletion fixture',p_node_id:destination,p_quantity:2});
 const deletionPhotoId=randomUUID();
 const deletionPair=await rpc(owner,'photo_reserve_pair',{...args(owner,space),p_item_id:deletionId,p_photo_id:deletionPhotoId,p_byte_size:jpeg.length,p_thumb_byte_size:jpeg.length});
 for(const path of [deletionPair.path,deletionPair.thumbPath]){
  const response=await fetch(new URL('/storage/v1/object/space-photos/'+path,api),{method:'POST',headers:{apikey:anon,Authorization:'Bearer '+owner.session.access_token,'Content-Type':'image/jpeg','x-upsert':'false'},body:jpeg});assert.ok(response.ok);await response.arrayBuffer();
 }
 assert.equal((await rpc(owner,'photo_finalize',{...args(owner,space),p_photo_id:deletionPhotoId})).status,'ready');
 const deletionSnapshot=()=>rpc(owner,'workspace_snapshot',args(owner,space));
 await v.goto(base.origin+'/items/'+deletionId);await v.locator('#desktop-space-select').selectOption(space);await v.getByRole('button',{name:'View photo 1',exact:true}).waitFor();
 assert.equal(await button(v,'Delete').count(),0);
 await restarted.goto(base.origin+'/items/'+deletionId);await restarted.locator('#desktop-space-select').selectOption(space);await button(restarted,'Delete').waitFor();
 await button(restarted,'Delete').click();await restarted.getByRole('dialog').getByRole('button',{name:'Cancel',exact:true}).click();
 assert.ok((await deletionSnapshot()).items.some(i=>i.id===deletionId));
 await restarted.context().setOffline(true);
 await button(restarted,'Delete').click();await restarted.getByRole('dialog').getByRole('button',{name:'Delete',exact:true}).click();
 await restarted.getByText(/Local changes awaiting confirmation/).waitFor();
 assert.ok((await deletionSnapshot()).items.some(i=>i.id===deletionId),'offline intent not sent');
 assert.ok(await button(restarted,'Delete').isDisabled(),'queued deletion blocks repeated action');
 await restarted.context().setOffline(false);
 await restarted.getByText(/Local changes awaiting confirmation/).waitFor({state:'detached'});
 assert.ok(!(await deletionSnapshot()).items.some(i=>i.id===deletionId),'server confirms deletion');
 await button(v,'Sync / refresh').click();await v.getByRole('button',{name:'View photo 1',exact:true}).waitFor({state:'detached'});
 for(const path of [deletionPair.path,deletionPair.thumbPath]){const response=await fetch(new URL('/storage/v1/object/authenticated/space-photos/'+path,api),{headers:{apikey:anon,Authorization:'Bearer '+viewer.session.access_token}});assert.ok(!response.ok,'revoked bytes inaccessible');await response.arrayBuffer();}
 console.log('PASS: cloud ordinary deletion UI, cancel, offline durable intent, server confirmation and viewer refresh');
 await restarted.goto(base.origin+'/locations');await restarted.locator('#desktop-space-select').selectOption(space);await ready(restarted);
 console.log('PASS: ready photo removal confirmation, viewer denial, server receipt and refreshed list');
 await restarted.setViewportSize({width:390,height:844});
 await restarted.getByRole('button',{name:'التبديل إلى العربية'}).filter({visible:true}).click();
 await restarted.waitForFunction(()=>document.documentElement.dir==='rtl');
 assert.equal(await restarted.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'mobile RTL overflow');
 console.log('PASS: narrow single/compare panels, hidden destination transfer, and RTL width');

 assert.deepEqual(errors,[]);
}finally{await browser.close();}
