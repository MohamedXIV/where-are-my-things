import {cloudInventoryCache as cache} from '../db/cloudInventoryCache';
import {drainCloudQueue,type CloudCommand} from '../domain/cloudQueue';
import {pullInventory,pushInventory,type InventorySnapshot} from './inventoryService';
import {pushTravel} from './travelService';
import {syncPhoto,syncPhotoCancellation} from './photoService';

export async function synchronizeCloudSpace(actorId:string,spaceId:string,canWrite:boolean,active:()=>boolean,
 onSnapshot:(snapshot:InventorySnapshot)=>void,onQueue:(rows:CloudCommand[])=>void,onRelocationConfirmed?:()=>void){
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
  const acknowledged:CloudCommand[]=[];
  const acknowledgedIds=new Set<string>();
  const result=await drainCloudQueue({
   active,
   head:async()=>(await cache.list(actorId,spaceId)).find(row=>!acknowledgedIds.has(row.id)),
   dispatch:async row=>{
    if(row.kind==='photo'){if(row.payload.cancelRequested)return syncPhotoCancellation(actorId,row.payload);await syncPhoto(actorId,row.payload);return 'ok';}
    if(row.kind==='travel')return pushTravel(actorId,spaceId,row.id,row.payload);
    return pushInventory(actorId,row.payload);
   },
   acknowledge:async row=>{acknowledged.push(row);acknowledgedIds.add(row.id);},
   conflict:row=>cache.resolve(actorId,row,true),
  });
  if(!active())return;
  // Refresh the confirmed state after sending; never use the local projection as server truth.
  if(result.sent||result.blocked){
   const updated=await pullInventory(actorId,spaceId);
   if(!active())return;
   await cache.commitBatch(actorId,spaceId,updated,acknowledged);
   if(!active())return;
   if(acknowledged.some(r=>r.kind==='inventory'&&r.payload.command.kind==='relocate-container'))onRelocationConfirmed?.();
   onSnapshot(updated);
  }
  if(active())onQueue(await cache.list(actorId,spaceId));
 }
 // Server-side idempotency is the fallback when Web Locks are unavailable.
 if(typeof navigator!=='undefined'&&navigator.locks){
  await navigator.locks.request(cache.lockName(actorId,spaceId),work);
 }else await work();
}
