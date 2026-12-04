import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { generateUuid } from '../../db/dexie';
import { newSpatialDocument } from '../../domain/spatialEdits';
import { APARTMENT_FOCUS, resolveSpatialFocus, type SpatialFocus } from '../../domain/spatialFocus';
import {compartmentReveal,resolveCompartmentZone,type CompartmentSelection} from '../../domain/compartmentReveal';
import { spatialZoneLabel } from '../../domain/spatialLabels';
import {spatiallyFixedNodes} from '../../domain/containerTransfer';
import { worldStorageTargets } from '../../domain/spatialTransfer';
import { resolveSpatialSearch, type SpatialSearchRequest } from '../../domain/spatialSearch';
import type { SpatialDocument } from '../../domain/spatialDocument';
import type { InventoryReadModel } from '../../domain/inventoryReadModel';
import type { MoveWriter } from '../../domain/inventoryWrites';
import type { PanelTransferPolicy, LocationInventoryItem } from '../../domain/locationInventory';
import type { SearchableBelonging, SearchNode } from '../../domain/search';
import type { ReactNode } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { LocationInventoryPanels } from '../inventory/LocationInventoryPanels';
import { Button } from '../ui/button';
import { FurnitureCustomizationEditor } from './FurnitureCustomizationEditor';
import { SpatialOpeningEditor } from './SpatialOpeningEditor';
import { SpatialBuildControls } from './SpatialBuildControls';
import { SpatialFloorPlan } from './SpatialFloorPlan';
import { SpatialRendererBoundary } from './SpatialRendererBoundary';
import { Select } from '../ui/input';
const SpatialRoom3D=lazy(()=>import('./SpatialRoom3D'));

type WorkspaceItem=LocationInventoryItem & SearchableBelonging & {isContainer:boolean};
interface Props<T extends WorkspaceItem,N extends SearchNode>{
 model:InventoryReadModel<T,N>;
 document:SpatialDocument|null;
 ready:boolean;
 loadError:boolean;
 canEdit:boolean;
 writeBlocked?:boolean;
 mode:'local'|'cloud';
 save:(next:SpatialDocument,expectedRevision:number|null)=>Promise<void>;
 renderPhoto:(item:T,name:string)=>ReactNode;
 searchRequest?:SpatialSearchRequest|null;
 searchRequestKey?:string;
 transfer:{policy:PanelTransferPolicy;disabled:boolean;write:MoveWriter};
}

/** Shared presentation; persistence and authorization belong to the caller. Key by model.scope. */
export function SpatialWorkspace<T extends WorkspaceItem,N extends SearchNode>({model,document:input,ready,loadError,canEdit,writeBlocked=false,mode,save,renderPhoto,transfer,searchRequest,searchRequestKey}:Props<T,N>){
 const language=useAppStore(s=>s.language),spaceId=model.spaceId;
 const t=language==='ar'?{title:'المخطط المكاني (محلي)',create:'إنشاء مخطط',name:'مخطط المنزل',show:'إظهار المخطط',hide:'إخفاء المخطط',build:'وضع البناء',inventory:'وضع المقتنيات',error:'تعذّر تحميل المخطط أو حفظه. حدّث الصفحة وحاول مجددًا.',local:'المخطط محفوظ على هذا الجهاز ويُضمّن في النسخة الاحتياطية.'}:{title:'Spatial layout (local)',create:'Create layout',name:'Home layout',show:'Show floor plan',hide:'Hide floor plan',build:'Build mode',inventory:'Inventory mode',error:'Could not load or save the layout. Refresh and try again.',local:'The layout is stored on this device and included in backups.'};
 const doc=ready&&input?.spaceId===spaceId?input:null;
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
 const dropPicker=useRef<((canvas:HTMLCanvasElement,x:number,y:number)=>string|null)|null>(null);
 const registerDropPicker=useCallback((picker:typeof dropPicker.current)=>{dropPicker.current=picker;},[]);
 const worldTargets=useMemo(()=>show&&(!build||!canEdit)?worldStorageTargets(doc,spaceId,focus,allowed):[],[doc,spaceId,focus,allowed,show,build,canEdit]);
 const [dismissedKey,setDismissedKey]=useState<string|undefined>(undefined);
 const activeRequest=searchRequest?.scope===model.scope&&searchRequestKey!==dismissedKey?searchRequest:null;
 const target=useMemo(()=>ready&&activeRequest?resolveSpatialSearch(model,doc,activeRequest):null,[ready,model,doc,activeRequest]);
 const applied=useRef<string|undefined>(undefined);
 const sectionRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!ready||!activeRequest||!searchRequestKey||applied.current===searchRequestKey)return;
  applied.current=searchRequestKey;
  if(target){
   setBuild(false);
   if(target.focus){setFocus(target.focus);setShow(true);}
  }
  sectionRef.current?.scrollIntoView({block:'start'});
 },[ready,activeRequest,searchRequestKey,target]);
 const searchCopy=language==='ar'?{found:'مكان المقتنى',fallback:'مكان التخزين غير مرتبط حاليًا بالمخطط؛ تم إتاحة نافذته العادية.',stale:'تغيّر مكان المقتنى أو لم يعد متاحًا. ابحث عنه مجددًا.',clear:'إزالة التمييز'}:{found:'Located belonging',fallback:'This storage location is not currently linked to the layout; its ordinary inventory panel is available.',stale:'The belonging moved or is no longer available. Search again.',clear:'Clear highlight'};
 const locatedItem=target&&model.items.find(i=>i.id===target.request.itemId);
 const highlightZoneId=target?.request.zoneId??null;
 // Selection is transient, scoped to the exact binding and current search intent.
 const [selection,setSelection]=useState<{documentId:string;requestKey:string|undefined;value:CompartmentSelection|null}|null>(null);
 const selectionValue=doc&&selection?.documentId===doc.id&&selection.requestKey===searchRequestKey?selection.value:
  target?.request.zoneId?{zoneId:target.request.zoneId,nodeId:target.request.nodeId}:null;
 const selectedZone=doc&&show&&(!build||!canEdit)?resolveCompartmentZone(doc,spaceId,focus,allowed,selectionValue):null;
 const reveal=useMemo(()=>doc&&selectedZone&&selectionValue?compartmentReveal(doc,spaceId,focus,allowed,selectionValue):null,[doc,spaceId,focus,allowed,selectedZone,selectionValue?.zoneId,selectionValue?.nodeId]);
 const onZoneSelected=(zoneId:string,nodeId:string)=>{if(doc&&(!build||!canEdit))setSelection({documentId:doc.id,requestKey:searchRequestKey,value:{zoneId,nodeId}});};
 const closeReveal=()=>{if(doc)setSelection({documentId:doc.id,requestKey:searchRequestKey,value:null});};
 const revealCopy=language==='ar'?{selected:'مكان التخزين المحدد',close:'إغلاق معاينة المقصورة'}:{selected:'Selected storage compartment',close:'Close compartment preview'};
 async function create(){
  if(!ready||doc||loadError||!canEdit||writeBlocked||lock.current)return;
  lock.current=true;setBusy(true);setError(false);
  try{await save(newSpatialDocument(spaceId,generateUuid(),t.name),null);setShow(true);setBuild(true);}
  catch{setError(true);}
  finally{lock.current=false;setBusy(false);}
 }
 return <div ref={sectionRef} className="space-y-3 scroll-mt-4">
  <section className="rounded-xl border border-border-hairline bg-surface p-3 space-y-2">
   <h2 className="font-semibold">{mode==='local'?t.title:language==='ar'?'المخطط المكاني المشترك':'Shared spatial layout'}</h2>
   <p className="text-xs text-ink-muted">{mode==='local'?t.local:language==='ar'?'مخطط مساحة العمل المشتركة.':'Shared workspace layout.'}</p>
   {(error||loadError)&&<p role="alert" className="text-sm text-red-600">{t.error}</p>}
   {ready&&!loadError&&!doc&&canEdit&&<Button type="button" disabled={busy||writeBlocked} onClick={()=>void create()}>{t.create}</Button>}
   {doc&&<div className="flex flex-wrap gap-2">
    <Button type="button" size="sm" variant="outline" onClick={()=>{setShow(!show);if(show)setBuild(false);}}>{show?t.hide:t.show}</Button>
    <Button type="button" size="sm" variant={renderer==='2d'?'primary':'outline'} aria-pressed={renderer==='2d'} onClick={()=>{setShow(true);setRenderer('2d');}}>2D</Button>
    <Button type="button" size="sm" variant={renderer==='3d'?'primary':'outline'} aria-pressed={renderer==='3d'} disabled={!doc.rooms.length} onClick={()=>{setShow(true);setRenderer('3d');}}>3D</Button>
    {canEdit&&<Button type="button" size="sm" variant={build?'primary':'outline'} aria-pressed={build} onClick={()=>{setShow(true);setBuild(true);}}>{t.build}</Button>}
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
  {ready&&activeRequest&&<div className="rounded-xl border border-accent bg-surface p-3 space-y-1" role="status">
   <p className="font-semibold">{target&&locatedItem?searchCopy.found+': '+(language==='ar'?locatedItem.nameAr||locatedItem.name:locatedItem.name)+' ×'+target.quantity:searchCopy.stale}</p>
   {target&&!target.focus&&<p className="text-xs text-ink-muted">{searchCopy.fallback}</p>}
   <Button type="button" size="sm" variant="outline" onClick={()=>setDismissedKey(searchRequestKey)}>{searchCopy.clear}</Button>
  </div>}
  {doc&&selectedZone&&<div className="rounded-xl border border-border-hairline bg-surface p-2 flex items-center flex-wrap gap-2" role="status" data-compartment-zone={selectedZone.id}>
   <span className="text-xs text-ink-muted">{revealCopy.selected}: <strong className="text-ink">{spatialZoneLabel(doc,selectedZone,language)}</strong></span>
   <Button type="button" size="sm" variant="outline" onClick={closeReveal}>{revealCopy.close}</Button>
  </div>}
  {doc&&build&&canEdit&&<SpatialBuildControls key={'build:'+doc.id} document={doc} nodes={model.nodes} language={language} save={save} writeBlocked={writeBlocked}/>}
  {doc&&build&&canEdit&&(mode==='local'||import.meta.env.VITE_CLOUD_OPENINGS_ALPHA==='true')&&<SpatialOpeningEditor key={'openings:'+doc.id} document={doc} language={language} save={save} writeBlocked={writeBlocked}/>}
  {doc&&build&&canEdit&&(mode==='local'||import.meta.env.VITE_CLOUD_FURNITURE_CUSTOMIZATION_ALPHA==='true')&&doc.furniture.length>0&&<FurnitureCustomizationEditor key={'customization:'+doc.id} document={doc} language={language} save={save} writeBlocked={writeBlocked}/>}
  <LocationInventoryPanels model={model} reveal={target&&searchRequestKey?{key:searchRequestKey,nodeId:target.request.nodeId,itemId:target.request.itemId}:undefined} transfer={{...transfer,policy:{...transfer.policy,allowContainers:mode==='local'&&ready&&!loadError&&transfer.policy.allowContainers===true,fixedSpatialNodeIds:spatiallyFixedNodes(doc)},disabled:transfer.disabled||(build&&canEdit)}} renderPhoto={renderPhoto} worldDrop={worldTargets.length?{targets:worldTargets,pickCanvas:(canvas,x,y)=>dropPicker.current?.(canvas,x,y)??null}:undefined}
    renderWorkspace={doc&&show?(openLocation)=>renderer==='3d'&&doc.rooms.length>0?<SpatialRendererBoundary language={language} onFallback={fallback}><Suspense fallback={<p role="status" className="p-4 text-sm text-ink-muted">{viewCopy.loading}</p>}><SpatialRoom3D document={doc} focus={focus} onFocus={setFocus} spaceId={spaceId} highlightZoneId={highlightZoneId} compartment={reveal} onZoneSelected={onZoneSelected} allowedLocations={allowed} openLocation={openLocation} language={language} interactive={!build||!canEdit} edit={build&&canEdit?{blocked:writeBlocked,save}:undefined} registerDropPicker={registerDropPicker} onFallback={fallback}/></Suspense></SpatialRendererBoundary>:<SpatialFloorPlan document={doc} focus={focus} onFocus={setFocus} spaceId={spaceId} highlightZoneId={selectedZone?.id??highlightZoneId} onZoneSelected={onZoneSelected} allowedLocations={allowed} openLocation={openLocation} language={language} interactive={!build}/>:undefined}/>
 </div>;
}
