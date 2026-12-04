import {useMemo,useState} from 'react';
import type {InventoryReadModel} from '../../domain/inventoryReadModel';
import type {Belonging,ContainmentNode} from '../../domain/types';
import type {SpatialDocument} from '../../domain/spatialDocument';
import type {PanelTransferPolicy} from '../../domain/locationInventory';
import {tripRelocationAllowed} from '../../domain/localTripPanelPolicy';
import {relocationOptions,type RelocationRequest} from '../../domain/spatialContainerRelocation';
import {relocateLocalContainer} from '../../db/spatialContainerRelocation';
import {useAppStore} from '../../store/useAppStore';
import {Button} from '../ui/button';

export function LocalContainerRelocation({model,document,disabled,policy}:{model:InventoryReadModel<Belonging,ContainmentNode>;document:SpatialDocument;disabled:boolean;policy:PanelTransferPolicy}){
 const language=useAppStore(s=>s.language);
 const ar=language==='ar';
 const options=useMemo(()=>relocationOptions(model,document).flatMap(o=>{
  const destinations=o.destinations.filter(d=>d.zone.locationId&&tripRelocationAllowed(policy,o.item.id,d.request.sourceId,d.zone.locationId));
  return destinations.length?[{...o,destinations}]:[];
 }),[model,document,policy]);
 const [itemId,setItem]=useState(''),[zoneId,setZone]=useState(''),[draft,setDraft]=useState<RelocationRequest|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const selected=options.find(o=>o.item.id===itemId);
 const target=selected?.destinations.find(d=>d.zone.id===zoneId);
 const valid=!!draft&&!!target&&JSON.stringify(draft)===JSON.stringify(target.request);
 if(!options.length&&!draft)return null;
 async function confirm(){
  if(!draft||!valid||disabled||busy)return;
  setBusy(true);setError(false);
  try{
   const state=useAppStore.getState();
   if(state.activeSpaceId!==model.spaceId)throw Error('Workspace changed');
   await relocateLocalContainer(model.spaceId,draft,state.activeUserName);
   setDraft(null);setItem('');setZone('');
  }catch{setError(true);}finally{setBusy(false);}
 }
 return <section className="rounded-xl border border-border-hairline p-3 space-y-2">
  <h2 className="font-semibold">{ar?'نقل الحاوية ومجسمها':'Relocate container and model'}</h2>
  <p className="text-xs text-ink-muted">{ar?'يُنقل الصندوق أو الحقيبة ومحتوياتها ومجسمها معًا.':'Move the physical container, contents and its model together.'}</p>
  <select className="w-full rounded-lg border p-2 bg-surface" aria-label={ar?'الحاوية المراد نقلها':'Relocation container'} value={itemId} disabled={disabled||busy||!!draft} onChange={e=>{setItem(e.target.value);setZone('');setError(false);}}>
   <option value="">{ar?'اختر الحاوية':'Choose container'}</option>
   {options.map(o=><option key={o.item.id} value={o.item.id}>{ar?o.item.nameAr||o.item.name:o.item.name}</option>)}
  </select>
  <select className="w-full rounded-lg border p-2 bg-surface" aria-label={ar?'موضع النقل':'Relocation destination'} value={zoneId} disabled={disabled||busy||!!draft||!selected} onChange={e=>setZone(e.target.value)}>
   <option value="">{ar?'اختر موضعًا أرضيًا':'Choose ground position'}</option>
   {selected?.destinations.map(d=><option key={d.zone.id} value={d.zone.id}>{(ar?d.zone.nameAr||d.zone.name:d.zone.name)+' — '+model.nodesMap.get(d.zone.locationId!)?.name}</option>)}
  </select>
  {!draft?<Button type="button" disabled={disabled||busy||!target} onClick={()=>{if(target)setDraft(target.request);}}>{ar?'مراجعة النقل':'Review relocation'}</Button>:<>
   <p>{ar?'تأكيد النقل الفعلي وتحديث المخطط؟':'Confirm physical movement and layout update?'}</p>
   <div className="flex gap-2"><Button type="button" disabled={disabled||busy||!valid} onClick={()=>void confirm()}>{ar?'تأكيد النقل المكاني':'Confirm relocation'}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>{setDraft(null);setError(false);}}>{ar?'إلغاء':'Cancel relocation'}</Button></div>
   {(!valid||error)&&<p role="alert">{ar?'تغيرت البيانات أو تعذر النقل. أعد فتح العملية.':'Relocation unavailable; cancel and reopen.'}</p>}
  </>}
 </section>;
}
