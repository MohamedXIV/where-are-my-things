import {parseSpatialDocument,type SpatialDocument,type SpatialOpening,type SpatialRoom} from './spatialDocument';
export type WallSide=SpatialOpening['wall'];
export const WALL_SIDES=['minX','maxX','minZ','maxZ'] as const;
export function wallLength(room:SpatialRoom,wall:WallSide){return wall.endsWith('X')?room.dimensions.depth:room.dimensions.width;}
export function wallPoint(room:SpatialRoom,wall:WallSide,offset:number){
 const {x,z}=room.origin,{width,depth}=room.dimensions;
 return wall.endsWith('X')?{x:x+(wall==='maxX'?width:0),z:z+offset}:{x:x+offset,z:z+(wall==='maxZ'?depth:0)};
}
export function editOpening(doc:SpatialDocument,expected:number,opening:SpatialOpening):SpatialDocument{
 if(doc.revision!==expected)throw new Error('Spatial revision conflict');
 const rows=doc.openings??[];
 return parseSpatialDocument({...doc,revision:expected+1,openings:rows.some(o=>o.id===opening.id)?rows.map(o=>o.id===opening.id?opening:o):[...rows,opening]},doc.spaceId);
}
export function removeOpening(doc:SpatialDocument,expected:number,id:string):SpatialDocument{
 if(doc.revision!==expected||!doc.openings?.some(o=>o.id===id))throw new Error('Opening unavailable or changed');
 return parseSpatialDocument({...doc,revision:expected+1,openings:doc.openings.filter(o=>o.id!==id)},doc.spaceId);
}
export interface WallSegment {start:number;end:number;bottom:number;top:number}
/** Non-overlapping rectangular solids around real wall openings. */
export function wallSegments(length:number,height:number,openings:readonly SpatialOpening[]):WallSegment[]{
 const result:WallSegment[]=[];
 const add=(start:number,end:number,bottom:number,top:number)=>{if(end-start>1e-9&&top-bottom>1e-9)result.push({start,end,bottom,top});};
 let cursor=0;
 for(const o of [...openings].sort((a,b)=>a.offset-b.offset)){
  const start=Math.min(length,o.offset),end=Math.min(length,o.offset+o.width);
  add(cursor,start,0,height);
  add(start,end,0,Math.min(height,o.sill));
  add(start,end,Math.min(height,o.sill+o.height),height);
  cursor=end;
 }
 add(cursor,length,0,height);
 return result;
}
