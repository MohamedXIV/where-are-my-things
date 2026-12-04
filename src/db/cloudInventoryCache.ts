import Dexie,{type Table} from 'dexie';
import type {InventorySnapshot,PendingInventory} from '../services/inventoryService';
import {parsePendingSpatialEdit,spatialReplayState,canArchiveSpatialEdit,type PendingSpatialEdit} from '../domain/pendingSpatialEdit';
import type {SpatialDocument} from '../domain/spatialDocument';
import {photoQueue} from './cloudPhotoQueue';
import {assertConflictArchive,photoCommand,type CloudCommand,type QueueRow} from '../domain/cloudQueue';

interface CachedInventory {spaceId:string;snapshot:InventorySnapshot;fetchedAt:string}
interface Imported {id:string}
export interface ConflictArchive {id:string;spaceId:string;archivedAt:string;rows:CloudCommand[];}
import {assertEnqueueBatch} from '../domain/photoQueuePolicy';
export {MAX_PENDING_COMMANDS,MAX_PENDING_PHOTO_BYTES} from '../domain/photoQueuePolicy';
const backend=()=>String(import.meta.env.VITE_SUPABASE_URL??'').trim();
class AccountInventoryDb extends Dexie{
 snapshots!:Table<CachedInventory,string>;
 commands!:Table<QueueRow,number>;
 imported!:Table<Imported,string>;
 archives!:Table<ConflictArchive,string>;
 spatialDrafts!:Table<PendingSpatialEdit,string>;
 spatialDraftArchives!:Table<PendingSpatialEdit,string>;
 constructor(actorId:string){
  super('ayn-ashyai-cloud-v1:'+encodeURIComponent(backend())+':'+encodeURIComponent(actorId));
  this.version(1).stores({snapshots:'spaceId',outbox:'spaceId'});
  this.version(2).stores({snapshots:'spaceId',outbox:'spaceId',commands:'++sequence,&id,spaceId',imported:'id'}).upgrade(async tx=>{
   const old=tx.table<PendingInventory,string>('outbox');
   for(const p of await old.toArray()){
    await tx.table('commands').add({kind:'inventory',id:p.operationId,spaceId:p.spaceId,payload:p,conflict:p.conflict});
   }
   await old.clear();
  });
  this.version(3).stores({snapshots:'spaceId',outbox:'spaceId',commands:'++sequence,&id,spaceId',imported:'id',archives:'id,spaceId'});
  this.version(4).stores({spatialDrafts:'spaceId'});
  this.version(5).stores({spatialDraftArchives:'id,spaceId'});
 }
}
async function withDb<T>(actorId:string,fn:(db:AccountInventoryDb)=>Promise<T>):Promise<T>{
 const db=new AccountInventoryDb(actorId);try{return await fn(db);}finally{db.close();}
}
async function list(db:AccountInventoryDb,spaceId:string){
 return db.commands.where('spaceId').equals(spaceId).sortBy('sequence');
}
async function enqueueBatch(actorId:string,rows:CloudCommand[]){
 return withDb(actorId,db=>db.transaction('rw',db.commands,db.spatialDrafts,async()=>{
  const existing=await db.commands.toArray();assertEnqueueBatch(existing,rows);
  if(rows.some(r=>r.kind==='inventory'&&r.payload.command.kind==='relocate-container')&&await db.spatialDrafts.get(rows[0].spaceId))throw Error('Pending layout draft must be resolved first');
  await db.commands.bulkAdd(rows);
 }));
}
export const cloudInventoryCache={
 lockName:(actorId:string,spaceId:string)=>'ayn-ashyai-sync:'+backend()+':'+actorId+':'+spaceId,
 async importLegacyPhoto(actorId:string,spaceId:string){
  const p=await photoQueue.get(actorId,spaceId);
  if(!p)return;
  await withDb(actorId,db=>db.transaction('rw',db.commands,db.imported,async()=>{
   if(await db.imported.get(p.photoId))return;
   if(!await db.commands.where('id').equals(p.photoId).first())await db.commands.add(photoCommand(p));
   await db.imported.add({id:p.photoId});
  }));
  // The marker persists even if the new queue drains before this cleanup succeeds.
  await photoQueue.resolve(actorId,p);
 },
 listArchives:(actorId:string,spaceId:string)=>withDb(actorId,db=>db.archives.where('spaceId').equals(spaceId).toArray()),
 archiveConflict:(actorId:string,spaceId:string,expectedIds:string[],archiveId:string)=>withDb(actorId,db=>db.transaction('rw',db.commands,db.archives,async()=>{
  const rows=await list(db,spaceId);
  assertConflictArchive(rows,expectedIds);
  await db.archives.add({id:archiveId,spaceId,archivedAt:new Date().toISOString(),rows});
  for(const row of rows){
   if(row.sequence===undefined)throw new Error('Missing queue sequence');
   await db.commands.delete(row.sequence);
  }
 })),
 list:(actorId:string,spaceId:string)=>withDb(actorId,db=>list(db,spaceId)),
 save:(actorId:string,spaceId:string,snapshot:InventorySnapshot)=>withDb(actorId,db=>db.snapshots.put({spaceId,snapshot,fetchedAt:new Date().toISOString()})),
 enqueue:(actorId:string,row:CloudCommand)=>enqueueBatch(actorId,[row]),
 enqueueBatch,
 requestPhotoCancellation:(actorId:string,spaceId:string,itemId:string,photoId:string)=>withDb(actorId,db=>db.transaction('rw',db.commands,async()=>{
  const row=await db.commands.where('id').equals(photoId).first();
  if(!row||row.sequence===undefined||row.kind!=='photo'||row.spaceId!==spaceId||row.payload.itemId!==itemId||row.payload.photoId!==photoId||row.conflict)throw Error('Pending photo changed');
  await db.commands.update(row.sequence,{payload:{...row.payload,cancelRequested:true}});
 })),
 commitBatch:(actorId:string,spaceId:string,snapshot:InventorySnapshot,acknowledged:CloudCommand[])=>withDb(actorId,db=>db.transaction('rw',db.snapshots,db.commands,async()=>{
  // A crash before this transaction leaves the exact commands available for idempotent replay.
  await db.snapshots.put({spaceId,snapshot,fetchedAt:new Date().toISOString()});
  for(const row of acknowledged){
   const current=await db.commands.where('id').equals(row.id).first();
   if(current?.spaceId===spaceId&&current.sequence!==undefined)await db.commands.delete(current.sequence);
  }
 })),
 resolve:(actorId:string,row:CloudCommand,conflict:boolean)=>withDb(actorId,db=>db.transaction('rw',db.commands,async()=>{
  const current=await db.commands.where('id').equals(row.id).first();
  if(current?.sequence===undefined)return;
  if(conflict)await db.commands.update(current.sequence,{conflict:true});
  else await db.commands.delete(current.sequence);
 })),
};

/** Read only after current-account authorization. Storage is scoped by backend and actor; each workspace has one durable pending edit. */
export const cloudSpatialDrafts={
 get:(actorId:string,spaceId:string)=>withDb(actorId,async db=>{
  const row=await db.spatialDrafts.get(spaceId);
  return row?parsePendingSpatialEdit(row,actorId,spaceId):null;
 }),
 stage:(actorId:string,spaceId:string,input:PendingSpatialEdit)=>withDb(actorId,db=>db.transaction('rw',db.spatialDrafts,db.commands,async()=>{
  if((await list(db,spaceId)).some(r=>r.kind==='inventory'&&r.payload.command.kind==='relocate-container'))throw Error('Pending relocation must be resolved first');
  const row=parsePendingSpatialEdit(input,actorId,spaceId);
  if(await db.spatialDrafts.get(spaceId))throw new Error('A pending spatial edit already exists');
  await db.spatialDrafts.add(row);
 })),
 archives:(actorId:string,spaceId:string)=>withDb(actorId,async db=>(await db.spatialDraftArchives.where('spaceId').equals(spaceId).toArray()).map(row=>parsePendingSpatialEdit(row,actorId,spaceId))),
 markRejected:(actorId:string,spaceId:string,expectedId:string)=>withDb(actorId,db=>db.transaction('rw',db.spatialDrafts,async()=>{
  const existing=await db.spatialDrafts.get(spaceId);
  if(!existing)throw new Error('Spatial draft changed');
  const row=parsePendingSpatialEdit(existing,actorId,spaceId);
  if(row.id!==expectedId)throw new Error('Spatial draft changed');
  const rejected:PendingSpatialEdit={...row,rejection:'22023'};
  await db.spatialDrafts.put(rejected);
  return rejected;
 })),
 archiveConflict:(actorId:string,spaceId:string,expectedId:string,server:SpatialDocument|null)=>withDb(actorId,db=>db.transaction('rw',db.spatialDrafts,db.spatialDraftArchives,async()=>{
  const existing=await db.spatialDrafts.get(spaceId);
  if(!existing)throw new Error('Spatial draft changed');
  const row=parsePendingSpatialEdit(existing,actorId,spaceId);
  if(row.id!==expectedId||!canArchiveSpatialEdit(row,server))throw new Error('Refresh conflict before archiving');
  await db.spatialDraftArchives.add(row);
  await db.spatialDrafts.delete(spaceId);
 })),
 /** Delete only the exact acknowledged pending row. A later revision or differing content is not a receipt. */
 acknowledge:(actorId:string,spaceId:string,expectedId:string,server:SpatialDocument)=>withDb(actorId,db=>db.transaction('rw',db.spatialDrafts,async()=>{
  const existing=await db.spatialDrafts.get(spaceId);
  if(!existing)return false;
  const row=parsePendingSpatialEdit(existing,actorId,spaceId);
  if(row.id!==expectedId||spatialReplayState(row,server)!=='acknowledged')throw new Error('Spatial acknowledgement mismatch');
  await db.spatialDrafts.delete(spaceId);
  return true;
 })),
};
