import type {Belonging,ContainmentNode,Trip} from './types';
import type {PanelTransferPolicy} from './locationInventory';

/** Conservative scoped protection: ordinary panel transfers are not packing commands.
 * Protect every live trip reference, bag contents, return spot and ancestor container.
 * Inconsistent references fail closed rather than guessing a safe location.
 */
export function localTripPanelPolicy(spaceId:string,trips:readonly Trip[],items:readonly Belonging[],nodes:readonly ContainmentNode[]):PanelTransferPolicy{
 const liveItems=items.filter(i=>i.spaceId===spaceId&&!i.deletedAt);
 const liveNodes=nodes.filter(n=>n.spaceId===spaceId&&!n.deletedAt);
 return scopedTripPanelPolicy(trips.filter(t=>t.spaceId===spaceId&&!t.deletedAt),liveItems,liveNodes);
}

type PolicyTrip={bags:readonly {containerNodeId:string}[];entries:readonly {belongingId?:string|null;previousNodeId?:string|null}[]};
type PolicyItem={id:string;containerNodeId?:string|null;allocations:readonly {nodeId:string|null}[]};
type PolicyNode={id:string;parentId:string|null;kind?:string};
export function scopedTripPanelPolicy(trips:readonly PolicyTrip[],liveItems:readonly PolicyItem[],liveNodes:readonly PolicyNode[]):PanelTransferPolicy{
 const byNode=new Map(liveNodes.map(n=>[n.id,n]));
 const byItem=new Map(liveItems.map(i=>[i.id,i]));
 const blockedItemIds=new Set<string>(),blockedNodeIds=new Set<string>(),protectedAncestors=new Set<string>();
 const fail=()=>({allowContainers:false,blockedItemIds:new Set(liveItems.map(i=>i.id)),blockedNodeIds:new Set(liveNodes.map(n=>n.id))});
 function ancestors(id:string){
  let cursor:string|null=id;const visited=new Set<string>();
  while(cursor!==null){
   const node=byNode.get(cursor);if(!node||visited.has(cursor))return null;
   visited.add(cursor);cursor=node.parentId;
  }
  return visited;
 }
 function protect(id:string){
  const chain=ancestors(id);if(!chain)return false;
  for(const a of chain)protectedAncestors.add(a);
  return true;
 }
 const protectedRoots=new Set<string>();
 for(const trip of trips){
  for(const bag of trip.bags){
   if(byNode.get(bag.containerNodeId)?.kind!=='container'||!protect(bag.containerNodeId))return fail();
   protectedRoots.add(bag.containerNodeId);
  }
  for(const entry of trip.entries){
   if(entry.previousNodeId){if(!protect(entry.previousNodeId))return fail();blockedNodeIds.add(entry.previousNodeId);}
   if(!entry.belongingId)continue;
   const item=byItem.get(entry.belongingId);if(!item)return fail();
   blockedItemIds.add(item.id);
   if(item.containerNodeId){if(!protect(item.containerNodeId))return fail();protectedRoots.add(item.containerNodeId);}
   for(const a of item.allocations){if(a.nodeId&&!protect(a.nodeId))return fail();}
  }
 }
 if(protectedRoots.size)for(const node of liveNodes){
  const chain=ancestors(node.id);if(!chain)return fail();
  if([...protectedRoots].some(id=>chain.has(id)))blockedNodeIds.add(node.id);
 }
 for(const item of liveItems){
  if(item.containerNodeId&&(protectedAncestors.has(item.containerNodeId)||blockedNodeIds.has(item.containerNodeId)))blockedItemIds.add(item.id);
  if(item.allocations.some(a=>a.nodeId&&blockedNodeIds.has(a.nodeId)))blockedItemIds.add(item.id);
 }
 return {allowContainers:true,blockedNodeIds,blockedItemIds};
}

/** Relocation is a physical container transfer, even when its layout is updated atomically. */
export function tripRelocationAllowed(policy:PanelTransferPolicy,itemId:string,sourceId:string,destinationId:string){
 return policy.allowContainers===true&&!policy.blockedItemIds.has(itemId)&&!policy.blockedNodeIds.has(sourceId)&&!policy.blockedNodeIds.has(destinationId);
}
