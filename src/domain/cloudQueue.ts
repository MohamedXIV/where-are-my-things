import type { InventorySnapshot, InventoryCommand, PendingInventory } from '../services/inventoryService';
import type { PendingPhoto } from '../services/photoService';
import type { TravelCommand } from '../services/travelService';
import {localDetailsPatch} from './itemDetails';
import {moveDestination} from './inventoryWrites';
import { applyAllocationMove } from './containment';

export type CloudCommand =
 | {kind:'inventory'; id:string; spaceId:string; payload:PendingInventory; conflict?:boolean}
 | {kind:'photo'; id:string; spaceId:string; payload:PendingPhoto; conflict?:boolean}
 | {kind:'travel'; id:string; spaceId:string; payload:TravelCommand; conflict?:boolean};
export type QueueRow=CloudCommand & {sequence?:number};
export function isContainerCommand(row:CloudCommand){return row.kind==='inventory'&&(row.payload.command.kind==='create-container'||row.payload.command.kind==='move-container'||row.payload.command.kind==='relocate-container');}

export function isExclusiveInventoryCommand(row:CloudCommand){return isContainerCommand(row)||(row.kind==='inventory'&&row.payload.command.kind==='delete-item');}

export function inventoryCommand(spaceId:string,id:string,command:InventoryCommand):CloudCommand{
 return {kind:'inventory',id,spaceId,payload:{spaceId,operationId:id,command}};
}
export function photoCommand(p:PendingPhoto):CloudCommand{
 return {kind:'photo',id:p.photoId,spaceId:p.spaceId,payload:p};
}

export function travelCommand(spaceId:string,id:string,payload:TravelCommand):CloudCommand{return {kind:'travel',spaceId,id,payload};}

/** Project only the causal prefix we can validate. Never mutate the confirmed snapshot. */
export function projectInventory(base:InventorySnapshot,queue:CloudCommand[]):InventorySnapshot{
 let next:InventorySnapshot={...base,nodes:[...base.nodes],items:[...base.items]};
 for(const row of queue){
  if(row.conflict)break;
  // Travel changes are server-confirmed in this alpha; do not predict their effects.
  if(row.kind==='travel')break;
  if(row.kind==='photo'){
   if(!next.items.some(i=>i.id===row.payload.itemId))break;
   continue;
  }
  const c=row.payload.command;
  // Identity-aware container operations are confirmed by the server, never projected.
  if(isExclusiveInventoryCommand(row)){
   // Delete and container operations remain visible in their last confirmed state until receipt.
   break;
  }
  if(c.kind==='delete-item'||c.kind==='create-container'||c.kind==='move-container'||c.kind==='relocate-container')break;
  if(c.kind==='create'){
   if(c.nodeId&&!next.nodes.some(n=>n.id===c.nodeId))break;
   if(c.entityKind==='node'){
    if(next.nodes.some(n=>n.id===c.entityId))continue;
    next={...next,nodes:[...next.nodes,{id:c.entityId,name:c.name,parentId:c.nodeId,kind:'location',version:1}]};
   }else{
    if(next.items.some(i=>i.id===c.entityId))continue;
    next={...next,items:[...next.items,{id:c.entityId,name:c.name,...c.metadata,version:1,quantity:c.quantity,isContainer:false,allocations:[{id:row.id,nodeId:c.nodeId,state:c.nodeId?'stored':'unknown',lentTo:null,quantity:c.quantity}]}]};
   }
  }else if(c.kind==='edit'){
   const item=next.items.find(i=>i.id===c.itemId);
   if(!item||item.version!==c.version||item.isContainer)break;
   next={...next,items:next.items.map(i=>i.id===item.id?{...i,...localDetailsPatch(c.details),version:i.version+1}:i)};
  }else{
   const item=next.items.find(i=>i.id===c.itemId);
   // The server may already have applied this command after a lost response.
   // Do not speculate about later dependencies on a different version.
   if(!item||item.version!==c.version||item.isContainer||(c.toNodeId&&!next.nodes.some(n=>n.id===c.toNodeId)))break;
   try{
    const allocations=applyAllocationMove(item.allocations.map(a=>({...a,lentTo:a.lentTo??undefined})),{
     fromNodeId:c.fromNodeId,fromState:c.fromState,fromLentTo:c.fromLentTo??undefined,
     toNodeId:c.toNodeId,toState:moveDestination(c).state,lentTo:moveDestination(c).lentTo??undefined,quantity:c.quantity,newAllocationId:row.id,
    }).map(a=>({...a,lentTo:a.lentTo??null}));
    next={...next,items:next.items.map(i=>i.id===item.id?{...i,version:i.version+1,allocations}:i)};
   }catch{break;}
  }
 }
 return next;
}

export type DispatchResult='ok'|'already_processed'|'conflict';
export interface DrainPorts {
 head:()=>Promise<CloudCommand|undefined>;
 dispatch:(row:CloudCommand)=>Promise<DispatchResult>;
 acknowledge:(row:CloudCommand)=>Promise<void>;
 conflict:(row:CloudCommand)=>Promise<void>;
 active:()=>boolean;
}
export const MAX_SYNC_BATCH=100;
/** Stop on the first blocked or failed command. Only explicit receipts acknowledge a command. */
export async function drainCloudQueue(ports:DrainPorts,limit=MAX_SYNC_BATCH){
 let sent=0;
 while(sent<limit&&ports.active()){
  const row=await ports.head();
  if(!row||!ports.active())break;
  if(row.conflict)return {sent,blocked:true};
  const result=await ports.dispatch(row);
  if(result==='conflict'){await ports.conflict(row);return {sent,blocked:true};}
  if(result!=='ok'&&result!=='already_processed')throw new Error('Unknown sync receipt');
  await ports.acknowledge(row);
  sent++;
 }
 return {sent,blocked:false};
}

/** A definitive server conflict is required. Never discard an uncertain in-flight prefix. */
export function assertConflictArchive(rows:CloudCommand[],expectedIds:string[]){
 if(!rows.length||!rows[0].conflict)throw new Error('Refresh to confirm the blocked head first');
 if(rows.length!==expectedIds.length||rows.some((row,i)=>row.id!==expectedIds[i]))throw new Error('Queue changed; review it again');
 if(new Set(expectedIds).size!==expectedIds.length)throw new Error('Duplicate command IDs');
}
