import { useEffect, useMemo, useRef, useState } from 'react';
import { GizmoManager } from '@babylonjs/core/Gizmos/gizmoManager';
import { createFurniturePreview } from './babylonFurnitureTransform';
import { editFurnitureTransform } from '../../domain/spatialDocument';
import { MANIPULATION, translateFurniture, rotateFurniture, type FurnitureTransform } from '../../domain/spatialManipulation';
import { Select } from '../ui/input';
import { Engine } from '@babylonjs/core/Engines/engine';
import { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents';
import { type SpatialFocus } from '../../domain/spatialFocus';
import { spatialZoneLabel } from '../../domain/spatialLabels';
import { spatialGeometryIndex } from '../../domain/spatialGeometry';
import { projectSpatialView } from '../../domain/spatialRoomProjection';
import type { SpatialDocument } from '../../domain/spatialDocument';
import type {CompartmentReveal} from '../../domain/compartmentReveal';
import { createBabylonSpatialScene } from './babylonRoomScene';
import { Button } from '../ui/button';

interface Props{
 document:SpatialDocument;
 focus:SpatialFocus;
 onFocus:(focus:SpatialFocus)=>void;
 spaceId:string;
 allowedLocations:ReadonlySet<string>;
 openLocation:(id:string)=>void;
 onZoneSelected?:(zoneId:string,nodeId:string)=>void;
 compartment?:CompartmentReveal|null;
 language:'en'|'ar';
 interactive:boolean;
 highlightZoneId?:string|null;
 onFallback:()=>void;
 registerDropPicker?:(picker:((canvas:HTMLCanvasElement,x:number,y:number)=>string|null)|null)=>void;
 edit?:{blocked:boolean;save:(next:SpatialDocument,expected:number)=>Promise<void>};
}
export default function SpatialRoom3D({document:doc,focus,onFocus,spaceId,allowedLocations,openLocation,language,interactive,onFallback,highlightZoneId,edit,registerDropPicker,onZoneSelected,compartment}:Props){
 const [selected,setSelected]=useState('');
 const [tool,setTool]=useState<'move'|'rotate'>('move');
 const [snap,setSnap]=useState(true);
 const [draft,setDraft]=useState<{id:string;revision:number;transform:FurnitureTransform}|null>(null);
 const draftRef=useRef(draft);draftRef.current=draft;
 const [dragging,setDragging]=useState(false);
 useEffect(()=>{setDragging(false);},[doc.revision,focus,edit?.blocked,edit===undefined]);
 const [saving,setSaving]=useState(false);
 const saveLock=useRef(false);
 const [editError,setEditError]=useState(false);
 const [resetEpoch,setResetEpoch]=useState(0);
 const applyPreview=useRef<((transform:FurnitureTransform)=>void)|null>(null);
 const canvasRef=useRef<HTMLCanvasElement>(null);
 const resetCamera=useRef<(()=>void)|null>(null);
 const orbitCamera=useRef<((direction:-1|1)=>void)|null>(null);
 const topCamera=useRef<(()=>void)|null>(null);
 const [powerSaving,setPowerSaving]=useState(true);
 const renderPolicy=useRef(powerSaving);renderPolicy.current=powerSaving;
 const latest=useRef({openLocation,interactive,allowedLocations,onFocus,onZoneSelected});
 latest.current={openLocation,interactive,allowedLocations,onFocus,onZoneSelected};
 const revealLatest=useRef(compartment);revealLatest.current=compartment;
 const applyReveal=useRef<((value:CompartmentReveal|null)=>boolean)|null>(null);
 useEffect(()=>{applyReveal.current?.(interactive?compartment??null:null);},[compartment,interactive]);
 const [failed,setFailed]=useState(false);
 const projection=useMemo(()=>doc.spaceId===spaceId?projectSpatialView(doc,focus):null,[doc,focus,spaceId]);
 const zoneLabels=useMemo(()=>{const index=spatialGeometryIndex(doc);return new Map(doc.zones.map(z=>[z.id,spatialZoneLabel(doc,z,language,index)]));},[doc,language]);
 const editItems=useMemo(()=>doc.furniture.filter(f=>projection?.parts.some(p=>p.furnitureId===f.id)),[doc,projection]);
 const editId=edit&&editItems.some(f=>f.id===selected)?selected:'';
 const stale=!!draft&&(draft.revision!==doc.revision||draft.id!==editId);
 const editBlocked=!edit||edit.blocked||stale||saving;
 const editLatest=useRef({blocked:editBlocked,snap});editLatest.current={blocked:editBlocked,snap};
 const allowedKey=JSON.stringify(projection?.zones.map(z=>z.locationId!==null&&allowedLocations.has(z.locationId))??[]);
 const t=language==='ar'?{title:'العرض ثلاثي الأبعاد',help:'اسحب لتدوير الكاميرا، وقرّب أو بعّد بعجلة الفأرة أو بإصبعين.',failed:'تعذّر تشغيل العرض ثلاثي الأبعاد على هذا الجهاز.',large:'هذا العرض يتجاوز حدود العرض ثلاثي الأبعاد الحالية.',back:'العودة إلى 2D',empty:'اختر غرفة',zones:'مناطق التخزين المرتبطة'}:{title:'3D workspace',help:'Drag to orbit; use the wheel or pinch to zoom.',failed:'3D could not start on this device.',large:'This view exceeds the current 3D rendering budget.',back:'Return to 2D',empty:'Choose a room',zones:'Linked storage zones'};
 useEffect(()=>{
  const canvas=canvasRef.current;
  if(!canvas||!projection||projection.overBudget)return;
  let gizmos:GizmoManager|undefined;
  let cancelGesture:(()=>void)|undefined;
  let engine:Engine|undefined;
  let scene:ReturnType<typeof createBabylonSpatialScene>['scene']|undefined;
  let observer:ResizeObserver|undefined;
  let intersection:IntersectionObserver|undefined;
  let inView=true;
  let lastFrame=-Infinity;
  canvas.dataset.renderState='starting';
  let active=true;
  const resize=()=>engine?.resize();
  const fail=()=>{if(active){canvas.dataset.renderState='failed';engine?.stopRenderLoop();setFailed(true);}};
  try{
   setFailed(false);
   if(!Engine.isSupported())throw new Error('WebGL unavailable');
   engine=new Engine(canvas,true,{preserveDrawingBuffer:false,stencil:false,loseContextOnDispose:false},false);
   engine.setHardwareScalingLevel(Math.max(1,window.devicePixelRatio/1.5));
   const result=createBabylonSpatialScene(engine,projection,latest.current.allowedLocations,canvas,highlightZoneId);
   scene=result.scene;
   const applyCompartment=(value:CompartmentReveal|null)=>{
    const shown=result.setCompartmentReveal(value);
    if(shown&&value)canvas.dataset.compartmentReveal=value.zoneId;
    else delete canvas.dataset.compartmentReveal;
    return shown;
   };
   applyReveal.current=applyCompartment;
   applyCompartment(latest.current.interactive?revealLatest.current??null:null);
   scene.skipPointerMovePicking=true;
   const camera=result.camera;
   const initial={alpha:camera.alpha,beta:camera.beta,radius:camera.radius,target:camera.target.clone()};
   const stopInertia=()=>{camera.inertialAlphaOffset=0;camera.inertialBetaOffset=0;camera.inertialRadiusOffset=0;};
   orbitCamera.current=direction=>{stopInertia();camera.alpha+=direction*Math.PI/2;};
   topCamera.current=()=>{stopInertia();camera.beta=0.12;};
   resetCamera.current=()=>{
    camera.setTarget(initial.target.clone());camera.alpha=initial.alpha;camera.beta=initial.beta;camera.radius=initial.radius;
    stopInertia();
   };
   for(const id of result.furnitureMeshes.keys()){const mesh=scene.getMeshById(id);if(mesh)mesh.isPickable=true;}
   scene.onPointerObservable.add(info=>{
    if(info.type!==PointerEventTypes.POINTERTAP||!latest.current.interactive)return;
    const mesh=info.pickInfo?.pickedMesh;
    const location=mesh&&result.markerLocations.get(mesh.id);
    if(location&&latest.current.allowedLocations.has(location)){latest.current.onZoneSelected?.(mesh!.id.slice('zone:'.length),location);latest.current.openLocation(location);return;}
    if(!mesh)return;
    const roomId=result.roomMeshes.get(mesh.id),furnitureId=result.furnitureMeshes.get(mesh.id);
    if(roomId)latest.current.onFocus({kind:'room',roomId});
    else if(furnitureId)latest.current.onFocus({kind:'object',furnitureId});
   });
   if(editId&&!editBlocked){
    const preview=createFurniturePreview(scene,projection,doc,editId);
    if(preview){
     const existing=draftRef.current;
     if(existing?.id===editId&&existing.revision===doc.revision)preview.apply(existing.transform);
     gizmos=new GizmoManager(scene);
     gizmos.usePointerToAttachGizmos=false;
     gizmos.clearGizmoOnEmptyPointerEvent=false;
     gizmos.positionGizmoEnabled=tool==='move';
     gizmos.rotationGizmoEnabled=tool==='rotate';
     const pos=gizmos.gizmos.positionGizmo,rot=gizmos.gizmos.rotationGizmo;
     if(pos){
      pos.updateGizmoRotationToMatchAttachedMesh=false;
      pos.yGizmo.isEnabled=false;
      pos.xPlaneGizmo.isEnabled=false;pos.yPlaneGizmo.isEnabled=false;pos.zPlaneGizmo.isEnabled=false;
     }
     if(rot){rot.xGizmo.isEnabled=false;rot.zGizmo.isEnabled=false;}
     gizmos.attachToNode(preview.root);
     applyPreview.current=preview.apply;
     canvas.dataset.gizmo=tool;
     let cancelled=false;
     const start=()=>{cancelled=false;setDragging(true);};
     const end=()=>{
      if(!active)return;
      setDragging(false);
      if(cancelled||editLatest.current.blocked)return;
      try{
       const raw=preview.read(editLatest.current.snap);
       const item=doc.furniture.find(f=>f.id===editId)!;
       const previous=draftRef.current?.revision===doc.revision&&draftRef.current.id===editId?draftRef.current.transform:item;
       const transform:FurnitureTransform=tool==='move'?{position:raw.position,dimensions:previous.dimensions,yawDegrees:previous.yawDegrees}:{position:previous.position,dimensions:previous.dimensions,yawDegrees:raw.yawDegrees};
       preview.apply(transform);
       const next={id:editId,revision:doc.revision,transform};draftRef.current=next;setDraft(next);setEditError(false);
      }catch{setEditError(true);setResetEpoch(v=>v+1);}
     };
     pos?.onDragStartObservable.add(start);pos?.onDragEndObservable.add(end);
     rot?.onDragStartObservable.add(start);rot?.onDragEndObservable.add(end);
     cancelGesture=()=>{cancelled=true;setDragging(false);setResetEpoch(v=>v+1);};
     canvas.addEventListener('pointercancel',cancelGesture);
    }
   }
   registerDropPicker?.((target,x,y)=>{
    if(!active||target!==canvas||canvas.dataset.renderState!=='ready'||!latest.current.interactive)return null;
    const rect=canvas.getBoundingClientRect();
    if(x<rect.left||x>=rect.right||y<rect.top||y>=rect.bottom||!rect.width||!rect.height)return null;
    const hit=result.scene.pick(x-rect.left,y-rect.top,mesh=>result.markerLocations.has(mesh.id));
    const id=hit?.pickedMesh?.id;
    return id&&result.markerLocations.has(id)?id.slice('zone:'.length):null;
   });
   engine.onContextLostObservable.add(fail);
   if(typeof ResizeObserver!=='undefined'){observer=new ResizeObserver(resize);observer.observe(canvas);}
   window.addEventListener('resize',resize);
   if(typeof IntersectionObserver!=='undefined'){
    intersection=new IntersectionObserver(entries=>{inView=entries[0]?.isIntersecting??true;});
    intersection.observe(canvas);
   }
   engine.runRenderLoop(()=>{
    if(document.hidden||!active||!inView)return;
    const now=performance.now();
    if(renderPolicy.current&&now-lastFrame<1000/30)return;
    lastFrame=now;
    try{scene?.render();if(canvas.dataset.renderState!=='ready')canvas.dataset.renderState='ready';}catch(error){console.warn('Spatial 3D render failed',error);fail();}
   });
   resize();
  }catch(error){console.warn('Spatial 3D initialization failed',error);fail();}
  return ()=>{
   active=false;
   registerDropPicker?.(null);
   delete canvas.dataset.gizmo;delete canvas.dataset.compartmentReveal;
   applyPreview.current=null;applyReveal.current=null;
   resetCamera.current=null;orbitCamera.current=null;topCamera.current=null;intersection?.disconnect();observer?.disconnect();window.removeEventListener('resize',resize);
   if(cancelGesture)canvas.removeEventListener('pointercancel',cancelGesture);
   gizmos?.dispose();engine?.stopRenderLoop();scene?.dispose();engine?.dispose();
  };
 },[projection,allowedKey,highlightZoneId,editId,tool,editBlocked,resetEpoch,registerDropPicker]);
 function nudge(axis:'x'|'z'|'yaw',sign:number){
  if(editBlocked||dragging||!editId||!applyPreview.current)return;
  const item=doc.furniture.find(f=>f.id===editId);if(!item)return;
  const base=draftRef.current?.revision===doc.revision&&draftRef.current.id===editId?draftRef.current.transform:item;
  const transform=axis==='yaw'?rotateFurniture(base,sign*MANIPULATION.rotationStep):translateFurniture(base,{x:axis==='x'?sign*MANIPULATION.step:0,z:axis==='z'?sign*MANIPULATION.step:0},false);
  applyPreview.current(transform);
  const next={id:editId,revision:doc.revision,transform};draftRef.current=next;setDraft(next);setEditError(false);
 }
 async function saveDraft(){
  if(!draft||!edit||editBlocked||dragging||saveLock.current)return;
  saveLock.current=true;setSaving(true);setEditError(false);
  try{await edit.save(editFurnitureTransform(doc,draft.revision,draft.id,draft.transform),draft.revision);draftRef.current=null;setDraft(null);setResetEpoch(v=>v+1);}
  catch{setEditError(true);}
  finally{saveLock.current=false;setSaving(false);}
 }
 const editCopy=language==='ar'?{select:'أثاث للتعديل',choose:'اختر قطعة',move:'تحريك',rotate:'دوران',snap:'محاذاة الشبكة',save:'حفظ تعديل 3D',discard:'إلغاء تعديل 3D',stale:'تغير المخطط. ألغِ المعاينة القديمة.',error:'تعذر حفظ التعديل.',hint:'اسحب مقابض التحريك أو الدوران ثم احفظ.'}:{select:'3D furniture selection',choose:'Choose furniture',move:'Move gizmo',rotate:'Rotate gizmo',snap:'Snap 5 cm / 15°',save:'Save 3D edit',discard:'Discard 3D edit',stale:'Layout changed. Discard the old preview.',error:'Could not save 3D edit.',hint:'Drag a move or rotation handle, then save.'};
 if(!projection)return <div className="p-4 text-sm text-ink-muted">{t.empty}</div>;
 if(projection.overBudget)return <div className="p-4 space-y-2"><p role="alert">{t.large}</p><Button type="button" onClick={onFallback}>{t.back}</Button></div>;
 return <div className="h-full min-h-[320px] flex flex-col rounded-xl bg-canvas overflow-hidden">
  <div className="shrink-0 px-3 py-2">
   <h3 className="text-sm font-semibold">{t.title}</h3>
   <p className="text-xs text-ink-muted">{t.help}</p>
   <div className="flex flex-wrap gap-2 items-center pt-1">
    <Button type="button" size="sm" variant="outline" disabled={failed} onClick={()=>resetCamera.current?.()}>{language==='ar'?'إعادة ضبط الكاميرا':'Reset camera'}</Button>
    <Button type="button" size="sm" variant="outline" disabled={failed||dragging} aria-label={language==='ar'?'تدوير الكاميرا يسارًا':'Orbit camera left'} onClick={()=>orbitCamera.current?.(-1)}>↶ 90°</Button>
    <Button type="button" size="sm" variant="outline" disabled={failed||dragging} aria-label={language==='ar'?'تدوير الكاميرا يمينًا':'Orbit camera right'} onClick={()=>orbitCamera.current?.(1)}>↷ 90°</Button>
    <Button type="button" size="sm" variant="outline" disabled={failed||dragging} onClick={()=>topCamera.current?.()}>{language==='ar'?'من أعلى':'Top view'}</Button>
    <label className="text-xs flex gap-1 items-center"><input type="checkbox" checked={powerSaving} onChange={e=>setPowerSaving(e.target.checked)}/>{language==='ar'?'تقليل معدل الرسم':'Limit rendering to ~30 FPS'}</label>
   </div>
   {edit&&<div className="space-y-1 pt-2">
    <Select aria-label={editCopy.select} value={editId} disabled={!!draft||dragging||saving||edit.blocked} onChange={e=>setSelected(e.target.value)}><option value="">{editCopy.choose}</option>{editItems.map(f=><option key={f.id} value={f.id}>{language==='ar'?f.nameAr||f.name:f.name}</option>)}</Select>
    <div className="flex flex-wrap items-center gap-1">
     <Button type="button" size="sm" variant={tool==='move'?'primary':'outline'} disabled={!editId||dragging||editBlocked} onClick={()=>setTool('move')}>{editCopy.move}</Button>
     <Button type="button" size="sm" variant={tool==='rotate'?'primary':'outline'} disabled={!editId||dragging||editBlocked} onClick={()=>setTool('rotate')}>{editCopy.rotate}</Button>
     <label className="text-xs flex items-center gap-1"><input type="checkbox" checked={snap} disabled={dragging||editBlocked} onChange={e=>setSnap(e.target.checked)}/>{editCopy.snap}</label>
     {draft&&<><Button type="button" size="sm" disabled={editBlocked||dragging} onClick={()=>void saveDraft()}>{editCopy.save}</Button><Button type="button" size="sm" variant="outline" disabled={saving||dragging} onClick={()=>{draftRef.current=null;setDraft(null);setResetEpoch(v=>v+1);setEditError(false);}}>{editCopy.discard}</Button></>}
    </div>
    <div className="flex flex-wrap gap-1" aria-label={language==='ar'?'تعديل بخطوات':'Step adjustments'}>
     {(['x','z','yaw'] as const).flatMap(axis=>[-1,1].map(sign=><Button key={axis+sign} type="button" size="sm" variant="outline" disabled={!editId||dragging||editBlocked||failed} onClick={()=>nudge(axis,sign)}>{axis==='yaw'?(language==='ar'?'دوران':'Turn')+' '+(sign>0?'+':'−')+'15°':(language==='ar'?'تحريك':'Move')+' '+(sign>0?'+':'−')+axis.toUpperCase()}</Button>))}
    </div>
    <p className="text-xs text-ink-muted">{editCopy.hint}</p>
    {(stale||editError)&&<p role="alert" className="text-xs text-red-600">{stale?editCopy.stale:editCopy.error}</p>}
   </div>}
  </div>
  <div className="relative flex-1 min-h-[240px]">
   <canvas ref={canvasRef} aria-label={t.title} className="absolute inset-0 w-full h-full touch-none outline-none" style={{visibility:failed?'hidden':'visible'}}/>
   {failed&&<div className="absolute inset-0 grid place-content-center p-3 gap-2"><p role="alert">{t.failed}</p><Button type="button" onClick={onFallback}>{t.back}</Button></div>}
  </div>
  {interactive&&<div className="shrink-0 max-h-28 overflow-auto p-2 flex flex-wrap gap-1" aria-label={t.zones}>
   {projection.zones.map(zone=>zone.locationId&&allowedLocations.has(zone.locationId)&&<Button key={zone.id} data-spatial-drop-zone={zone.id} type="button" size="sm" variant={zone.id===highlightZoneId?"primary":"outline"} onClick={()=>{onZoneSelected?.(zone.id,zone.locationId!);openLocation(zone.locationId!);}}>{zoneLabels.get(zone.id)??zone.name}</Button>)}
  </div>}
 </div>;
}
