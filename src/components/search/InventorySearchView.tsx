import {useEffect,useMemo,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {Search,Sparkles,X} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import {useSearchParams} from 'react-router-dom';
import {Button} from '../ui/button';
import {searchInventory,type SearchableBelonging,type SearchNode} from '../../domain/search';
import type {InventoryReadModel} from '../../domain/inventoryReadModel';

export function InventorySearchView<T extends SearchableBelonging,N extends SearchNode>({model,renderResult,expandQuery}:{model:InventoryReadModel<T,N>;renderResult:(item:T)=>ReactNode;expandQuery?:(query:string)=>Promise<string[]>}){
 const {t}=useTranslation();
 const [params,setParams]=useSearchParams();
 const query=params.get('q')??'';
 const [expansion,setExpansion]=useState<{query:string;keywords:string;failed:boolean}|null>(null);
 const [busy,setBusy]=useState(false);
 const generation=useRef(0);
 useEffect(()=>{generation.current++;setBusy(false);setExpansion(null);return()=>{generation.current++;};},[query,model.scope]);
 const effectiveQuery=expansion?.query===query&&!expansion.failed?query+' '+expansion.keywords:query;
 const matches=useMemo(()=>searchInventory(effectiveQuery,model.items,model.nodesMap),[effectiveQuery,model]);
 function change(value:string){
  generation.current++;
  setBusy(false);setExpansion(null);
  const next=new URLSearchParams(params);
  if(value.trim())next.set('q',value);else next.delete('q');
  setParams(next,{replace:true});
 }
 async function expand(){
  if(!expandQuery||!query.trim()||busy)return;
  const ticket=++generation.current;
  setBusy(true);setExpansion(null);
  try{
   const keywords=await expandQuery(query.trim());
   if(ticket===generation.current)setExpansion({query,keywords:keywords.join(' '),failed:false});
  }catch{if(ticket===generation.current)setExpansion({query,keywords:'',failed:true});}
  finally{if(ticket===generation.current)setBusy(false);}
 }
 return <div className="space-y-4">
  <div className="relative">
   <Search className="w-5 h-5 text-ink-muted absolute top-1/2 -translate-y-1/2 start-4 pointer-events-none" aria-hidden="true"/>
   <input type="search" value={query} onChange={e=>change(e.target.value)} placeholder={t('search.placeholder')} aria-label={t('search.title')} autoFocus className="w-full min-h-[52px] rounded-2xl border border-border-hairline bg-surface ps-12 pe-12 text-base text-ink placeholder:text-ink-muted/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"/>
   {query&&<button type="button" onClick={()=>change('')} aria-label={t('common.clear')} className="absolute top-1/2 -translate-y-1/2 end-2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-ink cursor-pointer"><X className="w-4 h-4"/></button>}
  </div>
  {!query.trim()&&<div className="flex flex-wrap items-center gap-2"><span className="text-xs text-ink-muted">{t('search.tryExamples')}</span>{[1,2,3,4].map(n=>t('search.example'+n)).map(ex=><button key={ex} type="button" onClick={()=>change(ex)} className="min-h-[36px] rounded-xl bg-surface-subtle px-3 text-xs font-medium text-ink hover:bg-border-hairline/70 cursor-pointer">{ex}</button>)}</div>}
  {query.trim()&&<div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-ink-muted tabular-nums">{t('search.resultsCount',{count:matches.length})}</p>{expandQuery&&<Button type="button" variant="ghost" size="sm" disabled={busy} onClick={()=>void expand()}><Sparkles className="w-3.5 h-3.5 text-accent"/>{t('search.aiSearchBtn')}</Button>}</div>}
  {expansion?.query===query&&expansion.failed&&<p role="alert" className="text-xs text-amber-700 dark:text-amber-400">{t('capture.aiUnavailable')}</p>}
  {matches.length===0?<div className="rounded-2xl border border-border-hairline bg-surface p-10 text-center"><p className="text-base font-semibold text-ink">{t('common.noResults')}</p></div>:<div className="rounded-2xl border border-border-hairline bg-surface px-4">{matches.map(({belonging})=><div key={belonging.id}>{renderResult(belonging)}</div>)}</div>}
 </div>;
}
