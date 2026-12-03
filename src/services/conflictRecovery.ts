import {cloudInventoryCache as cache} from '../db/cloudInventoryCache';
import {pullInventory} from './inventoryService';

/** Only resolve under the same lock as replay, after a current server authorization check. */
export async function archiveBlockedQueue(actorId:string,spaceId:string,expectedIds:string[],active:()=>boolean){
 if(typeof navigator==='undefined'||!navigator.locks)throw new Error('Safe cross-tab resolution unavailable');
 await navigator.locks.request(cache.lockName(actorId,spaceId),async()=>{
  if(!active())throw new Error('Workspace changed');
  const snapshot=await pullInventory(actorId,spaceId);
  if(!active())throw new Error('Workspace changed');
  await cache.save(actorId,spaceId,snapshot);
  if(!active())throw new Error('Workspace changed');
  await cache.archiveConflict(actorId,spaceId,expectedIds,crypto.randomUUID());
 });
}
