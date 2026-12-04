import { z } from 'zod';
import {rescaleFurnitureZones} from './furnitureCatalog';
import {FURNITURE_PALETTES,SUBDIVISION_LIMITS,subdivisionSpec} from './furnitureCustomizationConfig';

export const SPATIAL_LIMITS = {
  coordinate: 1000,
  dimension: 100,
  minDimension: 0.01,
  rooms: 100,
  furniture: 2000,
  zones: 10000,
  openings: 400,
  openingsPerRoom: 16,
  idLength: 160,
  labelLength: 120,
} as const;

const id = z.string().min(1).max(SPATIAL_LIMITS.idLength);
const label = z.string().trim().min(1).max(SPATIAL_LIMITS.labelLength);
const coordinate = z.number().min(-SPATIAL_LIMITS.coordinate).max(SPATIAL_LIMITS.coordinate);
const dimension = z.number().min(SPATIAL_LIMITS.minDimension).max(SPATIAL_LIMITS.dimension);
const ground = z.object({ x: coordinate, z: coordinate }).strict();
const point = ground.extend({ y: coordinate }).strict();
const dimensions = z.object({ width: dimension, depth: dimension, height: dimension }).strict();
const yaw = z.number().min(-180).max(180);

const roomSchema = z.object({
  id, name: label, nameAr: label.optional(),
  origin: ground, dimensions,
  kind: z.enum(['room','corridor']).optional(),
}).strict();

const openingSchema=z.object({
 id,name:label,nameAr:label.optional(),roomId:id,
 kind:z.enum(['door','window']),wall:z.enum(['minX','maxX','minZ','maxZ']),
 offset:z.number().min(0).max(100),width:dimension,height:dimension,sill:z.number().min(0).max(100),
}).strict();

export const furnitureSchema = z.object({
  id, roomId: id, templateId: id,
  name: label, nameAr: label.optional(),
  position: point, dimensions, yawDegrees: yaw,
  customization:z.object({palette:z.enum(FURNITURE_PALETTES).optional(),count:z.number().int().min(SUBDIVISION_LIMITS.min).max(SUBDIVISION_LIMITS.max).optional()}).strict().optional(),
}).strict().superRefine((item,ctx)=>{
 if(item.customization?.count!==undefined&&!subdivisionSpec(item.templateId))ctx.addIssue({code:'custom',path:['customization','count'],message:'Template does not support subdivisions'});
});

const zoneSchema = z.object({
  id, name: label, nameAr: label.optional(),
  kind: z.enum(['surface','interior','underneath','ground','hanging','movable']),
  anchor: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('room'), roomId: id }).strict(),
    z.object({ kind: z.literal('furniture'), furnitureId: id }).strict(),
  ]),
  position: point,
  templateSlot: id.optional(),
  // Null is a visual-only anchor. Never derive item quantities or location IDs from mesh IDs.
  locationId: id.nullable(),
}).strict();

export const spatialDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  id, spaceId: id, revision: z.number().int().positive(),
  name: label, nameAr: label.optional(),
  rooms: z.array(roomSchema).max(SPATIAL_LIMITS.rooms),
  furniture: z.array(furnitureSchema).max(SPATIAL_LIMITS.furniture),
  zones: z.array(zoneSchema).max(SPATIAL_LIMITS.zones),
  openings:z.array(openingSchema).max(SPATIAL_LIMITS.openings).optional(),
}).strict().superRefine((doc, ctx) => {
  const used = new Set<string>([doc.id]);
  for (const [key, rows] of [['rooms', doc.rooms], ['furniture', doc.furniture], ['zones', doc.zones], ['openings',doc.openings??[]]] as const) {
    rows.forEach((row, index) => {
      if (used.has(row.id)) ctx.addIssue({ code: 'custom', path: [key,index,'id'], message: 'Duplicate spatial identifier' });
      used.add(row.id);
    });
  }
  const rooms = new Set(doc.rooms.map(room => room.id));
  const furniture = new Set(doc.furniture.map(item => item.id));
  const roomMap=new Map(doc.rooms.map(r=>[r.id,r]));
  const groups=new Map<string,{offset:number;width:number}[]>();
  const counts=new Map<string,number>();
  (doc.openings??[]).forEach((o,i)=>{
    const room=roomMap.get(o.roomId),count=(counts.get(o.roomId)??0)+1;
    counts.set(o.roomId,count);
    const issue=(message:string)=>ctx.addIssue({code:'custom',path:['openings',i],message});
    if(!room){issue('Missing opening room');return;}
    const length=o.wall.endsWith('X')?room.dimensions.depth:room.dimensions.width;
    if(o.offset+o.width>length+1e-9||o.sill+o.height>room.dimensions.height+1e-9||(o.kind==='door'&&o.sill!==0))issue('Opening exceeds wall bounds');
    if(count>SPATIAL_LIMITS.openingsPerRoom)issue('Too many room openings');
    const key=JSON.stringify([o.roomId,o.wall]),group=groups.get(key)??[];
    if(group.some(p=>o.offset<p.offset+p.width-1e-9&&p.offset<o.offset+o.width-1e-9))issue('Overlapping wall openings');
    group.push(o);groups.set(key,group);
  });
  doc.furniture.forEach((item,index) => {
    if (!rooms.has(item.roomId)) ctx.addIssue({ code:'custom', path:['furniture',index,'roomId'], message:'Missing room' });
  });
  const furnitureById=new Map(doc.furniture.map(item=>[item.id,item]));
  const templateSlots = new Set<string>();
  doc.zones.forEach((zone,index) => {
    if(zone.templateSlot!==undefined){
      if(zone.anchor.kind!=='furniture')ctx.addIssue({code:'custom',path:['zones',index,'templateSlot'],message:'Template slot requires furniture anchor'});
      else {
        const key=JSON.stringify([zone.anchor.furnitureId,zone.templateSlot]);
        if(templateSlots.has(key))ctx.addIssue({code:'custom',path:['zones',index,'templateSlot'],message:'Duplicate furniture template slot'});
        templateSlots.add(key);
        const item=furnitureById.get(zone.anchor.furnitureId),spec=item&&subdivisionSpec(item.templateId),count=item?.customization?.count;
        if(spec&&count!==undefined){
          const slot=new RegExp('^'+spec.kind+'-([1-9][0-9]*)
      }
    }
    if (zone.anchor.kind === 'room' ? !rooms.has(zone.anchor.roomId) : !furniture.has(zone.anchor.furnitureId)) {
      ctx.addIssue({ code:'custom', path:['zones',index,'anchor'], message:'Missing spatial anchor' });
    }
  });
});

export type SpatialDocument = z.infer<typeof spatialDocumentSchema>;
export type SpatialOpening=z.infer<typeof openingSchema>;
export type SpatialRoom = z.infer<typeof roomSchema>;
export type SpatialFurniture = z.infer<typeof furnitureSchema>;
export type SpatialZone = z.infer<typeof zoneSchema>;
export type SpatialPoint = z.infer<typeof point>;
export type GroundPoint = z.infer<typeof ground>;

export function parseSpatialDocument(input: unknown, spaceId: string): SpatialDocument {
  const doc = spatialDocumentSchema.parse(input);
  if (doc.spaceId !== spaceId) throw new Error('Spatial workspace changed');
  return doc;
}

/** A missing or revoked binding must not open a panel. It is retained for explicit repair. */
export function resolveZoneLocation(doc: SpatialDocument, zoneId: string, spaceId: string, allowedLocations: ReadonlySet<string>): string | null {
  if (doc.spaceId !== spaceId) return null;
  const locationId = doc.zones.find(zone => zone.id === zoneId)?.locationId;
  return locationId && allowedLocations.has(locationId) ? locationId : null;
}

/** Use when admitting new spatial edits; persisted stale references remain inspectable. */
export function assertSpatialBindings(doc: SpatialDocument, spaceId: string, allowedLocations: ReadonlySet<string>) {
  if (doc.spaceId !== spaceId) throw new Error('Spatial workspace changed');
  if (doc.zones.some(zone => zone.locationId !== null && !allowedLocations.has(zone.locationId))) throw new Error('Unavailable inventory binding');
}

/** Visual transforms never emit inventory commands. Revision is for the spatial document only. */
export function editFurnitureTransform(doc: SpatialDocument, expectedRevision: number, furnitureId: string, transform: Pick<SpatialFurniture,'position'|'yawDegrees'|'dimensions'>): SpatialDocument {
  if (doc.revision !== expectedRevision) throw new Error('Spatial revision conflict');
  const previous=doc.furniture.find(item=>item.id===furnitureId);
  if (!previous) throw new Error('Furniture unavailable');
  const item={...previous,position:transform.position,yawDegrees:transform.yawDegrees,dimensions:transform.dimensions};
  return spatialDocumentSchema.parse({...doc,revision:doc.revision+1,furniture:doc.furniture.map(f=>f.id===furnitureId?item:f),zones:rescaleFurnitureZones(doc.zones,item)});
}

/** Bound zones require explicit repair/unbinding before visual removal. Never touch inventory rows. */
export function removeVisualFurniture(doc: SpatialDocument, expectedRevision: number, furnitureId: string): SpatialDocument {
  if (doc.revision !== expectedRevision) throw new Error('Spatial revision conflict');
  if (!doc.furniture.some(item => item.id === furnitureId)) throw new Error('Furniture unavailable');
  const attached = (zone: SpatialZone) => zone.anchor.kind === 'furniture' && zone.anchor.furnitureId === furnitureId;
  if (doc.zones.some(zone => attached(zone) && zone.locationId !== null)) throw new Error('Furniture has bound storage zones');
  return spatialDocumentSchema.parse({...doc,revision:doc.revision+1,furniture:doc.furniture.filter(item=>item.id!==furnitureId),zones:doc.zones.filter(zone=>!attached(zone))});
}
).exec(zone.templateSlot);
          if(slot&&Number(slot[1])>count)ctx.addIssue({code:'custom',path:['zones',index,'templateSlot'],message:'Subdivision slot exceeds configured count'});
        }
      }
    }
    if (zone.anchor.kind === 'room' ? !rooms.has(zone.anchor.roomId) : !furniture.has(zone.anchor.furnitureId)) {
      ctx.addIssue({ code:'custom', path:['zones',index,'anchor'], message:'Missing spatial anchor' });
    }
  });
});

export type SpatialDocument = z.infer<typeof spatialDocumentSchema>;
export type SpatialOpening=z.infer<typeof openingSchema>;
export type SpatialRoom = z.infer<typeof roomSchema>;
export type SpatialFurniture = z.infer<typeof furnitureSchema>;
export type SpatialZone = z.infer<typeof zoneSchema>;
export type SpatialPoint = z.infer<typeof point>;
export type GroundPoint = z.infer<typeof ground>;

export function parseSpatialDocument(input: unknown, spaceId: string): SpatialDocument {
  const doc = spatialDocumentSchema.parse(input);
  if (doc.spaceId !== spaceId) throw new Error('Spatial workspace changed');
  return doc;
}

/** A missing or revoked binding must not open a panel. It is retained for explicit repair. */
export function resolveZoneLocation(doc: SpatialDocument, zoneId: string, spaceId: string, allowedLocations: ReadonlySet<string>): string | null {
  if (doc.spaceId !== spaceId) return null;
  const locationId = doc.zones.find(zone => zone.id === zoneId)?.locationId;
  return locationId && allowedLocations.has(locationId) ? locationId : null;
}

/** Use when admitting new spatial edits; persisted stale references remain inspectable. */
export function assertSpatialBindings(doc: SpatialDocument, spaceId: string, allowedLocations: ReadonlySet<string>) {
  if (doc.spaceId !== spaceId) throw new Error('Spatial workspace changed');
  if (doc.zones.some(zone => zone.locationId !== null && !allowedLocations.has(zone.locationId))) throw new Error('Unavailable inventory binding');
}

/** Visual transforms never emit inventory commands. Revision is for the spatial document only. */
export function editFurnitureTransform(doc: SpatialDocument, expectedRevision: number, furnitureId: string, transform: Pick<SpatialFurniture,'position'|'yawDegrees'|'dimensions'>): SpatialDocument {
  if (doc.revision !== expectedRevision) throw new Error('Spatial revision conflict');
  const previous=doc.furniture.find(item=>item.id===furnitureId);
  if (!previous) throw new Error('Furniture unavailable');
  const item={...previous,position:transform.position,yawDegrees:transform.yawDegrees,dimensions:transform.dimensions};
  return spatialDocumentSchema.parse({...doc,revision:doc.revision+1,furniture:doc.furniture.map(f=>f.id===furnitureId?item:f),zones:rescaleFurnitureZones(doc.zones,item)});
}

/** Bound zones require explicit repair/unbinding before visual removal. Never touch inventory rows. */
export function removeVisualFurniture(doc: SpatialDocument, expectedRevision: number, furnitureId: string): SpatialDocument {
  if (doc.revision !== expectedRevision) throw new Error('Spatial revision conflict');
  if (!doc.furniture.some(item => item.id === furnitureId)) throw new Error('Furniture unavailable');
  const attached = (zone: SpatialZone) => zone.anchor.kind === 'furniture' && zone.anchor.furnitureId === furnitureId;
  if (doc.zones.some(zone => attached(zone) && zone.locationId !== null)) throw new Error('Furniture has bound storage zones');
  return spatialDocumentSchema.parse({...doc,revision:doc.revision+1,furniture:doc.furniture.filter(item=>item.id!==furnitureId),zones:doc.zones.filter(zone=>!attached(zone))});
}
