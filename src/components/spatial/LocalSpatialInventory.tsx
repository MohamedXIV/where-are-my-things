import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { generateUuid } from '../../db/dexie';
import { readLocalSpatialDocument, saveLocalSpatialDocument } from '../../db/spatialDocuments';
import { newSpatialDocument } from '../../domain/spatialEdits';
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
    <Button type="button" size="sm" variant={build?'primary':'outline'} aria-pressed={build} onClick={()=>{setShow(true);setBuild(true);}}>{t.build}</Button>
    <Button type="button" size="sm" variant={!build?'primary':'outline'} aria-pressed={!build} onClick={()=>setBuild(false)}>{t.inventory}</Button>
   </div>}
  </section>
  {doc&&build&&<SpatialBuildControls key={doc.id} document={doc} nodes={model.nodes} language={language} save={save}/>}
  <LocationInventoryPanels model={model} transfer={{...transfer,disabled:transfer.disabled||build}} renderPhoto={(item,name)=><PhotoSurface key={item.photos[0]?.thumbUrl||item.photos[0]?.dataUrl||'empty'} src={item.photos[0]?.thumbUrl||item.photos[0]?.dataUrl} alt={name} category={item.category} className="w-full h-full rounded-lg"/>}
    renderWorkspace={doc&&show?(openLocation)=><SpatialFloorPlan document={doc} spaceId={spaceId} allowedLocations={allowed} openLocation={openLocation} language={language} interactive={!build}/>:undefined}/>
 </div>;
}
