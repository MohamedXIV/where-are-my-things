import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';

const require=createRequire(join(process.env.SMOKE_NODE_MODULES,'package.json'));
const {chromium}=require('playwright');
const base=process.env.SMOKE_BASE_URL??'http://127.0.0.1:4173';
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const context=await browser.newContext({viewport:{width:1440,height:960},locale:'en-US',serviceWorkers:'block'});
const page=await context.newPage();
page.setDefaultTimeout(15000);
const errors=[];
page.on('console',m=>{if(m.type()==='warning'||m.type()==='error')console.log('Browser '+m.type()+': '+m.text());});
page.on('pageerror',error=>errors.push(error.message));
const button=(label,p=page)=>p.getByRole('button',{name:label,exact:true});
const wait=async(p,predicate)=>p.waitForFunction(predicate,undefined,{timeout:15000});
async function readLayout(p=page){
 return p.evaluate(()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('AynAshyaiOfflineDB');
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{
   const db=open.result;
   const tx=db.transaction('spatialDocuments','readonly');
   const req=tx.objectStore('spatialDocuments').getAll();
   req.onsuccess=()=>resolve(req.result[0]??null);
   req.onerror=()=>reject(req.error);
   tx.oncomplete=()=>db.close();
  };
 }));
}
async function readWorkspace(spaceId){
 return page.evaluate(async spaceId=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('AynAshyaiOfflineDB');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  const names=['spaces','nodes','belongings','movements','trips','packingTemplates','spatialDocuments'];
  try{
   return await new Promise((resolve,reject)=>{
    const tx=db.transaction(names,'readonly'),rows={};
    for(const name of names){
     const r=tx.objectStore(name).getAll();
     r.onsuccess=()=>{rows[name]=r.result.filter(row=>name==='spaces'?row.id===spaceId:row.spaceId===spaceId);};
    }
    tx.oncomplete=()=>resolve(rows);tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
   });
  }finally{db.close();}
 },spaceId);
}
async function revision(n,p=page){
 await p.waitForFunction(async n=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('AynAshyaiOfflineDB');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{return await new Promise((resolve,reject)=>{const r=db.transaction('spatialDocuments').objectStore('spatialDocuments').getAll();r.onsuccess=()=>resolve(r.result[0]?.revision===n);r.onerror=()=>reject(r.error);});}finally{db.close();}
 },n);
}
try{
 await page.goto(base);
 await button('Explore sample data').click();
 await page.locator('#desktop-space-select').waitFor();
 await page.locator('#desktop-space-select').selectOption('space-family-cairo');
 await page.goto(base+'/locations');
 await button('Create layout').click();
 await button('Add Room').click();
 await page.locator('input[name="name"]').fill('Smoke bedroom');
 await button('Save').click();
 await revision(2);
 await page.getByLabel('Furniture template').selectOption('nightstand-v1');
 await button('Add Furniture').click();
 await page.locator('input[name="name"]').fill('Smoke nightstand');
 await page.locator('input[name="x"]').fill('2');
 await page.locator('input[name="z"]').fill('1.5');
 await button('Save').click();
 await revision(3);
 let doc=await readLayout();
 const furniture=doc.furniture[0],zone=doc.zones.find(z=>z.templateSlot==='drawer-1');
 assert.ok(zone);
 await page.getByLabel('Edit',{exact:true}).selectOption(zone.id);
 await button('Edit').click();
 await page.locator('select[name="locationId"]').selectOption('node-bedside-d1');
 await button('Save').click();
 await revision(4);
 console.log('PASS: create room and template, link generated drawer in real IndexedDB');
 // Two live pages with an open draft, then a competing successful edit.
 const peer=await context.newPage();
 peer.on('pageerror',error=>errors.push(error.message));
 await peer.goto(base+'/locations');
 await button('Build mode',peer).click();
 await peer.getByLabel('Edit',{exact:true}).selectOption(furniture.id);
 await button('Edit',peer).click();
 await button('Visual furniture editor').click();
 await page.getByLabel('Furniture',{exact:true}).selectOption(furniture.id);
 await button('Rotate +15°').click();
 await button('Width +').click();
 await button('Save changes').click();
 await revision(5);
 await peer.getByText('Layout changed. Reopen the editor.',{exact:true}).waitFor();
 assert.equal(await button('Save',peer).isEnabled(),false);
 await peer.close();
 doc=await readLayout();
 assert.equal(doc.furniture[0].yawDegrees,15);
 assert.ok(Math.abs(doc.furniture[0].dimensions.width-0.5)<1e-9);
 assert.equal(doc.zones.find(z=>z.id===zone.id).locationId,'node-bedside-d1');
 console.log('PASS: graphical edit and two-tab stale draft protection');
 await page.locator('section').filter({has:page.getByRole('heading',{name:'Spatial layout (local)',exact:true})}).getByLabel('Room',{exact:true}).selectOption(doc.rooms[0].id);
 await button('3D').click();
 await page.getByLabel('3D furniture selection').selectOption(furniture.id);
 await page.locator('canvas[aria-label="3D workspace"]').scrollIntoViewIfNeeded();
 await page.locator('canvas[aria-label="3D workspace"]').scrollIntoViewIfNeeded();
 await page.locator('canvas[data-render-state="ready"][data-gizmo="move"]').waitFor().catch(async error=>{console.log('3D state:',await page.locator('canvas[aria-label="3D workspace"]').evaluate(el=>({...el.dataset})));throw error;});
 await button('Move +X').click();
 await button('Discard 3D edit').click();
 assert.equal((await readLayout()).revision,5);
 await page.locator('canvas[aria-label="3D workspace"]').scrollIntoViewIfNeeded();
 await page.locator('canvas[data-render-state="ready"][data-gizmo="move"]').waitFor();
 await button('Move +X').click();
 await button('Rotate gizmo').click();
 await page.locator('canvas[aria-label="3D workspace"]').scrollIntoViewIfNeeded();
 await page.locator('canvas[data-render-state="ready"][data-gizmo="rotate"]').waitFor();
 await button('Turn +15°').click();
 await button('Save 3D edit').click();
 await revision(6);
 const changed=await readLayout();
 assert.ok(Math.abs(changed.furniture[0].position.x-doc.furniture[0].position.x-0.05)<1e-6);
 assert.equal(changed.furniture[0].yawDegrees,30);
 assert.equal(changed.zones.find(z=>z.id===zone.id).locationId,'node-bedside-d1');
 await button('2D').click();
 console.log('PASS: 3D gizmo attachment, accessible preview, discard and persisted shared transform');
 await page.goto(base+'/search?q=passport');
 const show=page.getByRole('link',{name:/Show on layout:.*First Drawer/});
 await show.first().click();
 await page.getByText(/Located belonging:.*Passport/).waitFor();
 const panels=page.getByRole('region',{name:'Inventory panels'});
 const panel=panels.getByRole('article',{name:/First Drawer/});
 await panel.waitFor();
 await panel.getByText(/Family Passports & Travel Pouch/).waitFor();
 assert.equal(await panel.locator('.ring-accent').count()>0,true);
 await page.locator('svg[aria-label="2D floor plan"]').waitFor();
 console.log('PASS: search route opens exact drawer and highlights matching item');
 await button('3D').click();
 await page.locator('canvas[aria-label="3D workspace"]').waitFor();
 await page.locator('canvas[aria-label="3D workspace"]').scrollIntoViewIfNeeded();
 await button('Reset camera').waitFor();
 await page.waitForFunction(()=>{const canvas=document.querySelector('canvas[aria-label="3D workspace"]');return canvas&&canvas.width>0&&canvas.height>0;});
 await page.locator('canvas[data-render-state="ready"]').waitFor();
 assert.equal(await button('Return to 2D').count(),0,'WebGL renderer fell back');
 assert.equal(await button('Reset camera').isEnabled(),true);
 await button('Docked panels').click();
 const revealed=page.locator('canvas[data-render-state="ready"][data-compartment-reveal="'+zone.id+'"]');
 await revealed.waitFor();
 await page.locator('[data-compartment-zone="'+zone.id+'"]').waitFor();
 await button('Close compartment preview').click();
 await revealed.waitFor({state:'detached'});
 await panel.waitFor();
 await page.locator('[aria-label="Linked storage zones"] button[data-spatial-drop-zone="'+zone.id+'"]').click();
 await revealed.waitFor();
 assert.equal((await readLayout()).revision,6,'preview must not save the layout');
 console.log('PASS: search drawer reveal, close and exact marker re-open without layout writes');
 await button('Orbit camera left').click();
 await button('Orbit camera right').click();
 await button('Top view').click();
 await button('Reset camera').click();
 await page.locator('canvas[data-render-state="ready"]').waitFor();
 assert.equal(await button('Return to 2D').count(),0);
 console.log('PASS: orbit, top view and reset controls preserve the WebGL workspace');
 await panel.waitFor();
 await button('2D').click();
 await panel.waitFor();
 await page.locator('[data-compartment-zone="'+zone.id+'"]').waitFor();
 console.log('PASS: Chromium software WebGL canvas and retained inventory window across renderer switch');
 await page.reload();
 await revision(6);
 await button('Build mode').click();
 await page.getByLabel('Edit',{exact:true}).selectOption(furniture.id);
 await button('Edit').click();
 assert.equal(await page.locator('input[name="yaw"]').inputValue(),'30');
 await button('Cancel').click();
 await button('Inventory mode').click();
 // Add a door and window through local build controls before exporting the layout.
 await button('Build mode').click();
 await button('Add opening').click();
 await page.getByLabel('Opening name',{exact:true}).fill('Smoke door');
 await page.getByLabel('Offset along wall (m)').fill('0.2');
 await button('Save opening').click();await revision(7);
 await button('Add opening').click();
 await page.getByLabel('Opening type').selectOption('window');
 await page.getByLabel('Opening name',{exact:true}).fill('Smoke window');
 await page.getByLabel('Offset along wall (m)').fill('1.5');
 await page.getByLabel('Opening height (m)').fill('0.7');
 await button('Save opening').click();await revision(8);
 const withOpenings=await readLayout();
 assert.equal(withOpenings.openings.length,2);
 // Search previously focused the nightstand, including after reload. Openings
 // intentionally do not appear in furniture-only focus.
 await button('2D').click();
 await page.locator('section').filter({has:page.getByRole('heading',{name:'Spatial layout (local)',exact:true})}).getByLabel('Room',{exact:true}).selectOption(withOpenings.rooms[0].id);
 const openingMarkers=page.locator('svg[aria-label="2D floor plan"] [data-spatial-opening]');
 await openingMarkers.first().waitFor();
 assert.equal(await page.locator('svg[aria-label="2D floor plan"] [data-spatial-opening]').count(),2);
 await button('Inventory mode').click();
 console.log('PASS: local door and window editing, shared persisted geometry and floor-plan symbols');
 // Customize a nightstand, preserve the linked drawer, and reject bound removal.
 await button('Build mode').click();
 await page.getByLabel('Furniture to customize',{exact:true}).selectOption(furniture.id);
 await button('Customize').click();
 await page.getByLabel('Furniture palette').selectOption('sage');
 await page.getByLabel('Subdivision count (drawers)',{exact:true}).fill('4');
 await button('Save customization').click();await revision(9);
 let customized=await readLayout();
 assert.equal(customized.furniture[0].customization.count,4);
 assert.equal(customized.furniture[0].customization.palette,'sage');
 assert.equal(customized.zones.find(z=>z.id===zone.id).locationId,'node-bedside-d1');
 const extra=customized.zones.find(z=>z.templateSlot==='drawer-4');
 assert.ok(extra);assert.equal(extra.locationId,null);
 await page.getByLabel('Edit',{exact:true}).selectOption(extra.id);await button('Edit').click();
 await page.locator('select[name="locationId"]').selectOption('node-bedside-d1');
 await button('Save').click();await revision(10);
 await button('Customize').click();
 await page.getByLabel('Subdivision count (drawers)',{exact:true}).fill('3');
 await button('Save customization').click();
 await page.getByText('Could not customize. Check the count and unbind compartments to be removed first.',{exact:true}).waitFor();
 assert.equal((await readLayout()).revision,10);
 await button('Cancel customization').click();
 await page.getByLabel('Edit',{exact:true}).selectOption(extra.id);await button('Edit').click();
 await page.locator('select[name="locationId"]').selectOption('');
 await button('Save').click();await revision(11);
 await button('Customize').click();
 await page.getByLabel('Subdivision count (drawers)',{exact:true}).fill('3');
 await button('Save customization').click();await revision(12);
 customized=await readLayout();
 assert.equal(customized.furniture[0].customization.count,3);
 assert.ok(!customized.zones.some(z=>z.id===extra.id));
 assert.equal(customized.zones.find(z=>z.id===zone.id).locationId,'node-bedside-d1');
 await button('Inventory mode').click();
 await page.locator('svg[aria-label="2D floor plan"] polygon[fill="#9cae95"]').first().waitFor();
 await button('3D').click();
 await page.locator('canvas[aria-label="3D workspace"]').scrollIntoViewIfNeeded();
 await page.locator('canvas[data-render-state="ready"]').waitFor();
 assert.equal(await button('Return to 2D').count(),0);
 await button('2D').click();
 console.log('PASS: furniture palette and subdivisions, linked removal denied until explicit unbinding, 2D and WebGL rendering');
 // Real UI ZIP export/import after editing the shared spatial document.
 const originalId='space-family-cairo',original=await readWorkspace(originalId);
 const originalItem=original.belongings.find(b=>b.id==='item-passport-pouch');
 assert.ok(originalItem?.photos.length);
 await page.goto(base+'/settings');
 const downloadPromise=page.waitForEvent('download');
 await button('Export ZIP Backup').click();
 const backup=await downloadPromise;
 assert.ok(backup.suggestedFilename().endsWith('.zip'));
 const backupPath=await backup.path();
 assert.ok(backupPath);
 await page.getByText('Backup ZIP downloaded',{exact:true}).waitFor();
 const input=page.locator('input[type="file"][accept=".zip,application/zip"]');
 await input.setInputFiles(backupPath);
 await page.getByText('Restored into a new workspace. Existing data was not changed.',{exact:true}).waitFor();
 await page.waitForFunction(()=>{const el=document.querySelector('#desktop-space-select');return !!el?.value&&el.value!=='space-family-cairo'&&el.selectedOptions[0]?.textContent.includes('(restored)');});
 const restoredId=await page.locator('#desktop-space-select').inputValue();
 assert.ok(restoredId&&restoredId!==originalId);
 const restored=await readWorkspace(restoredId);
 assert.deepEqual(await readWorkspace(originalId),original,'original workspace must remain byte-equivalent as records');
 for(const key of Object.keys(original))assert.equal(restored[key].length,original[key].length,key+' count');
 assert.equal(restored.spaces[0].isPersonal,true);
 assert.equal(restored.spaces[0].members.length,1);
 assert.equal(restored.spaces[0].members[0].role,'owner');
 assert.deepEqual(restored.spaces[0].invitations,[]);
 const restoredDoc=restored.spatialDocuments[0];
 assert.equal(restoredDoc.revision,1);
 assert.notEqual(restoredDoc.id,original.spatialDocuments[0].id);
 assert.equal(restoredDoc.furniture[0].yawDegrees,30);
 assert.equal(restoredDoc.openings.length,2);
 assert.deepEqual(restoredDoc.furniture[0].customization,{count:3,palette:'sage'});
 assert.equal(restoredDoc.zones.filter(z=>z.templateSlot?.startsWith('drawer-')).length,3);
 for(const opening of restoredDoc.openings){assert.ok(restoredDoc.rooms.some(r=>r.id===opening.roomId));assert.ok(!withOpenings.openings.some(o=>o.id===opening.id));}
 const restoredZone=restoredDoc.zones.find(z=>z.templateSlot==='drawer-1');
 const restoredNode=restored.nodes.find(n=>n.id===restoredZone.locationId);
 assert.equal(restoredNode.name,original.nodes.find(n=>n.id==='node-bedside-d1').name);
 assert.notEqual(restoredNode.id,'node-bedside-d1');
 const restoredItem=restored.belongings.find(b=>b.name===originalItem.name);
 assert.ok(restoredItem);
 assert.notEqual(restoredItem.id,originalItem.id);
 assert.equal(restoredItem.allocations.reduce((s,a)=>s+a.quantity,0),originalItem.allocations.reduce((s,a)=>s+a.quantity,0));
 assert.ok(restoredItem.allocations.some(a=>a.nodeId===restoredNode.id));
 assert.equal(restoredItem.photos.length,originalItem.photos.length);
 assert.ok(restoredItem.photos[0].dataUrl.startsWith('data:image/'));
 const matchingBytes=await page.evaluate(async ({before,after})=>{
  const [a,b]=await Promise.all([fetch(before).then(r=>r.arrayBuffer()),fetch(after).then(r=>r.arrayBuffer())]);
  const x=new Uint8Array(a),y=new Uint8Array(b);
  const img=new Image();img.src=after;await img.decode();
  return x.length===y.length&&x.every((v,i)=>v===y[i])&&img.naturalWidth>0;
 },{before:originalItem.photos[0].dataUrl,after:restoredItem.photos[0].dataUrl});
 assert.equal(matchingBytes,true,'restored image must decode and match original binary bytes');
 const spaceCount=await page.locator('#desktop-space-select option').count();
 await input.setInputFiles({name:'invalid.zip',mimeType:'application/zip',buffer:Buffer.from('invalid archive')});
 await page.getByText('Could not restore the backup. Existing data was not changed.',{exact:true}).waitFor();
 assert.equal(await page.locator('#desktop-space-select option').count(),spaceCount);
 assert.equal(await page.locator('#desktop-space-select').inputValue(),restoredId);
 assert.deepEqual(await readWorkspace(restoredId),restored);
 assert.deepEqual(await readWorkspace(originalId),original);
 console.log('PASS: real ZIP export/import, original data preserved, restored spatial bindings and photo bytes, malformed archive rejected');
 // A synthetic trip-free fixture in an isolated workspace exercises the actual panel writer.
 const fixtureId='container-smoke-space';
 const sample=original.belongings.find(b=>b.id==='item-winter-box-belonging');
 const sweater=original.belongings.find(b=>b.id==='item-wool-sweaters');
 assert.ok(sample&&sweater);
 const fixtureNodes=[
  ['fixture-root',null,'location','Fixture home'],
  ['fixture-source','fixture-root','location','Source room'],
  ['fixture-target','fixture-root','location','Target room'],
  ['fixture-box','fixture-source','container','Fixture box'],
  ['fixture-inner','fixture-box','container','Nested pouch'],
 ];
 await page.evaluate(async ({fixtureId,space,node,sample,sweater,fixtureNodes})=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('AynAshyaiOfflineDB');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{await new Promise((resolve,reject)=>{
   const tx=db.transaction(['spaces','nodes','belongings'],'readwrite');
   tx.objectStore('spaces').add({...space,id:fixtureId,name:'Container smoke fixture',nameAr:'Container smoke fixture',isPersonal:true,invitations:[],version:1});
   for(const [id,parentId,kind,name] of fixtureNodes)tx.objectStore('nodes').add({...node,id,spaceId:fixtureId,parentId,kind,name,nameAr:name,version:1});
   const items=[
    {...sample,id:'fixture-box-item',spaceId:fixtureId,name:'Fixture box',nameAr:'Fixture box',containerNodeId:'fixture-box',photos:[],allocations:[{id:'fixture-box-allocation',nodeId:'fixture-source',state:'stored',quantity:1}],version:1},
    {...sample,id:'fixture-inner-item',spaceId:fixtureId,name:'Nested pouch',nameAr:'Nested pouch',containerNodeId:'fixture-inner',photos:[],allocations:[{id:'fixture-inner-allocation',nodeId:'fixture-box',state:'stored',quantity:1}],version:1},
    {...sweater,id:'fixture-content',spaceId:fixtureId,name:'Fixture sweaters',nameAr:'Fixture sweaters',photos:[],allocations:[{id:'fixture-content-allocation',nodeId:'fixture-inner',state:'stored',quantity:5}],version:1},
   ];
   for(const item of items)tx.objectStore('belongings').add(item);
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
  });}finally{db.close();}
 },{fixtureId,space:original.spaces[0],node:original.nodes[0],sample,sweater,fixtureNodes});
 await page.reload();
 await page.locator('#desktop-space-select').selectOption(fixtureId);
 await page.goto(base+'/locations');
 const fixturePanels=page.getByRole('region',{name:'Inventory panels'});
 await fixturePanels.getByLabel('Choose location').selectOption('fixture-source');await fixturePanels.getByRole('button',{name:'Open',exact:true}).click();
 await button('Docked panels').click();
 const fixtureSource=fixturePanels.getByRole('article',{name:/Source room$/});
 await fixtureSource.getByRole('button',{name:'Open contents',exact:true}).click();
 const boxPanel=fixturePanels.getByRole('article',{name:/Fixture box$/});
 await boxPanel.getByRole('button',{name:'Open contents',exact:true}).click();
 const innerPanel=fixturePanels.getByRole('article',{name:/Nested pouch$/});
 await innerPanel.getByText('Fixture sweaters',{exact:true}).waitFor();
 await fixturePanels.getByLabel('Choose location').selectOption('fixture-target');await fixturePanels.getByRole('button',{name:'Open',exact:true}).click();
 const beforeContainer=await readWorkspace(fixtureId);
 await fixtureSource.getByRole('button',{name:'Drag or choose destination: Fixture box'}).click();
 const dest=fixturePanels.getByLabel('Destination',{exact:true});
 assert.equal(await dest.locator('option[value="fixture-box"]').count(),0);
 assert.equal(await dest.locator('option[value="fixture-inner"]').count(),0);
 await dest.selectOption('fixture-target');
 assert.equal(await fixturePanels.getByLabel('Quantity to move').count(),0);
 assert.deepEqual(await readWorkspace(fixtureId),beforeContainer,'chooser must not write before confirmation');
 await fixturePanels.getByRole('button',{name:'Confirm move',exact:true}).click();
 await fixturePanels.getByRole('article',{name:/Target room$/}).getByText('Fixture box',{exact:true}).waitFor();
 await fixturePanels.getByRole('article',{name:/Target room.*Fixture box.*Nested pouch$/}).getByText('Fixture sweaters',{exact:true}).waitFor();
 const afterContainer=await readWorkspace(fixtureId);
 assert.equal(afterContainer.nodes.find(n=>n.id==='fixture-box').parentId,'fixture-target');
 assert.equal(afterContainer.nodes.find(n=>n.id==='fixture-box').version,2);
 assert.equal(afterContainer.belongings.find(b=>b.id==='fixture-box-item').allocations[0].nodeId,'fixture-target');
 for(const id of ['fixture-inner-item','fixture-content'])assert.deepEqual(afterContainer.belongings.find(b=>b.id===id),beforeContainer.belongings.find(b=>b.id===id));
 assert.deepEqual(afterContainer.nodes.find(n=>n.id==='fixture-inner'),beforeContainer.nodes.find(n=>n.id==='fixture-inner'));
 assert.equal(afterContainer.movements.length,beforeContainer.movements.length+1);
 assert.deepEqual(await readWorkspace(originalId),original);
 console.log('PASS: whole-container panel move, cycle destinations hidden, nested breadcrumbs update with unchanged descendants');

 // Bind the already moved box to a portable model and two explicit floor destinations.
 await page.evaluate(async spaceId=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('AynAshyaiOfflineDB');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{await new Promise((resolve,reject)=>{
   const tx=db.transaction('spatialDocuments','readwrite');
   tx.objectStore('spatialDocuments').add({id:'relocation-layout',spaceId,schemaVersion:1,revision:1,name:'Relocation fixture',rooms:[
    {id:'room-source',name:'Source',origin:{x:0,z:0},dimensions:{width:4,depth:4,height:3}},
    {id:'room-target',name:'Target',origin:{x:5,z:0},dimensions:{width:4,depth:4,height:3}}],
    furniture:[{id:'portable-box',roomId:'room-target',templateId:'box-v1',name:'Fixture box',position:{x:2,y:0,z:2},dimensions:{width:0.5,depth:0.35,height:0.3},yawDegrees:0}],
    zones:[{id:'box-zone',name:'Inside',kind:'interior',anchor:{kind:'furniture',furnitureId:'portable-box'},position:{x:0,y:0.15,z:0},locationId:'fixture-box'},
     {id:'source-floor',name:'Source floor',kind:'ground',anchor:{kind:'room',roomId:'room-source'},position:{x:1,y:0,z:1},locationId:'fixture-source'},
     {id:'target-floor',name:'Target floor',kind:'ground',anchor:{kind:'room',roomId:'room-target'},position:{x:2,y:0,z:2},locationId:'fixture-target'}]});
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
  });}finally{db.close();}
 },fixtureId);
 await page.reload();
 const relocation=page.getByLabel('Relocation container');
 await relocation.selectOption('fixture-box-item');
 await page.getByLabel('Relocation destination').selectOption('source-floor');
 const beforeRelocation=await readWorkspace(fixtureId);
 await button('Review relocation').click();
 assert.deepEqual(await readWorkspace(fixtureId),beforeRelocation);
 await button('Cancel relocation').click();
 assert.deepEqual(await readWorkspace(fixtureId),beforeRelocation);
 await button('Review relocation').click();
 await button('Confirm relocation').click();
 await page.waitForFunction(async spaceId=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('AynAshyaiOfflineDB');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{return await new Promise((resolve,reject)=>{const r=db.transaction('spatialDocuments').objectStore('spatialDocuments').get('relocation-layout');r.onsuccess=()=>resolve(r.result?.spaceId===spaceId&&r.result.revision===2);r.onerror=()=>reject(r.error);});}finally{db.close();}
 },fixtureId);
 const afterRelocation=await readWorkspace(fixtureId);
 assert.equal(afterRelocation.nodes.find(n=>n.id==='fixture-box').parentId,'fixture-source');
 assert.equal(afterRelocation.belongings.find(b=>b.id==='fixture-box-item').allocations[0].nodeId,'fixture-source');
 const moved=afterRelocation.spatialDocuments[0];
 assert.equal(moved.furniture[0].roomId,'room-source');
 assert.deepEqual(moved.furniture[0].position,{x:1,y:0,z:1});
 assert.deepEqual(moved.zones,beforeRelocation.spatialDocuments[0].zones);
 for(const id of ['fixture-inner-item','fixture-content'])assert.deepEqual(afterRelocation.belongings.find(b=>b.id===id),beforeRelocation.belongings.find(b=>b.id===id));
 assert.deepEqual(afterRelocation.nodes.find(n=>n.id==='fixture-inner'),beforeRelocation.nodes.find(n=>n.id==='fixture-inner'));
 assert.equal(afterRelocation.movements.length,beforeRelocation.movements.length+1);
 console.log('PASS: atomic local relocation changes physical container and model together; preserves descendant records and bindings');

 // On the independent fixture, exercise the visible Babylon gizmo itself with native mouse input.
 // The pixels are taken from the composited WebGL canvas (not a debug pick API).
 await page.setViewportSize({width:1440,height:1800});
 await button('Build mode').click();
 await page.locator('section').filter({has:page.getByRole('heading',{name:'Spatial layout (local)',exact:true})}).getByLabel('Room',{exact:true}).selectOption('room-source');
 await button('3D').click();
 await page.getByLabel('3D furniture selection').selectOption('portable-box');
 const gizmoCanvas=page.locator('canvas[data-render-state="ready"][data-gizmo="move"]');
 await gizmoCanvas.waitFor();
 await button('Top view').click();
 await gizmoCanvas.scrollIntoViewIfNeeded();
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
 const shot=await gizmoCanvas.screenshot();
 const points=await page.evaluate(async encoded=>{
  const img=new Image();img.src='data:image/png;base64,'+encoded;await img.decode();
  const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
  const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
  const {width:w,height:h}=canvas,data=ctx.getImageData(0,0,w,h).data;
  const points=[];
  // Babylon's X and Z handles are saturated red and blue; the diorama palette is muted.
  for(const axis of ['red','blue']){
   const mask=new Uint8Array(w*h);
   for(let i=0;i<mask.length;i++){
    const r=data[i*4],g=data[i*4+1],b=data[i*4+2];
    if(axis==='red'?r>130&&r>g+65&&r>b+65:b>130&&b>r+65&&b>g+65)mask[i]=1;
   }
   for(let i=0;i<mask.length;i++){
    if(mask[i]!==1)continue;
    const queue=[i];mask[i]=2;let sx=0,sy=0;
    for(let j=0;j<queue.length;j++){
     const v=queue[j],x=v%w,y=Math.floor(v/w);sx+=x;sy+=y;
     for(const n of [x>0?v-1:-1,x+1<w?v+1:-1,y>0?v-w:-1,y+1<h?v+w:-1])if(n>=0&&mask[n]===1){mask[n]=2;queue.push(n);}
    }
    if(queue.length<3)continue;
    const cx=sx/queue.length,cy=sy/queue.length;
    let best=queue[0],d=Infinity;
    for(const v of queue){const dist=(v%w-cx)**2+(Math.floor(v/w)-cy)**2;if(dist<d){best=v;d=dist;}}
    points.push({x:(best%w+0.5)/w,y:(Math.floor(best/w)+0.5)/h,area:queue.length,axis});
   }
  }
  return points.sort((a,b)=>b.area-a.area).slice(0,16);
 },shot.toString('base64'));
 assert.ok(points.length,'visible native move handles required');
 const bounds=await gizmoCanvas.boundingBox();assert.ok(bounds);
 const beforeNative=await readWorkspace(fixtureId);
 let started=false;
 for(const p of points){
  const x=bounds.x+p.x*bounds.width,y=bounds.y+p.y*bounds.height;
  const hit=await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.tagName,{x,y});
  if(hit!=='CANVAS')continue;
  await page.mouse.move(x,y);await page.mouse.down();
  try{
   await page.mouse.move(x+Math.min(55,bounds.width*.12),y+Math.min(35,bounds.height*.12),{steps:12});
  }finally{await page.mouse.up();}
  if(await button('Save 3D edit').count()){started=true;break;}
  // A miss can orbit the camera; restore its original top-view projection.
  await button('Reset camera').click();await button('Top view').click();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
 }
 assert.equal(started,true,'native pointer drag must stage a transform');
 assert.deepEqual(await readWorkspace(fixtureId),beforeNative,'native preview is not a persisted movement');
 await button('Save 3D edit').click();
 await page.waitForFunction(async()=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('AynAshyaiOfflineDB');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{return await new Promise((resolve,reject)=>{const r=db.transaction('spatialDocuments').objectStore('spatialDocuments').get('relocation-layout');r.onsuccess=()=>resolve(r.result?.revision===3);r.onerror=()=>reject(r.error);});}finally{db.close();}
 });
 const nativeSaved=await readWorkspace(fixtureId);
 const beforeFurniture=beforeNative.spatialDocuments[0].furniture[0],afterFurniture=nativeSaved.spatialDocuments[0].furniture[0];
 assert.notDeepEqual(afterFurniture.position,beforeFurniture.position,'native drag must change the saved position');
 assert.equal(afterFurniture.yawDegrees,beforeFurniture.yawDegrees);
 assert.deepEqual(afterFurniture.dimensions,beforeFurniture.dimensions);
 assert.equal(afterFurniture.position.y,beforeFurniture.position.y);
 assert.deepEqual(nativeSaved.spatialDocuments[0].zones,beforeNative.spatialDocuments[0].zones);
 for(const key of ['nodes','belongings','movements','trips'])assert.deepEqual(nativeSaved[key],beforeNative[key],'visual-only edit must not change '+key);
 console.log('PASS: native Babylon move gizmo pointer drag, unsaved preview and persisted transform without inventory writes');
 await button('2D').click();

 // Use a real TripDetailPage with an isolated fixture. Two requests compete for five units.
 await page.evaluate(async spaceId=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('AynAshyaiOfflineDB');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{await new Promise((resolve,reject)=>{
   const tx=db.transaction(['nodes','trips'],'readwrite'),store=tx.objectStore('nodes');
   const now=new Date().toISOString();
   for(const [id,name] of [['pack-bag-a','Packing bag A'],['pack-bag-b','Packing bag B']])store.add({id,name,spaceId,parentId:'fixture-root',kind:'container',locationType:'bag',tags:[],version:1,createdAt:now,updatedAt:now});
   tx.objectStore('trips').add({id:'packing-fixture',spaceId,name:'Packing fixture',destination:'Away',departureDate:'2026-12-10',travelers:[],status:'upcoming',version:1,createdAt:now,updatedAt:now,bags:[{id:'bag-a',containerNodeId:'pack-bag-a',label:'Packing bag A'},{id:'bag-b',containerNodeId:'pack-bag-b',label:'Packing bag B'}],entries:[
    {id:'pack-first',belongingId:'fixture-content',quantity:3,state:'planned',previousNodeId:'fixture-inner'},
    {id:'pack-second',belongingId:'fixture-content',quantity:3,state:'planned',previousNodeId:'fixture-inner'}
   ]});
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
  });}finally{db.close();}
 },fixtureId);
 await page.goto(base+'/trips/packing-fixture');
 const first=page.locator('[data-packing-entry="pack-first"]'),second=page.locator('[data-packing-entry="pack-second"]');
 const beforePacking=await readWorkspace(fixtureId);
 await first.getByRole('button',{name:'+ Packing bag A',exact:true}).click();
 await first.getByRole('button',{name:'+ Packing bag A',exact:true}).waitFor({state:'detached'});
 const packed=await readWorkspace(fixtureId);
 const itemOf=s=>s.belongings.find(b=>b.id==='fixture-content');
 const entryOf=(s,id)=>s.trips.find(t=>t.id==='packing-fixture').entries.find(e=>e.id===id);
 const quantity=(s,node)=>itemOf(s).allocations.filter(a=>a.nodeId===node).reduce((n,a)=>n+a.quantity,0);
 assert.equal(entryOf(packed,'pack-first').state,'packed');
 assert.equal(quantity(packed,'pack-bag-a'),3);
 assert.equal(quantity(packed,'fixture-inner'),2);
 assert.equal(packed.movements.length,beforePacking.movements.length+1);
 await second.getByRole('button',{name:'+ Packing bag B',exact:true}).click();
 await page.getByRole('alert').filter({hasText:'Packing update rejected'}).waitFor();
 assert.deepEqual(await readWorkspace(fixtureId),packed,'rejected partial pack must leave all records unchanged');
 await first.getByRole('button').filter({hasText:/unpacked/i}).click();
 await first.getByRole('button',{name:'+ Packing bag A',exact:true}).waitFor();
 const unpacked=await readWorkspace(fixtureId);
 assert.equal(entryOf(unpacked,'pack-first').state,'unpacked');
 assert.equal(quantity(unpacked,'fixture-inner'),5);
 assert.equal(quantity(unpacked,'pack-bag-a'),0);
 assert.equal(unpacked.movements.length,packed.movements.length+1);
 console.log('PASS: real packing and unpacking conserve quantity; competing reservation rejects without any writes');

 // Keep the trip active; add unrelated records and verify scoped panel protections.
 await page.evaluate(async spaceId=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('AynAshyaiOfflineDB');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{await new Promise((resolve,reject)=>{
   const tx=db.transaction('belongings','readwrite'),now=new Date().toISOString();
   tx.objectStore('belongings').add({id:'trip-unrelated-item',name:'Unrelated scarf',spaceId,category:'other',tags:[],trackingMode:'individual',totalQuantity:1,isContainer:false,photos:[],allocations:[{id:'trip-unrelated-allocation',nodeId:'fixture-source',state:'stored',quantity:1}],version:1,createdAt:now,updatedAt:now});
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
  });}finally{db.close();}
 },fixtureId);
 await page.goto(base+'/locations');
 const travelPanels=page.getByRole('region',{name:'Inventory panels'});
 await travelPanels.getByLabel('Choose location').selectOption('fixture-source');await button('Open').click();
 await travelPanels.getByLabel('Choose location').selectOption('fixture-inner');await button('Open').click();
 const sourceTravel=travelPanels.getByRole('article',{name:/Source room$/});
 const innerTravel=travelPanels.getByRole('article',{name:/Nested pouch$/});
 await innerTravel.getByText('Fixture sweaters',{exact:true}).waitFor();
 assert.equal(await innerTravel.getByRole('button',{name:'Drag or choose destination: Fixture sweaters'}).count(),0);
 assert.equal(await sourceTravel.getByRole('button',{name:'Drag or choose destination: Fixture box'}).count(),0);
 await sourceTravel.getByRole('button',{name:'Drag or choose destination: Unrelated scarf'}).click();
 const travelDest=travelPanels.getByLabel('Destination',{exact:true});
 assert.equal(await travelDest.locator('option[value="pack-bag-a"]').count(),0);
 assert.equal(await travelDest.locator('option[value="fixture-inner"]').count(),0);
 await travelDest.selectOption('fixture-target');await button('Confirm move').click();
 await page.waitForFunction(async()=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('AynAshyaiOfflineDB');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{return await new Promise((resolve,reject)=>{const r=db.transaction('belongings').objectStore('belongings').get('trip-unrelated-item');r.onsuccess=()=>resolve(r.result?.allocations[0].nodeId==='fixture-target');r.onerror=()=>reject(r.error);});}finally{db.close();}
 });
 const afterTravelMove=await readWorkspace(fixtureId);
 assert.deepEqual(afterTravelMove.trips,unpacked.trips);
 assert.deepEqual(afterTravelMove.belongings.find(b=>b.id==='fixture-content'),unpacked.belongings.find(b=>b.id==='fixture-content'));
 console.log('PASS: unrelated panel movement in trip workspace, linked items and return locations protected');

 // Author a second unrelated portable container in the same trip workspace.
 await page.evaluate(async spaceId=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('AynAshyaiOfflineDB');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{await new Promise((resolve,reject)=>{
   const tx=db.transaction(['nodes','belongings','spatialDocuments'],'readwrite'),now=new Date().toISOString();
   tx.objectStore('nodes').add({id:'trip-free-box',name:'Unrelated portable box',spaceId,parentId:'fixture-source',kind:'container',locationType:'box',tags:[],version:1,createdAt:now,updatedAt:now});
   tx.objectStore('belongings').add({id:'trip-free-box-item',name:'Unrelated portable box',spaceId,category:'other',tags:[],trackingMode:'individual',totalQuantity:1,isContainer:true,containerNodeId:'trip-free-box',photos:[],allocations:[{id:'trip-free-box-allocation',nodeId:'fixture-source',state:'stored',quantity:1}],version:1,createdAt:now,updatedAt:now});
   const store=tx.objectStore('spatialDocuments'),req=store.get('relocation-layout');
   req.onsuccess=()=>{const d=req.result;store.put({...d,revision:d.revision+1,furniture:[...d.furniture,{id:'trip-free-model',roomId:'room-source',templateId:'box-v1',name:'Unrelated portable box',position:{x:2,y:0,z:2},dimensions:{width:0.5,depth:0.35,height:0.3},yawDegrees:0}],zones:[...d.zones,{id:'trip-free-inside',name:'Free box inside',kind:'interior',anchor:{kind:'furniture',furnitureId:'trip-free-model'},position:{x:0,y:0.15,z:0},locationId:'trip-free-box'}]});};
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
  });}finally{db.close();}
 },fixtureId);
 // Raw IndexedDB fixture writes bypass Dexie live-query invalidation; reload explicitly.
 await page.reload();
 const tripRelocation=page.getByLabel('Relocation container');
 await tripRelocation.locator('option[value="trip-free-box-item"]').waitFor({state:'attached'});
 assert.equal(await tripRelocation.locator('option[value="fixture-box-item"]').count(),0,'ancestor of planned trip content must not relocate');
 await tripRelocation.selectOption('trip-free-box-item');
 await page.getByLabel('Relocation destination').selectOption('target-floor');
 const beforeTripRelocation=await readWorkspace(fixtureId);
 await button('Review relocation').click();await button('Confirm relocation').click();
 await page.waitForFunction(async()=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('AynAshyaiOfflineDB');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{return await new Promise((resolve,reject)=>{const r=db.transaction('nodes').objectStore('nodes').get('trip-free-box');r.onsuccess=()=>resolve(r.result?.parentId==='fixture-target');r.onerror=()=>reject(r.error);});}finally{db.close();}
 });
 const afterTripRelocation=await readWorkspace(fixtureId);
 assert.deepEqual(afterTripRelocation.trips,beforeTripRelocation.trips);
 assert.deepEqual(afterTripRelocation.belongings.find(b=>b.id==='fixture-content'),beforeTripRelocation.belongings.find(b=>b.id==='fixture-content'));
 assert.equal(afterTripRelocation.spatialDocuments[0].revision,beforeTripRelocation.spatialDocuments[0].revision+1);
 assert.equal(afterTripRelocation.spatialDocuments[0].furniture.find(f=>f.id==='trip-free-model').roomId,'room-target');
 assert.deepEqual(afterTripRelocation.spatialDocuments[0].zones,beforeTripRelocation.spatialDocuments[0].zones);
 assert.equal(afterTripRelocation.belongings.find(b=>b.id==='trip-free-box-item').allocations[0].nodeId,'fixture-target');
 console.log('PASS: unrelated atomic spatial relocation in trip workspace; protected ancestor absent and trip unchanged');
 // Direct item detail path must not bypass the scoped trip policy.
 await page.goto(base+'/items/fixture-content');
 await button('Move').click();
 await page.locator('#move-destination').selectOption('fixture-target');
 const beforeLegacy=await readWorkspace(fixtureId);
 await button('Confirm Move').click();
 await page.getByRole('alert').filter({hasText:'Use the existing packing workflow'}).waitFor();
 assert.deepEqual(await readWorkspace(fixtureId),beforeLegacy,'legacy dialog rejection is write-free');
 await button('Cancel').click();
 // Unrelated item detail move remains available.
 await page.goto(base+'/items/trip-unrelated-item');
 await button('Move').click();
 await page.locator('#move-destination').selectOption('fixture-source');
 await button('Confirm Move').click();
 await page.waitForFunction(async()=>{
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('AynAshyaiOfflineDB');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{return await new Promise((resolve,reject)=>{const r=db.transaction('belongings').objectStore('belongings').get('trip-unrelated-item');r.onsuccess=()=>resolve(r.result?.allocations[0].nodeId==='fixture-source');r.onerror=()=>reject(r.error);});}finally{db.close();}
 });
 const afterLegacy=await readWorkspace(fixtureId);
 assert.deepEqual(afterLegacy.trips,beforeLegacy.trips);
 assert.deepEqual(afterLegacy.belongings.find(b=>b.id==='fixture-content'),beforeLegacy.belongings.find(b=>b.id==='fixture-content'));
 console.log('PASS: legacy item dialog rejects trip-linked movement without writes and permits unrelated movement');

 // Direct deletion must not orphan container nodes or trip references.
 for(const protectedId of ['fixture-content','trip-free-box-item']){
  await page.goto(base+'/items/'+protectedId);
  await button('Delete').click();
  const dialog=page.getByRole('dialog');
  const before=await readWorkspace(fixtureId);
  await dialog.getByRole('button',{name:'Delete',exact:true}).click();
  await dialog.getByRole('alert').filter({hasText:'Item cannot be deleted'}).waitFor();
  assert.deepEqual(await readWorkspace(fixtureId),before,'protected deletion is write-free');
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
 }
 await page.goto(base+'/items/trip-unrelated-item');
 const beforeDelete=await readWorkspace(fixtureId);
 await button('Delete').click();await page.getByRole('dialog').getByRole('button',{name:'Delete',exact:true}).click();
 await page.waitForURL('**/items');
 const afterDelete=await readWorkspace(fixtureId);
 const deleted=afterDelete.belongings.find(b=>b.id==='trip-unrelated-item');
 assert.ok(deleted.deletedAt);
 assert.equal(deleted.version,beforeDelete.belongings.find(b=>b.id===deleted.id).version+1);
 for(const key of ['trips','nodes','spatialDocuments','movements','packingTemplates'])assert.deepEqual(afterDelete[key],beforeDelete[key]);
 console.log('PASS: local guarded ordinary deletion preserves trip, hierarchy and movement history');





 await page.locator('#desktop-space-select').selectOption(originalId);
 await page.goto(base+'/locations');
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('button',{name:'التبديل إلى العربية'}).filter({visible:true}).click();
 await wait(page,()=>document.documentElement.dir==='rtl');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'mobile RTL horizontal overflow');
 assert.deepEqual(errors,[],'uncaught browser errors');
 console.log('PASS: reload persistence, narrow RTL layout, no uncaught browser errors');
}finally{await browser.close();}
