import { useRef, useState, type FormEvent } from 'react';
import { FURNITURE_CATALOG, furnitureTemplate } from '../../domain/furnitureCatalog';
import { addTemplateFurniture, updateTemplateFurniture } from '../../domain/furnitureEdits';
import { applySpatialEdit, type SpatialEdit } from '../../domain/spatialEdits';
import { SPATIAL_LIMITS, type SpatialDocument, type SpatialFurniture, type SpatialRoom, type SpatialZone } from '../../domain/spatialDocument';
import type { SearchNode } from '../../domain/search';
import { generateUuid } from '../../db/dexie';
import { formatBreadcrumb } from '../../domain/containment';
import { SpatialFurnitureEditor } from './SpatialFurnitureEditor';
import { Button } from '../ui/button';
import { Input, Select } from '../ui/input';

type Language = 'en'|'ar';
type EditKind = SpatialEdit['kind'];
type Draft = { kind:EditKind; id:string; revision:number; templateId?:string };
const DEFAULT_ROOM={width:4,depth:3,height:2.7};
const DEFAULT_FURNITURE=FURNITURE_CATALOG[0].dimensions;
const ZONE_KINDS=['surface','interior','underneath','ground','hanging','movable'] as const;
const copy={
 en:{title:'Build mode',room:'Room',furniture:'Furniture',zone:'Storage zone',add:'Add',edit:'Edit',name:'Name',nameAr:'Arabic name (optional)',width:'Width (m)',depth:'Depth (m)',height:'Height (m)',x:'X (m)',y:'Elevation (m)',z:'Z (m)',yaw:'Rotation (degrees)',anchor:'Anchor',location:'Inventory location',unbound:'Not linked',kind:'Zone type',save:'Save',cancel:'Cancel',conflict:'Layout changed. Reopen the editor.',error:'Could not save. Check values or reopen the editor.',generic:'Generic furniture block',choose:'Choose',tip:'Coordinates are relative to the room or selected furniture. Visual edits do not move belongings.',kinds:['Surface','Interior','Underneath','Ground','Hanging','Movable']},
 ar:{title:'وضع البناء',room:'غرفة',furniture:'أثاث',zone:'منطقة تخزين',add:'إضافة',edit:'تعديل',name:'الاسم',nameAr:'الاسم العربي (اختياري)',width:'العرض (م)',depth:'العمق (م)',height:'الارتفاع (م)',x:'س (م)',y:'الارتفاع عن الأرض (م)',z:'ص (م)',yaw:'الدوران (درجة)',anchor:'المرجع المكاني',location:'مكان التخزين',unbound:'بدون ربط',kind:'نوع المنطقة',save:'حفظ',cancel:'إلغاء',conflict:'تغيّر المخطط. أعد فتح المحرر.',error:'تعذّر الحفظ. راجع القيم أو أعد فتح المحرر.',generic:'كتلة أثاث عامة',choose:'اختر',tip:'الإحداثيات نسبية إلى الغرفة أو قطعة الأثاث. تعديل الشكل لا ينقل المقتنيات.',kinds:['سطح','داخلي','أسفل','أرضي','معلّق','متحرك']},
} as const;

function NumericField({name,label,value,min,max}:{name:string;label:string;value:number;min:number;max:number}){
 return <label className="text-xs space-y-1 min-w-0"><span>{label}</span><Input name={name} type="number" inputMode="decimal" step="any" min={min} max={max} defaultValue={value} required/></label>;
}

interface Props{
 document:SpatialDocument;
 nodes:readonly SearchNode[];
 language:Language;
 writeBlocked?:boolean;
 save:(next:SpatialDocument, expectedRevision:number)=>Promise<void>;
}
export function SpatialBuildControls({document:doc,nodes,language,save,writeBlocked=false}:Props){
 const t=copy[language];
 const [draft,setDraft]=useState<Draft|null>(null);
 const [visual,setVisual]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 const lock=useRef(false);
 const [selection,setSelection]=useState('');
 const [templateId,setTemplateId]=useState(FURNITURE_CATALOG[0].id);
 const libraryCopy=language==='ar'?{template:'نوع الأثاث',generated:'موضع هذه المنطقة يتبع أبعاد الأثاث تلقائيًا. يمكنك تعديل الاسم والربط.',unavailable:'غير متاح'}:{template:'Furniture template',generated:'This zone follows furniture dimensions automatically. Its name and binding remain editable.',unavailable:'Unavailable'};
 const rowName=(r:{name:string;nameAr?:string})=>language==='ar'?r.nameAr||r.name:r.name;
 const all=[...doc.rooms.map(r=>({kind:'room' as const,row:r})),...doc.furniture.map(r=>({kind:'furniture' as const,row:r})),...doc.zones.map(r=>({kind:'zone' as const,row:r}))];
 const chosen=all.find(r=>r.row.id===selection);
 const open=(kind:EditKind,id=generateUuid())=>{setDraft({kind,id,revision:doc.revision,templateId:kind==='furniture'?(doc.furniture.find(f=>f.id===id)?.templateId??templateId):undefined});setError(false);};
 const room=draft?.kind==='room'?doc.rooms.find(r=>r.id===draft.id):undefined;
 const furniture=draft?.kind==='furniture'?doc.furniture.find(r=>r.id===draft.id):undefined;
 const zone=draft?.kind==='zone'?doc.zones.find(r=>r.id===draft.id):undefined;
 const existing=room??furniture??zone;
 const stale=draft!==null&&draft.revision!==doc.revision;
 const nodeMap=new Map(nodes.map(n=>[n.id,n]));
 const template=draft?.kind==='furniture'?furnitureTemplate(draft.templateId??''):undefined;
 const generated=!!zone?.templateSlot;
 const dimensions=room?.dimensions??furniture?.dimensions??(draft?.kind==='room'?DEFAULT_ROOM:template?.dimensions??DEFAULT_FURNITURE);
 const pos=room?{...room.origin,y:0}:furniture?.position??zone?.position??{x:0,y:0,z:0};

 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!draft||stale||writeBlocked||lock.current)return;
  const data=new FormData(e.currentTarget);
  const str=(key:string)=>String(data.get(key)??'').trim();
  const num=(key:string)=>Number(str(key));
  const fields={id:draft.id,name:str('name'),nameAr:str('nameAr')||undefined};
  const position={x:num('x'),y:num('y'),z:num('z')};
  const dims={width:num('width'),depth:num('depth'),height:num('height')};
  let edit:SpatialEdit;
  if(draft.kind==='room'){
   const value:SpatialRoom={...fields,origin:{x:position.x,z:position.z},dimensions:dims,kind:str('roomKind')==='corridor'?'corridor':'room'};edit={kind:'room',room:value};
  }else if(draft.kind==='furniture'){
   const value:SpatialFurniture={...fields,roomId:str('roomId'),templateId:furniture?.templateId??draft.templateId??FURNITURE_CATALOG[0].id,position,dimensions:dims,yawDegrees:num('yaw')};edit={kind:'furniture',furniture:value};
  }else{
   const anchorValue=str('anchor');
   const anchor:SpatialZone['anchor']=anchorValue.startsWith('f:')?{kind:'furniture',furnitureId:anchorValue.slice(2)}:{kind:'room',roomId:anchorValue.slice(2)};
   const value:SpatialZone=generated&&zone?{...zone,...fields,locationId:str('locationId')||null}:{...fields,anchor,kind:str('zoneKind') as SpatialZone['kind'],position,locationId:str('locationId')||null};edit={kind:'zone',zone:value};
  }
  lock.current=true;setBusy(true);setError(false);
  try{
   const next=edit.kind==='furniture'?(furniture?updateTemplateFurniture(doc,draft.revision,edit.furniture):addTemplateFurniture(doc,draft.revision,edit.furniture,generateUuid)):applySpatialEdit(doc,draft.revision,edit);
   await save(next,draft.revision);setDraft(null);
  }
  catch{setError(true);}
  finally{lock.current=false;setBusy(false);}
 }

 return <section className="rounded-xl border border-border-hairline bg-surface p-3 space-y-3">
  <h3 className="font-semibold">{t.title}</h3>
  <p className="text-xs text-ink-muted">{t.tip}</p>
  {!draft&&<div className="flex flex-wrap gap-2">
   <Button type="button" size="sm" variant={!visual?'primary':'outline'} onClick={()=>setVisual(false)}>{language==='ar'?'التعديل الدقيق':'Precise forms'}</Button>
   <Button type="button" size="sm" variant={visual?'primary':'outline'} disabled={writeBlocked||!doc.rooms.length} onClick={()=>setVisual(true)}>{language==='ar'?'التعديل البصري':'Visual furniture editor'}</Button>
  </div>}
  {visual&&!draft?<SpatialFurnitureEditor document={doc} language={language} save={save} writeBlocked={writeBlocked}/>:!draft?<div className="space-y-2">
   <label className="block text-xs space-y-1"><span>{libraryCopy.template}</span><Select value={templateId} onChange={e=>setTemplateId(e.target.value)}>{FURNITURE_CATALOG.map(t=><option key={t.id} value={t.id}>{language==='ar'?t.nameAr:t.name} · {t.slots.length}</option>)}</Select></label>
   <div className="flex flex-wrap gap-2">
    <Button type="button" size="sm" disabled={writeBlocked} onClick={()=>open('room')}>{t.add} {t.room}</Button>
    <Button type="button" size="sm" variant="outline" disabled={writeBlocked||!doc.rooms.length} onClick={()=>open('furniture')}>{t.add} {t.furniture}</Button>
    <Button type="button" size="sm" variant="outline" disabled={writeBlocked||!doc.rooms.length} onClick={()=>open('zone')}>{t.add} {t.zone}</Button>
   </div>
   {all.length>0&&<div className="flex gap-2">
    <Select aria-label={t.edit} value={chosen?selection:''} onChange={e=>setSelection(e.target.value)}><option value="">{t.choose}</option>{all.map(({kind,row})=><option key={row.id} value={row.id}>{t[kind]}: {rowName(row)}</option>)}</Select>
    <Button type="button" disabled={writeBlocked||!chosen} variant="outline" onClick={()=>chosen&&open(chosen.kind,chosen.row.id)}>{t.edit}</Button>
   </div>}
  </div>:<form key={draft.kind+':'+draft.id} onSubmit={submit} className="space-y-3">
   <h4 className="text-sm font-semibold">{existing?t.edit:t.add} {t[draft.kind]}</h4>
   <fieldset disabled={busy||stale||writeBlocked} className="space-y-3">
    <div className="grid gap-2 sm:grid-cols-2">
     <label className="text-xs space-y-1"><span>{t.name}</span><Input name="name" defaultValue={existing?.name??template?.name??''} required maxLength={SPATIAL_LIMITS.labelLength}/></label>
     <label className="text-xs space-y-1"><span>{t.nameAr}</span><Input name="nameAr" defaultValue={existing?.nameAr??template?.nameAr??''} maxLength={SPATIAL_LIMITS.labelLength}/></label>
    </div>
    {draft.kind==='room'&&<label className="block text-xs space-y-1"><span>{language==='ar'?'نوع المساحة':'Space type'}</span><Select name="roomKind" defaultValue={room?.kind??'room'}><option value="room">{t.room}</option><option value="corridor">{language==='ar'?'ممر':'Corridor'}</option></Select></label>}
    {draft.kind==='furniture'&&<label className="block text-xs space-y-1"><span>{t.room}</span><Select name="roomId" defaultValue={furniture?.roomId??doc.rooms[0]?.id} required>{doc.rooms.map(r=><option key={r.id} value={r.id}>{rowName(r)}</option>)}</Select><span className="text-ink-muted">{template?(language==='ar'?template.nameAr:template.name):furniture?.templateId??t.generic}</span></label>}
    {draft.kind==='zone'&&<>
     {generated?<p className="text-xs text-ink-muted">{libraryCopy.generated}</p>:<>
     <label className="block text-xs space-y-1"><span>{t.anchor}</span><Select name="anchor" required defaultValue={zone?zone.anchor.kind==='room'?'r:'+zone.anchor.roomId:'f:'+zone.anchor.furnitureId:'r:'+doc.rooms[0]?.id}>
      {doc.rooms.map(r=><option key={r.id} value={'r:'+r.id}>{t.room}: {rowName(r)}</option>)}
      {doc.furniture.map(f=><option key={f.id} value={'f:'+f.id}>{t.furniture}: {rowName(f)}</option>)}
     </Select></label>
     <label className="block text-xs space-y-1"><span>{t.kind}</span><Select name="zoneKind" defaultValue={zone?.kind??'ground'}>{ZONE_KINDS.map((kind,i)=><option key={kind} value={kind}>{t.kinds[i]}</option>)}</Select></label>
     </>}
     <label className="block text-xs space-y-1"><span>{t.location}</span><Select name="locationId" defaultValue={zone?.locationId??''}>
      <option value="">{t.unbound}</option>{zone?.locationId&&!nodeMap.has(zone.locationId)&&<option value={zone.locationId}>{zone.locationId} — {libraryCopy.unavailable}</option>}
      {nodes.map(n=><option key={n.id} value={n.id}>{formatBreadcrumb(n.id,nodeMap,language)}</option>)}
     </Select></label>
    </>}
    {!generated&&<div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
     <NumericField name="x" label={t.x} value={pos.x} min={-SPATIAL_LIMITS.coordinate} max={SPATIAL_LIMITS.coordinate}/>
     <NumericField name="z" label={t.z} value={pos.z} min={-SPATIAL_LIMITS.coordinate} max={SPATIAL_LIMITS.coordinate}/>
     {draft.kind!=='room'&&<NumericField name="y" label={t.y} value={pos.y} min={-SPATIAL_LIMITS.coordinate} max={SPATIAL_LIMITS.coordinate}/>}
     {draft.kind!=='zone'&&(['width','depth','height'] as const).map(key=><NumericField key={key} name={key} label={t[key]} value={dimensions[key]} min={SPATIAL_LIMITS.minDimension} max={SPATIAL_LIMITS.dimension}/>)}
     {draft.kind==='furniture'&&<NumericField name="yaw" label={t.yaw} value={furniture?.yawDegrees??0} min={-180} max={180}/>}
    </div>}
   </fieldset>
   {(error||stale)&&<p role="alert" className="text-sm text-red-600">{stale?t.conflict:t.error}</p>}
   <div className="flex gap-2"><Button type="submit" disabled={busy||stale||writeBlocked}>{t.save}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setDraft(null)}>{t.cancel}</Button></div>
  </form>}
 </section>;
}
