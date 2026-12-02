import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type {
  Belonging,
  ContainmentNode,
  MovementEvent,
  PackingTemplate,
  Space,
  Trip,
} from '../domain/types';
import { db } from './dexie';

export interface SpaceBackupManifest {
  formatVersion: number;
  exportedAt: string;
  space: Space;
  nodes: ContainmentNode[];
  belongings: Belonging[];
  movements: MovementEvent[];
  trips: Trip[];
  packingTemplates: PackingTemplate[];
}

function dataUrlToBytes(dataUrl: string): Uint8Array | null {
  const parts = dataUrl.split(',');
  if (parts.length !== 2) return null;
  try {
    const bin = atob(parts[1]);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      arr[i] = bin.charCodeAt(i);
    }
    return arr;
  } catch {
    return null;
  }
}

function bytesToBase64DataUrl(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:image/jpeg;base64,${btoa(binary)}`;
}

/**
 * Exports the active space as a portable ZIP archive containing structured JSON
 * plus extracted photo files (`photos/<id>.jpg`) for zero vendor lock-in.
 */
export async function exportSpaceToZip(spaceId: string): Promise<Blob> {
  const space = await db.spaces.get(spaceId);
  if (!space) throw new Error('Space not found');

  const [nodes, belongings, movements, trips, packingTemplates] = await Promise.all([
    db.nodes.where('spaceId').equals(spaceId).toArray(),
    db.belongings.where('spaceId').equals(spaceId).toArray(),
    db.movements.where('spaceId').equals(spaceId).toArray(),
    db.trips.where('spaceId').equals(spaceId).toArray(),
    db.packingTemplates.where('spaceId').equals(spaceId).toArray(),
  ]);

  const files: Record<string, Uint8Array> = {};

  const portableBelongings = belongings.map((b) => ({
    ...b,
    photos: b.photos.map((p) => {
      if (p.dataUrl.startsWith('data:image/')) {
        const bytes = dataUrlToBytes(p.dataUrl);
        if (bytes) {
          const path = `photos/${p.id}.jpg`;
          files[path] = bytes;
          return { ...p, dataUrl: path, thumbUrl: path };
        }
      }
      return p;
    }),
  }));

  const manifest: SpaceBackupManifest = {
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    space,
    nodes,
    belongings: portableBelongings,
    movements,
    trips,
    packingTemplates,
  };

  files['inventory.json'] = strToU8(JSON.stringify(manifest, null, 2));
  const zipped = zipSync(files, { level: 6 });
  return new Blob([zipped.buffer as ArrayBuffer], { type: 'application/zip' });
}

export async function importSpaceFromZip(file: File): Promise<Space> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const entries = unzipSync(buf);
  const manifestBytes = entries['inventory.json'];
  if (!manifestBytes) {
    throw new Error('Invalid backup archive: inventory.json not found');
  }

  const parsed = JSON.parse(strFromU8(manifestBytes)) as SpaceBackupManifest;
  if (!parsed?.space?.id || !Array.isArray(parsed.belongings)) {
    throw new Error('Invalid backup manifest format');
  }

  const restoredBelongings = parsed.belongings.map((b) => ({
    ...b,
    photos: (b.photos ?? []).map((p) => {
      if (p.dataUrl.startsWith('photos/') && entries[p.dataUrl]) {
        const url = bytesToBase64DataUrl(entries[p.dataUrl]);
        return { ...p, dataUrl: url, thumbUrl: url };
      }
      return p;
    }),
  }));

  await db.transaction(
    'rw',
    [db.spaces, db.nodes, db.belongings, db.movements, db.trips, db.packingTemplates],
    async () => {
      await db.spaces.put(parsed.space);
      if (parsed.nodes?.length) await db.nodes.bulkPut(parsed.nodes);
      if (restoredBelongings.length) await db.belongings.bulkPut(restoredBelongings);
      if (parsed.movements?.length) await db.movements.bulkPut(parsed.movements);
      if (parsed.trips?.length) await db.trips.bulkPut(parsed.trips);
      if (parsed.packingTemplates?.length) await db.packingTemplates.bulkPut(parsed.packingTemplates);
    },
  );

  return parsed.space;
}
