import {cloudInventoryCache as cache} from '../db/cloudInventoryCache';
import {drainCloudQueue,type CloudCommand} from '../domain/cloudQueue';
import {pullInventory,pushInventory,type InventorySnapshot} from './inventoryService';
import {syncPhoto} from './photoService';

export async function synchronizeCloudSpace(actorId:string,spaceId:string,canWrite:boolean,active:()=>boolean,
 onSnapshot:(snapshot:InventorySnapshot)=>void,onQueue:(rows:CloudCommand[])=>void){
 async function work(){
  if(!active())return;
  await cache.importLegacyPhoto(actorId,spaceId);
  if(!active())return;
  onQueue(await cache.list(actorId,spaceId));
  if(!active())return;
  // Recheck authorization before exposing any remote or disk snapshot.
  const current=await pullInventory(actorId,spaceId);
  if(!active())return;
  await cache.save(actorId,spaceId,current);
  if(!active())return;
  onSnapshot(current);
  if(!canWrite)return;
  const result=await drainCloudQueue({
   active,
   head:async()=>(await cache.list(actorId,spaceId))[0],
   dispatch:async row=>{
    if(row.kind==='photo'){await syncPhoto(actorId,row.payload);return 'ok';}
    return pushInventory(actorId,row.payload);
   },
   acknowledge:row=>cache.resolve(actorId,row,false),
   conflict:row=>cache.resolve(actorId,row,true),
  });
  if(!active())return;
  // Refresh the confirmed state after sending; never use the local projection as server truth.
  if(result.sent||result.blocked){
   const updated=await pullInventory(actorId,spaceId);
   if(!active())return;
   await cache.save(actorId,spaceId,updated);
   if(!active())return;
   onSnapshot(updated);
  }
  if(active())onQueue(await cache.list(actorId,spaceId));
 }
 // Server-side idempotency is the fallback when Web Locks are unavailable.
 if(typeof navigator!=='undefined'&&navigator.locks){
  await navigator.locks.request(cache.lockName(actorId,spaceId),work);
 }else await work();
}
