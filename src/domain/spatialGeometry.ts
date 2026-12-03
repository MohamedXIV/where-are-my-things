import type { GroundPoint, SpatialDocument, SpatialFurniture, SpatialPoint, SpatialRoom, SpatialZone } from './spatialDocument';

/** Metres. X/Z ground plane; +Y up. Positive yaw rotates +X toward +Z in the top-down view. */
export function rotateGround(point: GroundPoint, degrees: number): GroundPoint {
  const rad = degrees * Math.PI / 180;
  return { x: point.x * Math.cos(rad) - point.z * Math.sin(rad), z: point.x * Math.sin(rad) + point.z * Math.cos(rad) };
}

export function roomFootprint(room: SpatialRoom): GroundPoint[] {
  const { x,z } = room.origin, { width,depth } = room.dimensions;
  return [{x,z},{x:x+width,z},{x:x+width,z:z+depth},{x,z:z+depth}];
}

/** Furniture position is its bottom-centre relative to room origin. */
export function furnitureWorldPosition(room: SpatialRoom, furniture: SpatialFurniture): SpatialPoint {
  return {x:room.origin.x+furniture.position.x,y:furniture.position.y,z:room.origin.z+furniture.position.z};
}

export function furnitureFootprint(room: SpatialRoom, furniture: SpatialFurniture): GroundPoint[] {
  const centre = furnitureWorldPosition(room,furniture);
  const x = furniture.dimensions.width/2, z = furniture.dimensions.depth/2;
  return [{x:-x,z:-z},{x,z:-z},{x,z},{x:-x,z}].map(p=>{
    const rotated=rotateGround(p,furniture.yawDegrees);
    return {x:centre.x+rotated.x,z:centre.z+rotated.z};
  });
}

export function spatialGeometryIndex(doc:SpatialDocument){
 return {rooms:new Map(doc.rooms.map(r=>[r.id,r])),furniture:new Map(doc.furniture.map(f=>[f.id,f]))};
}
export type SpatialGeometryIndex=ReturnType<typeof spatialGeometryIndex>;

/** Zone positions are room-local or furniture-local relative to its bottom-centre. */
export function zoneWorldPosition(doc: SpatialDocument, zone: SpatialZone,index?:SpatialGeometryIndex): SpatialPoint | null {
  const anchor = zone.anchor;
  if (anchor.kind==='room') {
    const room=index?index.rooms.get(anchor.roomId):doc.rooms.find(r=>r.id===anchor.roomId);
    return room ? {x:room.origin.x+zone.position.x,y:zone.position.y,z:room.origin.z+zone.position.z} : null;
  }
  const furniture=index?index.furniture.get(anchor.furnitureId):doc.furniture.find(item=>item.id===anchor.furnitureId);
  const room=furniture && (index?index.rooms.get(furniture.roomId):doc.rooms.find(r=>r.id===furniture.roomId));
  if(!furniture||!room)return null;
  const centre=furnitureWorldPosition(room,furniture);
  const rotated=rotateGround(zone.position,furniture.yawDegrees);
  return {x:centre.x+rotated.x,y:centre.y+zone.position.y,z:centre.z+rotated.z};
}
