import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { generateUuid } from '../../db/dexie';
import { readLocalSpatialDocument, saveLocalSpatialDocument } from '../../db/spatialDocuments';
import { newSpatialDocument } from '../../domain/spatialEdits';
import { APARTMENT_FOCUS, resolveSpatialFocus, type SpatialFocus } from '../../domain/spatialFocus';
import type { SpatialDocument } from '../../domain/spatialDocument';
import type { InventoryReadModel } from '../../domain/inventoryReadModel';
import type { MoveWriter } from '../../domain/inventoryWrites';
import type { PanelTransferPolicy } from '../../domain/locationInventory';
import type { Belonging, ContainmentNode } from '../../domain/types';
import { useAppStore } from '../../store/useAppStore';
import { LocationInventoryPanels } from '../inventory/LocationInventoryPanels';
import { PhotoSurface } from '../items/PhotoSurface';
import { Button } from '../ui/button';
import { SpatialBuildControls } from './SpatialBuildControls';
import { SpatialFloorPlan } from './SpatialFloorPlan';
import { SpatialRendererBoundary } from './SpatialRendererBoundary';
import { Select } from '../ui/input';
const SpatialRoom3D=lazy(()=>import('./SpatialRoom3D'));

interface Props {
 model: InventoryReadModel<Belonging,ContainmentNode>;
 transfer:{policy:PanelTransferPolicy;disabled:boolean;write:MoveWriter};
}

/** Local alpha only. Parent keys this by authorized workspace scope. */
export function LocalSpatialInventory({model,transfer}:Props){
 const language=useAppStore(s=>s.language),spaceId=model.scope;
 const t=language==='ar'?{title:'المخطط المكاني (محلي)',create:'إنشاء مخطط',name:'مخطط المنزل',show:'إظهار المخطط',hide:'إخفاء المخطط',build:'وضع البناء',inventory:'وضع المقتنيات',error:'تعذّر تحميل المخطط أو حفظه. حدّث الصفحة وحاول مجددًا.',local:'المخطط محفوظ على هذا الجهاز ويُضمّن في النسخة الاحتياطية.'}:{title:'Spatial layout (local)',create:'Create layout',name:'Home layout',show:'Show floor plan',hide:'Hide floor plan',build:'Build mode',inventory:'Inventory mode',error:'Could not load or save the layout. Refresh and try again.',local:'The layout is stored on this device and included in backups.'};
 const result=useLiveQuery(async()=>{
  try{return {scope:spaceId,doc:await readLocalSpatialDocument(spaceId),error:false};}
  catch{return {scope:spaceId,doc:null,error:true};}
 },[spaceId]);
 const ready=result?.scope===spaceId;
 const doc=ready?result.doc:null;
 const [show,setShow]=useState(true);
 const [renderer,setRenderer]=useState<'2d'|'3d'>('2d');
 const [requestedFocus,setFocus]=useState<SpatialFocus>(APARTMENT_FOCUS);
 const focus=useMemo(()=>doc?resolveSpatialFocus(doc,requestedFocus):APARTMENT_FOCUS,[doc,requestedFocus]);
 const roomId=focus.kind==='room'?focus.roomId:focus.kind==='object'?doc?.furniture.find(f=>f.id===focus.furnitureId)?.roomId??'':'';
 const focusedRoom=doc?.rooms.find(r=>r.id===roomId);
 const focusCopy=language==='ar'?{apartment:'الشقة',room:'الغرفة',object:'قطعة الأثاث',choose:'اختر قطعة أثاث'}:{apartment:'Apartment',room:'Room',object:'Furniture',choose:'Choose furniture'};
 const fallback=()=>setRenderer('2d');
 const viewCopy=language==='ar'?{room:'اختر الغرفة',loading:'جارٍ تحميل العرض ثلاثي الأبعاد…'}:{room:'Choose room',loading:'Loading 3D renderer…'};
 const [build,setBuild]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 const lock=useRef(false);
 const allowed=useMemo(()=>new Set(model.nodesMap.keys()),[model.nodesMap]);
 async function save(next:SpatialDocument,expectedRevision:number|null){
  if(useAppStore.getState().activeSpaceId!==spaceId)throw new Error('Workspace changed');
  await saveLocalSpatialDocument(spaceId,next,expectedRevision);
 }
 async function create(){
  if(!ready||doc||result.error||lock.current)return;
  lock.current=true;setBusy(true);setError(false);
  try{await save(newSpatialDocument(spaceId,generateUuid(),t.name),null);setShow(true);setBuild(true);}
  catch{setError(true);}
  finally{lock.current=false;setBusy(false);}
 }
 return <div className="space-y-3">
  <section className="rounded-xl border border-border-hairline bg-surface p-3 space-y-2">
   <h2 className="font-semibold">{t.title}</h2>
   <p className="text-xs text-ink-muted">{t.local}</p>
   {(error||result?.error)&&<p role="alert" className="text-sm text-red-600">{t.error}</p>}
   {ready&&!result.error&&!doc&&<Button type="button" disabled={busy} onClick={()=>void create()}>{t.create}</Button>}
   {doc&&<div className="flex flex-wrap gap-2">
    <Button type="button" size="sm" variant="outline" onClick={()=>{setShow(!show);if(show)setBuild(false);}}>{show?t.hide:t.show}</Button>
    <Button type="button" size="sm" variant={renderer==='2d'?'primary':'outline'} aria-pressed={renderer==='2d'} onClick={()=>{setShow(true);setRenderer('2d');}}>2D</Button>
    <Button type="button" size="sm" variant={renderer==='3d'?'primary':'outline'} aria-pressed={renderer==='3d'} disabled={!doc.rooms.length} onClick={()=>{setShow(true);setRenderer('3d');}}>3D</Button>
    <Button type="button" size="sm" variant={build?'primary':'outline'} aria-pressed={build} onClick={()=>{setShow(true);setBuild(true);}}>{t.build}</Button>
    <Button type="button" size="sm" variant={!build?'primary':'outline'} aria-pressed={!build} onClick={()=>setBuild(false)}>{t.inventory}</Button>
   </div>}
   {doc&&show&&doc.rooms.length>0&&<div className="space-y-2">
    <div className="flex flex-wrap items-center gap-2">
     <Button type="button" size="sm" variant={focus.kind==='apartment'?'primary':'outline'} onClick={()=>setFocus(APARTMENT_FOCUS)}>{focusCopy.apartment}</Button>
     {focusedRoom&&<Button type="button" size="sm" variant={focus.kind==='room'?'primary':'outline'} onClick={()=>setFocus({kind:'room',roomId:focusedRoom.id})}>{language==='ar'?focusedRoom.nameAr||focusedRoom.name:focusedRoom.name}</Button>}
     {focus.kind==='object'&&<span className="text-sm font-semibold">{focusCopy.object}</span>}
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
     <Select aria-label={focusCopy.room} value={roomId} onChange={e=>setFocus(e.target.value?{kind:'room',roomId:e.target.value}:APARTMENT_FOCUS)}><option value="">{focusCopy.apartment}</option>{doc.rooms.map(room=><option key={room.id} value={room.id}>{language==='ar'?room.nameAr||room.name:room.name}</option>)}</Select>
     {focusedRoom&&<Select aria-label={focusCopy.object} value={focus.kind==='object'?focus.furnitureId:''} onChange={e=>setFocus(e.target.value?{kind:'object',furnitureId:e.target.value}:{kind:'room',roomId:focusedRoom.id})}><option value="">{focusCopy.choose}</option>{doc.furniture.filter(f=>f.roomId===focusedRoom.id).map(f=><option key={f.id} value={f.id}>{language==='ar'?f.nameAr||f.name:f.name}</option>)}</Select>}
    </div>
   </div>}
  </section>
  {doc&&build&&<SpatialBuildControls key={doc.id} document={doc} nodes={model.nodes} language={language} save={save}/>}
  <LocationInventoryPanels model={model} transfer={{...transfer,disabled:transfer.disabled||build}} renderPhoto={(item,name)=><PhotoSurface key={item.photos[0]?.thumbUrl||item.photos[0]?.dataUrl||'empty'} src={item.photos[0]?.thumbUrl||item.photos[0]?.dataUrl} alt={name} category={item.category} className="w-full h-full rounded-lg"/>}
    renderWorkspace={doc&&show?(openLocation)=>renderer==='3d'&&doc.rooms.length>0?<SpatialRendererBoundary language={language} onFallback={fallback}><Suspense fallback={<p role="status" className="p-4 text-sm text-ink-muted">{viewCopy.loading}</p>}><SpatialRoom3D document={doc} focus={focus} onFocus={setFocus} spaceId={spaceId} allowedLocations={allowed} openLocation={openLocation} language={language} interactive={!build} onFallback={fallback}/></Suspense></SpatialRendererBoundary>:<SpatialFloorPlan document={doc} focus={focus} onFocus={setFocus} spaceId={spaceId} allowedLocations={allowed} openLocation={openLocation} language={language} interactive={!build}/>:undefined}/>
 </div>;
}
