import type {Belonging,ContainmentNode} from './types';
import type {InventorySnapshot} from '../services/inventoryService';
import type {SearchableBelonging,SearchNode} from './search';

export interface InventoryReadModel<T extends SearchableBelonging,N extends SearchNode>{
 readonly scope:string;
 readonly items:readonly T[];
 readonly nodes:readonly N[];
 readonly nodesMap:ReadonlyMap<string,N>;
}
export function localInventoryReadModel(spaceId:string,items:Belonging[],nodes:ContainmentNode[]):InventoryReadModel<Belonging,ContainmentNode>{
 const scopedItems=items.filter(i=>i.spaceId===spaceId&&!i.deletedAt);
 const scopedNodes=nodes.filter(n=>n.spaceId===spaceId&&!n.deletedAt);
 return {scope:spaceId,items:scopedItems,nodes:scopedNodes,nodesMap:new Map(scopedNodes.map(n=>[n.id,n]))};
}
export function cloudInventoryReadModel(actorId:string,spaceId:string,snapshot:InventorySnapshot):InventoryReadModel<InventorySnapshot['items'][number],InventorySnapshot['nodes'][number]>{
 // Snapshot is authorized by the cloud controller. No fake local record or fallback to demo storage.
 return {scope:JSON.stringify([actorId,spaceId]),items:snapshot.items,nodes:snapshot.nodes,nodesMap:new Map(snapshot.nodes.map(n=>[n.id,n]))};
}
