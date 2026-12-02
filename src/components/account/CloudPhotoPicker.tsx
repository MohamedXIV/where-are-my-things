import {useEffect,useRef,useState} from 'react';
import {Camera,ImagePlus,X} from 'lucide-react';
import {Button} from '../ui/button';
import {compressPhotoPair} from '../../services/photoCompression';
import {MAX_CAPTURE_PHOTOS} from '../../domain/photoQueuePolicy';
import {useAppStore} from '../../store/useAppStore';
export type DraftPhoto={id:string;blob:Blob;thumb:Blob;createdAt:string};
function Preview({photo}:{photo:DraftPhoto}){const [url,setUrl]=useState<string>();useEffect(()=>{const u=URL.createObjectURL(photo.thumb);setUrl(u);return()=>URL.revokeObjectURL(u);},[photo.thumb]);return <img src={url} alt="" className="aspect-square w-full rounded-lg object-cover"/>;}
export function CloudPhotoPicker({photos,onChange,disabled,onBusy}:{photos:DraftPhoto[];onChange:(photos:DraftPhoto[])=>void;disabled:boolean;onBusy:(busy:boolean)=>void}){
 const ar=useAppStore(s=>s.language)==='ar';const [busy,setBusy]=useState(false);const [error,setError]=useState(false);const mounted=useRef(false);const lock=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 async function pick(files:FileList|null){
  if(!files||disabled||lock.current)return;lock.current=true;setBusy(true);onBusy(true);setError(false);
  const next=[...photos];try{for(const file of Array.from(files).slice(0,MAX_CAPTURE_PHOTOS-photos.length)){const pair=await compressPhotoPair(file);next.push({id:crypto.randomUUID(),...pair,createdAt:new Date().toISOString()});}if(mounted.current)onChange(next);}
  catch{if(mounted.current){onChange(next);setError(true);}}finally{lock.current=false;if(mounted.current){setBusy(false);onBusy(false);}}
 }
 const blocked=disabled||busy||photos.length>=MAX_CAPTURE_PHOTOS;
 return <section className="space-y-3"><div className="grid grid-cols-2 gap-2">{[true,false].map(camera=><label key={String(camera)} className="rounded-xl border border-border-hairline p-3 flex items-center justify-center gap-2 text-sm cursor-pointer">{camera?<Camera className="w-5 h-5"/>:<ImagePlus className="w-5 h-5"/>}{camera?(ar?'تصوير':'Camera'):(ar?'اختيار الصور':'Choose photos')}<input type="file" className="sr-only" accept="image/*" capture={camera?'environment':undefined} multiple={!camera} disabled={blocked} onChange={e=>{const files=e.target.files;void pick(files);e.target.value='';}}/></label>)}</div>
 <p className="text-xs text-ink-muted">{photos.length}/{MAX_CAPTURE_PHOTOS} · {ar?'تُضغط الصور على جهازك':'Images are compressed on your device'}</p>
 <div className="grid grid-cols-4 gap-2">{photos.map(p=><div key={p.id} className="relative"><Preview photo={p}/><Button type="button" variant="outline" size="icon" className="absolute top-0 end-0" disabled={disabled||busy} aria-label={ar?'إزالة الصورة':'Remove photo'} onClick={()=>onChange(photos.filter(x=>x.id!==p.id))}><X className="w-4 h-4"/></Button></div>)}</div>
 {busy&&<p role="status" className="text-sm">{ar?'جارٍ ضغط الصور…':'Compressing photos…'}</p>}{error&&<p role="alert" className="text-sm text-red-600">{ar?'تعذرت معالجة إحدى الصور.':'One image could not be processed.'}</p>}</section>;
}
