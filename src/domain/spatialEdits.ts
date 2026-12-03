import { parseSpatialDocument, assertSpatialBindings, type SpatialDocument, type SpatialRoom, type SpatialFurniture, type SpatialZone } from './spatialDocument';

export function newSpatialDocument(spaceId: string, id: string, name: string): SpatialDocument {
  return parseSpatialDocument({schemaVersion:1,id,spaceId,revision:1,name,rooms:[],furniture:[],zones:[]},spaceId);
}

export type SpatialEdit =
  | {kind:'room'; room:SpatialRoom}
  | {kind:'furniture'; furniture:SpatialFurniture}
  | {kind:'zone'; zone:SpatialZone};

function upsert<T extends {id:string}>(rows:T[], row:T):T[] {
  return rows.some(r=>r.id===row.id) ? rows.map(r=>r.id===row.id?row:r) : [...rows,row];
}

/** Shared by both editors. Existing furniture/zone identities are stable; changing bindings is explicit. */
export function applySpatialEdit(doc:SpatialDocument, expectedRevision:number, edit:SpatialEdit):SpatialDocument {
  if(doc.revision!==expectedRevision)throw new Error('Spatial revision conflict');
  const next={...doc,revision:doc.revision+1};
  if(edit.kind==='room')next.rooms=upsert(doc.rooms,edit.room);
  else if(edit.kind==='furniture')next.furniture=upsert(doc.furniture,edit.furniture);
  else next.zones=upsert(doc.zones,edit.zone);
  return parseSpatialDocument(next,doc.spaceId);
}

export function validateSpatialSave(spaceId:string, current:SpatialDocument|null, input:unknown, expectedRevision:number|null, allowed:ReadonlySet<string>):SpatialDocument {
  const next=parseSpatialDocument(input,spaceId);
  if(current===null){
    if(expectedRevision!==null||next.revision!==1)throw new Error('Spatial revision conflict');
  }else{
    const previous=parseSpatialDocument(current,spaceId);
    if(previous.id!==next.id||previous.revision!==expectedRevision||next.revision!==previous.revision+1)throw new Error('Spatial revision conflict');
    // A binding must not disappear by omitting a row in a replacement document.
    const nextZoneIds=new Set(next.zones.map(z=>z.id));
    for(const zone of previous.zones)if(zone.locationId!==null&&!nextZoneIds.has(zone.id))throw new Error('Bound zone removal requires explicit unbinding');
  }
  // Preserve previously stale references for inspection; never admit new unavailable references.
  const unchanged=new Set(current?.zones.filter(z=>z.locationId!==null).map(z=>JSON.stringify([z.id,z.locationId]))??[]);
  assertSpatialBindings({...next,zones:next.zones.filter(z=>!unchanged.has(JSON.stringify([z.id,z.locationId])))},spaceId,allowed);
  return next;
}
