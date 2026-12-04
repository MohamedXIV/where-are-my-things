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
 await page.locator('#desktop-space-select').selectOption(originalId);
 await page.goto(base+'/locations');
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('button',{name:'التبديل إلى العربية'}).filter({visible:true}).click();
 await wait(page,()=>document.documentElement.dir==='rtl');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'mobile RTL horizontal overflow');
 assert.deepEqual(errors,[],'uncaught browser errors');
 console.log('PASS: reload persistence, narrow RTL layout, no uncaught browser errors');
}finally{await browser.close();}
