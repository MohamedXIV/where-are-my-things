import { db } from './dexie';
import { parseSpatialDocument, type SpatialDocument } from '../domain/spatialDocument';
import { validateSpatialSave } from '../domain/spatialEdits';

export async function readLocalSpatialDocument(spaceId: string): Promise<SpatialDocument | null> {
  const row = await db.spatialDocuments.where('spaceId').equals(spaceId).first();
  return row ? parseSpatialDocument(row, spaceId) : null;
}

/** Local only: one document per workspace in alpha. Never mutate inventory records. */
export async function saveLocalSpatialDocument(spaceId: string, next: SpatialDocument, expectedRevision: number | null): Promise<SpatialDocument> {
  return db.transaction('rw', [db.spaces, db.nodes, db.spatialDocuments], async () => {
    if (!await db.spaces.get(spaceId)) throw new Error('Workspace unavailable');
    const current = await db.spatialDocuments.where('spaceId').equals(spaceId).first();
    const nodes = await db.nodes.where('spaceId').equals(spaceId).filter(n => !n.deletedAt).toArray();
    const saved = validateSpatialSave(spaceId, current ?? null, next, expectedRevision, new Set(nodes.map(n => n.id)));
    if (current) await db.spatialDocuments.put(saved);
    else await db.spatialDocuments.add(saved);
    return saved;
  });
}
