import Dexie,{type Table} from 'dexie';
import type {InventorySnapshot,PendingInventory} from '../services/inventoryService';
import {photoQueue} from './cloudPhotoQueue';
import {assertConflictArchive,photoCommand,type CloudCommand,type QueueRow} from '../domain/cloudQueue';

interface CachedInventory {spaceId:string;snapshot:InventorySnapshot;fetchedAt:string}
interface Imported {id:string}
export interface ConflictArchive {id:string;spaceId:string;archivedAt:string;rows:CloudCommand[];}
export const MAX_PENDING_COMMANDS=100;
export const MAX_PENDING_PHOTO_BYTES=20*1024*1024;
const backend=()=>String(import.meta.env.VITE_SUPABASE_URL??'').trim();
class AccountInventoryDb extends Dexie{
 snapshots!:Table<CachedInventory,string>;
 commands!:Table<QueueRow,number>;
 imported!:Table<Imported,string>;
 archives!:Table<ConflictArchive,string>;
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
 }
}
async function withDb<T>(actorId:string,fn:(db:AccountInventoryDb)=>Promise<T>):Promise<T>{
 const db=new AccountInventoryDb(actorId);try{return await fn(db);}finally{db.close();}
}
async function list(db:AccountInventoryDb,spaceId:string){
 return db.commands.where('spaceId').equals(spaceId).sortBy('sequence');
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
 enqueue:(actorId:string,row:CloudCommand)=>withDb(actorId,db=>db.transaction('rw',db.commands,async()=>{
  const existing=await db.commands.toArray();
  if(existing.length>=MAX_PENDING_COMMANDS)throw new Error('Local queue is full');
  if(existing.some(p=>p.spaceId===row.spaceId&&p.conflict))throw new Error('Queue blocked');
  const bytes=existing.reduce((total,p)=>total+(p.kind==='photo'?p.payload.blob.size:0),0);
  if(row.kind==='photo'&&bytes+row.payload.blob.size>MAX_PENDING_PHOTO_BYTES)throw new Error('Local photo queue is full');
  await db.commands.add(row);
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
