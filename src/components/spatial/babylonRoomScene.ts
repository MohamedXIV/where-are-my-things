import '@babylonjs/core/Culling/ray';
import { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { SPATIAL_PALETTE as PALETTE, farCutawayWalls, type CutawaySide } from '../../domain/spatialPresentation';
import { WALL_SIDES, wallLength, wallPoint, wallSegments } from '../../domain/spatialOpenings';
import type { CompartmentReveal } from '../../domain/compartmentReveal';
import type { SpatialRoomProjection, SpatialViewProjection } from '../../domain/spatialRoomProjection';

const STYLE={floorThickness:0.12,wallThickness:0.08,wallHeightRatio:0.42,maxWallHeight:1.25,markerDiameter:0.15,markerSegments:8,minimumRadius:1.5,maximumRadiusFactor:4,initialRadiusFactor:1.6} as const;

export function createBabylonRoomScene(engine:AbstractEngine,projection:SpatialRoomProjection,allowed:ReadonlySet<string>,canvas?:HTMLCanvasElement){
 const r=projection.room;
 return createBabylonSpatialScene(engine,{...projection,focus:{kind:'room',roomId:r.id},rooms:[r],bounds:{minX:r.origin.x,maxX:r.origin.x+r.dimensions.width,minY:0,maxY:r.dimensions.height,minZ:r.origin.z,maxZ:r.origin.z+r.dimensions.depth}},allowed,canvas);
}

export function createBabylonSpatialScene(engine:AbstractEngine,projection:SpatialViewProjection,allowed:ReadonlySet<string>,canvas?:HTMLCanvasElement,highlightZoneId?:string|null){
 if(projection.overBudget)throw new Error('Room exceeds 3D render budget');
 const scene=new Scene(engine);
 try{
  scene.clearColor=Color4.FromHexString(PALETTE.background+'FF');
  const {rooms,parts,zones,bounds,focus,openings}=projection;
  const center=new Vector3((bounds.minX+bounds.maxX)/2,(bounds.minY+bounds.maxY)/2,(bounds.minZ+bounds.maxZ)/2);
  const extent=Math.max(bounds.maxX-bounds.minX,bounds.maxY-bounds.minY,bounds.maxZ-bounds.minZ,STYLE.minimumRadius);
  const camera=new ArcRotateCamera('room-camera',-Math.PI/3,Math.PI/3,extent*STYLE.initialRadiusFactor,center,scene);
  camera.lowerRadiusLimit=STYLE.minimumRadius/2;camera.upperRadiusLimit=extent*STYLE.maximumRadiusFactor;
  camera.lowerBetaLimit=0.1;camera.upperBetaLimit=Math.PI/2-0.02;
  camera.wheelDeltaPercentage=0.025;
  if(canvas)camera.attachControl(canvas,true);
  const light=new HemisphericLight('room-light',new Vector3(0.35,1,0.25),scene);
  light.intensity=0.95;
  light.groundColor=Color3.FromHexString('#A5A8A3');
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
  const roomMeshes=new Map<string,string>(),furnitureMeshes=new Map<string,string>();
  for(const room of rooms){
   const {x,z}=room.origin,{width,depth,height}=room.dimensions;
   const cx=x+width/2,cz=z+depth/2;
   const floor=box('floor:'+room.id,new Vector3(cx,-STYLE.floorThickness/2,cz),{width,depth,height:STYLE.floorThickness},room.kind==='corridor'?PALETTE.corridor:PALETTE.floor);
   if(focus.kind==='apartment'){floor.isPickable=true;roomMeshes.set(floor.id,room.id);}
   // Apartment view uses floor outlines rather than duplicate internal walls.
   if(focus.kind==='room'){
    const wallHeight=Math.min(height*STYLE.wallHeightRatio,STYLE.maxWallHeight);
    const names={minZ:'back-wall:',maxZ:'front-wall:',minX:'left-wall:',maxX:'right-wall:'} as const;
    const walls=Object.fromEntries(WALL_SIDES.map(side=>{
     const authored=openings.filter(o=>o.roomId===room.id&&o.wall===side);
     const h=authored.length?height:wallHeight;
     const segments=wallSegments(wallLength(room,side),h,authored);
     const alongX=side.endsWith('Z');
     const meshes=segments.map((s,i)=>{
      const p=wallPoint(room,side,(s.start+s.end)/2);
      const length=s.end-s.start;
      return box(names[side]+room.id+(i?':'+i:''),new Vector3(p.x,(s.bottom+s.top)/2,p.z),{width:alongX?length:STYLE.wallThickness,height:s.top-s.bottom,depth:alongX?STYLE.wallThickness:length},alongX?PALETTE.wallZ:PALETTE.wallX);
     });
     // A thin window sill or doorway threshold visually identifies the opening.
     for(const o of authored){
      const p=wallPoint(room,side,o.offset+o.width/2);
      meshes.push(box('opening:'+o.id,new Vector3(p.x,o.sill+0.015,p.z),{width:alongX?o.width:STYLE.wallThickness,height:0.03,depth:alongX?STYLE.wallThickness:o.width},o.kind==='window'?'#4089a3':'#926d4e'));
     }
     return [side,meshes] as const;
    })) as Record<CutawaySide,ReturnType<typeof box>[]>;
    let previous='';
    const updateCutaway=()=>{
     const far=farCutawayWalls({x:cx,z:cz},camera.position);
     const signature=far.join(':');
     if(previous===signature)return;
     previous=signature;
     for(const side of Object.keys(walls) as CutawaySide[])for(const mesh of walls[side])mesh.setEnabled(far.includes(side));
    };
    camera.getViewMatrix(true);
    updateCutaway();
    // Camera position is current after the view matrix is evaluated.
    camera.onViewMatrixChangedObservable.add(updateCutaway);
   }
  }
  for(const part of parts){
   const mesh=box(part.id,new Vector3(part.position.x,part.position.y,part.position.z),part.size,part.color,part.yawRadians);
   // Furniture picking is enabled only on the new multi-level view path.
   if(focus.kind==='room'){furnitureMeshes.set(mesh.id,part.furnitureId);}
  }
  const markerLocations=new Map<string,string>();
  for(const zone of zones){
   const linked=zone.locationId!==null&&allowed.has(zone.locationId);
   const highlighted=linked&&zone.id===highlightZoneId;
   const marker=CreateSphere('zone:'+zone.id,{diameter:STYLE.markerDiameter*(highlighted?1.7:1),segments:STYLE.markerSegments},scene);
   marker.position.set(zone.position.x,zone.position.y,zone.position.z);
   marker.material=material(linked?(highlighted?PALETTE.highlight:PALETTE.linked):PALETTE.unlinked,true);
   marker.renderingGroupId=highlighted?2:1;marker.isPickable=linked;
   if(linked&&zone.locationId)markerLocations.set(marker.id,zone.locationId);
  }
  // At most one temporary reveal. Restore the original face before replacing it.
  let revealedFace:ReturnType<typeof box>|undefined, originalPosition:Vector3|undefined;
  let revealMeshes:ReturnType<typeof box>[]=[];
  const setCompartmentReveal=(reveal:CompartmentReveal|null)=>{
   if(revealedFace&&originalPosition)revealedFace.position.copyFrom(originalPosition);
   revealedFace=undefined;originalPosition=undefined;
   for(const mesh of revealMeshes)mesh.dispose();
   revealMeshes=[];
   if(!reveal||markerLocations.get('zone:'+reveal.zoneId)!==reveal.nodeId)return false;
   const face=scene.getMeshById(reveal.partId);
   if(!face||!parts.some(p=>p.id===reveal.partId))return false;
   if(reveal.kind==='drawer'){
    revealedFace=face as ReturnType<typeof box>;
    originalPosition=face.position.clone();
    face.position.addInPlace(new Vector3(reveal.offset.x,reveal.offset.y,reveal.offset.z));
   }
   revealMeshes=reveal.boxes.map((b,i)=>box('compartment-reveal:'+i,new Vector3(b.position.x,b.position.y,b.position.z),b.size,b.color,b.yawRadians));
   return true;
  };
  return {scene,camera,markerLocations,roomMeshes,furnitureMeshes,setCompartmentReveal};
 }catch(error){scene.dispose();throw error;}
}
