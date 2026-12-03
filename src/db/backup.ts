import {strToU8,zipSync} from 'fflate';
import {db,generateUuid} from './dexie';
import {demoAssets} from './demoAssets';
import {copyBackup,imageBytes,imageDataUrl,MAX_ARCHIVE_BYTES,readBackupArchive,validateManifest,type SpaceBackupManifest} from '../domain/backupManifest';
export type {SpaceBackupManifest} from '../domain/backupManifest';

export async function exportSpaceToZip(spaceId:string):Promise<Blob>{
 const source=await db.transaction('r',[db.spaces,db.nodes,db.belongings,db.movements,db.trips,db.packingTemplates,db.spatialDocuments],async()=>{
  const space=await db.spaces.get(spaceId);if(!space)throw new Error('Space not found');
  const [nodes,belongings,movements,trips,packingTemplates,spatialDocuments]=await Promise.all([
   db.nodes.where('spaceId').equals(spaceId).toArray(),db.belongings.where('spaceId').equals(spaceId).toArray(),
   db.movements.where('spaceId').equals(spaceId).toArray(),db.trips.where('spaceId').equals(spaceId).toArray(),
   db.packingTemplates.where('spaceId').equals(spaceId).toArray(),db.spatialDocuments.where('spaceId').equals(spaceId).toArray(),
  ]);
  return validateManifest({formatVersion:3,exportedAt:new Date().toISOString(),space:{...space,invitations:[]},nodes,belongings,movements,trips,packingTemplates,spatialDocuments});
 });
 const files:Record<string,Uint8Array>={};const seen=new Map<string,string>();let n=0,total=0;
 async function extract(value:string):Promise<string>{
  const old=seen.get(value);if(old)return old;
  let bytes:Uint8Array;
  if(value.startsWith('data:image/'))bytes=imageBytes(value);
  else if(Object.hasOwn(demoAssets,value)){
   const res=await fetch(demoAssets[value]);if(!res.ok)throw new Error('Sample image unavailable');
   bytes=new Uint8Array(await res.arrayBuffer());imageDataUrl(bytes);
  }else throw new Error('Unsupported photo reference');
  total+=bytes.length;if(total>MAX_ARCHIVE_BYTES||n>=1999)throw new Error('Backup image limit exceeded');
  const path='photos/p-'+(++n)+'.bin';files[path]=bytes;seen.set(value,path);return path;
 }
 const nodes=await Promise.all(source.nodes.map(async n=>({...n,photoUrl:n.photoUrl?await extract(n.photoUrl):undefined})));
 const belongings=await Promise.all(source.belongings.map(async b=>({...b,photos:await Promise.all(b.photos.map(async p=>({...p,dataUrl:await extract(p.dataUrl),thumbUrl:await extract(p.thumbUrl)})))})));
 const manifest:SpaceBackupManifest={...source,nodes,belongings};
 files['inventory.json']=strToU8(JSON.stringify(manifest));
 if(total+files['inventory.json'].length>MAX_ARCHIVE_BYTES)throw new Error('Backup exceeds size limit');
 const zipped=zipSync(files,{level:6});
 if(zipped.length>MAX_ARCHIVE_BYTES)throw new Error('Backup exceeds 50 MiB');
 // Self-check the exported archive before handing it to the user.
 readBackupArchive(zipped,demoAssets);
 return new Blob([zipped.buffer as ArrayBuffer],{type:'application/zip'});
}
export async function importSpaceFromZip(file:File,ownerName='Me'){
 if(file.size>MAX_ARCHIVE_BYTES)throw new Error('Archive exceeds 50 MiB');
 const parsed=readBackupArchive(new Uint8Array(await file.arrayBuffer()),demoAssets);
 const restored=validateManifest(copyBackup(parsed,generateUuid,ownerName));
 await db.transaction('rw',[db.spaces,db.nodes,db.belongings,db.movements,db.trips,db.packingTemplates,db.spatialDocuments],async()=>{
  await db.spaces.add(restored.space);
  await db.nodes.bulkAdd(restored.nodes);
  await db.belongings.bulkAdd(restored.belongings);
  await db.movements.bulkAdd(restored.movements);
  await db.trips.bulkAdd(restored.trips);
  await db.packingTemplates.bulkAdd(restored.packingTemplates);
  await db.spatialDocuments.bulkAdd(restored.spatialDocuments??[]);
 });
 return restored.space;
}
