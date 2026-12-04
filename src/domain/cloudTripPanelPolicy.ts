import type {InventorySnapshot} from '../services/inventoryService';
import {scopedTripPanelPolicy} from './localTripPanelPolicy';
import type {PanelTransferPolicy} from './locationInventory';
/** Server still enforces the authoritative policy during replay. */
export function cloudTripPanelPolicy(snapshot:InventorySnapshot|null):PanelTransferPolicy{
 if(!snapshot?.trips)return {allowContainers:false,blockedItemIds:new Set(snapshot?.items.map(i=>i.id)??[]),blockedNodeIds:new Set(snapshot?.nodes.map(n=>n.id)??[])};
 return scopedTripPanelPolicy(snapshot.trips.map(t=>({bags:t.bags.map(b=>({containerNodeId:b.nodeId})),entries:t.entries.map(e=>({belongingId:e.itemId,previousNodeId:e.previousNodeId}))})),snapshot.items,snapshot.nodes);
}
