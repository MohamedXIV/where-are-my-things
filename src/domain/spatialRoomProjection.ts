import { furnitureParts, furniturePartColor } from './furnitureCatalog';
import { furnitureWorldPosition, rotateGround, zoneWorldPosition, spatialGeometryIndex } from './spatialGeometry';
import type { SpatialDocument, SpatialPoint } from './spatialDocument';

import {resolveSpatialFocus, spatialFocusSlice, type SpatialFocus} from './spatialFocus';

export const ROOM_RENDER_LIMITS={parts:2000,zones:500} as const;

/** Babylon uses opposite yaw around +Y compared with the document's X/Z convention. */
export function babylonYawRadians(degrees:number):number {
 return -degrees*Math.PI/180;
}

export function projectSpatialRoom(doc:SpatialDocument,roomId:string){
 const room=doc.rooms.find(r=>r.id===roomId);
 if(!room)return null;
 const furniture=doc.furniture.filter(f=>f.roomId===roomId);
 const furnitureIds=new Set(furniture.map(f=>f.id));
 const parts=furniture.flatMap(item=>{
  const centre=furnitureWorldPosition(room,item);
  return furnitureParts(item).map(part=>{
   const offset=rotateGround(part.centre,item.yawDegrees);
   const position:SpatialPoint={x:centre.x+offset.x,y:centre.y+part.centre.y,z:centre.z+offset.z};
   return {id:JSON.stringify([item.id,part.key]),furnitureId:item.id,position,size:part.size,yawRadians:babylonYawRadians(item.yawDegrees),color:furniturePartColor(item,part.color)};
  });
 });
 const index=spatialGeometryIndex(doc);
 const zones=doc.zones.filter(z=>z.anchor.kind==='room'?z.anchor.roomId===roomId:furnitureIds.has(z.anchor.furnitureId)).flatMap(zone=>{
  const position=zoneWorldPosition(doc,zone,index);
  return position?[{id:zone.id,name:zone.name,nameAr:zone.nameAr,locationId:zone.locationId,position}]:[];
 });
 return {room,parts,zones,openings:(doc.openings??[]).filter(o=>o.roomId===roomId),overBudget:parts.length>ROOM_RENDER_LIMITS.parts||zones.length>ROOM_RENDER_LIMITS.zones};
}

export type SpatialRoomProjection=NonNullable<ReturnType<typeof projectSpatialRoom>>;

/** Shared view bounds include authored geometry, even if placed outside the room. */
export function projectSpatialView(doc:SpatialDocument,requested:SpatialFocus){
 const focus=resolveSpatialFocus(doc,requested),slice=spatialFocusSlice(doc,focus);
 const projections=slice.rooms.map(room=>projectSpatialRoom(slice,room.id)!);
 if(!projections.length)return null;
 const parts=projections.flatMap(p=>p.parts),zones=projections.flatMap(p=>p.zones);
 const rooms=focus.kind==='object'?[]:slice.rooms;
 const openings=focus.kind==='object'?[]:projections.flatMap(p=>p.openings);
 const bounds={minX:Infinity,minY:Infinity,minZ:Infinity,maxX:-Infinity,maxY:-Infinity,maxZ:-Infinity};
 const include=(x:number,y:number,z:number)=>{
  bounds.minX=Math.min(bounds.minX,x);bounds.maxX=Math.max(bounds.maxX,x);
  bounds.minY=Math.min(bounds.minY,y);bounds.maxY=Math.max(bounds.maxY,y);
  bounds.minZ=Math.min(bounds.minZ,z);bounds.maxZ=Math.max(bounds.maxZ,z);
 };
 for(const r of rooms){include(r.origin.x,0,r.origin.z);include(r.origin.x+r.dimensions.width,0,r.origin.z+r.dimensions.depth);}
 for(const p of parts){
  const yaw=-p.yawRadians*180/Math.PI;
  for(const x of [-p.size.width/2,p.size.width/2])for(const z of [-p.size.depth/2,p.size.depth/2]){
   const offset=rotateGround({x,z},yaw);
   include(p.position.x+offset.x,p.position.y-p.size.height/2,p.position.z+offset.z);
   include(p.position.x+offset.x,p.position.y+p.size.height/2,p.position.z+offset.z);
  }
 }
 for(const z of zones)include(z.position.x,z.position.y,z.position.z);
 // Unknown templates fall back to a block; valid object focus always has at least one part.
 if(!Number.isFinite(bounds.minX))return null;
 return {focus,rooms,parts,zones,openings,bounds,overBudget:parts.length>ROOM_RENDER_LIMITS.parts||zones.length>ROOM_RENDER_LIMITS.zones};
}
export type SpatialViewProjection=NonNullable<ReturnType<typeof projectSpatialView>>;
