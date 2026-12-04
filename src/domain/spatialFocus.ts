import type { SpatialDocument } from './spatialDocument';

export type SpatialFocus={kind:'apartment'}|{kind:'room';roomId:string}|{kind:'object';furnitureId:string};
export const APARTMENT_FOCUS:SpatialFocus={kind:'apartment'};

export function resolveSpatialFocus(doc:SpatialDocument,focus:SpatialFocus):SpatialFocus {
 if(focus.kind==='room'&&!doc.rooms.some(r=>r.id===focus.roomId))return APARTMENT_FOCUS;
 if(focus.kind==='object'&&!doc.furniture.some(f=>f.id===focus.furnitureId))return APARTMENT_FOCUS;
 return focus;
}

/** Renderer-only slice. Never persist or treat a filtered document as an editable layout. */
export function spatialFocusSlice(doc:SpatialDocument,requested:SpatialFocus):SpatialDocument {
 const focus=resolveSpatialFocus(doc,requested);
 if(focus.kind==='apartment')return doc;
 const item=focus.kind==='object'?doc.furniture.find(f=>f.id===focus.furnitureId):undefined;
 const roomId=focus.kind==='room'?focus.roomId:item!.roomId;
 const furniture=doc.furniture.filter(f=>focus.kind==='object'?f.id===focus.furnitureId:f.roomId===roomId);
 const ids=new Set(furniture.map(f=>f.id));
 return {...doc,rooms:doc.rooms.filter(r=>r.id===roomId),furniture,...(doc.openings?{openings:doc.openings.filter(o=>focus.kind==='room'&&o.roomId===roomId)}:{}),
  zones:doc.zones.filter(z=>z.anchor.kind==='room'?focus.kind==='room'&&z.anchor.roomId===roomId:ids.has(z.anchor.furnitureId))};
}
