import { db } from '../db/dexie';
import { detectVersionConflict } from '../domain/syncQueue';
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

/**
 * Explicit offline synchronization engine between Dexie and Supabase.
 * - Preserves pending local operations across restarts.
 * - Never pretends a remote backend is connected when Supabase is unconfigured.
 * - Uses operationId idempotency and version conflict checks when pushing to Supabase.
 */
export async function runSyncCycle(): Promise<SyncRunSummary> {
  const store = useAppStore.getState();

  if (!platformAdapter.isOnline()) {
    store.setSyncStatus('offline');
    const pending = await db.syncOutbox.where('status').equals('pending').count();
    return { mode: isSupabaseConfigured ? 'supabase' : 'local', processed: 0, conflicts: 0, pendingRemaining: pending };
  }

  const pendingOps = await db.syncOutbox
    .where('status')
    .anyOf(['pending', 'failed'])
    .sortBy('createdAt');

  // Local Mode: keep honest local-first persistence without faking a remote sync
  if (!isSupabaseConfigured || !supabase) {
    store.setSyncStatus('synced', new Date().toISOString());
    return {
      mode: 'local',
      processed: 0,
      conflicts: 0,
      pendingRemaining: pendingOps.length,
    };
  }

  store.setSyncStatus('syncing');

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) {
    store.setSyncStatus('idle');
    return { mode: 'supabase', processed: 0, conflicts: 0, pendingRemaining: pendingOps.length };
  }

  let processed = 0;
  let conflicts = 0;

  for (const op of pendingOps) {
    try {
      await db.syncOutbox.update(op.operationId, { status: 'syncing' });
      const result = await pushOperationToSupabase(op);
      if (result === 'conflict') {
        conflicts += 1;
        await db.syncOutbox.update(op.operationId, {
          status: 'conflict',
          lastError: 'Remote record changed by another family member',
        });
      } else {
        processed += 1;
        await db.syncOutbox.update(op.operationId, { status: 'synced' });
      }
    } catch (err) {
      await db.syncOutbox.update(op.operationId, {
        status: 'failed',
        retryCount: op.retryCount + 1,
        lastError: err instanceof Error ? err.message : 'Sync push failed',
      });
    }
  }

  const remaining = await db.syncOutbox.where('status').anyOf(['pending', 'failed']).count();
  store.setSyncStatus(
    conflicts > 0 ? 'conflict' : remaining > 0 ? 'error' : 'synced',
    new Date().toISOString(),
  );

  return {
    mode: 'supabase',
    processed,
    conflicts,
    pendingRemaining: remaining,
  };
}

async function pushOperationToSupabase(op: SyncOperation): Promise<'ok' | 'conflict'> {
  if (!supabase) return 'ok';

  if (op.entityType === 'movement' && op.action === 'move') {
    const p = op.payload;
    const { data: remoteRow } = await supabase
      .from('belongings')
      .select('version')
      .eq('id', op.entityId)
      .maybeSingle();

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

  if (op.entityType === 'belonging' && op.action === 'upsert') {
    const p = op.payload;
    const { data: remoteRow } = await supabase
      .from('belongings')
      .select('version')
      .eq('id', op.entityId)
      .maybeSingle();

    const conflictCheck = detectVersionConflict(op, remoteRow?.version ?? null);
    if (conflictCheck.hasConflict) {
      return 'conflict';
    }

    const { error } = await supabase.from('belongings').upsert({
      id: p.id,
      space_id: op.spaceId,
      name: p.name,
      name_ar: p.nameAr ?? null,
      description: p.description ?? null,
      category: p.category ?? 'other',
      tags: p.tags ?? [],
      color: p.color ?? null,
      tracking_mode: p.trackingMode ?? 'individual',
      total_quantity: Number(p.totalQuantity ?? 1),
      unit: p.unit ?? null,
      is_container: Boolean(p.isContainer),
      container_node_id: p.containerNodeId ?? null,
      owner_label: p.ownerLabel ?? null,
      notes: p.notes ?? null,
      version: Number(p.version ?? 1),
    });
    if (error) throw error;
    return 'ok';
  }

  if (op.entityType === 'belonging' && op.action === 'delete') {
    const { error } = await supabase
      .from('belongings')
      .update({ deleted_at: op.payload.deletedAt ?? new Date().toISOString() })
      .eq('id', op.entityId);
    if (error) throw error;
  }

  return 'ok';
}
