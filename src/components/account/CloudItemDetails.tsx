import {useEffect,useMemo,useState} from 'react';
import {Link} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {Dialog,DialogContent} from '../ui/dialog';
import {useAppStore} from '../../store/useAppStore';
import {Button} from '../ui/button';
import {CloudPhotoSurface} from './CloudPhotoSurface';
import {SharedItemSummary,SharedMovementHistory} from '../items/SharedItemDetails';
import {SharedItemEditor} from '../items/SharedItemEditor';
import {pullItemHistory,type InventorySnapshot} from '../../services/inventoryService';
import type {ItemDetails,ItemHistory} from '../../domain/itemDetails';
export function CloudItemDetails({actorId,spaceId,item,preview,snapshot,confirmedVersion,disabled,canWrite,canMove,onMove,write,canDelete,remove}:{actorId:string;spaceId:string;item:InventorySnapshot['items'][number];preview:{path?:string;blob?:Blob};snapshot:InventorySnapshot;confirmedVersion:number|undefined;disabled:boolean;canWrite:boolean;canMove:boolean;onMove:()=>void;write:(id:string,version:number,details:ItemDetails)=>Promise<void>;canDelete?:boolean;remove?:(id:string,version:number)=>Promise<void>}){
 const {t}=useTranslation();const [editing,setEditing]=useState(false);
 const ar=useAppStore(s=>s.language)==='ar';const [deleteVersion,setDeleteVersion]=useState<number|null>(null);const [deleting,setDeleting]=useState(false);const [deleteError,setDeleteError]=useState(false);
 const copy=ar?{warning:'سيُحفظ طلب الحذف على هذا الجهاز حتى يؤكده الخادم. ستُلغى صلاحية الوصول إلى الصور عند التأكيد.',failed:'تعذر تسجيل طلب الحذف. راجع حالة المقتنى والمزامنة.'}:{warning:'Deletion is saved locally until the server confirms it. Photo access is revoked on confirmation.',failed:'Could not queue deletion. Review the item and sync state.'};
 async function confirmDelete(){if(!remove||deleteVersion===null||deleting||disabled||!canDelete)return;setDeleting(true);setDeleteError(false);try{await remove(item.id,deleteVersion);setDeleteVersion(null);}catch{setDeleteError(true);}finally{setDeleting(false);}}
 const [history,setHistory]=useState<ItemHistory[]>([]);const [status,setStatus]=useState<'loading'|'failed'|'ready'>('loading');
 const nodes=useMemo(()=>new Map(snapshot.nodes.map(n=>[n.id,n])),[snapshot.nodes]);
 useEffect(()=>{let active=true;setHistory([]);setStatus('loading');if(confirmedVersion===undefined){setStatus('ready');return;}void pullItemHistory(actorId,spaceId,item.id).then(rows=>{if(active){setHistory(rows);setStatus('ready');}}).catch(()=>{if(active)setStatus('failed');});return()=>{active=false;};},[actorId,spaceId,item.id,confirmedVersion]);
 return <div className="space-y-4"><div className="flex flex-wrap justify-between gap-2"><Button asChild variant="outline"><Link to="/items">{t('common.back')}</Link></Button>{canWrite&&<div className="flex gap-2"><Button disabled={disabled||!canMove} onClick={onMove}>{t('common.move')}</Button><Button variant="outline" disabled={disabled||item.isContainer} onClick={()=>setEditing(true)}>{t('common.edit')}</Button>{remove&&<Button variant="destructive" disabled={disabled||!canDelete||confirmedVersion!==item.version} onClick={()=>{setDeleteError(false);setDeleteVersion(item.version);}}>{t('common.delete')}</Button>}</div>}</div>
 <div className="grid gap-5 lg:grid-cols-2"><CloudPhotoSurface {...preview} alt={item.name} category={item.category} className="aspect-[4/3] w-full rounded-2xl border border-border-hairline"/><div className="space-y-4"><SharedItemSummary item={item} quantity={item.quantity} nodes={nodes} allocations={item.allocations} isContainer={item.isContainer}/><SharedMovementHistory rows={history} nodes={nodes} limited loading={status==='loading'} failed={status==='failed'}/></div></div>
 {remove&&<Dialog open={deleteVersion!==null} onOpenChange={open=>{if(!open&&!deleting)setDeleteVersion(null);}}><DialogContent title={t('common.confirmDelete')} description={item.name}><p className="text-sm">{copy.warning}</p>{deleteError&&<p role="alert" className="text-sm text-red-600">{copy.failed}</p>}<div className="flex justify-end gap-2"><Button variant="outline" disabled={deleting} onClick={()=>setDeleteVersion(null)}>{t('common.cancel')}</Button><Button variant="destructive" disabled={disabled||!canDelete||deleting||item.version!==deleteVersion} onClick={()=>void confirmDelete()}>{t('common.delete')}</Button></div></DialogContent></Dialog>}
 {editing&&<SharedItemEditor item={item} open disabled={disabled} onClose={()=>setEditing(false)} write={write}/>}</div>;
}
