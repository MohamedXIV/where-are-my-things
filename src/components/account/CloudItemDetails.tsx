import {useEffect,useMemo,useState} from 'react';
import {Link} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {Button} from '../ui/button';
import {CloudPhotoSurface} from './CloudPhotoSurface';
import {SharedItemSummary,SharedMovementHistory} from '../items/SharedItemDetails';
import {SharedItemEditor} from '../items/SharedItemEditor';
import {pullItemHistory,type InventorySnapshot} from '../../services/inventoryService';
import type {ItemDetails,ItemHistory} from '../../domain/itemDetails';
export function CloudItemDetails({actorId,spaceId,item,preview,snapshot,confirmedVersion,disabled,canWrite,canMove,onMove,write}:{actorId:string;spaceId:string;item:InventorySnapshot['items'][number];preview:{path?:string;blob?:Blob};snapshot:InventorySnapshot;confirmedVersion:number|undefined;disabled:boolean;canWrite:boolean;canMove:boolean;onMove:()=>void;write:(id:string,version:number,details:ItemDetails)=>Promise<void>}){
 const {t}=useTranslation();const [editing,setEditing]=useState(false);
 const [history,setHistory]=useState<ItemHistory[]>([]);const [status,setStatus]=useState<'loading'|'failed'|'ready'>('loading');
 const nodes=useMemo(()=>new Map(snapshot.nodes.map(n=>[n.id,n])),[snapshot.nodes]);
 useEffect(()=>{let active=true;setHistory([]);setStatus('loading');if(confirmedVersion===undefined){setStatus('ready');return;}void pullItemHistory(actorId,spaceId,item.id).then(rows=>{if(active){setHistory(rows);setStatus('ready');}}).catch(()=>{if(active)setStatus('failed');});return()=>{active=false;};},[actorId,spaceId,item.id,confirmedVersion]);
 return <div className="space-y-4"><div className="flex flex-wrap justify-between gap-2"><Button asChild variant="outline"><Link to="/items">{t('common.back')}</Link></Button>{canWrite&&<div className="flex gap-2"><Button disabled={disabled||!canMove} onClick={onMove}>{t('common.move')}</Button><Button variant="outline" disabled={disabled||item.isContainer} onClick={()=>setEditing(true)}>{t('common.edit')}</Button></div>}</div>
 <div className="grid gap-5 lg:grid-cols-2"><CloudPhotoSurface {...preview} alt={item.name} category={item.category} className="aspect-[4/3] w-full rounded-2xl border border-border-hairline"/><div className="space-y-4"><SharedItemSummary item={item} quantity={item.quantity} nodes={nodes} allocations={item.allocations} isContainer={item.isContainer}/><SharedMovementHistory rows={history} nodes={nodes} limited loading={status==='loading'} failed={status==='failed'}/></div></div>
 {editing&&<SharedItemEditor item={item} open disabled={disabled} onClose={()=>setEditing(false)} write={write}/>}</div>;
}
