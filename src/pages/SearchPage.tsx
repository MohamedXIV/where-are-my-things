import {useState} from 'react';
import {useTranslation} from 'react-i18next';
import {ItemCard} from '../components/items/ItemCard';
import {MoveBelongingDialog} from '../components/items/MoveBelongingDialog';
import {InventorySearchView} from '../components/search/InventorySearchView';
import {useLocalInventoryReadModel} from '../hooks/useLocalInventoryReadModel';
import type {Belonging} from '../domain/types';
import {aiService} from '../services/aiService';
import {useAppStore} from '../store/useAppStore';

export function SearchPage(){
 const spaceId=useAppStore(s=>s.activeSpaceId);
 return <LocalSearchWorkspace key={spaceId} spaceId={spaceId}/>;
}
function LocalSearchWorkspace({spaceId}:{spaceId:string}){
 const {t}=useTranslation();
 const model=useLocalInventoryReadModel(spaceId);
 const [movingId,setMovingId]=useState<string|null>(null);
 const movingItem=model?.items.find(i=>i.id===movingId)??null;
 return <div className="space-y-6">
  <h1 className="text-2xl font-bold tracking-tight text-ink">{t('search.title')}</h1>
  {!model?<p role="status">{t('common.loading')}</p>:<>
   <InventorySearchView key={model.scope} model={model} renderResult={(item:Belonging)=><ItemCard belonging={item} nodesMap={new Map(model.nodesMap)} layout="row" onQuickMove={i=>setMovingId(i.id)}/>} expandQuery={async query=>{
    const res=await aiService.translateNaturalSearch({spaceId,query});
    if(!res.ok||!res.data)throw new Error('AI unavailable');
    return res.data.keywords;
   }}/>
   <MoveBelongingDialog belonging={movingItem} nodes={[...model.nodes]} open={!!movingItem} onOpenChange={open=>{if(!open)setMovingId(null);}}/>
  </>}
 </div>;
}
