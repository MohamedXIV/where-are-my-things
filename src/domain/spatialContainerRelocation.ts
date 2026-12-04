import type {InventoryReadModel} from './inventoryReadModel';
import type {SearchNode} from './search';
import type {ContainerRow} from './containerTransfer';
import {containerDestinationAllowed,containerIdentity} from './containerTransfer';
import {furnitureFootprint} from './spatialGeometry';
import {parseSpatialDocument,type SpatialDocument} from './spatialDocument';

export type RelocationRequest={itemId:string;itemVersion:number;nodeId:string;nodeVersion:number;allocationId:string;sourceId:string;destinationZoneId:string;documentId:string;revision:number};
export type RelocationModel=InventoryReadModel<ContainerRow,SearchNode & {kind?:string;version?:number}>;
type Model=RelocationModel;
const policy={allowContainers:true,blockedItemIds:new Set<string>(),blockedNodeIds:new Set<string>()};
const portableTemplates=new Set(['box-v1','suitcase-v1','backpack-v1']);
function subtree(model:Model,id:string){
 const result=new Set([id]);
 const children=new Map<string,string[]>();
 for(const n of model.nodes){if(n.parentId){const rows=children.get(n.parentId)??[];rows.push(n.id);children.set(n.parentId,rows);}}
 const pending=[id];
 for(let i=0;i<pending.length;i++){for(const child of children.get(pending[i])??[]){if(result.has(child))throw Error('Invalid container tree');result.add(child);pending.push(child);}}
 return result;
}
/** Only an unambiguous portable furniture representation may travel with the container. */
function source(model:Model,doc:SpatialDocument,item:ContainerRow){
 const allocation=item.allocations[0];
 if(!allocation?.nodeId||model.spaceId!==doc.spaceId)return null;
 const identity=containerIdentity(model,item,allocation.nodeId,policy);
 if(!identity)return null;
 const own=doc.zones.filter(z=>z.locationId===identity.nodeId);
 if(own.length!==1||own[0].anchor.kind!=='furniture')return null;
 const furnitureId=own[0].anchor.furnitureId;
 const furniture=doc.furniture.find(f=>f.id===furnitureId);
 if(!furniture||!portableTemplates.has(furniture.templateId))return null;
 const descendants=subtree(model,identity.nodeId);
 for(const z of doc.zones){
  if(!z.locationId)continue;
  const attached=z.anchor.kind==='furniture'&&z.anchor.furnitureId===furnitureId;
  if(attached!==descendants.has(z.locationId))return null;
 }
 return {identity,allocation,furniture};
}
export function planContainerRelocation(model:Model,doc:SpatialDocument,request:RelocationRequest){
 if(doc.id!==request.documentId||doc.revision!==request.revision)throw Error('Spatial revision conflict');
 const item=model.items.find(i=>i.id===request.itemId);
 const s=item&&source(model,doc,item);
 if(!item||!s||item.version!==request.itemVersion||s.identity.nodeId!==request.nodeId||s.identity.version!==request.nodeVersion||s.allocation.id!==request.allocationId||s.allocation.nodeId!==request.sourceId)throw Error('Container changed or protected');
 const zone=doc.zones.find(z=>z.id===request.destinationZoneId);
 if(!zone||zone.anchor.kind!=='room'||zone.kind!=='ground'||!zone.locationId||zone.position.y!==0||!containerDestinationAllowed(model,s.identity,request.sourceId,zone.locationId,policy))throw Error('Invalid relocation destination');
 const roomId=zone.anchor.roomId;
 const room=doc.rooms.find(r=>r.id===roomId);
 if(!room||model.nodesMap.get(zone.locationId)?.kind!=='location'||doc.zones.filter(z=>z.locationId===zone.locationId).length!==1)throw Error('Ambiguous destination');
 const furniture={...s.furniture,roomId,position:{...zone.position}};
 const footprint=furnitureFootprint(room,furniture);
 const eps=1e-8;
 if(furniture.dimensions.height>room.dimensions.height||footprint.some(p=>p.x<room.origin.x-eps||p.z<room.origin.z-eps||p.x>room.origin.x+room.dimensions.width+eps||p.z>room.origin.z+room.dimensions.depth+eps))throw Error('Container exceeds room bounds');
 return {destinationId:zone.locationId,document:parseSpatialDocument({...doc,revision:doc.revision+1,furniture:doc.furniture.map(f=>f.id===furniture.id?furniture:f)},doc.spaceId)};
}
export function relocationOptions(model:Model,doc:SpatialDocument){
 return model.items.flatMap(item=>{
  const s=source(model,doc,item);if(!s)return [];
  const destinations=doc.zones.flatMap(zone=>{
   const request:RelocationRequest={itemId:item.id,itemVersion:item.version,nodeId:s.identity.nodeId,nodeVersion:s.identity.version,allocationId:s.allocation.id,sourceId:s.allocation.nodeId!,destinationZoneId:zone.id,documentId:doc.id,revision:doc.revision};
   try{planContainerRelocation(model,doc,request);return [{zone,request}];}catch{return [];}
  });
  return destinations.length?[{item,destinations}]:[];
 });
}
