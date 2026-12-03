import type {SpatialDocument,SpatialZone} from './spatialDocument';
import {spatialGeometryIndex,type SpatialGeometryIndex} from './spatialGeometry';

export function spatialZoneLabel(doc:SpatialDocument,zone:SpatialZone,language:'en'|'ar',index:SpatialGeometryIndex=spatialGeometryIndex(doc)):string{
 const name=(r:{name:string;nameAr?:string})=>language==='ar'?r.nameAr||r.name:r.name;
 const item=zone.anchor.kind==='furniture'?index.furniture.get(zone.anchor.furnitureId):undefined;
 const roomId=zone.anchor.kind==='room'?zone.anchor.roomId:item?.roomId;
 const room=roomId?index.rooms.get(roomId):undefined;
 return [room&&name(room),item&&name(item),name(zone)].filter(Boolean).join(' / ');
}
