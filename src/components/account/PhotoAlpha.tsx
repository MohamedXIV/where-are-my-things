import {useEffect,useRef,useState} from 'react';
import {Button} from '../ui/button';
import {Input,Select} from '../ui/input';
import {photoQueue} from '../../db/cloudPhotoQueue';
import {compressCloudPhoto} from '../../services/photoCompression';
import {downloadPhoto,listPhotos,syncPhoto,type CloudPhoto,type PendingPhoto} from '../../services/photoService';
import {useAppStore} from '../../store/useAppStore';

const copy={
 en:{title:'Private photos',select:'Choose a belonging',add:'Add photo',retry:'Retry upload',refresh:'Refresh photos',pending:'A compressed photo is saved on this device, awaiting upload.',empty:'No photos',view:'View photo',error:'Photo operation could not finish. Any queued upload is retained.',preparing:'Working…',close:'Close photo',choose:'Select image (JPEG, PNG or other supported format)',failed:'Cannot display photo'},
 ar:{title:'الصور الخاصة',select:'اختر مقتنى',add:'إضافة صورة',retry:'إعادة محاولة الرفع',refresh:'تحديث الصور',pending:'صورة مضغوطة محفوظة على الجهاز في انتظار الرفع.',empty:'لا توجد صور',view:'عرض الصورة',error:'تعذرت عملية الصور. أي رفع معلق ما زال محفوظًا.',preparing:'جارٍ العمل…',close:'إغلاق الصورة',choose:'اختر صورة (JPEG أو PNG أو صيغة مدعومة)',failed:'تعذر عرض الصورة'},
} as const;
export function PhotoAlpha({actorId,spaceId,canWrite,items}:{actorId:string;spaceId:string;canWrite:boolean;items:{id:string;name:string}[]}){
 const t=copy[useAppStore(s=>s.language)];
 const [itemId,setItemId]=useState('');
 const [photos,setPhotos]=useState<CloudPhoto[]>([]);
 const [pending,setPending]=useState<PendingPhoto|undefined>();
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 const [url,setUrl]=useState<string|null>(null);
 const generation=useRef(0);
 const locked=useRef(false);
 const activeUrl=useRef<string|null>(null);
 const input=useRef<HTMLInputElement>(null);
 const selected=items.some(x=>x.id===itemId)?itemId:'';
 function closePhoto(){
  if(activeUrl.current)URL.revokeObjectURL(activeUrl.current);
  activeUrl.current=null;setUrl(null);
 }
 useEffect(()=>{
  generation.current++;
  setPending(undefined);setPhotos([]);setBusy(false);setError(false);
  const g=generation.current;
  photoQueue.get(actorId,spaceId).then(p=>{if(generation.current===g)setPending(p);}).catch(()=>{if(generation.current===g)setError(true);});
  return()=>{generation.current++;if(activeUrl.current)URL.revokeObjectURL(activeUrl.current);activeUrl.current=null;};
 },[actorId,spaceId]);
 useEffect(()=>{
  let alive=true;
  closePhoto();setPhotos([]);
  if(selected)listPhotos(actorId,spaceId,selected).then(p=>{if(alive)setPhotos(p);}).catch(()=>{if(alive)setError(true);});
  return()=>{alive=false;};
 },[actorId,spaceId,selected]);
 async function run(fn:(g:number)=>Promise<void>){
  if(locked.current)return;
  locked.current=true;const g=generation.current;setBusy(true);setError(false);
  try{await fn(g);}catch{if(generation.current===g){setError(true);setPhotos([]);closePhoto();}}
  finally{locked.current=false;if(generation.current===g)setBusy(false);}
 }
 async function upload(g:number){
  const p=await photoQueue.get(actorId,spaceId);
  if(generation.current!==g)return;
  setPending(p);
  if(p&&canWrite){
   await syncPhoto(actorId,p);
   await photoQueue.resolve(actorId,p);
   if(generation.current===g)setPending(undefined);
  }
  if(selected){const rows=await listPhotos(actorId,spaceId,selected);if(generation.current===g)setPhotos(rows);}
 }
 async function pick(file:File){
  if(!selected||!canWrite||pending)return;
  await run(async g=>{
   const blob=await compressCloudPhoto(file);
   if(generation.current!==g)return;
   const p={spaceId,itemId:selected,photoId:crypto.randomUUID(),blob,createdAt:new Date().toISOString()};
   await photoQueue.enqueue(actorId,p);
   if(generation.current!==g)return;
   setPending(p);await upload(g);
  });
 }
 return <section className="rounded-xl border border-border-hairline p-3 space-y-3">
  <h3 className="font-semibold">{t.title}</h3>
  <Select aria-label={t.select} value={selected} disabled={busy} onChange={e=>setItemId(e.target.value)}>
   <option value="">{t.select}</option>{items.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}
  </Select>
  {error&&<p role="alert" className="text-sm text-red-600">{t.error}</p>}
  {pending&&<div className="rounded-lg bg-accent-soft p-2 text-sm space-y-2"><p>{t.pending}</p>{canWrite&&<Button variant="outline" disabled={busy} onClick={()=>void run(upload)}>{t.retry}</Button>}</div>}
  {selected&&<>
   {canWrite&&<><Input ref={input} aria-label={t.choose} type="file" accept="image/*" disabled={busy||!!pending} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void pick(f);}}/><p className="text-xs text-ink-muted">{t.add} · JPEG ≤ 512 KiB</p></>}
   <Button variant="ghost" disabled={busy} onClick={()=>void run(async g=>{closePhoto();const rows=await listPhotos(actorId,spaceId,selected);if(generation.current===g)setPhotos(rows);})}>{t.refresh}</Button>
   {!photos.length&&!busy&&<p className="text-sm text-ink-muted">{t.empty}</p>}
   <div className="flex flex-wrap gap-2">{photos.map((p,i)=><Button key={p.id} variant="outline" size="sm" disabled={busy} onClick={()=>void run(async g=>{
    closePhoto();const blob=await downloadPhoto(p.path);if(generation.current!==g)return;
    const next=URL.createObjectURL(blob);activeUrl.current=next;setUrl(next);
   })}>{t.view} {i+1}</Button>)}</div>
   {url&&<div className="space-y-2"><img src={url} alt={t.view} className="max-h-72 w-full object-contain rounded-lg" onError={()=>{closePhoto();setError(true);}}/><Button variant="ghost" onClick={closePhoto}>{t.close}</Button></div>}
  </>}
  {busy&&<p role="status" className="text-sm text-ink-muted">{t.preparing}</p>}
 </section>;
}
