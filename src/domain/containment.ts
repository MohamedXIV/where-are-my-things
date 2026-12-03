import type { AllocationState, ContainmentNode, ItemAllocation } from './types';

export function buildNodesMap(nodes: ContainmentNode[]): Map<string, ContainmentNode> {
  const map = new Map<string, ContainmentNode>();
  for (const node of nodes) {
    if (!node.deletedAt) {
      map.set(node.id, node);
    }
  }
  return map;
}

/**
 * Dynamically resolves the full breadcrumb path from root to target node.
 * Moving a container updates only its own parentId; every descendant's
 * effective breadcrumb immediately reflects the new ancestor chain.
 */
export function resolveBreadcrumb<T extends {id:string;parentId:string|null}>(
  nodeId: string | null | undefined,
  nodesMap: ReadonlyMap<string,T>,
): T[] {
  if (!nodeId) return [];
  const trail: T[] = [];
  const visited = new Set<string>();
  let currentId: string | null | undefined = nodeId;

  while (currentId) {
    if (visited.has(currentId)) {
      break; // Guard against corrupted cycle
    }
    visited.add(currentId);
    const node = nodesMap.get(currentId);
    if (!node) break;
    trail.push(node);
    currentId = node.parentId;
  }

  return trail.reverse();
}

export function formatBreadcrumb<T extends {id:string;parentId:string|null;name:string;nameAr?:string|null}>(
  nodeId: string | null | undefined,
  nodesMap: ReadonlyMap<string,T>,
  lang: 'ar' | 'en',
  separator = ' / ',
): string {
  const trail = resolveBreadcrumb(nodeId, nodesMap);
  return trail
    .map((n) => (lang === 'ar' ? n.nameAr || n.name : n.name))
    .join(separator);
}

/**
 * Returns true if setting nodeId's parent to proposedParentId would create a cycle.
 */
export function wouldCreateCycle(
  nodeId: string,
  proposedParentId: string | null,
  nodesMap: Map<string, ContainmentNode>,
): boolean {
  if (!proposedParentId) return false;
  if (nodeId === proposedParentId) return true;

  const visited = new Set<string>();
  let cursor: string | null | undefined = proposedParentId;
  while (cursor) {
    if (cursor === nodeId) return true;
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = nodesMap.get(cursor)?.parentId ?? null;
  }
  return false;
}

/**
 * Returns all descendant node IDs of a given node (excluding the node itself).
 */
export function getDescendantIds(
  rootId: string,
  nodes: ContainmentNode[],
): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const n of nodes) {
    if (n.deletedAt || !n.parentId) continue;
    const list = childrenByParent.get(n.parentId) ?? [];
    list.push(n.id);
    childrenByParent.set(n.parentId, list);
  }

  const result = new Set<string>();
  const queue: string[] = [rootId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const children = childrenByParent.get(current) ?? [];
    for (const childId of children) {
      if (!result.has(childId)) {
        result.add(childId);
        queue.push(childId);
      }
    }
  }
  return result;
}

export function getValidParentOptions(
  nodeId: string | null,
  nodes: ContainmentNode[],
): ContainmentNode[] {
  const activeNodes = nodes.filter((n) => !n.deletedAt);
  if (!nodeId) return activeNodes;
  const descendants = getDescendantIds(nodeId, activeNodes);
  return activeNodes.filter((n) => n.id !== nodeId && !descendants.has(n.id));
}

export interface MoveAllocationInput {
  fromNodeId: string | null;
  fromState: AllocationState;
  fromLentTo?: string;
  toNodeId: string | null;
  toState: AllocationState;
  lentTo?: string;
  quantity: number;
  newAllocationId: string;
}

/**
 * Pure, atomic allocation update supporting full moves, partial quantity splits,
 * lending, and unknown-location transitions while strictly preventing negative quantities.
 */
export function applyAllocationMove(
  currentAllocations: ItemAllocation[],
  input: MoveAllocationInput,
): ItemAllocation[] {
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    throw new Error('Move quantity must be a positive integer');
  }

  if (input.toState === 'stored' && !input.toNodeId) {
    throw new Error('Destination location is required for stored items');
  }

  if (input.toState === 'lent' && (!input.lentTo || !input.lentTo.trim())) {
    throw new Error('Borrower name is required when lending an item');
  }

  const next = currentAllocations.map((a) => ({ ...a }));
  const sourceIdx = next.findIndex(
    (a) =>
      a.state === input.fromState &&
      (a.nodeId ?? null) === (input.fromNodeId ?? null) &&
      (input.fromState !== 'lent' || (a.lentTo ?? '') === (input.fromLentTo ?? '')),
  );

  if (sourceIdx === -1) {
    throw new Error('Source allocation not found');
  }

  const source = next[sourceIdx];
  if (input.quantity > source.quantity) {
    throw new Error('Cannot move more than the available quantity at the source location');
  }

  // Decrement or remove source allocation
  if (source.quantity === input.quantity) {
    next.splice(sourceIdx, 1);
  } else {
    next[sourceIdx] = {
      ...source,
      quantity: source.quantity - input.quantity,
    };
  }

  // Merge into existing matching destination bucket or create new bucket
  const normalizedTargetNode = input.toState === 'stored' ? input.toNodeId : null;
  const normalizedLentTo = input.toState === 'lent' ? input.lentTo?.trim() : undefined;

  const targetIdx = next.findIndex(
    (a) =>
      a.state === input.toState &&
      (a.nodeId ?? null) === normalizedTargetNode &&
      (input.toState !== 'lent' || (a.lentTo ?? '') === (normalizedLentTo ?? '')),
  );

  if (targetIdx !== -1) {
    next[targetIdx] = {
      ...next[targetIdx],
      quantity: next[targetIdx].quantity + input.quantity,
    };
  } else {
    next.push({
      id: input.newAllocationId,
      nodeId: normalizedTargetNode,
      state: input.toState,
      lentTo: normalizedLentTo,
      quantity: input.quantity,
    });
  }

  return next;
}

export function getEffectiveTotalQuantity(allocations: ItemAllocation[]): number {
  return allocations.reduce((sum, a) => sum + Math.max(0, a.quantity), 0);
}
