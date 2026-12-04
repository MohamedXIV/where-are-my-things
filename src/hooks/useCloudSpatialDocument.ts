import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {createCoalescedRefresh} from '../domain/coalescedRefresh';
import type {SpatialDocument} from '../domain/spatialDocument';
import {newPendingSpatialEdit,spatialReplayState,isSpatialValidationRejection,type PendingSpatialEdit} from '../domain/pendingSpatialEdit';
import {cloudInventoryCache,cloudSpatialDrafts} from '../db/cloudInventoryCache';
import {isAccessDenied} from '../services/inventoryService';
import {pullSpatialDocument,pushSpatialDocument,isSpatialRevisionConflict} from '../services/spatialService';

type Status='idle'|'loading'|'ready'|'offline'|'error'|'denied'|'pending'|'conflict'|'rejected';
interface State {scope:string;document:SpatialDocument|null;loaded:boolean;status:Status;pending:PendingSpatialEdit|null;archives:PendingSpatialEdit[]}
const initial=(scope:string):State=>({scope,document:null,loaded:false,status:'idle',pending:null,archives:[]});
interface Policy {canStage:boolean;canReplay:boolean;allowed:ReadonlySet<string>}

/** One durable pending write. No unauthorized cold-start or persistent snapshot exposure. */
export function useCloudSpatialDocument(actorId:string,spaceId:string,enabled:boolean,visible:boolean,policy:Policy){
 const scope=JSON.stringify([actorId,spaceId]);
 const [state,setState]=useState<State>(()=>initial(scope));
 const current=useRef(state);
 const gate=useMemo(createCoalescedRefresh,[scope,enabled]);
 const active=useRef(false);
 const latest=useRef({scope,enabled,visible,policy,gate});latest.current={scope,enabled,visible,policy,gate};
 const [saving,setSaving]=useState(false);
 const valid=useCallback(()=>active.current&&latest.current.enabled&&latest.current.scope===scope&&latest.current.gate===gate,[scope,gate]);
 const publish=useCallback((next:State)=>{if(valid()){current.current=next;setState(next);}},[valid]);
 const exclusive=useCallback(async<T,>(work:()=>Promise<T>):Promise<T>=>{
  // Separate lock from inventory queue: no nested lock ordering.
  if(navigator.locks)return navigator.locks.request(cloudInventoryCache.lockName(actorId,spaceId)+':spatial',work);
  return work();
 },[actorId,spaceId]);
 const reconcile=useCallback(async()=>{
  if(!valid())return;
  if(!navigator.onLine){publish({...current.current,status:current.current.pending?'pending':'offline'});return;}
  publish({...current.current,status:'loading'});
  try{
   // Authorization must precede disk reads; fresh confirmed document remains authoritative.
   const doc=await pullSpatialDocument(actorId,spaceId);
   if(!valid())return;
   const pending=await cloudSpatialDrafts.get(actorId,spaceId);
   const archives=await cloudSpatialDrafts.archives(actorId,spaceId);
   if(!valid())return;
   const confirmed:State={scope,document:doc,loaded:true,status:navigator.onLine?'ready':'offline',pending,archives};
   if(!pending){publish(confirmed);return;}
   const result=spatialReplayState(pending,doc);
   if(result==='acknowledged'){
    await cloudSpatialDrafts.acknowledge(actorId,spaceId,pending.id,doc!);
    publish({...confirmed,pending:null,status:navigator.onLine?'ready':'offline'});return;
   }
   if(result==='conflict'){publish({...confirmed,status:'conflict'});return;}
   if(pending.rejection){publish({...confirmed,status:'rejected'});return;}
   publish({...confirmed,status:'pending'});
   if(!latest.current.visible||!latest.current.policy.canReplay||!valid()||!navigator.onLine)return;
   try{
    const saved=await pushSpatialDocument(actorId,spaceId,pending.document,pending.expectedRevision);
    await cloudSpatialDrafts.acknowledge(actorId,spaceId,pending.id,saved);
    publish({...confirmed,document:saved,pending:null,status:navigator.onLine?'ready':'offline'});
   }catch(e){
    if(isAccessDenied(e))throw e;
    if(isSpatialRevisionConflict(e)){
     const fresh=await pullSpatialDocument(actorId,spaceId);
     if(!valid())return;
     const disposition=spatialReplayState(pending,fresh);
     if(disposition==='acknowledged'){
      await cloudSpatialDrafts.acknowledge(actorId,spaceId,pending.id,fresh!);
      publish({...confirmed,document:fresh,pending:null,status:navigator.onLine?'ready':'offline'});
     }else publish({...confirmed,document:fresh,status:disposition==='conflict'?'conflict':'pending'});
    }else if(isSpatialValidationRejection(e)){
     const rejected=await cloudSpatialDrafts.markRejected(actorId,spaceId,pending.id);
     publish({...confirmed,pending:rejected,status:'rejected'});
    }else publish({...confirmed,status:'pending'});
   }
  }catch(e){
   if(valid())publish(isAccessDenied(e)?{...initial(scope),status:'denied'}:{...current.current,status:current.current.pending?'pending':navigator.onLine?'error':'offline'});
  }
 },[actorId,spaceId,scope,publish,valid]);
 const refresh=useCallback(async():Promise<void>=>{
  if(!valid()||!latest.current.visible||!gate.acquire('refresh'))return;
  setSaving(true);
  try{
   do{await exclusive(reconcile);}
   while(gate.consumeRefresh()&&valid()&&latest.current.visible&&navigator.onLine);
  }catch{
   if(valid())publish({...current.current,status:current.current.pending?'pending':navigator.onLine?'error':'offline'});
  }finally{
   const again=gate.release();
   if(valid()){
    setSaving(false);
    if(again&&latest.current.visible&&navigator.onLine)void refresh();
   }
  }
 },[valid,gate,exclusive,reconcile,publish]);
 const finishWrite=useCallback(()=>{
  const again=gate.release();
  if(valid()){
   setSaving(false);
   if(again&&latest.current.visible&&navigator.onLine)void refresh();
  }
 },[gate,valid,refresh]);
 useEffect(()=>{active.current=true;if(current.current.scope!==scope||!enabled){const next=initial(scope);current.current=next;setState(next);setSaving(false);}return()=>{active.current=false;};},[scope,enabled]);
 useEffect(()=>{
  if(!enabled||!visible)return;
  void refresh();
  const offline=()=>{if(valid())publish({...current.current,status:current.current.pending?'pending':'offline'});};
  const online=()=>void refresh();
  const resume=()=>{if(document.visibilityState==='visible')void refresh();};
  window.addEventListener('offline',offline);window.addEventListener('online',online);document.addEventListener('visibilitychange',resume);
  return()=>{window.removeEventListener('offline',offline);window.removeEventListener('online',online);document.removeEventListener('visibilitychange',resume);};
 },[enabled,visible,refresh,publish,valid]);
 // Inventory sync may complete after layout refresh. Retry once on the transition to eligible.
 useEffect(()=>{if(enabled&&visible&&policy.canReplay&&navigator.onLine&&current.current.pending&&current.current.status==='pending')void refresh();},[enabled,visible,policy.canReplay,refresh]);
 const save=useCallback(async(next:SpatialDocument,expected:number|null)=>{
  const s=current.current;
  if(!valid()||s.scope!==scope||!latest.current.visible||!latest.current.policy.canStage||!s.loaded||s.pending||!['ready','offline','error'].includes(s.status)||!gate.acquire('write'))throw new Error('Cloud spatial save unavailable');
  setSaving(true);
  try{
   await exclusive(async()=>{
    if(!valid()||!latest.current.policy.canStage||!latest.current.visible)throw new Error('Workspace changed');
    const row=newPendingSpatialEdit(actorId,spaceId,crypto.randomUUID(),new Date().toISOString(),s.document,next,expected,latest.current.policy.allowed);
    await cloudSpatialDrafts.stage(actorId,spaceId,row);
    publish({...s,pending:row,status:'pending'});
    if(navigator.onLine)await reconcile();
    if(valid()&&current.current.status==='conflict')throw new Error('Spatial revision conflict');
    if(valid()&&current.current.status==='denied')throw new Error('Layout access denied');
   });
  }finally{finishWrite();}
 },[actorId,spaceId,scope,exclusive,reconcile,publish,valid,gate,finishWrite]);
 const archiveConflict=useCallback(async()=>{
  const row=current.current.pending;
  if(!valid()||!row||!['conflict','rejected'].includes(current.current.status)||!navigator.onLine||!gate.acquire('write'))return;
  setSaving(true);
  try{await exclusive(async()=>{
   if(!valid())return;
   const server=await pullSpatialDocument(actorId,spaceId);
   if(!valid())return;
   if(spatialReplayState(row,server)==='acknowledged'){
    await cloudSpatialDrafts.acknowledge(actorId,spaceId,row.id,server!);
   }else await cloudSpatialDrafts.archiveConflict(actorId,spaceId,row.id,server);
   await reconcile();
  });}catch(e){if(valid())publish(isAccessDenied(e)?{...initial(scope),status:'denied'}:{...current.current,status:row.rejection?'rejected':'conflict'});}
  finally{finishWrite();}
 },[actorId,spaceId,scope,exclusive,reconcile,publish,valid,gate,finishWrite]);
 const data=enabled&&state.scope===scope?state:initial(scope);
 return {...data,saving,refresh,save,archiveConflict};
}
