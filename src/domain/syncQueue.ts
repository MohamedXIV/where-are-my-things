import type { SyncOperation } from './types';

/**
 * Pure sync queue rules for idempotent offline synchronization and conflict detection.
 */
export function enqueueOperationIdempotent(
  queue: SyncOperation[],
  incoming: SyncOperation,
): SyncOperation[] {
  if (queue.some((op) => op.operationId === incoming.operationId)) {
    return queue; // Idempotent: ignore duplicate operationId
  }
  return [...queue, incoming];
}

export interface ConflictCheckResult {
  hasConflict: boolean;
  reason?: string;
}

/**
 * Detects version conflicts before pushing a local mutation to remote state
 * so concurrent inventory movements are never silently overwritten.
 */
export function detectVersionConflict(
  operation: SyncOperation,
  remoteVersion: number | null,
): ConflictCheckResult {
  if (remoteVersion === null) {
    return { hasConflict: false };
  }
  if (remoteVersion > operation.baseVersion) {
    return {
      hasConflict: true,
      reason: `Remote version (${remoteVersion}) is ahead of local base version (${operation.baseVersion})`,
    };
  }
  return { hasConflict: false };
}

export function getNextRetryDelayMs(retryCount: number): number {
  const clamped = Math.min(Math.max(0, retryCount), 6);
  return 1000 * Math.pow(2, clamped);
}

/** Only acknowledge operations whose entire payload is handled by the current push implementation. */
export function getPushBlockReason(operation: SyncOperation): string | null {
  const { entityType, action, payload } = operation;
  if (entityType === 'movement' && action === 'move') return null;
  if (entityType === 'node' && action === 'upsert') {
    return payload.photoUrl ? 'Node photo synchronization is not implemented' : null;
  }
  if (entityType === 'belonging' && action === 'upsert') {
    // Full snapshots include allocations, photos and (on creation) history.
    // The legacy metadata-only upsert cannot acknowledge these safely.
    return 'Complete belonging snapshot synchronization is not implemented';
  }
  if (entityType === 'belonging' && action === 'delete') return null;
  return `Unsupported sync operation: ${entityType}/${action}`;
}

/** An interrupted request may have reached the server; preserve it for reconciliation. */
export function interruptedOperationPatch(): Pick<SyncOperation, 'status' | 'lastError'> {
  return {
    status: 'conflict',
    lastError: 'Previous sync was interrupted; remote outcome requires reconciliation',
  };
}
