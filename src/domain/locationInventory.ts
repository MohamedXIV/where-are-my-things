import {validateContainerDraft,type ContainerIdentity} from './containerTransfer';
import type { InventoryReadModel } from './inventoryReadModel';
import { prepareMove, type MoveItem, type MoveRequest } from './inventoryWrites';
import type { SearchableBelonging, SearchNode } from './search';

export type LocationInventoryItem = Omit<SearchableBelonging, 'allocations'> & MoveItem;

/** Direct stored allocations only: a parent panel does not duplicate child contents. */
export function locationInventoryRows<T extends LocationInventoryItem, N extends SearchNode>(
  model: InventoryReadModel<T, N>,
  nodeId: string,
) {
  if (!model.nodesMap.has(nodeId)) return [];
  return model.items.flatMap(item => {
    const allocations: MoveItem['allocations'] = item.allocations;
    return allocations
      .filter(a => a.state === 'stored' && a.nodeId === nodeId && a.quantity > 0)
      .map(allocation => ({ item, allocation }));
  });
}

/** Window identity is a location ID within a single authorized scope. */
export function openLocationPanel(open: readonly string[], nodeId: string, nodes: ReadonlyMap<string, SearchNode>): string[] {
  if (!nodes.has(nodeId) || open.includes(nodeId)) return [...open];
  return [...open, nodeId];
}

export interface PanelTransferDraft {
  scope: string;
  itemId: string;
  version: number;
  allocationId: string;
  sourceNodeId: string;
  destinationNodeId: string;
  destinationZoneId?: string;
  quantity: number;
  container?:ContainerIdentity;
}

export interface PanelTransferPolicy {
  blockedNodeIds: ReadonlySet<string>;
  blockedItemIds: ReadonlySet<string>;
  allowContainers?:boolean;
  fixedSpatialNodeIds?:ReadonlySet<string>;
}

export function canTransferPanelRow(item: LocationInventoryItem & { isContainer: boolean }, nodeId: string, policy: PanelTransferPolicy): boolean {
  return !item.isContainer && !policy.blockedItemIds.has(item.id) && !policy.blockedNodeIds.has(nodeId);
}

export function preparePanelTransfer<T extends LocationInventoryItem & { isContainer: boolean }, N extends SearchNode>(
  model: InventoryReadModel<T, N>,
  draft: PanelTransferDraft,
  policy: PanelTransferPolicy,
): MoveRequest {
  if (draft.scope !== model.scope) throw new Error('Workspace changed');
  if (draft.sourceNodeId === draft.destinationNodeId || !model.nodesMap.has(draft.sourceNodeId) || !model.nodesMap.has(draft.destinationNodeId)) {
    throw new Error('Invalid transfer destination');
  }
  const row = locationInventoryRows(model, draft.sourceNodeId).find(r => r.item.id === draft.itemId && r.allocation.id === draft.allocationId);
  if (!row || row.item.version !== draft.version) throw new Error('Belonging changed; choose it again');
  if(row.item.isContainer){
    const container=validateContainerDraft(model,row.item,draft,policy);
    return {...prepareMove(row.item,{sourceId:row.allocation.id,state:'stored',nodeId:draft.destinationNodeId,borrower:'',quantity:1,note:''},model.nodes),container,containerAllocationId:row.allocation.id};
  }
  if (draft.container || !canTransferPanelRow(row.item, draft.sourceNodeId, policy) || policy.blockedNodeIds.has(draft.destinationNodeId)) {
    throw new Error('Use the dedicated packing or container workflow');
  }
  return prepareMove(row.item, { sourceId: row.allocation.id, state: 'stored', nodeId: draft.destinationNodeId, borrower: '', quantity: draft.quantity, note: '' }, model.nodes);
}
