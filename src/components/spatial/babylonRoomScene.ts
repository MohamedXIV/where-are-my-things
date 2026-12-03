import { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import type { SpatialRoomProjection } from '../../domain/spatialRoomProjection';

const STYLE={floorThickness:0.08,wallThickness:0.08,wallHeightRatio:0.46,maxWallHeight:1.3,markerDiameter:0.15,markerSegments:8,minimumRadius:1.5,maximumRadiusFactor:4,initialRadiusFactor:1.6} as const;

export function createBabylonRoomScene(engine:AbstractEngine,projection:SpatialRoomProjection,allowed:ReadonlySet<string>,canvas?:HTMLCanvasElement){
 if(projection.overBudget)throw new Error('Room exceeds 3D render budget');
 const scene=new Scene(engine);
 try{
  scene.clearColor=Color4.FromHexString('#F0EDE6FF');
  const {room,parts,zones}=projection;
  const {x,z}=room.origin,{width,depth,height}=room.dimensions;
  const center=new Vector3(x+width/2,height*0.18,z+depth/2);
  const extent=Math.max(width,depth,height,STYLE.minimumRadius);
  const camera=new ArcRotateCamera('room-camera',-Math.PI/3,Math.PI/3,extent*STYLE.initialRadiusFactor,center,scene);
  camera.lowerRadiusLimit=STYLE.minimumRadius/2;camera.upperRadiusLimit=extent*STYLE.maximumRadiusFactor;
  camera.lowerBetaLimit=0.1;camera.upperBetaLimit=Math.PI/2-0.02;
  camera.wheelDeltaPercentage=0.025;
  if(canvas)camera.attachControl(canvas,true);
  const light=new HemisphericLight('room-light',new Vector3(0.35,1,0.25),scene);
  light.intensity=0.95;
  const materials=new Map<string,StandardMaterial>();
  const material=(color:string,marker=false)=>{
   const key=color+':'+marker;
   let m=materials.get(key);
   if(!m){m=new StandardMaterial(key,scene);m.diffuseColor=Color3.FromHexString(color);m.specularColor=Color3.Black();if(marker)m.emissiveColor=m.diffuseColor.scale(0.5);materials.set(key,m);}
   return m;
  };
  const box=(id:string,position:Vector3,size:{width:number;height:number;depth:number},color:string,rotation=0)=>{
   const mesh=CreateBox(id,size,scene);mesh.position.copyFrom(position);mesh.rotation.y=rotation;mesh.material=material(color);mesh.isPickable=false;return mesh;
  };
  box('floor',new Vector3(center.x,-STYLE.floorThickness/2,center.z),{width,depth,height:STYLE.floorThickness},'#DFCAA8');
  // Low cutaway walls show the room boundary without hiding furniture.
  const wallHeight=Math.min(height*STYLE.wallHeightRatio,STYLE.maxWallHeight);
  box('back-wall',new Vector3(center.x,wallHeight/2,z),{width,height:wallHeight,depth:STYLE.wallThickness},'#D2DCD0');
  box('left-wall',new Vector3(x,wallHeight/2,center.z),{width:STYLE.wallThickness,height:wallHeight,depth},'#C6D2C7');
  for(const part of parts)box(part.id,new Vector3(part.position.x,part.position.y,part.position.z),part.size,part.color,part.yawRadians);
  const markerLocations=new Map<string,string>();
  for(const zone of zones){
   const linked=zone.locationId!==null&&allowed.has(zone.locationId);
   const marker=CreateSphere('zone:'+zone.id,{diameter:STYLE.markerDiameter,segments:STYLE.markerSegments},scene);
   marker.position.set(zone.position.x,zone.position.y,zone.position.z);
   marker.material=material(linked?'#167B76':'#969B96',true);
   marker.renderingGroupId=1;marker.isPickable=linked;
   if(linked&&zone.locationId)markerLocations.set(marker.id,zone.locationId);
  }
  return {scene,camera,markerLocations};
 }catch(error){scene.dispose();throw error;}
}
