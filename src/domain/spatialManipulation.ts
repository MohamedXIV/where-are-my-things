import { SPATIAL_LIMITS, type GroundPoint, type SpatialFurniture } from './spatialDocument';
import { rotateGround } from './spatialGeometry';

export type FurnitureTransform=Pick<SpatialFurniture,'position'|'dimensions'|'yawDegrees'>;
export const MANIPULATION={step:0.05,rotationStep:15,margin:0.5} as const;
const clamp=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v));
const snap=(v:number,enabled:boolean)=>enabled?Math.round(v/MANIPULATION.step)*MANIPULATION.step:v;
const coordinate=(v:number)=>clamp(v,-SPATIAL_LIMITS.coordinate,SPATIAL_LIMITS.coordinate);
const dimension=(v:number)=>clamp(v,SPATIAL_LIMITS.minDimension,SPATIAL_LIMITS.dimension);

export function translateFurniture(start:FurnitureTransform,delta:GroundPoint,grid:boolean):FurnitureTransform {
 return {...start,position:{...start.position,x:coordinate(snap(start.position.x+delta.x,grid)),z:coordinate(snap(start.position.z+delta.z,grid))}};
}

/** Resize symmetrically around the bottom-centre. Delta is measured in world X/Z. */
export function resizeFurniture(start:FurnitureTransform,delta:GroundPoint,grid:boolean):FurnitureTransform {
 const local=rotateGround(delta,-start.yawDegrees);
 return {...start,dimensions:{...start.dimensions,width:dimension(snap(start.dimensions.width+2*local.x,grid)),depth:dimension(snap(start.dimensions.depth+2*local.z,grid))}};
}

export function rotateFurniture(start:FurnitureTransform,delta:number):FurnitureTransform{
 const yawDegrees=((start.yawDegrees+delta+180)%360+360)%360-180;
 return {...start,yawDegrees};
}

export function resizeFurnitureHeight(start:FurnitureTransform,delta:number,grid:boolean):FurnitureTransform {
 return {...start,dimensions:{...start.dimensions,height:dimension(snap(start.dimensions.height+delta,grid))}};
}
