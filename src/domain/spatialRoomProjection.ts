import { furnitureParts, FURNITURE_COLORS } from './furnitureCatalog';
import { furnitureWorldPosition, rotateGround, zoneWorldPosition } from './spatialGeometry';
import type { SpatialDocument, SpatialPoint } from './spatialDocument';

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
   return {id:JSON.stringify([item.id,part.key]),furnitureId:item.id,position,size:part.size,yawRadians:babylonYawRadians(item.yawDegrees),color:FURNITURE_COLORS[part.color]};
  });
 });
 const zones=doc.zones.filter(z=>z.anchor.kind==='room'?z.anchor.roomId===roomId:furnitureIds.has(z.anchor.furnitureId)).flatMap(zone=>{
  const position=zoneWorldPosition(doc,zone);
  return position?[{id:zone.id,name:zone.name,nameAr:zone.nameAr,locationId:zone.locationId,position}]:[];
 });
 return {room,parts,zones,overBudget:parts.length>ROOM_RENDER_LIMITS.parts||zones.length>ROOM_RENDER_LIMITS.zones};
}

export type SpatialRoomProjection=NonNullable<ReturnType<typeof projectSpatialRoom>>;
