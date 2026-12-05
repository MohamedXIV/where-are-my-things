import { z } from 'zod';
import type {RelocationRequest} from '../domain/spatialContainerRelocation';
import { supabase } from './supabase';
import {CAPTURE_CATEGORIES,type CaptureMetadata} from '../domain/captureMetadata';
import {historySchema,type ItemDetails} from '../domain/itemDetails';
import { travelSchema } from './travelService';
import {moveDestination} from '../domain/inventoryWrites';

const allocation = z.object({id:z.string(),nodeId:z.string().nullable(),state:z.enum(['stored','unknown','lent']),lentTo:z.string().nullable(),quantity:z.number().int().positive()});
const snapshot = z.object({
 trips:travelSchema.optional(),
 photoPreviews:z.array(z.object({itemId:z.string(),path:z.string(),photoId:z.string()})).optional(),
 nodes:z.array(z.object({id:z.string(),name:z.string(),parentId:z.string().nullable(),kind:z.enum(['location','container']),version:z.number().int()})),
 items:z.array(z.object({nameAr:z.string().nullable().transform(v=>v??undefined).optional(),description:z.string().nullable().transform(v=>v??undefined).optional(),category:z.enum(CAPTURE_CATEGORIES).optional(),tags:z.array(z.string()).optional(),color:z.string().nullable().transform(v=>v??undefined).optional(),trackingMode:z.enum(['individual','quantity']).optional(),unit:z.string().nullable().transform(v=>v??undefined).optional(),ownerLabel:z.string().nullable().transform(v=>v??undefined).optional(),notes:z.string().nullable().transform(v=>v??undefined).optional(),id:z.string(),name:z.string(),version:z.number().int(),quantity:z.number().int(),isContainer:z.boolean(),containerNodeId:z.string().nullable().transform(v=>v??undefined).optional(),allocations:z.array(allocation)})),
});
export type InventorySnapshot = z.infer<typeof snapshot>;
export type InventoryCommand =
 | {kind:'create'; entityId:string; entityKind:'node'|'item'; name:string; nodeId:string|null; quantity:number; metadata?:CaptureMetadata}
 | {kind:'create-container';itemId:string;containerNodeId:string;name:string;parentId:string;containerType:'box'|'bag'}
 | {kind:'move-container';itemId:string;version:number;containerNodeId:string;nodeVersion:number;allocationId:string;fromNodeId:string;toNodeId:string;quantity:1}
 | ({kind:'relocate-container';quantity:1}&RelocationRequest)
 | {kind:'delete-item';itemId:string;version:number}
 | {kind:'edit';itemId:string;version:number;details:ItemDetails}
 | {kind:'move'; itemId:string; version:number; fromNodeId:string|null; fromState:'stored'|'unknown'|'lent'; fromLentTo:string|null; toNodeId:string|null; toState?:'stored'|'unknown'|'lent'; lentTo?:string|null; note?:string|null; quantity:number};
export interface PendingInventory {
 spaceId:string; operationId:string; command:InventoryCommand; conflict?:boolean;
}
async function rpc(name:string,args:Record<string,unknown>):Promise<unknown>{
 if(!supabase)throw new Error('Backend unavailable');
 const {data,error}=await supabase.rpc(name,args);
 if(error)throw error;
 return data;
}
export function isAccessDenied(error:unknown):boolean{
 return typeof error==='object' && error!==null && 'code' in error && error.code==='42501';
}
export async function pullInventory(actorId:string,spaceId:string):Promise<InventorySnapshot>{
 return snapshot.parse(await rpc('workspace_snapshot',{p_actor_id:actorId,p_space_id:spaceId}));
}
export async function pushInventory(actorId:string,pending:PendingInventory){
 const p=pending.command;
 const common={p_actor_id:actorId,p_space_id:pending.spaceId,p_operation_id:pending.operationId};
 const result=p.kind==='create'
 ? p.entityKind==='item'&&p.metadata
   ? await rpc('capture_item',{...common,p_entity_id:p.entityId,p_name:p.name,p_node_id:p.nodeId,p_quantity:p.quantity,p_metadata:p.metadata})
   : await rpc('inventory_create',{...common,p_entity_id:p.entityId,p_kind:p.entityKind,p_name:p.name,p_node_id:p.nodeId,p_quantity:p.quantity})
 : p.kind==='create-container'?await rpc('inventory_create_container',{...common,p_item_id:p.itemId,p_container_node_id:p.containerNodeId,p_name:p.name,p_parent_id:p.parentId,p_type:p.containerType})
 : p.kind==='move-container'?await rpc('inventory_move_container',{...common,p_item_id:p.itemId,p_expected_version:p.version,p_container_node_id:p.containerNodeId,p_expected_node_version:p.nodeVersion,p_allocation_id:p.allocationId,p_from_node_id:p.fromNodeId,p_to_node_id:p.toNodeId})
 : p.kind==='relocate-container'?await rpc('inventory_relocate_container',{...common,p_item_id:p.itemId,p_expected_version:p.itemVersion,p_container_node_id:p.nodeId,p_expected_node_version:p.nodeVersion,p_allocation_id:p.allocationId,p_from_node_id:p.sourceId,p_document_id:p.documentId,p_expected_revision:p.revision,p_destination_zone_id:p.destinationZoneId})
 : p.kind==='delete-item'?await rpc('inventory_delete_item',{...common,p_item_id:p.itemId,p_expected_version:p.version})
 : p.kind==='edit'?await rpc('edit_item_details',{...common,p_item_id:p.itemId,p_version:p.version,p_details:p.details})
 : await rpc('inventory_move',{...common,p_belonging_id:p.itemId,p_expected_version:p.version,p_from_node_id:p.fromNodeId,p_from_state:p.fromState,p_from_lent_to:p.fromLentTo,p_to_node_id:p.toNodeId,p_to_state:moveDestination(p).state,p_lent_to:moveDestination(p).lentTo,p_quantity:p.quantity,p_note:moveDestination(p).note});
 return z.object({status:z.enum(['ok','already_processed','conflict'])}).parse(result).status;
}

export async function pullItemHistory(actorId:string,spaceId:string,itemId:string){return historySchema.parse(await rpc('item_movement_history',{p_actor_id:actorId,p_space_id:spaceId,p_item_id:itemId}));}
