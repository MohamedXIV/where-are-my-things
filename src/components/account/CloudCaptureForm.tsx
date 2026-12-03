import {CloudPhotoPicker,type DraftPhoto} from './CloudPhotoPicker';
import {useState,useMemo} from 'react';
import {useTranslation} from 'react-i18next';
import {CaptureMetadataFields} from '../capture/CaptureMetadataFields';
import {emptyMetadata,prepareCapture,type MetadataDraft} from '../../domain/captureMetadata';
import type {InventoryCommand,InventorySnapshot} from '../../services/inventoryService';
import {formatBreadcrumb} from '../../domain/containment';
import {useAppStore} from '../../store/useAppStore';
import {Button} from '../ui/button';
import {Select} from '../ui/input';
export function CloudCaptureForm({nodes,disabled,write}:{nodes:InventorySnapshot['nodes'];disabled:boolean;write:(command:InventoryCommand,photos:DraftPhoto[])=>Promise<void>}){
 const {t}=useTranslation();const language=useAppStore(s=>s.language);const ar=language==='ar';
 const [photos,setPhotos]=useState<DraftPhoto[]>([]);const [processing,setProcessing]=useState(false);
 const [draft,setDraft]=useState<MetadataDraft>(()=>emptyMetadata());
 const [nodeId,setNodeId]=useState('');const [saving,setSaving]=useState(false);const [message,setMessage]=useState('');const [error,setError]=useState('');
 const nodesMap=useMemo(()=>new Map(nodes.map(n=>[n.id,n])),[nodes]);
 const change=(p:Partial<MetadataDraft>)=>setDraft(d=>({...d,...p}));
 async function save(){
  if(disabled||saving||processing)return;
  setSaving(true);setError('');setMessage('');
  try{const prepared=prepareCapture(draft,language);if(nodeId&&!nodesMap.has(nodeId))throw new Error('Location unavailable');
   await write({kind:'create',entityKind:'item',entityId:crypto.randomUUID(),nodeId:nodeId||null,...prepared},photos);
   setDraft(emptyMetadata());setPhotos([]);setMessage(ar?'تم حفظ المقتنى وصوره في قائمة المزامنة.':'Belonging and photos saved to the sync queue.');
  }catch{setError(ar?'تعذر حفظ المقتنى. تحقق من البيانات وحاول مرة أخرى.':'Could not save belonging. Check the fields and try again.');}finally{setSaving(false);}
 }
 return <form className="rounded-2xl border border-border-hairline bg-surface p-4 space-y-4" onSubmit={e=>{e.preventDefault();void save();}}>
 <CloudPhotoPicker photos={photos} onChange={setPhotos} disabled={disabled||saving} onBusy={setProcessing}/>
 <CaptureMetadataFields draft={draft} change={change} section="core" disabled={disabled||saving}/>
 <div><label htmlFor="cloud-capture-location" className="block text-sm font-medium mb-1">{t('capture.pickLocation')}</label><Select id="cloud-capture-location" value={nodeId} disabled={disabled||saving} onChange={e=>setNodeId(e.target.value)}><option value="">{t('common.unknownLocation')}</option>{nodes.map(n=><option key={n.id} value={n.id}>{formatBreadcrumb(n.id,nodesMap,language)}</option>)}</Select></div>
 <details><summary className="cursor-pointer text-sm font-medium mb-3">{t('capture.moreDetails')}</summary><CaptureMetadataFields draft={draft} change={change} section="details" disabled={disabled||saving}/></details>
 {error&&<p role="alert" className="text-red-600 text-sm">{error}</p>}{message&&<p role="status" className="text-sm">{message}</p>}<Button type="submit" disabled={disabled||saving||processing||!draft.name.trim()}>{t('capture.saveBelonging')}</Button></form>;
}
