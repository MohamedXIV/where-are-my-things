import {useState} from 'react';
import {Button} from '../ui/button';
import {Input,Select} from '../ui/input';
import type {InventorySnapshot} from '../../services/inventoryService';
import type {TravelCommand} from '../../services/travelService';
import {useAppStore} from '../../store/useAppStore';

const labels={
 en:{title:'Trips & packing',trip:'Trip',name:'Name',destination:'Destination',departure:'Departure',returnDate:'Return date (optional)',create:'Create trip',bag:'Bag',addBag:'Add bag',item:'Belonging',custom:'Temporary checklist item',quantity:'Quantity',plan:'Plan item',pack:'Confirm packed',unpack:'Confirm unpacked',skip:'Skip',planned:'Planned',packed:'Packed',unpacked:'Unpacked',skipped:'Skipped',source:'Take from',target:'Return to',unknown:'Unknown location',choose:'Choose',notice:'Travel changes are queued one at a time and displayed after server confirmation. Planning does not move belongings.',empty:'No trips yet'},
 ar:{title:'الرحلات وتجهيز الشنط',trip:'الرحلة',name:'الاسم',destination:'الوجهة',departure:'تاريخ الذهاب',returnDate:'تاريخ العودة (اختياري)',create:'إنشاء رحلة',bag:'الشنطة',addBag:'إضافة شنطة',item:'مقتنى',custom:'عنصر مؤقت في القائمة',quantity:'الكمية',plan:'إضافة للقائمة',pack:'تأكيد التعبئة',unpack:'تأكيد التفريغ',skip:'تخطي',planned:'مخطط',packed:'معبأ',unpacked:'تم التفريغ',skipped:'تم التخطي',source:'انقل من',target:'أعد إلى',unknown:'مكان غير معروف',choose:'اختر',notice:'تعديلات الرحلة تُحفظ واحدًا تلو الآخر وتظهر بعد تأكيد الخادم. التخطيط لا ينقل المقتنيات.',empty:'لا توجد رحلات بعد'},
} as const;
export function TravelAlpha({snapshot,canWrite,enqueue}:{snapshot:InventorySnapshot;canWrite:boolean;enqueue:(command:TravelCommand)=>Promise<void>}){
 const t=labels[useAppStore(s=>s.language)];
 const trips=snapshot.trips??[];
 const [tripId,setTripId]=useState('');
 const [name,setName]=useState('');const [destination,setDestination]=useState('');
 const [departure,setDeparture]=useState('');const [returnDate,setReturnDate]=useState('');
 const [bagName,setBagName]=useState('');const [itemId,setItemId]=useState('');
 const [custom,setCustom]=useState('');const [quantity,setQuantity]=useState('1');
 const [entryId,setEntryId]=useState('');const [bagId,setBagId]=useState('');
 const [nodeId,setNodeId]=useState('');
 const trip=trips.find(x=>x.id===tripId)??trips[0];
 const entry=trip?.entries.find(e=>e.id===entryId);
 const item=snapshot.items.find(i=>i.id===entry?.itemId);
 const bagNodes=new Set(trips.flatMap(x=>x.bags.map(b=>b.nodeId)));
 const locations=snapshot.nodes.filter(n=>!bagNodes.has(n.id));
 const selectedItem=snapshot.items.find(i=>i.id===itemId);
 const validSources=item?.allocations.filter(a=>a.state!=='lent'&&a.quantity>=(entry?.quantity??0)&&(!a.nodeId||!bagNodes.has(a.nodeId)))??[];
 const locationName=(id:string|null)=>snapshot.nodes.find(n=>n.id===id)?.name??t.unknown;
 const selectEntry=(id:string)=>{
  const e=trip?.entries.find(x=>x.id===id);
  setEntryId(id);setBagId(trip?.bags[0]?.id??'');
  const i=snapshot.items.find(i=>i.id===e?.itemId);
  setNodeId(e?.state==='packed'?(e.previousNodeId??''):(i?.allocations.find(a=>a.state!=='lent'&&a.quantity>=(e?.quantity??0)&&(!a.nodeId||!bagNodes.has(a.nodeId)))?.nodeId??''));
 };
 const validPack=!!trip?.bags.some(b=>b.id===bagId)&&(!entry?.itemId||validSources.some(a=>(a.nodeId??'')===nodeId));
 const submit=(c:TravelCommand)=>{if(canWrite)void enqueue(c);};
 return <section className="rounded-xl border border-border-hairline p-3 space-y-3">
  <h3 className="font-semibold">{t.title}</h3><p className="text-xs text-ink-muted">{t.notice}</p>
  {trips.length?<Select aria-label={t.trip} value={trip?.id??''} onChange={e=>{setTripId(e.target.value);setEntryId('');setBagId('');}}>{trips.map(x=><option key={x.id} value={x.id}>{x.name} — {x.destination}</option>)}</Select>:<p className="text-sm">{t.empty}</p>}
  {trip&&<>
   <p className="text-xs text-ink-muted">{trip.departureDate}{trip.returnDate?' — '+trip.returnDate:''} · {trip.entries.filter(e=>e.state==='packed').length}/{trip.entries.length} {t.packed}</p>
   <div className="flex flex-wrap gap-2">{trip.bags.map(b=><span key={b.id} className="rounded-lg bg-surface-subtle px-2 py-1 text-xs">{b.label} · {trip.entries.filter(e=>e.bagId===b.id&&e.state==='packed').length}</span>)}</div>
   {trip.entries.map(e=><div key={e.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface-subtle p-2 text-sm">
    <span>{snapshot.items.find(i=>i.id===e.itemId)?.name??e.customName??t.item} × {e.quantity} · {t[e.state]} {e.state==='packed'&&trip.bags.find(b=>b.id===e.bagId)?.label}</span>
    {(e.state==='planned'||e.state==='packed')&&canWrite&&<Button variant="outline" size="sm" onClick={()=>selectEntry(e.id)}>{e.state==='planned'?t.pack:t.unpack}</Button>}
   </div>)}
   {entry&&canWrite&&(entry.state==='planned'||entry.state==='packed')&&<form className="space-y-2 border-t border-border-hairline pt-2" onSubmit={e=>{
    e.preventDefault();
    const common={tripId:trip.id,entryId:entry.id,entryVersion:entry.version,itemVersion:item?.version??null,nodeId:nodeId||null};
    if(entry.state==='planned'&&validPack)submit({kind:'pack',...common,bagId});
    if(entry.state==='packed'&&(!nodeId||locations.some(n=>n.id===nodeId)))submit({kind:'unpack',...common});
   }}>
    {entry.state==='planned'&&<Select aria-label={t.bag} value={bagId} onChange={e=>setBagId(e.target.value)}><option value="">{t.choose}</option>{trip.bags.map(b=><option key={b.id} value={b.id}>{b.label}</option>)}</Select>}
    {entry.itemId&&<Select aria-label={entry.state==='planned'?t.source:t.target} value={nodeId} onChange={e=>setNodeId(e.target.value)}>
     {entry.state==='planned'?validSources.map(a=><option key={a.id} value={a.nodeId??''}>{locationName(a.nodeId)} · {a.quantity}</option>):<><option value="">{t.unknown}</option>{locations.map(n=><option key={n.id} value={n.id}>{n.name}</option>)}</>}
    </Select>}
    <div className="flex flex-wrap gap-2"><Button type="submit" disabled={entry.state==='planned'?!validPack:!!nodeId&&!locations.some(n=>n.id===nodeId)}>{entry.state==='planned'?t.pack:t.unpack}</Button>{entry.state==='planned'&&<Button type="button" variant="outline" onClick={()=>submit({kind:'skip',tripId:trip.id,entryId:entry.id,entryVersion:entry.version})}>{t.skip}</Button>}</div>
   </form>}
   {canWrite&&<>
    <form className="space-y-2 border-t border-border-hairline pt-2" onSubmit={e=>{e.preventDefault();submit({kind:'bag',tripId:trip.id,bagId:crypto.randomUUID(),nodeId:crypto.randomUUID(),name:bagName.trim()});}}>
     <Input aria-label={t.bag} placeholder={t.bag} required maxLength={120} value={bagName} onChange={e=>setBagName(e.target.value)}/><Button type="submit" disabled={!bagName.trim()}>{t.addBag}</Button>
    </form>
    <form className="space-y-2 border-t border-border-hairline pt-2" onSubmit={e=>{e.preventDefault();submit({kind:'plan',tripId:trip.id,entryId:crypto.randomUUID(),itemId:itemId||null,name:itemId?null:custom.trim(),quantity:Number(quantity)});}}>
     <Select aria-label={t.item} value={itemId} onChange={e=>{setItemId(e.target.value);setQuantity('1');}}><option value="">{t.custom}</option>{snapshot.items.filter(i=>!i.isContainer).map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</Select>
     {!itemId&&<Input aria-label={t.custom} placeholder={t.custom} required maxLength={120} value={custom} onChange={e=>setCustom(e.target.value)}/>}
     <Input aria-label={t.quantity} type="number" min={1} max={selectedItem?.quantity??1000000} required step={1} value={quantity} onChange={e=>setQuantity(e.target.value)}/>
     <Button type="submit" disabled={!itemId&&!custom.trim()}>{t.plan}</Button>
    </form>
   </>}
  </>}
  {canWrite&&<form className="space-y-2 border-t border-border-hairline pt-2" onSubmit={e=>{e.preventDefault();submit({kind:'trip',tripId:crypto.randomUUID(),name:name.trim(),destination:destination.trim(),departureDate:departure,returnDate:returnDate||null});}}>
   <Input aria-label={t.name} placeholder={t.name} required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/>
   <Input aria-label={t.destination} placeholder={t.destination} maxLength={120} value={destination} onChange={e=>setDestination(e.target.value)}/>
   <label className="block text-xs">{t.departure}<Input type="date" required value={departure} onChange={e=>setDeparture(e.target.value)}/></label>
   <label className="block text-xs">{t.returnDate}<Input type="date" min={departure||undefined} value={returnDate} onChange={e=>setReturnDate(e.target.value)}/></label>
   <Button type="submit" disabled={!name.trim()||!departure}>{t.create}</Button>
  </form>}
 </section>;
}
