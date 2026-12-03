import {useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {Link} from 'react-router-dom';
import {readLocalSpatialDocument} from '../db/spatialDocuments';
import {spatialSearchTargets} from '../domain/spatialSearch';
import {formatBreadcrumb} from '../domain/containment';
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
 const language=useAppStore(s=>s.language);
 const layout=useLiveQuery(async()=>{try{return {scope:spaceId,doc:await readLocalSpatialDocument(spaceId)};}catch{return {scope:spaceId,doc:null};}},[spaceId]);
 const doc=layout?.scope===spaceId?layout.doc:null;
 const [movingId,setMovingId]=useState<string|null>(null);
 const movingItem=model?.items.find(i=>i.id===movingId)??null;
 return <div className="space-y-6">
  <h1 className="text-2xl font-bold tracking-tight text-ink">{t('search.title')}</h1>
  {!model?<p role="status">{t('common.loading')}</p>:<>
   <InventorySearchView key={model.scope} model={model} renderResult={(item:Belonging)=><div className="space-y-1"><ItemCard belonging={item} nodesMap={model.nodesMap} layout="row" onQuickMove={i=>setMovingId(i.id)}/>
     {spatialSearchTargets(model,doc,item.id).map(target=><Link key={JSON.stringify([target.request.nodeId,target.request.zoneId])} to="/locations" state={{spatialSearch:target.request}} className="block rounded-lg border border-border-hairline bg-surface p-2 text-xs text-accent hover:bg-accent-soft focus-visible:ring-2 focus-visible:ring-accent">
       {target.focus?(language==='ar'?'عرض على المخطط':'Show on layout'):(language==='ar'?'فتح مكان التخزين':'Open storage location')}: {formatBreadcrumb(target.request.nodeId,model.nodesMap,language)}{target.zoneName?' · '+(language==='ar'?target.zoneNameAr||target.zoneName:target.zoneName):''} · ×{target.quantity}
     </Link>)}
    </div>} expandQuery={async query=>{
    const res=await aiService.translateNaturalSearch({spaceId,query});
    if(!res.ok||!res.data)throw new Error('AI unavailable');
    return res.data.keywords;
   }}/>
   <MoveBelongingDialog belonging={movingItem} nodes={[...model.nodes]} open={!!movingItem} onOpenChange={open=>{if(!open)setMovingId(null);}}/>
  </>}
 </div>;
}
