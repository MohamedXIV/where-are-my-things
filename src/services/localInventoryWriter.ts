import {moveOrdinaryBelonging} from '../db/dexie';
import type {MoveWriter} from '../domain/inventoryWrites';
export function localMoveWriter(spaceId:string,movedByName:string):MoveWriter{
 return request=>moveOrdinaryBelonging({
  belongingId:request.itemId,expectedSpaceId:spaceId,expectedVersion:request.version,
  fromNodeId:request.fromNodeId,fromState:request.fromState,fromLentTo:request.fromLentTo??undefined,
  toNodeId:request.toNodeId,toState:request.toState,lentTo:request.lentTo??undefined,
  quantity:request.quantity,note:request.note??undefined,movedByName,
 });
}
