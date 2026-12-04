import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';

const {chromium}=createRequire(join(process.env.SMOKE_NODE_MODULES,'package.json'))('playwright');
const base=new URL(process.env.SMOKE_BASE_URL??'http://127.0.0.1:4173');
assert.equal(base.origin,'http://127.0.0.1:4173');
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1280,height:900},locale:'en-US',serviceWorkers:'allow'});
const page=await context.newPage();
page.setDefaultTimeout(30000);
const errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
 await page.goto(base.origin);
 await page.getByRole('button',{name:'Explore sample data',exact:true}).click();
 await page.locator('#desktop-space-select').selectOption('space-family-cairo');
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:60000});
 const cached=await page.evaluate(async()=>{
  const entries=[];
  for(const name of await caches.keys()){
   if(!name.includes('precache'))continue;
   const cache=await caches.open(name);
   for(const request of await cache.keys()){
    const response=await cache.match(request);
    entries.push({path:new URL(request.url).pathname,bytes:(await response.arrayBuffer()).byteLength});
   }
  }
  return entries;
 });
 assert.ok(cached.length>0);
 assert.equal(cached.filter(x=>x.path.startsWith('/src/assets/images/')).length,0,'legacy copies must not be precached');
 const sample=cached.filter(x=>/^\/assets\/(?:item_red_key_|item_laptop_charger_|item_passport_wallet_|item_carryon_suitcase_|loc_cairo_wardrobe_|item_winter_box_).*\.jpg$/.test(x.path));
 assert.equal(sample.length,6,'each canonical photo must remain available offline');
 const bytes=cached.reduce((sum,x)=>sum+x.bytes,0);
 assert.ok(bytes<9*1024*1024,'PWA precache exceeds 9 MiB budget: '+bytes);
 console.log('PASS: service-worker precache '+cached.length+' entries, '+bytes+' bytes, six sample photos, no duplicates');
 // Emulate an older local record without mutating the real schema.
 const legacy='/src/assets/images/item_passport_wallet_1795878545306.jpg';
 const canonical=sample.find(x=>x.path.includes('item_passport_wallet_')).path;
 await page.evaluate(legacy=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('AynAshyaiOfflineDB');
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const db=request.result,tx=db.transaction('belongings','readwrite');
   const store=tx.objectStore('belongings'),get=store.get('item-passport-pouch');
   get.onsuccess=()=>{const row=get.result;row.photos=row.photos.map(p=>({...p,dataUrl:legacy,thumbUrl:legacy}));store.put(row);};
   tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(tx.error);};tx.onerror=()=>{db.close();reject(tx.error);};
  };
 }),legacy);
 await context.setOffline(true);
 await page.goto(base.origin+'/items/item-passport-pouch');
 const image=page.locator('img[src="'+canonical+'"]').first();
 await image.scrollIntoViewIfNeeded();
 await image.waitFor();
 await page.waitForFunction(url=>[...document.images].some(i=>i.getAttribute('src')===url&&i.complete&&i.naturalWidth>0),canonical);
 await page.reload();
 await image.waitFor();
 await page.waitForFunction(url=>[...document.images].some(i=>i.getAttribute('src')===url&&i.complete&&i.naturalWidth>0),canonical);
 assert.deepEqual(errors,[]);
 console.log('PASS: offline deep link and reload decode canonical sample photo from a legacy IndexedDB URL');
}finally{await browser.close();}
