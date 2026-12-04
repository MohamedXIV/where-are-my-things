import type { SpatialDocument, GroundPoint } from '../../domain/spatialDocument';
import { APARTMENT_FOCUS, spatialFocusSlice, resolveSpatialFocus, type SpatialFocus } from '../../domain/spatialFocus';
import { SPATIAL_PALETTE as PALETTE } from '../../domain/spatialPresentation';
import { wallPoint } from '../../domain/spatialOpenings';
import { spatialZoneLabel } from '../../domain/spatialLabels';
import { furnitureParts, furniturePartColor } from '../../domain/furnitureCatalog';
import { roomFootprint, furnitureFootprint, zoneWorldPosition, spatialGeometryIndex, furnitureWorldPosition, rotateGround } from '../../domain/spatialGeometry';

const PLAN_STYLE = { margin: 0.35, minExtent: 1, zoneRadius: 0.13, roomStroke: 0.035, furnitureStroke: 0.025 } as const;
const points = (vertices: GroundPoint[]) => vertices.map(p=>p.x+','+p.z).join(' ');

interface Props {
  document: SpatialDocument;
  spaceId: string;
  allowedLocations: ReadonlySet<string>;
  openLocation: (id: string) => void;
  onZoneSelected?: (zoneId:string,nodeId:string)=>void;
  language: 'en' | 'ar';
  interactive?: boolean;
  highlightZoneId?:string|null;
  focus?: SpatialFocus;
  onFocus?: (focus:SpatialFocus)=>void;
}

/** Initial renderer, not an editor: consumes a validated document; no Babylon dependency. */
export function SpatialFloorPlan({document: source, spaceId, allowedLocations, openLocation, language, interactive=true,focus:requested=APARTMENT_FOCUS,onFocus,highlightZoneId,onZoneSelected}: Props) {
  const focus=resolveSpatialFocus(source,requested),doc=spatialFocusSlice(source,focus);
  const empty = language==='ar' ? 'لا توجد غرف في المخطط.' : 'No rooms in this floor plan.';
  const title = language==='ar' ? 'المخطط ثنائي الأبعاد' : '2D floor plan';
  if (doc.spaceId!==spaceId || !doc.rooms.length) return <p className="p-4 text-sm text-ink-muted">{empty}</p>;
  const name = (row: {name:string;nameAr?:string}) => language==='ar' ? row.nameAr || row.name : row.name;
  const index=spatialGeometryIndex(doc);
  const rooms=index.rooms;
  const footprints = (focus.kind==='object'?[]:doc.rooms).map(room=>({room,vertices:roomFootprint(room)}));
  const furniture = doc.furniture.flatMap(item=>{
    const room=rooms.get(item.roomId);
    if(!room)return [];
    const origin=furnitureWorldPosition(room,item);
    const parts=furnitureParts(item).sort((a,b)=>(a.centre.y+a.size.height/2)-(b.centre.y+b.size.height/2)).map(part=>{
      const w=part.size.width/2,d=part.size.depth/2;
      const vertices=[{x:-w,z:-d},{x:w,z:-d},{x:w,z:d},{x:-w,z:d}].map(p=>{
        const q=rotateGround({x:p.x+part.centre.x,z:p.z+part.centre.z},item.yawDegrees);
        return {x:origin.x+q.x,z:origin.z+q.z};
      });
      return {...part,vertices};
    });
    return [{item,vertices:furnitureFootprint(room,item),parts}];
  });
  const selectZone=(zoneId:string,locationId:string)=>{onZoneSelected?.(zoneId,locationId);openLocation(locationId);};
  const zones = doc.zones.flatMap(zone=>{
    const position=zoneWorldPosition(doc,zone,index);
    return position?[{zone,position,locationId:zone.locationId&&allowedLocations.has(zone.locationId)?zone.locationId:null}]:[];
  }).sort((a,b)=>Number(a.zone.id===highlightZoneId)-Number(b.zone.id===highlightZoneId));
  const vertices=[...footprints.flatMap(r=>r.vertices),...furniture.flatMap(f=>f.vertices),...zones.map(z=>z.position)];
  const xs=vertices.map(v=>v.x), zs=vertices.map(v=>v.z);
  const x=Math.min(...xs)-PLAN_STYLE.margin,z=Math.min(...zs)-PLAN_STYLE.margin;
  const width=Math.max(PLAN_STYLE.minExtent,Math.max(...xs)-x+PLAN_STYLE.margin);
  const height=Math.max(PLAN_STYLE.minExtent,Math.max(...zs)-z+PLAN_STYLE.margin);
  return <div className="h-full min-h-48 rounded-xl bg-canvas text-ink flex flex-col">
    <h3 className="px-3 pt-2 font-semibold text-sm">{title}</h3>
    <svg viewBox={[x,z,width,height].join(' ')} className="w-full flex-1 min-h-0 min-h-[240px]" aria-label={title}>
      {footprints.map(({room,vertices})=><g key={room.id}>
        <polygon points={points(vertices)} fill={room.kind==='corridor'?PALETTE.corridor:PALETTE.floor} stroke={PALETTE.outline} strokeWidth={PLAN_STYLE.roomStroke}
          role={interactive&&focus.kind==='apartment'&&onFocus?'button':undefined} tabIndex={interactive&&focus.kind==='apartment'&&onFocus?0:undefined} aria-label={name(room)}
          onClick={()=>{if(interactive&&focus.kind==='apartment')onFocus?.({kind:'room',roomId:room.id});}}
          onKeyDown={e=>{if(interactive&&focus.kind==='apartment'&&(e.key==='Enter'||e.key===' ')){e.preventDefault();onFocus?.({kind:'room',roomId:room.id});}}}><title>{name(room)}</title></polygon>
        {focus.kind==='apartment'&&<text x={room.origin.x+room.dimensions.width/2} y={room.origin.z+room.dimensions.depth/2} fontSize={Math.min(room.dimensions.width,room.dimensions.depth)*0.12} textAnchor="middle" fill="#554a40" pointerEvents="none">{name(room)}</text>}
      </g>)}
      {focus.kind!=='object'&&(doc.openings??[]).map(o=>{
        const room=rooms.get(o.roomId);if(!room)return null;
        const a=wallPoint(room,o.wall,o.offset),b=wallPoint(room,o.wall,o.offset+o.width);
        return <g key={o.id} data-spatial-opening={o.id} pointerEvents="none">
          <title>{name(o)}</title>
          <rect x={Math.min(a.x,b.x)-(a.x===b.x?PLAN_STYLE.roomStroke*1.5:0)} y={Math.min(a.z,b.z)-(a.z===b.z?PLAN_STYLE.roomStroke*1.5:0)} width={Math.max(Math.abs(b.x-a.x),PLAN_STYLE.roomStroke*3)} height={Math.max(Math.abs(b.z-a.z),PLAN_STYLE.roomStroke*3)} fill={room.kind==='corridor'?PALETTE.corridor:PALETTE.floor}/>
          <line x1={a.x} y1={a.z} x2={b.x} y2={b.z} stroke={o.kind==='window'?'#4089a3':'#926d4e'} strokeWidth={PLAN_STYLE.roomStroke*1.5} strokeDasharray={o.kind==='door'?'0.09 0.06':undefined}/>
        </g>;
      })}
      {furniture.map(({item,vertices,parts})=><g key={item.id} role={interactive&&focus.kind==='room'&&onFocus?'button':undefined} tabIndex={interactive&&focus.kind==='room'&&onFocus?0:undefined} aria-label={name(item)}
        onClick={()=>{if(interactive&&focus.kind==='room')onFocus?.({kind:'object',furnitureId:item.id});}}
        onKeyDown={e=>{if(interactive&&focus.kind==='room'&&(e.key==='Enter'||e.key===' ')){e.preventDefault();onFocus?.({kind:'object',furnitureId:item.id});}}}>
        <title>{name(item)}</title>
        <polygon points={points(vertices)} fill="none" stroke="#826044" strokeDasharray="0.06 0.04" strokeWidth={PLAN_STYLE.furnitureStroke}/>
        {parts.map(part=><polygon key={part.key} points={points(part.vertices)} fill={furniturePartColor(item,part.color)} stroke="#826044" strokeWidth={PLAN_STYLE.furnitureStroke}/>)}
      </g>)}
      {zones.map(({zone,position,locationId})=><g key={zone.id}>
        {locationId&&zone.id===highlightZoneId&&<circle cx={position.x} cy={position.z} r={PLAN_STYLE.zoneRadius*2.3} fill="#f6b73c" fillOpacity={0.35} stroke="#bd7415" strokeWidth={PLAN_STYLE.furnitureStroke} pointerEvents="none"/>}
        <circle cx={position.x} cy={position.z} r={locationId&&zone.id===highlightZoneId?PLAN_STYLE.zoneRadius*1.4:PLAN_STYLE.zoneRadius} fill={locationId?(zone.id===highlightZoneId?PALETTE.highlight:PALETTE.linked) :PALETTE.unlinked} stroke="white" strokeWidth={PLAN_STYLE.furnitureStroke}
          data-spatial-drop-zone={interactive&&locationId?zone.id:undefined} role={interactive&&locationId?'button':undefined} tabIndex={interactive&&locationId?0:undefined} aria-label={spatialZoneLabel(doc,zone,language,index)}
          className={interactive&&locationId?'cursor-pointer focus-visible:stroke-black':''}
          onClick={()=>{if(interactive&&locationId)selectZone(zone.id,locationId);}}
          onKeyDown={e=>{if(interactive&&locationId&&(e.key==='Enter'||e.key===' ')){e.preventDefault();selectZone(zone.id,locationId);}}}>
          <title>{spatialZoneLabel(doc,zone,language,index)}</title>
        </circle>
      </g>)}
    </svg>
    {interactive&&zones.some(z=>z.locationId)&&<div className="shrink-0 max-h-28 overflow-auto px-3 pb-2 flex flex-wrap gap-1" aria-label={language==='ar'?'مناطق التخزين المرتبطة':'Linked storage zones'}>
      {zones.map(({zone,locationId})=>locationId&&<button type="button" key={zone.id} data-spatial-drop-zone={zone.id} className={"rounded-lg border bg-surface px-2 py-2 text-xs hover:bg-accent-soft focus-visible:ring-2 focus-visible:ring-accent "+(zone.id===highlightZoneId?"border-amber-600 ring-2 ring-amber-500":"border-border-hairline")} onClick={()=>selectZone(zone.id,locationId)}>{spatialZoneLabel(doc,zone,language,index)}</button>)}
    </div>}
  </div>;
}
