import {spatialFocusSlice,type SpatialFocus} from './spatialFocus';
import type {SpatialDocument} from './spatialDocument';
import type {PanelTransferDraft,PanelTransferPolicy} from './locationInventory';

export interface WorldStorageTarget {zoneId:string;nodeId:string}
export function worldStorageTargets(doc:SpatialDocument|null,spaceId:string,focus:SpatialFocus,allowed:ReadonlySet<string>):WorldStorageTarget[]{
 if(!doc||doc.spaceId!==spaceId)return [];
 return spatialFocusSlice(doc,focus).zones.flatMap(z=>z.locationId&&allowed.has(z.locationId)?[{zoneId:z.id,nodeId:z.locationId}]:[]);
}
export function resolveWorldStorageTarget(targets:readonly WorldStorageTarget[],zoneId:string,sourceNodeId:string,policy:PanelTransferPolicy):WorldStorageTarget|null{
 const target=targets.find(z=>z.zoneId===zoneId);
 return target&&target.nodeId!==sourceNodeId&&!policy.blockedNodeIds.has(target.nodeId)?target:null;
}
/** A world-origin draft must retain the exact zone-to-location binding until confirmation. */
export function worldTransferStillValid(draft:PanelTransferDraft,targets:readonly WorldStorageTarget[],policy:PanelTransferPolicy):boolean{
 if(!draft.destinationZoneId)return true;
 return resolveWorldStorageTarget(targets,draft.destinationZoneId,draft.sourceNodeId,policy)?.nodeId===draft.destinationNodeId;
}
