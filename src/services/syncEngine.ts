import { db } from '../db/dexie';
import { detectVersionConflict, getPushBlockReason, interruptedOperationPatch } from '../domain/syncQueue';
import type { SyncOperation } from '../domain/types';
import { platformAdapter } from '../platform/browserAdapter';
import { useAppStore } from '../store/useAppStore';
import { isSupabaseConfigured, supabase } from './supabase';

export interface SyncRunSummary {
  mode: 'local' | 'supabase';
  processed: number;
  conflicts: number;
  pendingRemaining: number;
}

const unresolvedStatuses: SyncOperation['status'][] = ['pending', 'failed', 'syncing', 'conflict'];
let activeCycle: Promise<SyncRunSummary> | undefined;

async function countUnresolved(): Promise<number> {
  return db.syncOutbox.where('status').anyOf(unresolvedStatuses).count();
}

/** Coalesce concurrent triggers; Web Locks also coordinate tabs on the same origin. */
export function runSyncCycle(): Promise<SyncRunSummary> {
  if (activeCycle) return activeCycle;
  const work = typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request('ayn-ashyai-sync-outbox', () => performSyncCycle(true))
    : performSyncCycle(false);
  activeCycle = work.finally(() => { activeCycle = undefined; });
  return activeCycle;
}

async function performSyncCycle(exclusiveAcrossTabs: boolean): Promise<SyncRunSummary> {
  const store = useAppStore.getState();
  const mode = isSupabaseConfigured && supabase ? 'supabase' : 'local';
  const summary = async (processed = 0): Promise<SyncRunSummary> => ({
    mode, processed,
    conflicts: await db.syncOutbox.where('status').equals('conflict').count(),
    pendingRemaining: await countUnresolved(),
  });

  try {
    if (!platformAdapter.isOnline()) {
      store.setSyncStatus('offline');
      return await summary();
    }
    if (mode === 'local' || !supabase) {
      store.setSyncStatus('idle', null);
      return await summary();
    }

    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData.session) {
      store.setSyncStatus('idle');
      return await summary();
    }

    // Only recover abandoned claims when cross-tab exclusion is guaranteed.
    // Never automatically replay a request with an unknown remote outcome.
    if (exclusiveAcrossTabs) {
      await db.syncOutbox.where('status').equals('syncing').modify(interruptedOperationPatch());
    }

    const pendingOps = await db.syncOutbox.where('status')
      .anyOf(['pending', 'failed']).sortBy('createdAt');

    // Preserve causal order conservatively until entity-level dependencies and
    // reconciliation are implemented. Existing conflicts require review.
    const blocked = await db.syncOutbox.where('status').anyOf(['conflict', 'syncing']).count();
    if (blocked) {
      store.setSyncStatus('conflict');
      return await summary();
    }

    store.setSyncStatus('syncing');
    let processed = 0;
    for (const op of pendingOps) {
      const reason = getPushBlockReason(op);
      if (reason) {
        await db.syncOutbox.update(op.operationId, { status: 'failed', lastError: reason });
        break;
      }

      // Atomically claim the operation even on platforms without Web Locks.
      const claimed = await db.transaction('rw', db.syncOutbox, async () => {
        const current = await db.syncOutbox.get(op.operationId);
        if (!current || !['pending', 'failed'].includes(current.status)) return false;
        await db.syncOutbox.update(op.operationId, { status: 'syncing' });
        return true;
      });
      if (!claimed) break;

      try {
        const result = await pushOperationToSupabase(op);
        if (result === 'conflict') {
          await db.syncOutbox.update(op.operationId, {
            status: 'conflict',
            lastError: 'Remote record changed by another family member',
          });
          break;
        }
        await db.syncOutbox.update(op.operationId, { status: 'synced', lastError: undefined });
        processed += 1;
      } catch (err) {
        // A network or persistence failure can leave the remote outcome unknown.
        // Do not replay blindly until operation-level reconciliation is implemented.
        await db.syncOutbox.update(op.operationId, {
          status: 'conflict',
          retryCount: op.retryCount + 1,
          lastError: err instanceof Error ? err.message : 'Sync push requires reconciliation',
        });
        break;
      }
    }

    const result = await summary(processed);
    // This engine is push-only. Never advertise complete cloud synchronization.
    store.setSyncStatus(result.conflicts > 0 ? 'conflict' : result.pendingRemaining > 0 ? 'error' : 'partial');
    return result;
  } catch (error) {
    store.setSyncStatus('error');
    throw error;
  }
}

async function pushOperationToSupabase(op: SyncOperation): Promise<'ok' | 'conflict'> {
  if (!supabase) throw new Error('Supabase is not configured');
  const blockReason = getPushBlockReason(op);
  if (blockReason) throw new Error(blockReason);

  if (op.entityType === 'movement' && op.action === 'move') {
    const p = op.payload;
    const { data: remoteRow, error: readError } = await supabase
      .from('belongings')
      .select('version')
      .eq('id', op.entityId)
      .maybeSingle();

    if (readError) throw readError;
    const conflictCheck = detectVersionConflict(op, remoteRow?.version ?? null);
    if (conflictCheck.hasConflict) {
      return 'conflict';
    }

    const { error } = await supabase.rpc('move_belonging_atomic', {
      p_operation_id: op.operationId,
      p_space_id: op.spaceId,
      p_belonging_id: op.entityId,
      p_from_node_id: (p.fromNodeId as string | null) ?? null,
      p_to_node_id: (p.toNodeId as string | null) ?? null,
      p_to_state: (p.toState as string) ?? 'stored',
      p_lent_to: (p.lentTo as string | null) ?? null,
      p_quantity: Number(p.quantity ?? 1),
      p_note: (p.note as string | null) ?? null,
    });
    if (error) throw error;
    return 'ok';
  }

  if (op.entityType === 'node' && op.action === 'upsert') {
    const p = op.payload;
    const { error } = await supabase.from('containment_nodes').upsert({
      id: p.id,
      space_id: op.spaceId,
      parent_id: p.parentId ?? null,
      kind: p.kind ?? 'location',
      location_type: p.locationType ?? 'other',
      name: p.name,
      name_ar: p.nameAr ?? null,
      description: p.description ?? null,
      tags: p.tags ?? [],
      is_favorite: Boolean(p.isFavorite),
      is_reusable_bag: Boolean(p.isReusableBag),
      version: Number(p.version ?? 1),
    });
    if (error) throw error;
    return 'ok';
  }

  if (op.entityType === 'belonging' && op.action === 'delete') {
    const { error } = await supabase
      .from('belongings')
      .update({ deleted_at: op.payload.deletedAt ?? new Date().toISOString() })
      .eq('id', op.entityId)
      .eq('space_id', op.spaceId)
      .select('id')
      .single();
    if (error) throw error;
    return 'ok';
  }

  throw new Error('Unsupported sync operation');
}
