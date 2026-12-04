import {TransformNode} from '@babylonjs/core/Meshes/transformNode';
import {Vector3} from '@babylonjs/core/Maths/math.vector';
import type {Scene} from '@babylonjs/core/scene';
import {furnitureWorldPosition} from '../../domain/spatialGeometry';
import {babylonYawRadians,type SpatialViewProjection} from '../../domain/spatialRoomProjection';
import {SPATIAL_LIMITS,type SpatialDocument} from '../../domain/spatialDocument';
import {MANIPULATION,rotateFurniture,type FurnitureTransform} from '../../domain/spatialManipulation';

export function createFurniturePreview(scene:Scene,projection:SpatialViewProjection,doc:SpatialDocument,id:string){
 const item=doc.furniture.find(f=>f.id===id);
 const room=item&&doc.rooms.find(r=>r.id===item.roomId);
 const parts=projection.parts.filter(p=>p.furnitureId===id);
 if(!item||!room||!parts.length)return null;
 const root=new TransformNode('preview:'+id,scene);
 const world=furnitureWorldPosition(room,item);
 root.position.set(world.x,world.y,world.z);
 root.rotation.y=babylonYawRadians(item.yawDegrees);
 root.computeWorldMatrix(true);
 const meshes=parts.map(p=>scene.getMeshById(p.id)).filter(m=>m!==null);
 const zoneIds=new Set(doc.zones.filter(z=>z.anchor.kind==='furniture'&&z.anchor.furnitureId===id).map(z=>z.id));
 for(const z of projection.zones)if(zoneIds.has(z.id)){
  const marker=scene.getMeshById('zone:'+z.id);if(marker)meshes.push(marker);
 }
 for(const mesh of meshes){mesh.computeWorldMatrix(true);mesh.setParent(root);}
 const apply=(transform:FurnitureTransform)=>{
  root.position.set(room.origin.x+transform.position.x,transform.position.y,room.origin.z+transform.position.z);
  root.rotationQuaternion=null;root.rotation.set(0,babylonYawRadians(transform.yawDegrees),0);
  root.computeWorldMatrix(true);
 };
 const read=(snap:boolean):FurnitureTransform=>{
  const step=(v:number)=>snap?Math.round(v/MANIPULATION.step)*MANIPULATION.step:v;
  const bound=(v:number)=>Math.max(-SPATIAL_LIMITS.coordinate,Math.min(SPATIAL_LIMITS.coordinate,step(v)));
  const yaw=-(root.rotationQuaternion?.toEulerAngles().y??root.rotation.y)*180/Math.PI;
  const angle=snap?Math.round(yaw/MANIPULATION.rotationStep)*MANIPULATION.rotationStep:yaw;
  const result={position:{x:bound(root.position.x-room.origin.x),y:item.position.y,z:bound(root.position.z-room.origin.z)},dimensions:{...item.dimensions},yawDegrees:rotateFurniture(item,angle-item.yawDegrees).yawDegrees};
  if(![result.position.x,result.position.z,result.yawDegrees].every(Number.isFinite))throw new Error('Invalid preview transform');
  return result;
 };
 // The preview owns no inventory state. Dispose with the containing scene.
 return {root,apply,read,origin:Vector3.FromArray([world.x,world.y,world.z])};
}
