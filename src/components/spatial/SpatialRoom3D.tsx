import { useEffect, useMemo, useRef, useState } from 'react';
import { Engine } from '@babylonjs/core/Engines/engine';
import { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents';
import { type SpatialFocus } from '../../domain/spatialFocus';
import { spatialZoneLabel } from '../../domain/spatialLabels';
import { spatialGeometryIndex } from '../../domain/spatialGeometry';
import { projectSpatialView } from '../../domain/spatialRoomProjection';
import type { SpatialDocument } from '../../domain/spatialDocument';
import { createBabylonSpatialScene } from './babylonRoomScene';
import { Button } from '../ui/button';

interface Props{
 document:SpatialDocument;
 focus:SpatialFocus;
 onFocus:(focus:SpatialFocus)=>void;
 spaceId:string;
 allowedLocations:ReadonlySet<string>;
 openLocation:(id:string)=>void;
 language:'en'|'ar';
 interactive:boolean;
 highlightZoneId?:string|null;
 onFallback:()=>void;
 registerDropPicker?:(picker:((canvas:HTMLCanvasElement,x:number,y:number)=>string|null)|null)=>void;
}
export default function SpatialRoom3D({document:doc,focus,onFocus,spaceId,allowedLocations,openLocation,language,interactive,onFallback,highlightZoneId,registerDropPicker}:Props){
 const canvasRef=useRef<HTMLCanvasElement>(null);
 const resetCamera=useRef<(()=>void)|null>(null);
 const [powerSaving,setPowerSaving]=useState(true);
 const renderPolicy=useRef(powerSaving);renderPolicy.current=powerSaving;
 const latest=useRef({openLocation,interactive,allowedLocations,onFocus});
 latest.current={openLocation,interactive,allowedLocations,onFocus};
 const [failed,setFailed]=useState(false);
 const projection=useMemo(()=>doc.spaceId===spaceId?projectSpatialView(doc,focus):null,[doc,focus,spaceId]);
 const zoneLabels=useMemo(()=>{const index=spatialGeometryIndex(doc);return new Map(doc.zones.map(z=>[z.id,spatialZoneLabel(doc,z,language,index)]));},[doc,language]);
 const allowedKey=JSON.stringify(projection?.zones.map(z=>z.locationId!==null&&allowedLocations.has(z.locationId))??[]);
 const t=language==='ar'?{title:'العرض ثلاثي الأبعاد',help:'اسحب لتدوير الكاميرا، وقرّب أو بعّد بعجلة الفأرة أو بإصبعين.',failed:'تعذّر تشغيل العرض ثلاثي الأبعاد على هذا الجهاز.',large:'هذا العرض يتجاوز حدود العرض ثلاثي الأبعاد الحالية.',back:'العودة إلى 2D',empty:'اختر غرفة',zones:'مناطق التخزين المرتبطة'}:{title:'3D workspace',help:'Drag to orbit; use the wheel or pinch to zoom.',failed:'3D could not start on this device.',large:'This view exceeds the current 3D rendering budget.',back:'Return to 2D',empty:'Choose a room',zones:'Linked storage zones'};
 useEffect(()=>{
  const canvas=canvasRef.current;
  if(!canvas||!projection||projection.overBudget)return;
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
   engine=new Engine(canvas,true,{preserveDrawingBuffer:false,stencil:false,loseContextOnDispose:true},false);
   engine.setHardwareScalingLevel(Math.max(1,window.devicePixelRatio/1.5));
   const result=createBabylonSpatialScene(engine,projection,latest.current.allowedLocations,canvas,highlightZoneId);
   scene=result.scene;
   scene.skipPointerMovePicking=true;
   const camera=result.camera;
   const initial={alpha:camera.alpha,beta:camera.beta,radius:camera.radius,target:camera.target.clone()};
   resetCamera.current=()=>{
    camera.setTarget(initial.target.clone());camera.alpha=initial.alpha;camera.beta=initial.beta;camera.radius=initial.radius;
    camera.inertialAlphaOffset=0;camera.inertialBetaOffset=0;camera.inertialRadiusOffset=0;
   };
   for(const id of result.furnitureMeshes.keys()){const mesh=scene.getMeshById(id);if(mesh)mesh.isPickable=true;}
   scene.onPointerObservable.add(info=>{
    if(info.type!==PointerEventTypes.POINTERTAP||!latest.current.interactive)return;
    const mesh=info.pickInfo?.pickedMesh;
    const location=mesh&&result.markerLocations.get(mesh.id);
    if(location&&latest.current.allowedLocations.has(location)){latest.current.openLocation(location);return;}
    if(!mesh)return;
    const roomId=result.roomMeshes.get(mesh.id),furnitureId=result.furnitureMeshes.get(mesh.id);
    if(roomId)latest.current.onFocus({kind:'room',roomId});
    else if(furnitureId)latest.current.onFocus({kind:'object',furnitureId});
   });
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
    try{scene?.render();if(canvas.dataset.renderState!=='ready')canvas.dataset.renderState='ready';}catch{fail();}
   });
   resize();
  }catch{fail();}
  return ()=>{
   active=false;
   registerDropPicker?.(null);
   resetCamera.current=null;intersection?.disconnect();observer?.disconnect();window.removeEventListener('resize',resize);
   engine?.stopRenderLoop();scene?.dispose();engine?.dispose();
  };
 },[projection,allowedKey,highlightZoneId,registerDropPicker]);
 if(!projection)return <div className="p-4 text-sm text-ink-muted">{t.empty}</div>;
 if(projection.overBudget)return <div className="p-4 space-y-2"><p role="alert">{t.large}</p><Button type="button" onClick={onFallback}>{t.back}</Button></div>;
 return <div className="h-full min-h-[320px] flex flex-col rounded-xl bg-canvas overflow-hidden">
  <div className="shrink-0 px-3 py-2">
   <h3 className="text-sm font-semibold">{t.title}</h3>
   <p className="text-xs text-ink-muted">{t.help}</p>
   <div className="flex flex-wrap gap-2 items-center pt-1">
    <Button type="button" size="sm" variant="outline" disabled={failed} onClick={()=>resetCamera.current?.()}>{language==='ar'?'إعادة ضبط الكاميرا':'Reset camera'}</Button>
    <label className="text-xs flex gap-1 items-center"><input type="checkbox" checked={powerSaving} onChange={e=>setPowerSaving(e.target.checked)}/>{language==='ar'?'تقليل معدل الرسم':'Limit rendering to ~30 FPS'}</label>
   </div>
  </div>
  <div className="relative flex-1 min-h-[240px]">
   <canvas ref={canvasRef} aria-label={t.title} className="absolute inset-0 w-full h-full touch-none outline-none" style={{visibility:failed?'hidden':'visible'}}/>
   {failed&&<div className="absolute inset-0 grid place-content-center p-3 gap-2"><p role="alert">{t.failed}</p><Button type="button" onClick={onFallback}>{t.back}</Button></div>}
  </div>
  {interactive&&<div className="shrink-0 max-h-28 overflow-auto p-2 flex flex-wrap gap-1" aria-label={t.zones}>
   {projection.zones.map(zone=>zone.locationId&&allowedLocations.has(zone.locationId)&&<Button key={zone.id} data-spatial-drop-zone={zone.id} type="button" size="sm" variant={zone.id===highlightZoneId?"primary":"outline"} onClick={()=>openLocation(zone.locationId!)}>{zoneLabels.get(zone.id)??zone.name}</Button>)}
  </div>}
 </div>;
}
