import Dexie, {type Table} from 'dexie';
import type { InventorySnapshot, PendingInventory } from '../services/inventoryService';

interface CachedInventory {spaceId:string; snapshot:InventorySnapshot; fetchedAt:string}
class AccountInventoryDb extends Dexie {
 snapshots!:Table<CachedInventory,string>;
 outbox!:Table<PendingInventory,string>;
 constructor(actorId:string){
  // Include backend identity so different projects cannot share a local cache.
  const backend=String(import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  super('ayn-ashyai-cloud-v1:'+encodeURIComponent(backend)+':'+encodeURIComponent(actorId));
  this.version(1).stores({snapshots:'spaceId',outbox:'spaceId'});
 }
}
async function useDb<T>(actorId:string,fn:(db:AccountInventoryDb)=>Promise<T>):Promise<T>{
 const db=new AccountInventoryDb(actorId);
 try{return await fn(db);}finally{db.close();}
}
export const cloudInventoryCache={
 get:(actorId:string,spaceId:string)=>useDb(actorId,async db=>({
  cached:await db.snapshots.get(spaceId), pending:await db.outbox.get(spaceId),
 })),
 save:(actorId:string,spaceId:string,snapshot:InventorySnapshot)=>useDb(actorId,db=>db.snapshots.put({spaceId,snapshot,fetchedAt:new Date().toISOString()})),
 enqueue:(actorId:string,op:PendingInventory)=>useDb(actorId,db=>db.outbox.add(op)),
 resolve:(actorId:string,op:PendingInventory,conflict:boolean)=>useDb(actorId,db=>db.transaction('rw',db.outbox,async()=>{
  const current=await db.outbox.get(op.spaceId);
  if(current?.operationId!==op.operationId)return;
  if(conflict)await db.outbox.put({...current,conflict:true});
  else await db.outbox.delete(op.spaceId);
 })),
};
