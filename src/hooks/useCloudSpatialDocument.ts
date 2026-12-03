import {useCallback,useEffect,useRef,useState} from 'react';
import type {SpatialDocument} from '../domain/spatialDocument';
import {isAccessDenied} from '../services/inventoryService';
import {pullSpatialDocument,pushSpatialDocument,isSpatialRevisionConflict} from '../services/spatialService';

type Status='idle'|'loading'|'ready'|'offline'|'error'|'denied'|'conflict';
interface State {scope:string;document:SpatialDocument|null;loaded:boolean;status:Status}
const initial=(scope:string):State=>({scope,document:null,loaded:false,status:'idle'});

/** In-memory only. The caller is keyed by actor, space and role; no local demo fallback. */
export function useCloudSpatialDocument(actorId:string,spaceId:string,enabled:boolean,visible:boolean,canSave:boolean){
 const scope=JSON.stringify([actorId,spaceId]);
 const [state,setState]=useState<State>(()=>initial(scope));
 const current=useRef(state);current.current=state;
 const generation=useRef(0);
 const active=useRef(false);
 const lock=useRef(false);
 const latest=useRef({scope,enabled,visible,canSave});latest.current={scope,enabled,visible,canSave};
 const [saving,setSaving]=useState(false);
 const refresh=useCallback(async()=>{
  if(!active.current||!latest.current.enabled||latest.current.scope!==scope||lock.current)return;
  const ticket=++generation.current;
  const valid=()=>active.current&&latest.current.enabled&&latest.current.scope===scope&&generation.current===ticket;
  if(!navigator.onLine){
   setState(old=>({... (old.scope===scope?old:initial(scope)),status:'offline'}));return;
  }
  setState(old=>({... (old.scope===scope?old:initial(scope)),status:'loading'}));
  try{
   const doc=await pullSpatialDocument(actorId,spaceId);
   if(valid())setState({scope,document:doc,loaded:true,status:'ready'});
  }catch(e){
   if(valid())setState(old=>isAccessDenied(e)?{...initial(scope),status:'denied'}:{...(old.scope===scope?old:initial(scope)),status:'error'});
  }
 },[scope,actorId,spaceId]);
 useEffect(()=>{
  active.current=true;
  return()=>{active.current=false;generation.current++;};
 },[scope,enabled]);
 useEffect(()=>{
  if(!enabled||!visible)return;
  void refresh();
  const offline=()=>{generation.current++;setState(old=>({... (old.scope===scope?old:initial(scope)),status:'offline'}));};
  const online=()=>void refresh();
  const resume=()=>{if(document.visibilityState==='visible')void refresh();};
  window.addEventListener('offline',offline);window.addEventListener('online',online);document.addEventListener('visibilitychange',resume);
  return()=>{window.removeEventListener('offline',offline);window.removeEventListener('online',online);document.removeEventListener('visibilitychange',resume);};
 },[enabled,visible,refresh,scope]);
 const save=useCallback(async(next:SpatialDocument,expected:number|null)=>{
  const s=current.current;
  if(!active.current||!latest.current.enabled||latest.current.scope!==scope||!latest.current.visible||!latest.current.canSave||!navigator.onLine||s.scope!==scope||!s.loaded||!['ready','error','conflict'].includes(s.status)||lock.current)throw new Error('Cloud spatial save unavailable');
  if((s.document?.revision??null)!==expected)throw new Error('Spatial revision conflict');
  lock.current=true;generation.current++;setSaving(true);
  const valid=()=>active.current&&latest.current.scope===scope&&latest.current.enabled;
  try{
   const saved=await pushSpatialDocument(actorId,spaceId,next,expected);
   if(valid())setState({scope,document:saved,loaded:true,status:navigator.onLine?'ready':'offline'});
  }catch(e){
   if(valid()){
    if(isAccessDenied(e))setState({...initial(scope),status:'denied'});
    else if(isSpatialRevisionConflict(e)){
     try{
      const fresh=await pullSpatialDocument(actorId,spaceId);
      if(valid())setState({scope,document:fresh,loaded:true,status:'conflict'});
     }catch(readError){
      if(valid())setState(old=>isAccessDenied(readError)?{...initial(scope),status:'denied'}:{...old,status:'conflict'});
     }
    }else setState(old=>({...old,status:navigator.onLine?'error':'offline'}));
   }
   throw e;
  }finally{lock.current=false;if(valid())setSaving(false);}
 },[scope,actorId,spaceId]);
 const data=enabled&&state.scope===scope?state:initial(scope);
 return {...data,saving,refresh,save};
}
