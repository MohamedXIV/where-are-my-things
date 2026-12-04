import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {join} from 'node:path';
const mode=process.argv[2];
assert.ok(mode==='local'||mode==='cloud');
const manifest=JSON.parse(readFileSync('dist/.vite/manifest.json','utf8'));
const entry=Object.keys(manifest).find(key=>manifest[key].isEntry&&key.endsWith('index.html'));
assert.ok(entry,'Vite entry missing');
const app=mode==='local'?'src/LocalApp.tsx':'src/components/account/CloudAccountGate.tsx';
assert.ok(manifest[app],'mode-specific bootstrap chunk missing');
function staticClosure(keys){
 const visited=new Set(),files=new Set();
 function visit(key){
  if(visited.has(key))return;
  visited.add(key);
  const chunk=manifest[key];assert.ok(chunk,'missing import '+key);
  if(chunk.file.endsWith('.js'))files.add(chunk.file);
  for(const dep of chunk.imports??[])visit(dep);
 }
 keys.forEach(visit);
 return files;
}
const files=staticClosure([entry,app]);
const lazy=mode==='local'?['src/pages/SettingsPage.tsx','src/pages/TripsPage.tsx','src/pages/CapturePage.tsx','src/pages/LocationsPage.tsx']:['src/components/account/InventoryAlpha.tsx'];
for(const key of lazy){
 assert.ok(manifest[key],'expected lazy entry '+key);
 assert.ok(!files.has(manifest[key].file),'optional chunk in startup graph: '+key);
}
const renderer='src/components/spatial/SpatialRoom3D.tsx';
if(manifest[renderer])assert.ok(!files.has(manifest[renderer].file),'Babylon renderer in startup graph');
let bytes=0,gzip=0;
for(const file of files){const data=readFileSync(join('dist',file));bytes+=data.length;gzip+=gzipSync(data).length;}
assert.ok(bytes<1248270,'startup JS must be smaller than previous cloud monolith: '+bytes);
console.log('PASS: '+mode+' startup JS '+files.size+' chunks, '+bytes+' bytes raw, '+gzip+' gzip bytes; optional route chunks excluded');
