import type { SpatialDocument } from './spatialDocument';
import type { SpatialFocus } from './spatialFocus';
import type { InventoryReadModel } from './inventoryReadModel';
import type { SearchableBelonging, SearchNode } from './search';
import type { ItemAllocation } from './types';

export interface SpatialSearchRequest {
 scope:string; itemId:string; nodeId:string; zoneId:string|null;
}
export interface SpatialSearchTarget {
 request:SpatialSearchRequest; quantity:number; zoneName?:string; zoneNameAr?:string; focus?:SpatialFocus;
}
type SearchItem=SearchableBelonging & {allocations:readonly Pick<ItemAllocation,'nodeId'|'state'|'quantity'>[];spaceId?:string};
type Model=InventoryReadModel<SearchItem,SearchNode>;

/** Exact stored allocations only; no guessed positions for unknown/lent items or ancestor containers. */
export function spatialSearchTargets(model:Model,doc:SpatialDocument|null,itemId:string):SpatialSearchTarget[]{
 const item=model.items.find(i=>i.id===itemId&&(i.spaceId===undefined||i.spaceId===model.spaceId)&&!i.deletedAt);
 if(!item)return [];
 const quantities=new Map<string,number>();
 for(const a of item.allocations){
  if(a.state==='stored'&&a.nodeId&&model.nodesMap.has(a.nodeId))quantities.set(a.nodeId,(quantities.get(a.nodeId)??0)+a.quantity);
 }
 const zones=doc?.spaceId===model.spaceId?doc.zones:[];
 const targets:SpatialSearchTarget[]=[];
 for(const [nodeId,quantity] of quantities){
  const base={scope:model.scope,itemId,nodeId};
  const linked=zones.filter(z=>z.locationId===nodeId);
  if(!linked.length)targets.push({request:{...base,zoneId:null},quantity});
  else for(const z of linked)targets.push({request:{...base,zoneId:z.id},quantity,zoneName:z.name,zoneNameAr:z.nameAr,
   focus:z.anchor.kind==='room'?{kind:'room',roomId:z.anchor.roomId}:{kind:'object',furnitureId:z.anchor.furnitureId}});
 }
 return targets;
}

export function parseSpatialSearchRequest(input:unknown):SpatialSearchRequest|null{
 if(!input||typeof input!=='object')return null;
 const r=input as Record<string,unknown>;
 const valid=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=160;
 if(typeof r.scope!=='string'||!r.scope.length||r.scope.length>1024||!valid(r.itemId)||!valid(r.nodeId)||!(r.zoneId===null||valid(r.zoneId)))return null;
 return {scope:r.scope,itemId:r.itemId,nodeId:r.nodeId,zoneId:r.zoneId};
}

/** Re-resolve after navigation and every live inventory/layout update. Never follow a stale or foreign ID. */
export function resolveSpatialSearch(model:Model,doc:SpatialDocument|null,request:SpatialSearchRequest):SpatialSearchTarget|null{
 if(request.scope!==model.scope)return null;
 const targets=spatialSearchTargets(model,doc,request.itemId);
 const exact=targets.find(t=>t.request.nodeId===request.nodeId&&t.request.zoneId===request.zoneId);
 if(exact)return exact;
 // A removed/rebound marker does not invalidate the exact inventory allocation.
 if(targets.some(t=>t.request.nodeId===request.nodeId)){
  const quantity=targets.find(t=>t.request.nodeId===request.nodeId)!.quantity;
  return {request:{...request,zoneId:null},quantity};
 }
 return null;
}
