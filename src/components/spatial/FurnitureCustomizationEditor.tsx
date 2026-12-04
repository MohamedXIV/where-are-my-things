import {useRef,useState,type FormEvent} from 'react';
import type {SpatialDocument,SpatialFurniture} from '../../domain/spatialDocument';
import {customizeFurniture} from '../../domain/furnitureEdits';
import {FURNITURE_PALETTES,SUBDIVISION_LIMITS,subdivisionSpec} from '../../domain/furnitureCustomizationConfig';
import {furniturePartColor} from '../../domain/furnitureCatalog';
import {generateUuid} from '../../db/dexie';
import {Button} from '../ui/button';
import {Select,Input} from '../ui/input';

interface Props{document:SpatialDocument;language:'en'|'ar';writeBlocked:boolean;save:(next:SpatialDocument,expected:number)=>Promise<void>}
type Options=NonNullable<SpatialFurniture['customization']>;
export function FurnitureCustomizationEditor({document:doc,language,writeBlocked,save}:Props){
 const ar=language==='ar',t=ar?{title:'تخصيص الأثاث',choose:'اختر الأثاث للتخصيص',edit:'تخصيص',palette:'الألوان',count:'عدد الأقسام',save:'حفظ التخصيص',cancel:'إلغاء التخصيص',stale:'تغير المخطط. أعد فتح التخصيص.',error:'تعذر التخصيص. تحقق من العدد وفك ربط الأقسام التي ستُزال أولًا.',tip:'تغيير التقسيمات يعيد توزيع مواضعها دون نقل المقتنيات. يجب فك ربط الأقسام المحذوفة أولًا.',colors:['خشب طبيعي','جوزي','أبيض','أخضر هادئ','رمادي']}: {title:'Furniture customization',choose:'Furniture to customize',edit:'Customize',palette:'Furniture palette',count:'Subdivision count',save:'Save customization',cancel:'Cancel customization',stale:'Layout changed. Reopen customization.',error:'Could not customize. Check the count and unbind compartments to be removed first.',tip:'Changing subdivisions reflows their positions, not belongings. Unbind compartments before removing them.',colors:['Natural wood','Walnut','White','Sage','Slate']};
 const [selection,setSelection]=useState('');
 const [draft,setDraft]=useState<{id:string;revision:number;options:Options}|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(false);
 const lock=useRef(false);
 const selected=doc.furniture.find(f=>f.id===selection);
 const item=doc.furniture.find(f=>f.id===draft?.id);
 const spec=item&&subdivisionSpec(item.templateId);
 const stale=!!draft&&(!item||draft.revision!==doc.revision);
 const name=(r:SpatialFurniture)=>ar?r.nameAr||r.name:r.name;
 const open=()=>{if(!selected||writeBlocked)return;setDraft({id:selected.id,revision:doc.revision,options:{palette:selected.customization?.palette??'natural',...(subdivisionSpec(selected.templateId)?{count:selected.customization?.count??subdivisionSpec(selected.templateId)!.count}:{})}});setError(false);};
 const update=(options:Options)=>setDraft(d=>d?{...d,options:{...d.options,...options}}:null);
 async function submit(e:FormEvent){
  e.preventDefault();if(!draft||stale||writeBlocked||lock.current)return;
  lock.current=true;setBusy(true);setError(false);
  try{await save(customizeFurniture(doc,draft.revision,draft.id,draft.options,generateUuid),draft.revision);setDraft(null);}
  catch{setError(true);}finally{lock.current=false;setBusy(false);}
 }
 return <section className="rounded-xl border border-border-hairline bg-surface p-3 space-y-2">
  <h3 className="font-semibold">{t.title}</h3><p className="text-xs text-ink-muted">{t.tip}</p>
  {!draft?<div className="flex flex-wrap gap-2">
   <Select aria-label={t.choose} value={selected?selection:''} onChange={e=>setSelection(e.target.value)}><option value="">{t.choose}</option>{doc.furniture.map(f=><option key={f.id} value={f.id}>{name(f)}</option>)}</Select>
   <Button type="button" variant="outline" disabled={!selected||writeBlocked} onClick={open}>{t.edit}</Button>
  </div>:<form className="space-y-2" onSubmit={submit}>
   <fieldset disabled={busy||stale||writeBlocked} className="space-y-2">
    <label className="block text-xs">{t.palette}<Select value={draft.options.palette??'natural'} onChange={e=>update({palette:e.target.value as Options['palette']})}>{FURNITURE_PALETTES.map((p,i)=><option key={p} value={p}>{t.colors[i]}</option>)}</Select></label>
    {item&&<div aria-hidden="true" className="flex gap-1">{(['wood','fabric','accent','metal'] as const).map(role=><span key={role} className="h-6 w-10 rounded border border-border-hairline" style={{backgroundColor:furniturePartColor({...item,customization:draft.options},role)}}/>)}</div>}
    {spec&&<label className="block text-xs">{t.count} ({spec.kind==='drawer'?(ar?'أدراج':'drawers'):(ar?'أرفف':'shelves')})<Input type="number" inputMode="numeric" min={SUBDIVISION_LIMITS.min} max={SUBDIVISION_LIMITS.max} step={1} required value={Number.isNaN(draft.options.count)?'':draft.options.count??spec.count} onChange={e=>update({count:e.target.valueAsNumber})}/></label>}
   </fieldset>
   {(stale||error)&&<p role="alert" className="text-sm text-red-600">{stale?t.stale:t.error}</p>}
   <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy||stale||writeBlocked}>{t.save}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setDraft(null)}>{t.cancel}</Button></div>
  </form>}
 </section>;
}
