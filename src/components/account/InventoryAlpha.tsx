import {cloudTripPanelPolicy} from '../../domain/cloudTripPanelPolicy';
import {tripRelocationAllowed} from '../../domain/localTripPanelPolicy';
import {ContainerRelocation} from '../spatial/ContainerRelocation';
import {planContainerRelocation,type RelocationRequest} from '../../domain/spatialContainerRelocation';
import { SpatialWorkspace } from '../spatial/SpatialWorkspace';
import { useCloudSpatialDocument } from '../../hooks/useCloudSpatialDocument';
import { parseSpatialSearchRequest, spatialSearchTargets } from '../../domain/spatialSearch';
import { LocationInventoryPanels } from '../inventory/LocationInventoryPanels';
import { useEffect, useMemo, useRef, useState } from 'react';
import {Link,useLocation} from 'react-router-dom';
import {cloudDetailId} from '../../domain/workspaceNavigation';
import {CloudItemDetails} from './CloudItemDetails';
import type {ItemDetails} from '../../domain/itemDetails';
import { useTranslation } from 'react-i18next';
import { formatBreadcrumb } from '../../domain/containment';
import type { WorkspacePage } from '../../domain/workspaceNavigation';
import { InventorySearchView } from '../search/InventorySearchView';
import { cloudInventoryReadModel } from '../../domain/inventoryReadModel';
import { WorkspaceOverview } from './WorkspaceOverview';
import {CloudPhotoSurface} from './CloudPhotoSurface';
import type {DraftPhoto} from './CloudPhotoPicker';
import {CloudCaptureForm} from './CloudCaptureForm';
import { SharedMoveDialog } from '../items/SharedMoveDialog';
import {containerIdentity,containerDestinationAllowed,spatiallyFixedNodes} from '../../domain/containerTransfer';
import {toCloudContainerMove,toCloudMove,type MoveRequest} from '../../domain/inventoryWrites';
import { Button } from '../ui/button';
import { TravelAlpha } from './TravelAlpha';
import type { TravelCommand } from '../../services/travelService';
import { PhotoAlpha } from './PhotoAlpha';
import { Input, Select } from '../ui/input';
import { ConflictReview } from './ConflictReview';
import { archiveBlockedQueue } from '../../services/conflictRecovery';
import { cloudInventoryCache as cache, type ConflictArchive } from '../../db/cloudInventoryCache';
import { isAccessDenied,type InventoryCommand,type InventorySnapshot } from '../../services/inventoryService';
import { inventoryCommand, photoCommand, travelCommand, projectInventory, isExclusiveInventoryCommand, type CloudCommand } from '../../domain/cloudQueue';
import { synchronizeCloudSpace } from '../../services/cloudSyncEngine';
import {revokeReadyPhoto,type PendingPhoto} from '../../services/photoService';
import { useAppStore } from '../../store/useAppStore';

const labels={
 en:{travel:'Travel update',photo:'Photo upload',title:'Inventory alpha', refresh:'Sync / refresh', cached:'Last downloaded snapshot — may be outdated.', queued:'Local changes awaiting confirmation.', conflict:'A version conflict blocks this queue. All dependent changes are preserved for review.', discard:'Discard conflicting change', denied:'Access is no longer authorized.', error:'Sync could not finish. Pending changes remain on this device.', localError:'Local storage is unavailable or the queue is full or blocked.', node:'Add location',item:'Add belonging',name:'Name',root:'No parent / unknown location',quantity:'Quantity',add:'Save change',empty:'No belongings yet',move:'Move',destination:'Destination',loading:'Loading inventory…',unknown:'Unknown',lent:'Lent',search:'Search belongings'},
 ar:{travel:'تعديل رحلة',photo:'رفع صورة',title:'المقتنيات — نسخة تجريبية',refresh:'مزامنة وتحديث',cached:'آخر نسخة تم تنزيلها — قد تكون قديمة.',queued:'تعديلات محلية في انتظار التأكيد.',conflict:'تعارض في الإصدار أوقف القائمة. جميع التعديلات التابعة محفوظة للمراجعة.',discard:'تجاهل التعديل المتعارض',denied:'لم تعد لديك صلاحية الوصول.',error:'تعذرت المزامنة. التعديلات المعلقة محفوظة على هذا الجهاز.',localError:'التخزين المحلي غير متاح أو قائمة الانتظار ممتلئة أو متوقفة.',node:'إضافة مكان',item:'إضافة مقتنى',name:'الاسم',root:'بدون مكان أعلى / مكان غير معروف',quantity:'الكمية',add:'حفظ التعديل',empty:'لا توجد مقتنيات بعد',move:'نقل',destination:'الوجهة',loading:'جارٍ تحميل المقتنيات…',unknown:'غير معروف',lent:'معار',search:'البحث عن مقتنى'},
} as const;
export function InventoryAlpha({actorId,spaceId,canWrite,page}:{actorId:string;spaceId:string;canWrite:boolean;page:WorkspacePage}){
 const route=useLocation();
 const detailId=cloudDetailId(route.pathname);
 const language=useAppStore(s=>s.language);
 const t=labels[language];
 const {t:translate}=useTranslation();
 const [confirmed,setConfirmed]=useState<InventorySnapshot|null>(null);
 const [pending,setPending]=useState<CloudCommand[]>([]);
 const [archives,setArchives]=useState<ConflictArchive[]>([]);
 const snap=useMemo(()=>confirmed?projectInventory(confirmed,pending):null,[confirmed,pending]);
 const readModel=useMemo(()=>snap?cloudInventoryReadModel(actorId,spaceId,snap):null,[actorId,spaceId,snap]);
 const nodesMap=useMemo(()=>new Map(snap?.nodes.map(n=>[n.id,n])??[]),[snap]);
 const blocked=pending.some(p=>p.conflict);
 const travelPending=pending.some(p=>p.kind==='travel');
 const exclusivePending=pending.some(isExclusiveInventoryCommand);
 const [relocationRefresh,setRelocationRefresh]=useState(0);
 const relocationEnabled=import.meta.env.VITE_CLOUD_RELOCATION_ALPHA==='true';
 const containersEnabled=import.meta.env.VITE_CLOUD_CONTAINERS_ALPHA==='true';
 const [containerName,setContainerName]=useState(''),[containerParent,setContainerParent]=useState(''),[containerType,setContainerType]=useState<'box'|'bag'>('box');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState<'denied'|'error'|'localError'|null>(null);
 const [stale,setStale]=useState(false);
 const [name,setName]=useState('');
 const [nodeId,setNodeId]=useState('');
 const [query,setQuery]=useState('');
 const [moveId,setMoveId]=useState('');
 const lock=useRef(false);
 const active=useRef(false);
 async function synchronize(){
  try{
   await synchronizeCloudSpace(actorId,spaceId,canWrite,()=>active.current,
    current=>{if(active.current){setConfirmed(current);setStale(false);}},
    rows=>{if(active.current)setPending(rows);},()=>{if(active.current)setRelocationRefresh(v=>v+1);});
  }catch(e){
   if(!active.current)return;
   if(isAccessDenied(e)){setConfirmed(null);setError('denied');}
   else {setStale(true);setError('error');}
  }finally{
   if(active.current){setPending(await cache.list(actorId,spaceId));setArchives(await cache.listArchives(actorId,spaceId));}
  }
 }
 async function run(fn:()=>Promise<void>){
  if(lock.current)return;
  lock.current=true;setBusy(true);setError(null);
  try{await fn();}catch{if(active.current)setError('localError');}
  finally{lock.current=false;if(active.current)setBusy(false);}
 }
 useEffect(()=>{
  active.current=true;
  void run(synchronize);
  const reconnect=()=>{void run(synchronize);};
  const resume=()=>{if(document.visibilityState==='visible'&&navigator.onLine)void run(synchronize);};
  window.addEventListener('online',reconnect);
  document.addEventListener('visibilitychange',resume);
  return()=>{active.current=false;window.removeEventListener('online',reconnect);document.removeEventListener('visibilitychange',resume);};
 },[actorId,spaceId,canWrite]);
 async function enqueue(row:CloudCommand){
  if(!canWrite||blocked||travelPending||exclusivePending||!confirmed||error==='denied')return;
  await run(async()=>{
   await cache.enqueue(actorId,row);
   if(!active.current)return;
   setPending(await cache.list(actorId,spaceId));
   setName('');setMoveId('');
   if(navigator.onLine)await synchronize();
   else setStale(true);
  });
 }
 async function capture(command:InventoryCommand,photos:DraftPhoto[]=[]){
  if(!active.current||!canWrite||blocked||travelPending||exclusivePending||!confirmed||error==='denied'||lock.current)throw new Error('Queue unavailable');
  lock.current=true;setBusy(true);setError(null);
  try{
   const rows=[inventoryCommand(spaceId,crypto.randomUUID(),command)];
   if(photos.length){if(command.kind!=='create'||command.entityKind!=='item'||photos.length>8)throw new Error('Invalid capture batch');for(const p of photos)rows.push(photoCommand({spaceId,itemId:command.entityId,photoId:p.id,blob:p.blob,thumb:p.thumb,createdAt:p.createdAt}));}
   await cache.enqueueBatch(actorId,rows);
  }finally{lock.current=false;if(active.current)setBusy(false);}
  if(active.current)void run(async()=>{setPending(await cache.list(actorId,spaceId));if(navigator.onLine)await synchronize();else setStale(true);});
 }
 async function queue(command:InventoryCommand){
  await enqueue(inventoryCommand(spaceId,crypto.randomUUID(),command));
 }
 async function queuePhoto(p:PendingPhoto){
  if(!active.current||!canWrite||blocked||travelPending||exclusivePending||!confirmed||error==='denied'||lock.current)throw new Error('Queue unavailable');
  lock.current=true;setBusy(true);
  try{await cache.enqueue(actorId,photoCommand(p));}finally{lock.current=false;if(active.current)setBusy(false);}
  if(active.current)void run(async()=>{setPending(await cache.list(actorId,spaceId));if(navigator.onLine)await synchronize();else setStale(true);});
 }
 function location(id:string|null){return formatBreadcrumb(id,nodesMap,language)||t.unknown;}
 const item=snap?.items.find(i=>i.id===moveId);
 const tripScopedEnabled=import.meta.env.VITE_CLOUD_TRIP_SCOPED_ALPHA==='true';
 const panelPolicy=useMemo(()=>{
  const policy=tripScopedEnabled?cloudTripPanelPolicy(snap):{allowContainers:!!snap?.trips&&snap.trips.length===0,blockedNodeIds:new Set(snap?.trips?.flatMap(trip=>trip.bags.map(b=>b.nodeId))??[]),blockedItemIds:new Set(snap?.trips?.flatMap(trip=>trip.entries.filter(e=>e.state==='packed'&&e.itemId).map(e=>e.itemId!))??[])};
  return {...policy,allowContainers:canWrite&&containersEnabled&&policy.allowContainers===true&&pending.length===0};
 },[snap,canWrite,containersEnabled,pending.length,tripScopedEnabled]);
 const moveDestinations=useMemo(()=>snap?.nodes.filter(n=>!panelPolicy.blockedNodeIds.has(n.id))??[],[snap,panelPolicy]);
 const canMove=!!item&&!item.isContainer&&!panelPolicy.blockedItemIds.has(item.id);
 async function writeMove(request:MoveRequest){
  if(!canMove||item?.id!==request.itemId)throw new Error('Move unavailable; refresh first');
  await enqueueCheckedMove(request);
 }
 async function writePanelMove(request:MoveRequest){
  if(!snap?.trips||request.fromState!=='stored'||request.toState!=='stored'||!request.fromNodeId||!request.toNodeId||request.fromNodeId===request.toNodeId)throw new Error('Panel transfer unavailable');
  await enqueueCheckedMove(request);
 }
 async function enqueueCheckedMove(request:MoveRequest){
  const current=snap?.items.find(i=>i.id===request.itemId);
  if(!active.current||!canWrite||blocked||travelPending||exclusivePending||!confirmed||error==='denied'||lock.current||!current||current.version!==request.version||panelPolicy.blockedItemIds.has(current.id)||[request.fromNodeId,request.toNodeId].some(id=>id!==null&&panelPolicy.blockedNodeIds.has(id)))throw new Error('Move unavailable; refresh first');
  if(request.toState==='stored'&&!snap?.nodes.some(n=>n.id===request.toNodeId))throw new Error('Destination unavailable');
  let command:InventoryCommand;
  if(current.isContainer){
   if(!readModel||!containerPolicy.allowContainers||!request.fromNodeId||!request.toNodeId)throw Error('Container move unavailable');
   const identity=containerIdentity(readModel,current,request.fromNodeId,containerPolicy);
   if(!identity||!request.container||identity.nodeId!==request.container.nodeId||identity.version!==request.container.version||current.allocations[0]?.id!==request.containerAllocationId||!containerDestinationAllowed(readModel,identity,request.fromNodeId,request.toNodeId,containerPolicy))throw Error('Container changed or protected');
   command=toCloudContainerMove(request);
  }else command=toCloudMove(request);
  lock.current=true;setBusy(true);setError(null);
  try{
   await cache.enqueue(actorId,inventoryCommand(spaceId,crypto.randomUUID(),command));
  }finally{lock.current=false;if(active.current)setBusy(false);}
  // Durable local enqueue is the receipt; a failed network replay is still pending.
  if(active.current){setMoveId('');void run(async()=>{setPending(await cache.list(actorId,spaceId));if(navigator.onLine)await synchronize();else setStale(true);});}
 }
 async function cancelPendingPhoto(itemId:string,photoId:string){
  if(!active.current||!canWrite||lock.current||!confirmed||error==='denied'||!navigator.locks)throw Error('Photo cancellation unavailable');
  lock.current=true;setBusy(true);
  try{
   await navigator.locks.request(cache.lockName(actorId,spaceId),async()=>{
    if(!active.current)throw Error('Workspace changed');
    await cache.requestPhotoCancellation(actorId,spaceId,itemId,photoId);
   });
   if(active.current){setPending(await cache.list(actorId,spaceId));if(navigator.onLine)await synchronize();else setStale(true);}
  }finally{lock.current=false;if(active.current)setBusy(false);}
 }
 async function removeReadyPhoto(itemId:string,photoId:string){
  if(!active.current||!canWrite||lock.current||!confirmed||error==='denied'||!navigator.onLine||!navigator.locks||!confirmed.items.some(i=>i.id===itemId))throw Error('Photo removal unavailable');
  lock.current=true;setBusy(true);
  try{
   await navigator.locks.request(cache.lockName(actorId,spaceId),async()=>{
    if(!active.current||(await cache.list(actorId,spaceId)).length)throw Error('Resolve pending changes first');
    await revokeReadyPhoto(actorId,spaceId,itemId,photoId);
   });
   if(active.current){setConfirmed(prev=>prev?{...prev,photoPreviews:prev.photoPreviews?.filter(p=>p.photoId!==photoId)}:prev);await synchronize();}
  }finally{lock.current=false;if(active.current)setBusy(false);}
 }
 const photoPreview=(id:string)=>{const path=confirmed?.photoPreviews?.find(p=>p.itemId===id)?.path;const row=pending.find(p=>p.kind==='photo'&&p.payload.itemId===id&&!p.payload.cancelRequested&&p.payload.thumb);return {path,blob:!path&&row?.kind==='photo'?row.payload.thumb:undefined};};
 const detailItem=snap?.items.find(i=>i.id===detailId);
 function canDeleteItem(id:string){
  const current=confirmed?.items.find(i=>i.id===id);
  return !!current&&!!confirmed?.trips&&pending.length===0&&!current.isContainer&&!current.containerNodeId&&!current.allocations.some(a=>a.state==='lent'||a.nodeId!==null&&panelPolicy.blockedNodeIds.has(a.nodeId))&&!panelPolicy.blockedItemIds.has(id);
 }
 async function deleteItem(id:string,version:number){
  if(!active.current||!canWrite||lock.current||error==='denied'||!canDeleteItem(id)||confirmed?.items.find(i=>i.id===id)?.version!==version)throw Error('Item changed or protected');
  lock.current=true;setBusy(true);setError(null);
  try{
   await cache.enqueue(actorId,inventoryCommand(spaceId,crypto.randomUUID(),{kind:'delete-item',itemId:id,version}));
  }finally{lock.current=false;if(active.current)setBusy(false);}
  if(active.current)void run(async()=>{setPending(await cache.list(actorId,spaceId));if(navigator.onLine)await synchronize();else setStale(true);});
 }
 async function editDetails(id:string,version:number,details:ItemDetails){
  if(!detailItem||detailItem.id!==id||detailItem.version!==version||detailItem.isContainer)throw new Error('Item changed');
  await capture({kind:'edit',itemId:id,version,details});
 }
 const disabled=busy||blocked||travelPending||exclusivePending||!canWrite||!snap||error==='denied';
 const spatialEnabled=import.meta.env.VITE_CLOUD_SPATIAL_ALPHA==='true';
 const spatialCanStage=!disabled&&pending.length===0&&!!confirmed;
 const spatial=useCloudSpatialDocument(actorId,spaceId,spatialEnabled,page==='locations'||page==='search',{canStage:spatialCanStage,canReplay:spatialCanStage&&!stale,allowed:new Set(confirmed?.nodes.map(n=>n.id)??[])});
 const containerPolicy={...panelPolicy,allowContainers:panelPolicy.allowContainers&&spatialEnabled&&spatial.loaded&&!spatial.pending&&!spatial.saving&&['ready','offline'].includes(spatial.status),fixedSpatialNodeIds:spatiallyFixedNodes(spatial.document)};
 const [relocationRefreshing,setRelocationRefreshing]=useState(false);
 useEffect(()=>{
  if(!relocationRefresh||(page!=='locations'&&page!=='search')){setRelocationRefreshing(false);return;}
  let valid=true;setRelocationRefreshing(true);
  void spatial.refresh().finally(()=>{if(valid)setRelocationRefreshing(false);});
  return()=>{valid=false;};
 },[relocationRefresh,page,spatial.refresh]);
 const relocationAllowed=relocationEnabled&&containerPolicy.allowContainers&&!disabled&&!relocationRefreshing;
 async function writeRelocation(request:RelocationRequest){
  if(!active.current||!relocationAllowed||lock.current||!readModel||!spatial.document)throw Error('Relocation unavailable');
  const planned=planContainerRelocation(readModel,spatial.document,request);
  if(!tripRelocationAllowed(panelPolicy,request.itemId,request.sourceId,planned.destinationId))throw Error('Use the packing workflow');
  lock.current=true;setBusy(true);setError(null);
  try{await cache.enqueue(actorId,inventoryCommand(spaceId,crypto.randomUUID(),{kind:'relocate-container',quantity:1,...request}));}
  finally{lock.current=false;if(active.current)setBusy(false);}
  if(active.current)void run(async()=>{setPending(await cache.list(actorId,spaceId));if(navigator.onLine)await synchronize();else setStale(true);});
 }
 const spatialWriteBlocked=spatial.saving||!!spatial.pending||!spatialCanStage||spatial.status==='loading'||relocationRefreshing;
 function exportSpatialDrafts(rows:unknown[]){
  const url=URL.createObjectURL(new Blob([JSON.stringify(rows,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='spatial-drafts.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 const searchRequest=useMemo(()=>parseSpatialSearchRequest(route.state?.spatialSearch),[route.state]);
 const spatialMessage=language==='ar'?{loading:'جارٍ تحميل المخطط المشترك…',offline:'غير متصل. يمكنك حفظ تعديل واحد محليًا بعد تحميل المخطط.',error:'تعذّر تحديث المخطط أو تأكيد الحفظ. أعد المحاولة.',denied:'لم تعد لديك صلاحية المخطط.',rejected:'رفض الخادم التعديل. يمكنك تنزيله وأرشفته ثم متابعة التعديل.',conflict:'تعارض في إصدار المخطط. راجع النسخة الأحدث قبل الحفظ.',ready:'المخطط المشترك — الحفظ مؤكد عبر الخادم.',idle:'',refresh:'تحديث المخطط',pending:'تعديل المخطط محفوظ على هذا الجهاز، في انتظار المزامنة. العرض الحالي هو آخر مخطط مؤكد.',inventoryPending:'زامن تعديلات المقتنيات المعلقة أولًا.',archive:'الاحتفاظ بمخطط الخادم وأرشفة التعديل',download:'تنزيل نسخة التعديل',downloadArchive:'تنزيل التعديلات المؤرشفة'}:{loading:'Loading shared layout…',offline:'Offline. One layout edit can be saved on this device after loading the layout.',error:'Could not refresh the layout or confirm the save. Retry.',denied:'Layout access is no longer authorized.',rejected:'The server rejected this edit. Download or archive it before editing again.',conflict:'Layout revision conflict. Review the latest version before saving.',ready:'Shared layout — server-acknowledged saves.',idle:'',refresh:'Refresh layout',pending:'Layout edit saved on this device, awaiting sync. Showing the last confirmed layout.',inventoryPending:'Sync pending inventory changes before saving the layout.',archive:'Keep server layout and archive draft',download:'Download draft copy',downloadArchive:'Download archived drafts'};
 const locationOptions=<><option value="">{t.root}</option>{snap?.nodes.filter(n=>!snap.trips?.some(trip=>trip.bags.some(b=>b.nodeId===n.id))).map(n=><option key={n.id} value={n.id}>{location(n.id)}</option>)}</>;
 return <section className="space-y-4">
  <div className="flex justify-between items-center gap-2"><h1 className="text-2xl font-bold tracking-tight">{translate('nav.'+page)}</h1><Button variant="outline" size="sm" disabled={busy} onClick={()=>void run(synchronize)}>{t.refresh}</Button></div>
  {error&&<p role="alert" className="text-sm text-red-600">{t[error]}</p>}
  {snap&&stale&&<p className="text-xs text-ink-muted">{t.cached}</p>}
  {confirmed&&pending.length>0&&<div className="rounded-xl bg-accent-soft p-3 text-sm space-y-2">
    <p>{pending.length} · {blocked?t.conflict:t.queued}</p>
    <ol className="list-decimal ps-5 space-y-1 text-xs">{pending.slice(0,8).map(row=><li key={row.id}>{row.kind==='photo'?t.photo:row.kind==='travel'?t.travel:(row.payload.command.kind==='create'||row.payload.command.kind==='create-container')?row.payload.command.name:row.payload.command.kind==='edit'?translate('common.edit'):row.payload.command.kind==='delete-item'?translate('common.delete'):t.move}{row.conflict?' — '+t.conflict:''}</li>)}</ol>
    {pending.length>8&&<p className="text-xs">+{pending.length-8}</p>}
  </div>}
  {confirmed&&<ConflictReview rows={pending} archives={archives} canResolve={canWrite&&navigator.onLine&&!!navigator.locks&&error!=='denied'} busy={busy} onArchive={async(expectedIds)=>{
   if(lock.current||!canWrite||!active.current)throw new Error('Recovery unavailable');
   lock.current=true;setBusy(true);setError(null);
   try{
    await archiveBlockedQueue(actorId,spaceId,expectedIds,()=>active.current);
    if(active.current){setPending(await cache.list(actorId,spaceId));setArchives(await cache.listArchives(actorId,spaceId));await synchronize();}
   }finally{lock.current=false;if(active.current)setBusy(false);}
  }} />}
  {!snap?<p className="text-sm text-ink-muted">{busy?t.loading:''}</p>:<>
   {page==='home'&&<WorkspaceOverview snapshot={snap} canWrite={canWrite}/>}
   {page==='search'&&readModel&&<InventorySearchView key={readModel.scope} model={readModel} renderResult={i=><div className="flex items-center gap-3 py-3 border-b border-border-hairline"><CloudPhotoSurface {...photoPreview(i.id)} alt={i.name} category={i.category} className="h-14 w-16 shrink-0 rounded-xl"/><div className="min-w-0 flex-1"><Link className="block font-semibold text-sm hover:underline" to={'/items/'+i.id}>{language==='ar'?i.nameAr||i.name:i.name} · {i.quantity}{i.unit?' '+i.unit:''}</Link>{i.allocations.map(a=><p key={a.id} className="text-xs text-ink-muted">{a.state==='lent'?t.lent+': '+a.lentTo:location(a.nodeId)} · {a.quantity}</p>)}{spatialEnabled&&spatial.loaded&&spatial.status!=='denied'&&spatialSearchTargets(readModel,spatial.document,i.id).map(target=><Link key={JSON.stringify([target.request.nodeId,target.request.zoneId])} to="/locations" state={{spatialSearch:target.request}} className="block rounded-lg border border-border-hairline p-2 mt-1 text-xs text-accent hover:bg-accent-soft">{target.focus?(language==='ar'?'عرض على المخطط':'Show on layout'):(language==='ar'?'فتح مكان التخزين':'Open storage location')}: {location(target.request.nodeId)}{target.zoneName?' · '+(language==='ar'?target.zoneNameAr||target.zoneName:target.zoneName):''} · ×{target.quantity}</Link>)}</div>{canWrite&&<Button variant="outline" size="sm" disabled={disabled||i.isContainer||panelPolicy.blockedItemIds.has(i.id)} onClick={()=>{setMoveId(i.id);}}>{t.move}</Button>}</div>}/>}
   {page==='items'&&detailId&&(detailItem?<CloudItemDetails key={detailItem.id} actorId={actorId} spaceId={spaceId} item={detailItem} preview={photoPreview(detailItem.id)} snapshot={snap} confirmedVersion={confirmed?.items.find(i=>i.id===detailItem.id)?.version} disabled={disabled} canWrite={canWrite} canMove={!detailItem.isContainer&&!panelPolicy.blockedItemIds.has(detailItem.id)} onMove={()=>setMoveId(detailItem.id)} write={editDetails} canDelete={canDeleteItem(detailItem.id)} remove={import.meta.env.VITE_CLOUD_ITEM_DELETION_ALPHA==='true'?deleteItem:undefined}/>:<p>{translate('common.noResults')} <Link to="/items">{translate('common.back')}</Link></p>)}
   {page==='items'&&!detailId&&<>
   <Input aria-label={t.search} placeholder={t.search} value={query} onChange={e=>setQuery(e.target.value)}/>
   <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
   {snap.items.length===0&&<p className="text-sm text-ink-muted">{t.empty}</p>}
   {snap.items.length>0&&!snap.items.some(i=>i.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()))&&<p className="text-sm text-ink-muted">{translate('common.noResults')}</p>}
   {snap.items.filter(i=>i.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(i=><div key={i.id} className="rounded-2xl border border-border-hairline bg-surface overflow-hidden">
     <CloudPhotoSurface {...photoPreview(i.id)} alt={i.name} category={i.category} className="aspect-[4/3] w-full"/>
     <div className="p-3 space-y-2"><div className="flex items-center justify-between gap-2"><Link className="font-semibold hover:underline" to={'/items/'+i.id}>{language==='ar'?i.nameAr||i.name:i.name} · {i.quantity}</Link>{canWrite&&<Button variant="ghost" size="sm" disabled={disabled||i.isContainer||panelPolicy.blockedItemIds.has(i.id)} onClick={()=>{setMoveId(i.id);}}>{t.move}</Button>}</div>
     {i.category&&<p className="text-xs text-ink-muted">{translate('categories.'+i.category)}{i.color?' · '+i.color:''}</p>}
     {i.tags?.length?<p className="text-xs text-ink-muted">{i.tags.join(' · ')}</p>:null}
     {i.description&&<p className="text-sm">{i.description}</p>}
     {i.allocations.map(a=><p key={a.id} className="text-xs text-ink-muted">{a.state==='lent'?t.lent+': '+a.lentTo:location(a.nodeId)} · {a.quantity}</p>)}
   </div></div>)}</div>
   </>}
   {page==='locations'&&readModel&&error!=='denied'&&(spatialEnabled?<div className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2"><p role="status" className="text-xs text-ink-muted">{spatialMessage[spatial.status]}</p><Button type="button" size="sm" variant="outline" disabled={spatial.saving||spatial.status==='loading'} onClick={()=>void spatial.refresh()}>{spatialMessage.refresh}</Button></div>
    {canWrite&&pending.length>0&&<p className="text-xs text-ink-muted">{spatialMessage.inventoryPending}</p>}
    {spatial.pending&&<div className="rounded-xl border border-border-hairline bg-surface p-3 space-y-2">
     <p className="text-sm">{spatial.status==='rejected'?spatialMessage.rejected:spatialMessage.pending}</p>
     <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={()=>exportSpatialDrafts([spatial.pending])}>{spatialMessage.download}</Button>
      {(spatial.status==='conflict'||spatial.status==='rejected')&&<Button type="button" size="sm" variant="outline" disabled={spatial.saving||!navigator.onLine} onClick={()=>void spatial.archiveConflict()}>{spatialMessage.archive}</Button>}
     </div></div>}
    {spatial.archives.length>0&&<Button type="button" size="sm" variant="outline" onClick={()=>exportSpatialDrafts(spatial.archives)}>{spatialMessage.downloadArchive} ({spatial.archives.length})</Button>}
    <SpatialWorkspace key={'workspace:'+readModel.scope} mode="cloud" model={readModel} document={spatial.document} ready={spatial.loaded} loadError={spatial.status==='error'||spatial.status==='denied'} canEdit={canWrite&&spatial.loaded&&spatial.status!=='denied'} writeBlocked={spatialWriteBlocked} save={spatial.save} searchRequest={searchRequest} searchRequestKey={route.key} transfer={{policy:containerPolicy,disabled:disabled||!snap.trips,write:writePanelMove}} renderPhoto={(item,name)=><CloudPhotoSurface {...photoPreview(item.id)} alt={name} category={item.category} className="w-full h-full rounded-lg"/>}/>
     {relocationEnabled&&canWrite&&spatial.document&&spatial.status!=='denied'&&<ContainerRelocation key={'relocation:'+readModel.scope} model={readModel} document={spatial.document} disabled={!relocationAllowed} policy={panelPolicy} write={writeRelocation}/>}
     {relocationRefreshing&&<p role="status" className="text-xs text-ink-muted">{language==='ar'?'جارٍ تحديث المخطط بعد النقل.':'Refreshing layout after relocation.'}</p>}
   </div>:<LocationInventoryPanels key={readModel.scope} model={readModel} transfer={{policy:{...panelPolicy,allowContainers:false},disabled:disabled||!snap.trips,write:writePanelMove}} renderPhoto={(item,name)=><CloudPhotoSurface {...photoPreview(item.id)} alt={name} category={item.category} className="w-full h-full rounded-lg"/>}/>)} 
   {page==='locations'&&<div className="grid gap-2 sm:grid-cols-2">{snap.nodes.map(n=><div key={n.id} className="rounded-xl border border-border-hairline bg-surface p-3"><strong className="block text-sm">{n.name}</strong><p className="text-xs text-ink-muted">{location(n.id)}</p></div>)}</div>}
   {page==='trips'&&<TravelAlpha snapshot={confirmed!} canWrite={canWrite&&!busy&&!blocked&&pending.length===0} enqueue={async (command:TravelCommand)=>{if(pending.length) return; await enqueue(travelCommand(spaceId,crypto.randomUUID(),command));}} />}
   {page==='capture'&&canWrite&&<CloudCaptureForm nodes={moveDestinations} disabled={disabled} write={capture}/>}
   {page==='items'&&detailId&&detailItem&&<PhotoAlpha key={detailId} fixedItemId={detailId} actorId={actorId} spaceId={spaceId} canWrite={canWrite&&!blocked&&!travelPending&&!exclusivePending&&!busy} items={detailId?snap.items.filter(i=>i.id===detailId):snap.items} confirmedIds={confirmed?.items.map(i=>i.id)??[]} pendingCount={pending.filter(p=>p.kind==='photo'&&p.payload.itemId===detailId).length} enqueue={queuePhoto} pendingPhotos={pending.flatMap(p=>p.kind==='photo'&&p.payload.itemId===detailId?[p.payload]:[])} cancelPending={import.meta.env.VITE_CLOUD_PHOTO_CANCEL_ALPHA==='true'?cancelPendingPhoto:undefined} revoke={import.meta.env.VITE_CLOUD_PHOTO_REVOCATION_ALPHA==='true'?removeReadyPhoto:undefined} />}
   {(page==='items'||page==='search')&&item&&<SharedMoveDialog key={item.id} belonging={item} nodes={snap.nodes} destinations={moveDestinations} open={!!moveId} disabled={disabled||!canMove} onOpenChange={open=>{if(!open)setMoveId('');}} write={writeMove} />}
   {canWrite&&page==='locations'&&containersEnabled&&<form className="space-y-2 border-t border-border-hairline pt-3" onSubmit={e=>{
    e.preventDefault();if(disabled||!containerPolicy.allowContainers||!!snap.trips?.length||!containerName.trim()||!snap.nodes.some(n=>n.id===containerParent))return;
    void queue({kind:'create-container',itemId:crypto.randomUUID(),containerNodeId:crypto.randomUUID(),name:containerName.trim(),parentId:containerParent,containerType});
   }}>
    <h2 className="font-semibold">{language==='ar'?'إضافة حاوية':'Add physical container'}</h2>
    <Input required aria-label={language==='ar'?'اسم الحاوية':'Container name'} value={containerName} maxLength={120} onChange={e=>setContainerName(e.target.value)}/>
    <Select aria-label={language==='ar'?'مكان الحاوية':'Container location'} required value={containerParent} onChange={e=>setContainerParent(e.target.value)}>{locationOptions}</Select>
    <Select aria-label={language==='ar'?'نوع الحاوية':'Container type'} value={containerType} onChange={e=>setContainerType(e.target.value as 'box'|'bag')}><option value="box">{language==='ar'?'صندوق':'Box'}</option><option value="bag">{language==='ar'?'حقيبة':'Bag'}</option></Select>
    <Button type="submit" disabled={disabled||!containerPolicy.allowContainers||!!snap.trips?.length||!containerName.trim()||!containerParent}>{language==='ar'?'حفظ الحاوية':'Save container'}</Button>
    <p className="text-xs text-ink-muted">{language==='ar'?'تظهر التغييرات بعد تأكيد الخادم.':'Container changes appear after server confirmation.'}</p>
   </form>}
   {canWrite&&page==='locations'&&<form className="space-y-2 border-t border-border-hairline pt-3" onSubmit={e=>{e.preventDefault();void queue({kind:'create',entityId:crypto.randomUUID(),entityKind:'node',name:name.trim(),nodeId:nodeId||null,quantity:1});}}>
    <h2 className="font-semibold">{t.node}</h2>
    <Input required aria-label={t.name} placeholder={t.name} value={name} maxLength={120} onChange={e=>setName(e.target.value)}/>
    <Select aria-label={t.destination} value={nodeId} onChange={e=>setNodeId(e.target.value)}>{locationOptions}</Select>
    <Button type="submit" disabled={disabled||!name.trim()}>{t.add}</Button>
   </form>}
  </>}
 </section>;
}
