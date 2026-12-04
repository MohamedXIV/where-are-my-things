import type {SpatialDocument,SpatialPoint,SpatialZone} from './spatialDocument';
import {spatialFocusSlice,type SpatialFocus} from './spatialFocus';
import {subdivisionSpec} from './furnitureCustomizationConfig';
import {effectiveFurnitureTemplate,furnitureParts,furniturePartColor} from './furnitureCatalog';
import {furnitureWorldPosition,rotateGround} from './spatialGeometry';

export type CompartmentSelection={zoneId:string;nodeId:string};
export type RevealBox={position:SpatialPoint;size:{width:number;height:number;depth:number};yawRadians:number;color:string};
export type CompartmentReveal={zoneId:string;nodeId:string;kind:'drawer'|'shelf';partId:string;offset:SpatialPoint;boxes:RevealBox[]};
const REVEAL={extension:0.58,trayDepth:0.55,trayWidth:0.84,sideThickness:0.045,bottomThickness:0.12,sideHeight:0.6,highlight:'#D78B17'} as const;

/** Fail closed on scope, focus, missing/rebound location, unsupported or stale template slot. */
export function resolveCompartmentZone(doc:SpatialDocument,spaceId:string,focus:SpatialFocus,allowed:ReadonlySet<string>,selection:CompartmentSelection|null):SpatialZone|null{
 if(!selection||doc.spaceId!==spaceId||!allowed.has(selection.nodeId))return null;
 const zone=spatialFocusSlice(doc,focus).zones.find(z=>z.id===selection.zoneId);
 return zone?.locationId===selection.nodeId?zone:null;
}

/** Presentation only: never alter authored transforms, zone coordinates, IDs or inventory. */
export function compartmentReveal(doc:SpatialDocument,spaceId:string,focus:SpatialFocus,allowed:ReadonlySet<string>,selection:CompartmentSelection|null):CompartmentReveal|null{
 const zone=resolveCompartmentZone(doc,spaceId,focus,allowed,selection);
 if(!zone||zone.anchor.kind!=='furniture'||!zone.templateSlot||focus.kind==='apartment')return null;
 const anchor=zone.anchor,item=doc.furniture.find(f=>f.id===anchor.furnitureId);
 if(!item)return null;
 const room=doc.rooms.find(r=>r.id===item.roomId),spec=subdivisionSpec(item.templateId);
 const template=effectiveFurnitureTemplate(item);
 if(!room||!spec||!template||!template.slots.some(s=>s.key===zone.templateSlot))return null;
 const slotIndex=template.slots.filter(s=>s.key.startsWith(spec.kind+'-')).findIndex(s=>s.key===zone.templateSlot);
 if(slotIndex<0)return null;
 const part=furnitureParts(item).find(p=>p.key===spec.kind+'-'+slotIndex);
 if(!part)return null;
 const centre=furnitureWorldPosition(room,item),yawRadians=-item.yawDegrees*Math.PI/180;
 const world=(p:SpatialPoint):SpatialPoint=>{const offset=rotateGround(p,item.yawDegrees);return {x:centre.x+offset.x,y:centre.y+p.y,z:centre.z+offset.z};};
 const box=(p:SpatialPoint,size:RevealBox['size'],color:string):RevealBox=>({position:world(p),size,yawRadians,color});
 const partId=JSON.stringify([item.id,part.key]),depth=item.dimensions.depth;
 const result:CompartmentReveal={zoneId:zone.id,nodeId:zone.locationId!,kind:spec.kind,partId,offset:{x:0,y:0,z:0},boxes:[]};
 if(spec.kind==='shelf'){
  // Thin contrasting strip at the front edge of the selected shelf.
  result.boxes.push(box({x:part.centre.x,y:part.centre.y+part.size.height/2,z:depth*0.47},{width:part.size.width,height:Math.max(part.size.height*0.5,0.001),depth:depth*0.055},REVEAL.highlight));
  return result;
 }
 const extension=depth*REVEAL.extension,delta=rotateGround({x:0,z:extension},item.yawDegrees);
 result.offset={...delta,y:0};
 const width=item.dimensions.width*REVEAL.trayWidth,trayDepth=depth*REVEAL.trayDepth;
 const thickness=part.size.height*REVEAL.bottomThickness,sideWidth=width*REVEAL.sideThickness,sideHeight=part.size.height*REVEAL.sideHeight;
 const bottom=part.centre.y-part.size.height/2,z=part.centre.z+extension-trayDepth/2;
 result.boxes.push(box({x:0,y:bottom+thickness/2,z},{width,height:thickness,depth:trayDepth},REVEAL.highlight));
 for(const sign of [-1,1])result.boxes.push(box({x:sign*(width-sideWidth)/2,y:bottom+thickness+sideHeight/2,z},{width:sideWidth,height:sideHeight,depth:trayDepth},furniturePartColor(item,'wood')));
 return result;
}
