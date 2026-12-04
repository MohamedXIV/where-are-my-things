import type {AllocationState,ItemAllocation} from './types';
import type {SearchNode} from './search';
import type {InventoryCommand} from '../services/inventoryService';
export interface MoveItem {id:string;name:string;nameAr?:string;version:number;allocations:readonly (Omit<ItemAllocation,'lentTo'>&{lentTo?:string|null})[]}
export interface MoveRequest {container?:{nodeId:string;version:number};itemId:string;version:number;fromNodeId:string|null;fromState:AllocationState;fromLentTo:string|null;toNodeId:string|null;toState:AllocationState;lentTo:string|null;quantity:number;note:string|null}
export interface MoveDraft {sourceId:string;state:AllocationState;nodeId:string;borrower:string;quantity:number;note:string}
export type MoveWriter=(request:MoveRequest)=>Promise<void>;
export function prepareMove(item:MoveItem,draft:MoveDraft,destinations:readonly SearchNode[]):MoveRequest{
 const source=item.allocations.find(a=>a.id===draft.sourceId);
 if(!source)throw new Error('Source unavailable');
 if(!Number.isInteger(draft.quantity)||draft.quantity<1||draft.quantity>source.quantity)throw new Error('Invalid quantity');
 if(!['stored','unknown','lent'].includes(draft.state))throw new Error('Invalid state');
 if(draft.state==='stored'&&!destinations.some(n=>n.id===draft.nodeId))throw new Error('Destination unavailable');
 const borrower=draft.borrower.trim();
 if(draft.state==='lent'&&!borrower)throw new Error('Borrower required');
 return {itemId:item.id,version:item.version,fromNodeId:source.nodeId,fromState:source.state,fromLentTo:source.lentTo??null,toNodeId:draft.state==='stored'?draft.nodeId:null,toState:draft.state,lentTo:draft.state==='lent'?borrower:null,quantity:draft.quantity,note:draft.note.trim()||null};
}
export function toCloudMove(request:MoveRequest):Extract<InventoryCommand,{kind:'move'}>{
 if(request.container)throw Error('Cloud container move is not enabled');
 return {kind:'move',...request};
}

/** Preserve the original wire defaults for durable v1 commands queued before lending support. */
export function moveDestination(command:Extract<InventoryCommand,{kind:'move'}>){
 return {state:command.toState??(command.toNodeId?'stored':'unknown'),lentTo:command.lentTo??null,note:command.note??null};
}
