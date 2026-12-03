import type { InventoryReadModel } from './inventoryReadModel';
import type { MoveItem } from './inventoryWrites';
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
