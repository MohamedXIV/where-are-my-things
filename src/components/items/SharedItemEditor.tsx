import {useState} from 'react';
import {useTranslation} from 'react-i18next';
import {Button} from '../ui/button';
import {Dialog,DialogContent} from '../ui/dialog';
import {Input,Select,Textarea} from '../ui/input';
import {CAPTURE_CATEGORIES} from '../../domain/captureMetadata';
import {itemDetailsDraft,prepareItemDetails,type DetailItem,type ItemDetails} from '../../domain/itemDetails';
export function SharedItemEditor({item,open,onClose,write,disabled=false}:{item:DetailItem;open:boolean;onClose:()=>void;write:(id:string,version:number,details:ItemDetails)=>Promise<void>;disabled?:boolean}){
 const {t,i18n}=useTranslation();const ar=i18n.language.startsWith('ar');
 const [draft,setDraft]=useState(()=>itemDetailsDraft(item));const [tags,setTags]=useState(()=>item.tags?.join(', ')??'');
 const [version]=useState(item.version);const [busy,setBusy]=useState(false);const [error,setError]=useState(false);
 const stale=item.version!==version;
 const patch=(p:Partial<ItemDetails>)=>setDraft(d=>({...d,...p}));
 const field=(key:'name'|'nameAr'|'color'|'unit'|'ownerLabel',label:string)=><label className="block space-y-1 text-sm"><span>{label}</span><Input value={draft[key]??''} onChange={e=>patch({[key]:e.target.value})} required={key==='name'} maxLength={120} disabled={busy||disabled}/></label>;
 return <Dialog open={open} onOpenChange={v=>{if(!v&&!busy)onClose();}}><DialogContent title={t('items.editItem')}>
 <form className="space-y-3 max-h-[70dvh] overflow-y-auto p-1" onSubmit={async e=>{e.preventDefault();if(busy||disabled||stale)return;setBusy(true);setError(false);try{await write(item.id,version,prepareItemDetails({...draft,tags:tags.split(/[,،]/).map(x=>x.trim()).filter(Boolean)}));onClose();}catch{setError(true);}finally{setBusy(false);}}}>
 {field('name','English / '+t('capture.nameLabel'))}{field('nameAr','العربية / '+t('capture.nameLabel'))}
 <label className="block space-y-1 text-sm"><span>{t('common.category')}</span><Select disabled={busy||disabled} value={draft.category} onChange={e=>patch({category:e.target.value as ItemDetails['category']})}>{CAPTURE_CATEGORIES.map(c=><option key={c} value={c}>{t('categories.'+c)}</option>)}</Select></label>
 <div className="grid grid-cols-2 gap-3">{field('color',t('common.color'))}{field('unit',t('common.unit'))}</div>{field('ownerLabel',t('common.owner'))}
 <label className="block space-y-1 text-sm"><span>{t('common.tags')}</span><Input value={tags} maxLength={2440} disabled={busy||disabled} onChange={e=>setTags(e.target.value)}/></label>
 {(['description','notes'] as const).map(k=><label key={k} className="block space-y-1 text-sm"><span>{k==='notes'?t('common.notes'):ar?'الوصف':'Description'}</span><Textarea value={draft[k]??''} maxLength={2000} disabled={busy||disabled} onChange={e=>patch({[k]:e.target.value})}/></label>)}
 {stale&&<p role="alert" className="text-red-600 text-sm">{ar?'تغيرت بيانات المقتنى. أغلق المحرر وأعد فتحه.':'Item changed. Close and reopen the editor.'}</p>}
 {error&&<p role="alert" className="text-red-600 text-sm">{ar?'تعذر حفظ التعديلات.':'Could not save changes.'}</p>}
 <div className="flex justify-end gap-2"><Button type="button" variant="ghost" disabled={busy} onClick={onClose}>{t('common.cancel')}</Button><Button type="submit" disabled={busy||disabled||stale}>{t('common.save')}</Button></div></form></DialogContent></Dialog>;
}
