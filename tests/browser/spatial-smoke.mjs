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
 await panel.waitFor();
 await button('2D').click();
 await panel.waitFor();
 console.log('PASS: Chromium software WebGL canvas and retained inventory window across renderer switch');
 await page.reload();
 await revision(5);
 await button('Build mode').click();
 await page.getByLabel('Edit',{exact:true}).selectOption(furniture.id);
 await button('Edit').click();
 assert.equal(await page.locator('input[name="yaw"]').inputValue(),'15');
 await button('Cancel').click();
 await button('Inventory mode').click();
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('button',{name:'التبديل إلى العربية'}).filter({visible:true}).click();
 await wait(page,()=>document.documentElement.dir==='rtl');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'mobile RTL horizontal overflow');
 assert.deepEqual(errors,[],'uncaught browser errors');
 console.log('PASS: reload persistence, narrow RTL layout, no uncaught browser errors');
}finally{await browser.close();}
