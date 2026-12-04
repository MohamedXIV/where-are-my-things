import { useRef, useState, type PointerEvent } from 'react';
import { editFurnitureTransform, type SpatialDocument, type GroundPoint, type SpatialFurniture } from '../../domain/spatialDocument';
import { furnitureFootprint, rotateGround } from '../../domain/spatialGeometry';
import { furnitureTemplate, furniturePartColor } from '../../domain/furnitureCatalog';
import { MANIPULATION, translateFurniture, resizeFurniture, rotateFurniture, resizeFurnitureHeight, type FurnitureTransform } from '../../domain/spatialManipulation';
import { Button } from '../ui/button';
import { Select } from '../ui/input';

interface Props{document:SpatialDocument;language:'en'|'ar';writeBlocked?:boolean;save:(next:SpatialDocument,expectedRevision:number)=>Promise<void>}
type Draft={id:string;revision:number;transform:FurnitureTransform};
type Gesture={pointerId:number;start:GroundPoint;transform:FurnitureTransform;kind:'move'|'resize'};
const points=(p:GroundPoint[])=>p.map(v=>v.x+','+v.z).join(' ');
const transform=(f:SpatialFurniture):FurnitureTransform=>({position:f.position,dimensions:f.dimensions,yawDegrees:f.yawDegrees});

export function SpatialFurnitureEditor({document:doc,language,save,writeBlocked=false}:Props){
 const ar=language==='ar';
 const t=ar?{room:'الغرفة',object:'قطعة الأثاث',select:'اختر قطعة أثاث',hint:'اسحب القطعة للتحريك، أو المقبض لتغيير العرض والعمق. احفظ لتطبيق التعديلات.',snap:'محاذاة كل ٥ سم',rotate:'تدوير',height:'الارتفاع',save:'حفظ التعديلات',cancel:'إلغاء التعديلات',stale:'تغيّر المخطط؛ ألغِ التعديلات وأعد الاختيار.',error:'تعذّر حفظ التعديلات.',move:'تحريك',resize:'تغيير الحجم',empty:'أضف أثاثًا إلى الغرفة أولًا.'}:{room:'Room',object:'Furniture',select:'Select furniture',hint:'Drag furniture to move, or its corner handle to resize width and depth. Save to apply.',snap:'Snap to 5 cm',rotate:'Rotate',height:'Height',save:'Save changes',cancel:'Discard changes',stale:'Layout changed; discard and select again.',error:'Could not save changes.',move:'Move',resize:'Resize',empty:'Add furniture to this room first.'};
 const [selectedRoom,setRoom]=useState(doc.rooms[0]?.id??'');
 const room=doc.rooms.find(r=>r.id===selectedRoom)??doc.rooms[0];
 const items=doc.furniture.filter(f=>f.roomId===room?.id);
 const [draft,setDraft]=useState<Draft|null>(null);
 const [snap,setSnap]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 const lock=useRef(false);
 const svg=useRef<SVGSVGElement>(null);
 const gesture=useRef<Gesture|null>(null);
 const item=items.find(f=>f.id===draft?.id);
 const stale=!!draft&&(draft.revision!==doc.revision||!item);
 const editable=!!draft&&!!item&&!stale&&!busy&&!writeBlocked;
 const name=(r:{name:string;nameAr?:string})=>ar?r.nameAr||r.name:r.name;
 if(!room)return null;
 // Frame original geometry, not the preview: pointer coordinates stay stable during a gesture.
 const vertices=items.flatMap(f=>furnitureFootprint(room,f));
 const margin=MANIPULATION.margin;
 const minX=Math.min(room.origin.x,...vertices.map(p=>p.x))-margin;
 const minZ=Math.min(room.origin.z,...vertices.map(p=>p.z))-margin;
 const maxX=Math.max(room.origin.x+room.dimensions.width,...vertices.map(p=>p.x))+margin;
 const maxZ=Math.max(room.origin.z+room.dimensions.depth,...vertices.map(p=>p.z))+margin;
 const handleRadius=Math.max(maxX-minX,maxZ-minZ)*0.018;
 function select(f:SpatialFurniture){if(lock.current||gesture.current)return;setDraft({id:f.id,revision:doc.revision,transform:transform(f)});setError(false);}
 function point(e:PointerEvent):GroundPoint|null{
  const matrix=svg.current?.getScreenCTM();
  if(!matrix)return null;
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
  return Number.isFinite(p.x)&&Number.isFinite(p.y)?{x:p.x,z:p.y}:null;
 }
 function start(e:PointerEvent,f:SpatialFurniture,kind:Gesture['kind']){
  if(e.button!==0||lock.current||gesture.current||stale)return;
  const p=point(e);if(!p)return;
  e.preventDefault();e.stopPropagation();
  const value=draft?.id===f.id?draft.transform:transform(f);
  if(draft?.id!==f.id)select(f);
  gesture.current={pointerId:e.pointerId,start:p,transform:value,kind};
  svg.current?.setPointerCapture(e.pointerId);
 }
 function update(e:PointerEvent){
  const g=gesture.current;if(!g||g.pointerId!==e.pointerId||stale)return;
  const p=point(e);if(!p)return;
  const delta={x:p.x-g.start.x,z:p.z-g.start.z};
  const value=g.kind==='move'?translateFurniture(g.transform,delta,snap):resizeFurniture(g.transform,delta,snap);
  setDraft(d=>d?{...d,transform:value}:d);
 }
 function finish(e:PointerEvent,cancel:boolean){
  const g=gesture.current;if(!g||g.pointerId!==e.pointerId)return;
  gesture.current=null;
  if(cancel)setDraft(d=>d?{...d,transform:g.transform}:d);
  if(svg.current?.hasPointerCapture(e.pointerId))svg.current.releasePointerCapture(e.pointerId);
 }
 function change(fn:(value:FurnitureTransform)=>FurnitureTransform){
  if(!editable||gesture.current)return;
  setDraft(d=>d?{...d,transform:fn(d.transform)}:d);
 }
 async function apply(){
  if(!draft||!editable||lock.current||gesture.current)return;
  lock.current=true;setBusy(true);setError(false);
  try{await save(editFurnitureTransform(doc,draft.revision,draft.id,draft.transform),draft.revision);setDraft(null);}
  catch{setError(true);}
  finally{lock.current=false;setBusy(false);}
 }
 const selected=item&&draft?{...item,...draft.transform}:null;
 const handle=selected?rotateGround({x:selected.dimensions.width/2,z:selected.dimensions.depth/2},selected.yawDegrees):null;
 const shown=items.map(f=>selected?.id===f.id?selected:f);
 return <div className="space-y-3">
  <p className="text-xs text-ink-muted">{t.hint}</p>
  <div className="grid gap-2 sm:grid-cols-2">
   <Select aria-label={t.room} value={room.id} disabled={busy||!!draft} onChange={e=>setRoom(e.target.value)}>{doc.rooms.map(r=><option key={r.id} value={r.id}>{name(r)}</option>)}</Select>
   <Select aria-label={t.object} value={item?.id??''} disabled={busy||!!draft} onChange={e=>{const f=items.find(f=>f.id===e.target.value);if(f)select(f);}}><option value="">{t.select}</option>{items.map(f=><option key={f.id} value={f.id}>{name(f)}</option>)}</Select>
  </div>
  <svg ref={svg} viewBox={[minX,minZ,maxX-minX,maxZ-minZ].join(' ')} className="w-full h-[320px] rounded-xl bg-canvas touch-none select-none" aria-label={t.move}
    onPointerMove={update} onPointerUp={e=>finish(e,false)} onPointerCancel={e=>finish(e,true)} onLostPointerCapture={e=>finish(e,true)}>
   <rect x={room.origin.x} y={room.origin.z} width={room.dimensions.width} height={room.dimensions.depth} fill="#ece4d6" stroke="#8e8170" strokeWidth={handleRadius/3}/>
   {shown.map(f=><polygon key={f.id} points={points(furnitureFootprint(room,f))} fill={furniturePartColor(f,furnitureTemplate(f.templateId)?.parts[0]?.color??'wood')} stroke={f.id===draft?.id?'#167b76':'#826044'} strokeWidth={f.id===draft?.id?handleRadius/2:handleRadius/5}
    role="button" tabIndex={busy||stale||!!draft&&draft.id!==f.id?-1:0} aria-label={name(f)} className="cursor-move"
    onPointerDown={e=>{if(!draft||draft.id===f.id)start(e,f,'move');}} onKeyDown={e=>{if(!draft&&(e.key==='Enter'||e.key===' ')){e.preventDefault();select(f);}else if(draft?.id===f.id){
     const delta={x:e.key==='ArrowLeft'?-MANIPULATION.step:e.key==='ArrowRight'?MANIPULATION.step:0,z:e.key==='ArrowUp'?-MANIPULATION.step:e.key==='ArrowDown'?MANIPULATION.step:0};
     if(delta.x||delta.z){e.preventDefault();change(v=>translateFurniture(v,delta,snap));}
    }}}><title>{name(f)}</title></polygon>)}
   {selected&&handle&&<circle cx={room.origin.x+selected.position.x+handle.x} cy={room.origin.z+selected.position.z+handle.z} r={handleRadius} fill="#167b76" stroke="white" strokeWidth={handleRadius/5} className="cursor-nwse-resize" onPointerDown={e=>start(e,selected,'resize')}><title>{t.resize}</title></circle>}
  </svg>
  {!items.length&&<p className="text-sm text-ink-muted">{t.empty}</p>}
  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={snap} disabled={busy} onChange={e=>setSnap(e.target.checked)}/>{t.snap}</label>
  {draft&&<div className="space-y-2">
   <p className="text-xs tabular-nums" dir="ltr">X {draft.transform.position.x.toFixed(2)} · Z {draft.transform.position.z.toFixed(2)} m · {draft.transform.dimensions.width.toFixed(2)} × {draft.transform.dimensions.depth.toFixed(2)} × {draft.transform.dimensions.height.toFixed(2)} m · {draft.transform.yawDegrees}°</p>
   <div className="flex flex-wrap gap-2">
    <Button type="button" size="sm" variant="outline" disabled={!editable} onClick={()=>change(v=>rotateFurniture(v,-MANIPULATION.rotationStep))}>{t.rotate} −15°</Button>
    <Button type="button" size="sm" variant="outline" disabled={!editable} onClick={()=>change(v=>rotateFurniture(v,MANIPULATION.rotationStep))}>{t.rotate} +15°</Button>
    {(['width','depth'] as const).map(axis=><span key={axis} className="inline-flex gap-1">{[-1,1].map(sign=><Button key={sign} type="button" size="sm" variant="outline" disabled={!editable} onClick={()=>change(v=>resizeFurniture(v,rotateGround({x:axis==='width'?sign*MANIPULATION.step/2:0,z:axis==='depth'?sign*MANIPULATION.step/2:0},v.yawDegrees),snap))}>{axis==='width'?(ar?'عرض':'Width'):(ar?'عمق':'Depth')} {sign<0?'−':'+'}</Button>)}</span>)}
    {[-1,1].map(sign=><Button key={sign} type="button" size="sm" variant="outline" disabled={!editable} onClick={()=>change(v=>resizeFurnitureHeight(v,sign*MANIPULATION.step,snap))}>{t.height} {sign<0?'−':'+'}</Button>)}
   </div>
   {(stale||error)&&<p role="alert" className="text-sm text-red-600">{stale?t.stale:t.error}</p>}
   <div className="flex gap-2"><Button type="button" disabled={!editable} onClick={()=>void apply()}>{t.save}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>{if(!gesture.current)setDraft(null);}}>{t.cancel}</Button></div>
  </div>}
 </div>;
}
