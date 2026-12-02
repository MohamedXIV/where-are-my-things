import { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/button';
import { PhotoAlpha } from './PhotoAlpha';
import { Input, Select } from '../ui/input';
import { cloudInventoryCache as cache } from '../../db/cloudInventoryCache';
import { isAccessDenied,pullInventory,pushInventory,type InventoryCommand,type InventorySnapshot,type PendingInventory } from '../../services/inventoryService';
import { useAppStore } from '../../store/useAppStore';

const labels={
 en:{title:'Inventory alpha', refresh:'Sync / refresh', cached:'Last downloaded snapshot — may be outdated.', queued:'One local change is pending. Sync to confirm it.', conflict:'The server rejected a stale version. Refresh and discard this pending change before trying again.', discard:'Discard conflicting change', denied:'Access is no longer authorized.', error:'Sync could not finish. Pending changes remain on this device.', localError:'Local storage is unavailable or already has a pending change.', node:'Add location',item:'Add belonging',name:'Name',root:'No parent / unknown location',quantity:'Quantity',add:'Save change',empty:'No belongings yet',move:'Move',destination:'Destination',loading:'Loading inventory…',unknown:'Unknown',lent:'Lent',search:'Search belongings'},
 ar:{title:'المقتنيات — نسخة تجريبية',refresh:'مزامنة وتحديث',cached:'آخر نسخة تم تنزيلها — قد تكون قديمة.',queued:'يوجد تعديل محلي معلق. زامن لتأكيده.',conflict:'رفض الخادم تعديلًا بإصدار قديم. حدّث البيانات وتخلّ عن هذا التعديل المعلق قبل المحاولة مرة أخرى.',discard:'تجاهل التعديل المتعارض',denied:'لم تعد لديك صلاحية الوصول.',error:'تعذرت المزامنة. التعديلات المعلقة محفوظة على هذا الجهاز.',localError:'التخزين المحلي غير متاح أو يوجد تعديل معلق بالفعل.',node:'إضافة مكان',item:'إضافة مقتنى',name:'الاسم',root:'بدون مكان أعلى / مكان غير معروف',quantity:'الكمية',add:'حفظ التعديل',empty:'لا توجد مقتنيات بعد',move:'نقل',destination:'الوجهة',loading:'جارٍ تحميل المقتنيات…',unknown:'غير معروف',lent:'معار',search:'البحث عن مقتنى'},
} as const;
export function InventoryAlpha({actorId,spaceId,canWrite}:{actorId:string;spaceId:string;canWrite:boolean}){
 const t=labels[useAppStore(s=>s.language)];
 const [snap,setSnap]=useState<InventorySnapshot|null>(null);
 const [pending,setPending]=useState<PendingInventory|undefined>();
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState<'denied'|'error'|'localError'|null>(null);
 const [stale,setStale]=useState(false);
 const [kind,setKind]=useState<'node'|'item'>('item');
 const [name,setName]=useState('');
 const [nodeId,setNodeId]=useState('');
 const [qty,setQty]=useState('1');
 const [query,setQuery]=useState('');
 const [moveId,setMoveId]=useState('');
 const [sourceId,setSourceId]=useState('');
 const [targetId,setTargetId]=useState('');
 const [moveQty,setMoveQty]=useState('1');
 const lock=useRef(false);
 const active=useRef(false);
 async function synchronize(){
  const state=await cache.get(actorId,spaceId);
  if(!active.current)return;
  setPending(state.pending);
  // Only show previously downloaded data after this account's membership was loaded.
  // Never display disk contents before a successful authorization check in this mount.
  // The existing in-memory snapshot remains available during a network outage.
  try{
   // Re-authorize before writing or reading a cached space.
   const current=await pullInventory(actorId,spaceId);
   if(!active.current)return;
   await cache.save(actorId,spaceId,current);
   if(!active.current)return;
   setSnap(current);setStale(false);
   if(state.pending && !state.pending.conflict && canWrite){
    const status=await pushInventory(actorId,state.pending);
    await cache.resolve(actorId,state.pending,status==='conflict');
    if(!active.current)return;
    setPending((await cache.get(actorId,spaceId)).pending);
    const next=await pullInventory(actorId,spaceId);
    if(!active.current)return;
    await cache.save(actorId,spaceId,next);
    if(active.current){setSnap(next);setStale(false);}
   }
  }catch(e){
   if(!active.current)return;
   if(isAccessDenied(e)){setSnap(null);setError('denied');}
   else {setStale(true);setError('error');}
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
  window.addEventListener('online',reconnect);
  return()=>{active.current=false;window.removeEventListener('online',reconnect);};
 },[actorId,spaceId,canWrite]);
 async function queue(command:InventoryCommand){
  if(!canWrite||pending||!snap)return;
  await run(async()=>{
   const op={spaceId,operationId:crypto.randomUUID(),command};
   await cache.enqueue(actorId,op);
   if(!active.current)return;
   setPending(op);setName('');setMoveId('');
   await synchronize();
  });
 }
 function location(id:string|null){
  if(!id)return t.unknown;
  const parts:string[]=[];const visited=new Set<string>();
  while(id&&!visited.has(id)){visited.add(id);const n=snap?.nodes.find(n=>n.id===id);if(!n)break;parts.unshift(n.name);id=n.parentId;}
  return parts.join(' / ')||t.unknown;
 }
 const item=snap?.items.find(i=>i.id===moveId);
 const source=item?.allocations.find(a=>a.id===sourceId);
 const disabled=busy||!!pending||!canWrite||!snap||error==='denied';
 const locationOptions=<><option value="">{t.root}</option>{snap?.nodes.map(n=><option key={n.id} value={n.id}>{location(n.id)}</option>)}</>;
 return <section className="rounded-2xl border border-border-hairline bg-surface p-4 space-y-3">
  <div className="flex justify-between items-center gap-2"><h2 className="font-semibold">{t.title}</h2><Button variant="outline" size="sm" disabled={busy} onClick={()=>void run(synchronize)}>{t.refresh}</Button></div>
  {error&&<p role="alert" className="text-sm text-red-600">{t[error]}</p>}
  {snap&&stale&&<p className="text-xs text-ink-muted">{t.cached}</p>}
  {pending&&<div className="rounded-xl bg-accent-soft p-3 text-sm space-y-2">
    <p>{pending.conflict?t.conflict:t.queued}</p>
    {pending.conflict&&<Button variant="outline" disabled={busy} onClick={()=>void run(async()=>{await cache.resolve(actorId,pending,false);setPending(undefined);await synchronize();})}>{t.discard}</Button>}
  </div>}
  {!snap?<p className="text-sm text-ink-muted">{busy?t.loading:''}</p>:<>
   <Input aria-label={t.search} placeholder={t.search} value={query} onChange={e=>setQuery(e.target.value)}/>
   <div className="space-y-2">
   {snap.items.length===0&&<p className="text-sm text-ink-muted">{t.empty}</p>}
   {snap.items.filter(i=>i.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(i=><div key={i.id} className="rounded-xl bg-surface-subtle p-3">
     <div className="flex items-center justify-between gap-2"><strong>{i.name} · {i.quantity}</strong>{canWrite&&<Button variant="ghost" size="sm" disabled={disabled||i.isContainer} onClick={()=>{setMoveId(i.id);setSourceId(i.allocations[0]?.id??'');setTargetId('');setMoveQty('1');}}>{t.move}</Button>}</div>
     {i.allocations.map(a=><p key={a.id} className="text-xs text-ink-muted">{a.state==='lent'?t.lent+': '+a.lentTo:location(a.nodeId)} · {a.quantity}</p>)}
   </div>)}</div>
   <PhotoAlpha actorId={actorId} spaceId={spaceId} canWrite={canWrite} items={snap.items} />
   {item&&source&&<form className="space-y-2 border-t border-border-hairline pt-3" onSubmit={e=>{e.preventDefault();void queue({kind:'move',itemId:item.id,version:item.version,fromNodeId:source.nodeId,fromState:source.state,fromLentTo:source.lentTo,toNodeId:targetId||null,quantity:Number(moveQty)});}}>
    <h3 className="font-medium">{t.move}: {item.name}</h3>
    <Select aria-label={t.move} value={sourceId} onChange={e=>{setSourceId(e.target.value);setMoveQty('1');}}>{item.allocations.map(a=><option key={a.id} value={a.id}>{location(a.nodeId)} · {a.quantity}</option>)}</Select>
    <Select aria-label={t.destination} value={targetId} onChange={e=>setTargetId(e.target.value)}>{locationOptions}</Select>
    <Input type="number" aria-label={t.quantity} min={1} max={source.quantity} step={1} required value={moveQty} onChange={e=>setMoveQty(e.target.value)}/>
    <Button disabled={disabled} type="submit">{t.move}</Button>
   </form>}
   {canWrite&&<form className="space-y-2 border-t border-border-hairline pt-3" onSubmit={e=>{e.preventDefault();void queue({kind:'create',entityId:crypto.randomUUID(),entityKind:kind,name:name.trim(),nodeId:nodeId||null,quantity:kind==='node'?1:Number(qty)});}}>
    <Select aria-label={t.add} value={kind} onChange={e=>setKind(e.target.value as 'node'|'item')}><option value="item">{t.item}</option><option value="node">{t.node}</option></Select>
    <Input required aria-label={t.name} placeholder={t.name} value={name} maxLength={120} onChange={e=>setName(e.target.value)}/>
    <Select aria-label={t.destination} value={nodeId} onChange={e=>setNodeId(e.target.value)}>{locationOptions}</Select>
    {kind==='item'&&<Input type="number" required min={1} max={1000000} step={1} aria-label={t.quantity} value={qty} onChange={e=>setQty(e.target.value)}/>}
    <Button type="submit" disabled={disabled||!name.trim()}>{t.add}</Button>
   </form>}
  </>}
 </section>;
}
