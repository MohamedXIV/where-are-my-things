import type {InventoryReadModel} from './inventoryReadModel';
import type {LocationInventoryItem,PanelTransferDraft,PanelTransferPolicy} from './locationInventory';
import type {SearchNode} from './search';
import type {SpatialDocument} from './spatialDocument';

export type ContainerRow=LocationInventoryItem & {isContainer:boolean;containerNodeId?:string};
type Node=SearchNode & {kind?:string;version?:number};
export type ContainerIdentity={nodeId:string;version:number};

export function spatiallyFixedNodes(doc:SpatialDocument|null):ReadonlySet<string>{
 return new Set(doc?.zones.flatMap(z=>z.locationId?[z.locationId]:[])??[]);
}

/** Require a complete acyclic live ancestry, not just a matching immediate parent. */
function ancestry(nodes:ReadonlyMap<string,Node>,id:string):Set<string>|null{
 const seen=new Set<string>();
 let cursor:string|null=id;
 while(cursor!==null){
  if(seen.has(cursor))return null;
  const node=nodes.get(cursor);
  if(!node)return null;
  seen.add(cursor);cursor=node.parentId;
 }
 return seen;
}
export function containerIdentity<T extends ContainerRow,N extends Node>(model:InventoryReadModel<T,N>,item:T,source:string,policy:PanelTransferPolicy):ContainerIdentity|null{
 if(!policy.allowContainers||!item.isContainer||!item.containerNodeId||policy.blockedItemIds.has(item.id)||policy.blockedNodeIds.has(source))return null;
 const node=model.nodesMap.get(item.containerNodeId);
 if(!node||node.kind!=='container'||!Number.isInteger(node.version)||node.parentId!==source||item.allocations.length!==1)return null;
 const allocation=item.allocations[0];
 if(allocation.state!=='stored'||allocation.nodeId!==source||allocation.quantity!==1)return null;
 if(!ancestry(model.nodesMap,node.id))return null;
 if(model.items.filter(i=>i.isContainer&&i.containerNodeId===node.id).length!==1)return null;
 // Moving an ancestor of an authored storage marker could leave stale geometry.
 for(const id of policy.fixedSpatialNodeIds??[]){
  if(ancestry(model.nodesMap,id)?.has(node.id))return null;
 }
 return {nodeId:node.id,version:node.version!};
}
export function containerDestinationAllowed<T extends ContainerRow,N extends Node>(model:InventoryReadModel<T,N>,identity:ContainerIdentity,source:string,destination:string,policy:PanelTransferPolicy):boolean{
 if(!policy.allowContainers||source===destination||policy.blockedNodeIds.has(destination))return false;
 const node=model.nodesMap.get(identity.nodeId);
 if(!node||node.version!==identity.version||node.parentId!==source)return false;
 const chain=ancestry(model.nodesMap,destination);
 return !!chain&&!chain.has(identity.nodeId);
}
export function validateContainerDraft<T extends ContainerRow,N extends Node>(model:InventoryReadModel<T,N>,item:T,draft:PanelTransferDraft,policy:PanelTransferPolicy){
 const identity=containerIdentity(model,item,draft.sourceNodeId,policy);
 if(!identity||!draft.container||identity.nodeId!==draft.container.nodeId||identity.version!==draft.container.version||draft.quantity!==1||
 !containerDestinationAllowed(model,identity,draft.sourceNodeId,draft.destinationNodeId,policy))throw Error('Container move unavailable; refresh or use the dedicated workflow');
 return identity;
}
