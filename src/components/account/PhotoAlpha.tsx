import {useEffect,useRef,useState} from 'react';
import {CloudPhotoSurface} from './CloudPhotoSurface';
import {Button} from '../ui/button';
import {Input,Select} from '../ui/input';
import {compressPhotoPair} from '../../services/photoCompression';
import {downloadPhoto,listPhotos,type CloudPhoto,type PendingPhoto} from '../../services/photoService';
import {useAppStore} from '../../store/useAppStore';

const copy={
 en:{title:'Private photos',select:'Choose a belonging',add:'Add photo',retry:'Retry upload',refresh:'Refresh photos',pending:'A compressed photo is saved on this device, awaiting upload.',empty:'No photos',view:'View photo',error:'Photo operation could not finish. Any queued upload is retained.',preparing:'Working…',close:'Close photo',choose:'Select image (JPEG, PNG or other supported format)',failed:'Cannot display photo'},
 ar:{title:'الصور الخاصة',select:'اختر مقتنى',add:'إضافة صورة',retry:'إعادة محاولة الرفع',refresh:'تحديث الصور',pending:'صورة مضغوطة محفوظة على الجهاز في انتظار الرفع.',empty:'لا توجد صور',view:'عرض الصورة',error:'تعذرت عملية الصور. أي رفع معلق ما زال محفوظًا.',preparing:'جارٍ العمل…',close:'إغلاق الصورة',choose:'اختر صورة (JPEG أو PNG أو صيغة مدعومة)',failed:'تعذر عرض الصورة'},
} as const;
export function PhotoAlpha({actorId,spaceId,canWrite,items,confirmedIds,pendingCount,enqueue,fixedItemId,revoke,pendingPhotos=[],cancelPending}:{actorId:string;spaceId:string;canWrite:boolean;items:{id:string;name:string}[];confirmedIds:string[];pendingCount:number;fixedItemId?:string;enqueue:(p:PendingPhoto)=>Promise<void>;revoke?:(itemId:string,photoId:string)=>Promise<void>;pendingPhotos?:PendingPhoto[];cancelPending?:(itemId:string,photoId:string)=>Promise<void>}){
 const language=useAppStore(s=>s.language);const t=copy[language];
 const removeCopy=language==='ar'?{remove:'إزالة الصورة',confirm:'تأكيد الإزالة',cancel:'إلغاء',warning:'سيُمنع الوصول إلى الصورة. إزالة الملف من التخزين عملية منفصلة.'}:{remove:'Remove photo',confirm:'Confirm photo removal',cancel:'Cancel removal',warning:'Access to this photo will be revoked. Physical storage cleanup is separate.'};
 const cancelCopy=language==='ar'?{cancel:'إلغاء رفع الصورة',confirm:'تأكيد إلغاء الرفع',queued:'إلغاء الرفع في انتظار المزامنة',warning:'لن يستمر الرفع بعد تسجيل الإلغاء. إذا اكتمل على السيرفر بالفعل، يجب مراجعة التعارض.'}:{cancel:'Cancel photo upload',confirm:'Confirm upload cancellation',queued:'Upload cancellation awaiting sync',warning:'The upload will not resume after cancellation is saved. If it already finished on the server, review the conflict.'};
 const [cancelId,setCancelId]=useState<string|null>(null);
 const [removing,setRemoving]=useState<string|null>(null);
 const [itemId,setItemId]=useState('');
 const [photos,setPhotos]=useState<CloudPhoto[]>([]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 const [url,setUrl]=useState<string|null>(null);
 const generation=useRef(0);
 const locked=useRef(false);
 const activeUrl=useRef<string|null>(null);
 const input=useRef<HTMLInputElement>(null);
 const chosen=fixedItemId??itemId;
 const selected=items.some(x=>x.id===chosen)?chosen:'';
 const confirmed=confirmedIds.includes(selected);
 function closePhoto(){
  if(activeUrl.current)URL.revokeObjectURL(activeUrl.current);
  activeUrl.current=null;setUrl(null);
 }
 useEffect(()=>{
  generation.current++;
  setPhotos([]);setBusy(false);setError(false);
  return()=>{generation.current++;if(activeUrl.current)URL.revokeObjectURL(activeUrl.current);activeUrl.current=null;};
 },[actorId,spaceId]);
 useEffect(()=>{
  let alive=true;
  closePhoto();setPhotos([]);setRemoving(null);setCancelId(null);
  if(selected&&confirmed)listPhotos(actorId,spaceId,selected).then(p=>{if(alive)setPhotos(p);}).catch(()=>{if(alive)setError(true);});
  return()=>{alive=false;};
 },[actorId,spaceId,selected,confirmed,pendingCount]);
 async function run(fn:(g:number)=>Promise<void>){
  if(locked.current)return;
  locked.current=true;const g=generation.current;setBusy(true);setError(false);
  try{await fn(g);}catch{if(generation.current===g){setError(true);setPhotos([]);closePhoto();}}
  finally{locked.current=false;if(generation.current===g)setBusy(false);}
 }
 async function pick(file:File){
  if(!selected||!canWrite)return;
  await run(async g=>{
   const pair=await compressPhotoPair(file);
   if(generation.current!==g)return;
   const p={spaceId,itemId:selected,photoId:crypto.randomUUID(),...pair,createdAt:new Date().toISOString()};
   await enqueue(p);
  });
 }
 return <section className="rounded-xl border border-border-hairline p-3 space-y-3">
  <h3 className="font-semibold">{t.title}</h3>
  {!fixedItemId&&<Select aria-label={t.select} value={selected} disabled={busy} onChange={e=>setItemId(e.target.value)}>
   <option value="">{t.select}</option>{items.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}
  </Select>}
  {error&&<p role="alert" className="text-sm text-red-600">{t.error}</p>}
  {pendingCount>0&&<p className="rounded-lg bg-accent-soft p-2 text-sm">{pendingCount} · {t.pending}</p>}
  {selected&&<>
   {cancelPending&&pendingPhotos.map(p=><div key={p.photoId} className="text-sm">{p.cancelRequested?<p role="status">{cancelCopy.queued}</p>:canWrite&&<Button variant="outline" size="sm" disabled={busy} onClick={()=>setCancelId(p.photoId)}>{cancelCopy.cancel}</Button>}</div>)}
   {cancelId&&cancelPending&&<div className="rounded-lg border border-border-hairline p-3 space-y-2"><p className="text-sm">{cancelCopy.warning}</p><Button variant="outline" disabled={busy} onClick={()=>setCancelId(null)}>{removeCopy.cancel}</Button><Button disabled={busy||!canWrite||!pendingPhotos.some(p=>p.photoId===cancelId&&!p.cancelRequested)} onClick={()=>void run(async g=>{await cancelPending(selected,cancelId);if(generation.current===g)setCancelId(null);})}>{cancelCopy.confirm}</Button></div>}
   {canWrite&&<><Input ref={input} aria-label={t.choose} type="file" accept="image/*" disabled={busy} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void pick(f);}}/><p className="text-xs text-ink-muted">{t.add} · JPEG ≤ 512 KiB</p></>}
   <Button variant="ghost" disabled={busy||!confirmed} onClick={()=>void run(async g=>{closePhoto();const rows=await listPhotos(actorId,spaceId,selected);if(generation.current===g)setPhotos(rows);})}>{t.refresh}</Button>
   {!photos.length&&!busy&&!pendingCount&&!error&&<p className="text-sm text-ink-muted">{t.empty}</p>}
   <div className="flex flex-wrap gap-2">{photos.map((p,i)=><div key={p.id} className="space-y-1"><button type="button" aria-label={`${t.view} ${i+1}`} className="w-24 text-xs space-y-1" disabled={busy} onClick={()=>void run(async g=>{
    closePhoto();const blob=await downloadPhoto(p.path);if(generation.current!==g)return;
    const next=URL.createObjectURL(blob);activeUrl.current=next;setUrl(next);
   })}><CloudPhotoSurface path={p.thumbPath??undefined} alt={t.view} className="aspect-square rounded-lg"/><span>{t.view} {i+1}</span></button>{revoke&&canWrite&&p.canRevoke===true&&<Button variant="outline" size="sm" disabled={busy||pendingCount>0||!navigator.onLine} onClick={()=>{closePhoto();setRemoving(p.id);}}>{removeCopy.remove}</Button>}</div>)}</div>
   {removing&&revoke&&<div role="group" aria-label={removeCopy.remove} className="rounded-lg border border-border-hairline p-3 space-y-2"><p className="text-sm">{removeCopy.warning}</p><Button variant="outline" disabled={busy} onClick={()=>setRemoving(null)}>{removeCopy.cancel}</Button><Button disabled={busy||!canWrite||pendingCount>0||!navigator.onLine||!photos.some(p=>p.id===removing&&p.canRevoke===true)} onClick={()=>void run(async g=>{const id=removing;await revoke(selected,id);if(generation.current!==g)return;setRemoving(null);setPhotos(rows=>rows.filter(p=>p.id!==id));closePhoto();})}>{removeCopy.confirm}</Button></div>}
   {url&&<div className="space-y-2"><img src={url} alt={t.view} className="max-h-72 w-full object-contain rounded-lg" onError={()=>{closePhoto();setError(true);}}/><Button variant="ghost" onClick={closePhoto}>{t.close}</Button></div>}
  </>}
  {busy&&<p role="status" className="text-sm text-ink-muted">{t.preparing}</p>}
 </section>;
}
