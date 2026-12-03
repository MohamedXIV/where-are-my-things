import { useEffect, useMemo, useRef, useState } from 'react';
import { Engine } from '@babylonjs/core/Engines/engine';
import { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents';
import { projectSpatialRoom } from '../../domain/spatialRoomProjection';
import type { SpatialDocument } from '../../domain/spatialDocument';
import { createBabylonRoomScene } from './babylonRoomScene';
import { Button } from '../ui/button';

interface Props{
 document:SpatialDocument;
 roomId:string;
 spaceId:string;
 allowedLocations:ReadonlySet<string>;
 openLocation:(id:string)=>void;
 language:'en'|'ar';
 interactive:boolean;
 onFallback:()=>void;
}
export default function SpatialRoom3D({document:doc,roomId,spaceId,allowedLocations,openLocation,language,interactive,onFallback}:Props){
 const canvasRef=useRef<HTMLCanvasElement>(null);
 const latest=useRef({openLocation,interactive,allowedLocations});
 latest.current={openLocation,interactive,allowedLocations};
 const [failed,setFailed]=useState(false);
 const projection=useMemo(()=>doc.spaceId===spaceId?projectSpatialRoom(doc,roomId):null,[doc,roomId,spaceId]);
 const allowedKey=JSON.stringify(projection?.zones.map(z=>z.locationId!==null&&allowedLocations.has(z.locationId))??[]);
 const t=language==='ar'?{title:'الغرفة ثلاثية الأبعاد',help:'اسحب لتدوير الكاميرا، وقرّب أو بعّد بعجلة الفأرة أو بإصبعين.',failed:'تعذّر تشغيل العرض ثلاثي الأبعاد على هذا الجهاز.',large:'هذه الغرفة تتجاوز حدود العرض ثلاثي الأبعاد الحالية.',back:'العودة إلى 2D',empty:'اختر غرفة',zones:'مناطق التخزين المرتبطة'}:{title:'3D room',help:'Drag to orbit; use the wheel or pinch to zoom.',failed:'3D could not start on this device.',large:'This room exceeds the current 3D rendering budget.',back:'Return to 2D',empty:'Choose a room',zones:'Linked storage zones'};
 useEffect(()=>{
  const canvas=canvasRef.current;
  if(!canvas||!projection||projection.overBudget)return;
  let engine:Engine|undefined;
  let scene:ReturnType<typeof createBabylonRoomScene>['scene']|undefined;
  let observer:ResizeObserver|undefined;
  let active=true;
  const resize=()=>engine?.resize();
  const fail=()=>{if(active){engine?.stopRenderLoop();setFailed(true);}};
  try{
   setFailed(false);
   if(!Engine.isSupported())throw new Error('WebGL unavailable');
   engine=new Engine(canvas,true,{preserveDrawingBuffer:false,stencil:false,loseContextOnDispose:true},false);
   engine.setHardwareScalingLevel(Math.max(1,window.devicePixelRatio/1.5));
   const result=createBabylonRoomScene(engine,projection,latest.current.allowedLocations,canvas);
   scene=result.scene;
   scene.onPointerObservable.add(info=>{
    if(info.type!==PointerEventTypes.POINTERTAP||!latest.current.interactive)return;
    const mesh=info.pickInfo?.pickedMesh;
    const location=mesh&&result.markerLocations.get(mesh.id);
    if(location&&latest.current.allowedLocations.has(location))latest.current.openLocation(location);
   });
   engine.onContextLostObservable.add(fail);
   if(typeof ResizeObserver!=='undefined'){observer=new ResizeObserver(resize);observer.observe(canvas);}
   window.addEventListener('resize',resize);
   engine.runRenderLoop(()=>{if(!document.hidden&&active){try{scene?.render();}catch{fail();}}});
   resize();
  }catch{fail();}
  return ()=>{
   active=false;
   observer?.disconnect();window.removeEventListener('resize',resize);
   engine?.stopRenderLoop();scene?.dispose();engine?.dispose();
  };
 },[projection,allowedKey]);
 if(!projection)return <div className="p-4 text-sm text-ink-muted">{t.empty}</div>;
 if(projection.overBudget)return <div className="p-4 space-y-2"><p role="alert">{t.large}</p><Button type="button" onClick={onFallback}>{t.back}</Button></div>;
 return <div className="h-full min-h-[320px] flex flex-col rounded-xl bg-canvas overflow-hidden">
  <div className="shrink-0 px-3 py-2">
   <h3 className="text-sm font-semibold">{t.title}</h3>
   <p className="text-xs text-ink-muted">{t.help}</p>
  </div>
  <div className="relative flex-1 min-h-[240px]">
   <canvas ref={canvasRef} aria-label={t.title} className="absolute inset-0 w-full h-full touch-none outline-none" style={{visibility:failed?'hidden':'visible'}}/>
   {failed&&<div className="absolute inset-0 grid place-content-center p-3 gap-2"><p role="alert">{t.failed}</p><Button type="button" onClick={onFallback}>{t.back}</Button></div>}
  </div>
  {interactive&&<div className="shrink-0 max-h-28 overflow-auto p-2 flex flex-wrap gap-1" aria-label={t.zones}>
   {projection.zones.map(zone=>zone.locationId&&allowedLocations.has(zone.locationId)&&<Button key={zone.id} type="button" size="sm" variant="outline" onClick={()=>openLocation(zone.locationId!)}>{language==='ar'?zone.nameAr||zone.name:zone.name}</Button>)}
  </div>}
 </div>;
}
