import {useRef,useState,type FormEvent} from 'react';
import type {SpatialDocument,SpatialOpening} from '../../domain/spatialDocument';
import {editOpening,removeOpening,WALL_SIDES} from '../../domain/spatialOpenings';
import {generateUuid} from '../../db/dexie';
import {Button} from '../ui/button';
import {Input,Select} from '../ui/input';

interface Props{document:SpatialDocument;language:'en'|'ar';writeBlocked:boolean;save:(next:SpatialDocument,expected:number)=>Promise<void>}
export function SpatialOpeningEditor({document:doc,language,writeBlocked,save}:Props){
 const ar=language==='ar',t=ar?{title:'الأبواب والنوافذ',add:'إضافة فتحة',door:'باب',window:'نافذة',room:'غرفة الفتحة',wall:'الجدار',kind:'نوع الفتحة',name:'اسم الفتحة',offset:'المسافة من بداية الجدار (م)',width:'عرض الفتحة (م)',height:'ارتفاع الفتحة (م)',sill:'ارتفاع العتبة (م)',save:'حفظ الفتحة',cancel:'إلغاء',remove:'حذف الفتحة',error:'تعذر حفظ الفتحة. تحقق من الأبعاد والتداخل.',stale:'تغير المخطط. ألغِ التعديل وأعد فتحه.'}:{title:'Doors and windows',add:'Add opening',door:'Door',window:'Window',room:'Opening room',wall:'Wall side',kind:'Opening type',name:'Opening name',offset:'Offset along wall (m)',width:'Opening width (m)',height:'Opening height (m)',sill:'Sill height (m)',save:'Save opening',cancel:'Cancel opening',remove:'Remove opening',error:'Could not save opening. Check dimensions and overlap.',stale:'Layout changed. Cancel and reopen the opening editor.'};
 const [draft,setDraft]=useState<{value:SpatialOpening;revision:number}|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(false);
 const lock=useRef(false),stale=!!draft&&draft.revision!==doc.revision;
 const open=(value:SpatialOpening)=>{setDraft({value,revision:doc.revision});setError(false);};
 const update=(patch:Partial<SpatialOpening>)=>setDraft(d=>d?{...d,value:{...d.value,...patch}}:null);
 const name=(r:{name:string;nameAr?:string})=>ar?r.nameAr||r.name:r.name;
 async function commit(remove=false){
  if(!draft||stale||writeBlocked||lock.current)return;
  lock.current=true;setBusy(true);setError(false);
  try{await save(remove?removeOpening(doc,draft.revision,draft.value.id):editOpening(doc,draft.revision,draft.value),draft.revision);setDraft(null);}
  catch{setError(true);}finally{lock.current=false;setBusy(false);}
 }
 function submit(e:FormEvent){e.preventDefault();void commit();}
 const add=()=>{const room=doc.rooms[0];if(!room)return;open({id:generateUuid(),roomId:room.id,name:t.door,kind:'door',wall:'minZ',offset:0,width:Math.min(0.9,room.dimensions.width),height:Math.min(2.1,room.dimensions.height),sill:0});};
 return <section className="rounded-xl border border-border-hairline bg-surface p-3 space-y-2">
  <h3 className="font-semibold">{t.title}</h3>
  {!draft?<><Button type="button" size="sm" disabled={writeBlocked||!doc.rooms.length} onClick={add}>{t.add}</Button>
   <div className="flex flex-wrap gap-2">{(doc.openings??[]).map(o=><Button key={o.id} type="button" variant="outline" disabled={writeBlocked} onClick={()=>open(o)}>{name(o)}</Button>)}</div></>:<form onSubmit={submit} className="space-y-2">
   <fieldset disabled={busy||stale||writeBlocked} className="space-y-2">
    <label className="block text-xs">{t.name}<Input value={draft.value.name} maxLength={120} required onChange={e=>update({name:e.target.value})}/></label>
    <label className="block text-xs">{t.kind}<Select value={draft.value.kind} onChange={e=>{const kind=e.target.value as SpatialOpening['kind'];update({kind,sill:kind==='door'?0:Math.min(0.9,draft.value.sill||0.9)});}}><option value="door">{t.door}</option><option value="window">{t.window}</option></Select></label>
    <label className="block text-xs">{t.room}<Select value={draft.value.roomId} onChange={e=>update({roomId:e.target.value})}>{doc.rooms.map(r=><option key={r.id} value={r.id}>{name(r)}</option>)}</Select></label>
    <label className="block text-xs">{t.wall}<Select value={draft.value.wall} onChange={e=>update({wall:e.target.value as SpatialOpening['wall']})}>{WALL_SIDES.map((w,i)=><option key={w} value={w}>{ar?['يسار','يمين','خلف','أمام'][i]:['Left','Right','Back','Front'][i]}</option>)}</Select></label>
    <div className="grid grid-cols-2 gap-2">{(['offset','width','height','sill'] as const).filter(k=>k!=='sill'||draft.value.kind==='window').map(k=><label key={k} className="text-xs min-w-0">{t[k]}<Input type="number" inputMode="decimal" min={k==='offset'||k==='sill'?0:0.01} max={100} step="any" required value={draft.value[k]} onChange={e=>update({[k]:e.target.valueAsNumber})}/></label>)}</div>
   </fieldset>
   {(error||stale)&&<p role="alert" className="text-sm text-red-600">{stale?t.stale:t.error}</p>}
   <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy||stale||writeBlocked}>{t.save}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setDraft(null)}>{t.cancel}</Button>{doc.openings?.some(o=>o.id===draft.value.id)&&<Button type="button" variant="outline" disabled={busy||stale||writeBlocked} onClick={()=>void commit(true)}>{t.remove}</Button>}</div>
  </form>}
 </section>;
}
