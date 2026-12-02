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
