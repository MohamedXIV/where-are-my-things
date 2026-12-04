import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { DndContext, DragOverlay, pointerWithin, PointerSensor, useSensor, useSensors, useDraggable, useDroppable, type CollisionDetection, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core';
import { useStore } from 'zustand';
import { createInventoryWindowStore } from '../../store/inventoryWindowStore';
import { WINDOW_HOST, windowPaintOrder, mobileInventoryWindows } from '../../domain/inventoryWindows';
import { InventoryWindowFrame } from './InventoryWindowFrame';
import { Link } from 'react-router-dom';
import type { InventoryReadModel } from '../../domain/inventoryReadModel';
import { locationInventoryRows, canTransferPanelRow, preparePanelTransfer, type LocationInventoryItem, type PanelTransferDraft, type PanelTransferPolicy } from '../../domain/locationInventory';
import { resolveWorldStorageTarget, worldTransferStillValid, type WorldStorageTarget } from '../../domain/spatialTransfer';
import type { SearchNode } from '../../domain/search';
import {containerIdentity,containerDestinationAllowed} from '../../domain/containerTransfer';
import { formatBreadcrumb } from '../../domain/containment';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../ui/button';
import type { MoveWriter } from '../../domain/inventoryWrites';
import { Input, Select } from '../ui/input';

const copy = {
  en: { title: 'Inventory panels', hint: 'Open multiple locations to view their contents.', choose: 'Choose location', open: 'Open', close: 'Close', empty: 'No belongings stored directly here.', grid: 'Grid', list: 'List', compact: 'Compact' },
  ar: { title: 'نوافذ المقتنيات', hint: 'افتح أكثر من مكان لعرض محتوياته.', choose: 'اختر مكانًا', open: 'افتح', close: 'إغلاق', empty: 'لا توجد مقتنيات مخزنة مباشرة هنا.', grid: 'شبكة', list: 'قائمة', compact: 'مصغّر' },
} as const;

type TransferConfig = { policy: PanelTransferPolicy; disabled: boolean; write: MoveWriter };
const DRAG_ACTIVATION_DISTANCE = 8;
const transferCopy = {
  en: { move: 'Move', target: 'Destination', quantity: 'Quantity to move', confirm: 'Confirm move', cancel: 'Cancel', unavailable: 'Transfer unavailable. Refresh or reopen the item.', drag: 'Drag or choose destination' },
  ar: { move: 'نقل', target: 'الوجهة', quantity: 'الكمية المراد نقلها', confirm: 'تأكيد النقل', cancel: 'إلغاء', unavailable: 'النقل غير متاح. حدّث البيانات أو اختر المقتنى من جديد.', drag: 'اسحب أو اختر الوجهة' },
} as const;

// Overlapping windows must resolve to the top painted target, even if it is protected.
const topmostPanel: CollisionDetection = args => pointerWithin(args).sort((a, b) => {
  const z = (id: typeof a.id) => Number(args.droppableContainers.find(container => container.id === id)?.data.current?.zIndex ?? 0);
  return z(b.id) - z(a.id);
});

function MoveHandle({ draft, disabled, label, accessibleName, onChoose }: { draft: PanelTransferDraft; disabled: boolean; label: string; accessibleName: string; onChoose: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: JSON.stringify([draft.itemId, draft.allocationId]), data: { draft }, disabled });
  return <button ref={setNodeRef} type="button" {...attributes} {...listeners} disabled={disabled} onClick={onChoose} aria-label={accessibleName} className={'mt-1 min-h-11 w-full rounded-lg border border-border-hairline text-xs touch-none ' + (isDragging ? 'opacity-50' : 'cursor-grab')}>{label}</button>;
}

type View = 'grid' | 'list' | 'compact';
const layouts: Record<View, string> = {
  grid: 'grid grid-cols-2 gap-2',
  compact: 'grid grid-cols-3 gap-2',
  list: 'grid gap-2',
};

export interface WorldDropConfig {
 targets:readonly WorldStorageTarget[];
 pickCanvas?:(canvas:HTMLCanvasElement,x:number,y:number)=>string|null;
}
function WorldDropSurface({id,enabled,children,floating}:{id:string;enabled:boolean;children:ReactNode;floating:boolean}){
 const {setNodeRef,isOver}=useDroppable({id,disabled:!enabled,data:{world:true}});
 return <div ref={setNodeRef} data-world-drop-surface={enabled?'enabled':'disabled'} data-world-drop-over={isOver?'true':'false'} className={(floating?'absolute inset-0':'lg:col-span-2 min-h-[320px]')+(isOver?' outline outline-2 outline-accent outline-offset-[-2px]':'')}>{children}</div>;
}

interface Props<T extends LocationInventoryItem & { isContainer: boolean }, N extends SearchNode> {
  model: InventoryReadModel<T, N>;
  renderPhoto: (item: T, name: string) => ReactNode;
  transfer?: TransferConfig;
  reveal?:{key:string;nodeId:string;itemId:string};
  /** Renderer slot is not authoritative: open a location by its existing inventory ID. */
  renderWorkspace?: (openLocation: (nodeId: string) => void) => ReactNode;
  worldDrop?:WorldDropConfig;
}

/** Scope changes must remount this component. Transfers are optional and use the existing writer. */
export function LocationInventoryPanels<T extends LocationInventoryItem & { isContainer: boolean }, N extends SearchNode>({ model, renderPhoto, transfer, renderWorkspace, reveal, worldDrop }: Props<T, N>) {
  const language = useAppStore(s => s.language);
  const t = copy[language];
  const m = transferCopy[language];
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: DRAG_ACTIVATION_DISTANCE } }));
  const [draft, setDraft] = useState<PanelTransferDraft | null>(null);
  const [dragLabel, setDragLabel] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const writeLock = useRef(false);
  const [selected, setSelected] = useState('');
  const [store] = useState(createInventoryWindowStore);
  const session = useStore(store);
  const [preferFloating, setPreferFloating] = useState(true);
  const [mobileCount,setMobileCount]=useState<1|2>(1);
  const [hostWidth, setHostWidth] = useState(0);
  const host = useRef<HTMLDivElement>(null);
  const allowed = useMemo(()=>new Set(model.nodesMap.keys()),[model.nodesMap]);
  useEffect(()=>session.retain(allowed),[allowed,session.retain]);
  useEffect(()=>{
    const element = host.current;
    if (!element) return;
    const measure = () => setHostWidth(Math.floor(element.clientWidth));
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize',measure);
      return ()=>window.removeEventListener('resize',measure);
    }
    const observer=new ResizeObserver(measure);
    observer.observe(element);
    return ()=>observer.disconnect();
  },[]);
  const desktop = hostWidth >= WINDOW_HOST.minDesktopWidth;
  const floating = desktop && preferFloating;
  const bounds = {width: desktop ? hostWidth : WINDOW_HOST.minDesktopWidth, height: WINDOW_HOST.desktopHeight};
  const openWindows = session.windows.filter(w=>allowed.has(w.nodeId));
  const visible = openWindows.filter(w=>!w.minimized).map(w=>w.nodeId);
  const paintOrder = windowPaintOrder(openWindows);
  // Stable DOM order avoids moving a captured pointer target on focus.
  const mobileShown=new Set(mobileInventoryWindows(openWindows,mobileCount).map(w=>w.nodeId));
  const displayed = openWindows.filter(w=>!w.minimized&&(desktop||mobileShown.has(w.nodeId))).sort((a,b)=>a.nodeId.localeCompare(b.nodeId));
  const available = model.nodes;
  const openLocation = (id: string) => {session.open(id, allowed, bounds);if(!desktop)setJump(v=>v+1);};
  const revealed=useRef<string|null>(null);
  const revealKey=reveal?.key,nodeId=reveal?.nodeId;
  useEffect(()=>{
    if(!revealKey||!nodeId||!hostWidth||!allowed.has(nodeId)||revealed.current===revealKey)return;
    revealed.current=revealKey;
    store.getState().open(nodeId,allowed,{width:desktop?hostWidth:WINDOW_HOST.minDesktopWidth,height:WINDOW_HOST.desktopHeight});
    if(!desktop)setJump(v=>v+1);
  },[revealKey,nodeId,hostWidth,desktop,allowed,store]);
  const mobileCopy=language==='ar'?{open:'النوافذ المفتوحة',single:'نافذة واحدة',compare:'مقارنة نافذتين',scroll:'عرض نافذة المقتنيات'}:{open:'Open inventory windows',single:'Single panel',compare:'Compare two',scroll:'Show inventory panel'};
  const ui = language==='ar' ? { floating:'نوافذ عائمة', docked:'نوافذ مرتبة', restore:'استعادة', close:'إغلاق' } : { floating:'Floating windows', docked:'Docked panels', restore:'Restore', close:'Close' };
  const nameOf = (item: T) => language === 'ar' ? item.nameAr || item.name : item.name;
  const breadcrumb = (id: string) => formatBreadcrumb(id, model.nodesMap, language);
  const candidate = available.some(node => node.id === selected) ? selected : '';

  const transferDisabled = !transfer || transfer.disabled || saving;
  const formRef=useRef<HTMLFormElement>(null);
  const panelJump=useRef<HTMLDivElement>(null);
  const [jump,setJump]=useState(0);
  useEffect(()=>{if(jump>0&&!desktop)panelJump.current?.scrollIntoView({block:'nearest'});},[jump,desktop]);
  useEffect(()=>{if(draft&&!desktop)formRef.current?.scrollIntoView({block:'center'});},[draft?.itemId,draft?.allocationId,desktop]);
  const uniqueId=useId();
  let worldId='world-drop:'+uniqueId;
  while(allowed.has(worldId))worldId+=':';
  const worldTargets=worldDrop?.targets??[];
  const destinationIds=[...new Set([...visible,...worldTargets.map(t=>t.nodeId)])];
  const canTarget=(source:PanelTransferDraft,id:string)=>!!transfer&&id!==source.sourceNodeId&&!transfer.policy.blockedNodeIds.has(id)&&(!source.container||containerDestinationAllowed(model,source.container,source.sourceNodeId,id,transfer.policy));
  const targets = draft ? destinationIds.filter(id=>canTarget(draft,id)) : [];
  const collision:CollisionDetection=args=>{
   const hits=topmostPanel(args);
   const panelHits=hits.filter(hit=>hit.id!==worldId);
   if(panelHits.length)return panelHits;
   if(!worldDrop||transferDisabled||!transfer||!args.pointerCoordinates)return [];
   const surface=args.droppableContainers.find(c=>c.id===worldId);
   if(!surface)return [];
   const {x,y}=args.pointerCoordinates;
   const element=document.elementFromPoint(x,y);
   if(!element||!surface.node.current?.contains(element))return [];
   const marker=element.closest('[data-spatial-drop-zone]');
   const zoneId=marker?.getAttribute('data-spatial-drop-zone')??(element instanceof HTMLCanvasElement?worldDrop.pickCanvas?.(element,x,y):null);
   const source=args.active.data.current?.draft as PanelTransferDraft|undefined;
   const target=zoneId&&source?resolveWorldStorageTarget(worldTargets,zoneId,source.sourceNodeId,transfer.policy):null;
   if(!target||!source||!canTarget(source,target.nodeId))return [];
   return [{id:worldId,data:{droppableContainer:surface,value:0,zoneId}}];
  };
  const currentRow = draft ? locationInventoryRows(model, draft.sourceNodeId).find(r => r.item.id === draft.itemId && r.allocation.id === draft.allocationId) : undefined;
  const draftValid = !!draft && !!currentRow && !!transfer && draft.scope === model.scope && visible.includes(draft.sourceNodeId) && currentRow.item.version === draft.version && (draft.container?containerIdentity(model,currentRow.item,draft.sourceNodeId,transfer.policy)?.nodeId===draft.container.nodeId:canTransferPanelRow(currentRow.item, draft.sourceNodeId, transfer.policy)) && targets.includes(draft.destinationNodeId) && worldTransferStillValid(draft,worldTargets,transfer.policy) && Number.isInteger(draft.quantity) && draft.quantity >= 1 && draft.quantity <= currentRow.allocation.quantity;
  const chooseTransfer = (next: PanelTransferDraft) => { if (!transferDisabled) { setDraft(next); setError(false); } };
  function handleDragStart(event: DragStartEvent) {
    const source = event.active.data.current?.draft as PanelTransferDraft | undefined;
    const item = source && model.items.find(i => i.id === source.itemId);
    setDragLabel(item && source ? nameOf(item) + ' ×' + source.quantity : null);
  }
  function handleDrop(event: DragEndEvent) {
    setDragLabel(null);
    const source = event.active.data.current?.draft as PanelTransferDraft | undefined;
    if (!source || !event.over || typeof event.over.id !== 'string' || !transfer || transferDisabled) return;
    if(event.over.id===worldId){
      const zoneId=event.collisions?.find(hit=>hit.id===worldId)?.data?.zoneId;
      const target=typeof zoneId==='string'?resolveWorldStorageTarget(worldTargets,zoneId,source.sourceNodeId,transfer.policy):null;
      if(target&&canTarget(source,target.nodeId))chooseTransfer({...source,destinationNodeId:target.nodeId,destinationZoneId:target.zoneId});
      return;
    }
    if(source.sourceNodeId===event.over.id||!visible.includes(event.over.id))return;
    if (!canTarget(source,event.over.id)) return;
    chooseTransfer({ ...source, destinationNodeId: event.over.id });
  }
  async function submitTransfer(event: React.FormEvent) {
    event.preventDefault();
    if (!draft || !transfer || transferDisabled || !draftValid || writeLock.current) return;
    writeLock.current = true; setSaving(true); setError(false);
    try {
      await transfer.write(preparePanelTransfer(model, draft, transfer.policy));
      setDraft(null);
    } catch { setError(true); }
    finally { writeLock.current = false; setSaving(false); }
  }

  return <DndContext sensors={sensors} collisionDetection={collision} onDragStart={handleDragStart} onDragCancel={()=>setDragLabel(null)} onDragEnd={handleDrop}><section className="rounded-2xl border border-border-hairline bg-surface p-3 space-y-3" aria-label={t.title}>
    <div>
      <h2 className="font-semibold">{t.title}</h2>
      <p className="text-sm text-ink-muted">{t.hint}</p>
    </div>
    <div className="flex items-center gap-2">
      <Select aria-label={t.choose} value={candidate} onChange={e => setSelected(e.target.value)}>
        <option value="">{t.choose}</option>
        {available.map(node => <option key={node.id} value={node.id}>{breadcrumb(node.id)}</option>)}
      </Select>
      <Button type="button" disabled={!candidate} onClick={() => {
        openLocation(candidate);
        setSelected('');
      }}>{t.open}</Button>
    </div>
    {desktop && <div className="flex gap-1">
      <Button type="button" size="sm" variant={floating?'primary':'outline'} aria-pressed={floating} onClick={()=>setPreferFloating(true)}>{ui.floating}</Button>
      <Button type="button" size="sm" variant={!floating?'primary':'outline'} aria-pressed={!floating} onClick={()=>setPreferFloating(false)}>{ui.docked}</Button>
    </div>}
    {openWindows.some(w=>w.minimized) && <div className="flex flex-wrap gap-2">
      {openWindows.filter(w=>w.minimized).map(w=><div className="flex gap-1 items-center" key={w.nodeId}>
        <Button type="button" size="sm" variant="outline" onClick={()=>openLocation(w.nodeId)}>{ui.restore}: {breadcrumb(w.nodeId)}</Button>
        <Button type="button" size="sm" variant="ghost" aria-label={ui.close + ': ' + breadcrumb(w.nodeId)} onClick={()=>session.close(w.nodeId)}>×</Button>
      </div>)}
    </div>}
    {draft && <form ref={formRef} onSubmit={submitTransfer} className="rounded-xl border border-accent bg-surface p-3 space-y-2">
      <p className="font-semibold">{m.move}: {currentRow ? nameOf(currentRow.item) : draft.itemId} · {breadcrumb(draft.sourceNodeId)}</p>
      <Select aria-label={m.target} value={targets.includes(draft.destinationNodeId) ? draft.destinationNodeId : ''} disabled={saving} onChange={e => {const id=e.target.value;setDraft({...draft,destinationNodeId:id,destinationZoneId:visible.includes(id)?undefined:worldTargets.find(t=>t.nodeId===id)?.zoneId});}}>
        <option value="">{m.target}</option>
        {targets.map(id => <option key={id} value={id}>{breadcrumb(id)}</option>)}
      </Select>
      {draft.container?<p className="text-xs text-ink-muted">{language==='ar'?'تُنقل الحاوية كاملة بكل محتوياتها.':'Move the entire container with its contents.'}</p>:<Input aria-label={m.quantity} type="number" min={1} max={currentRow?.allocation.quantity ?? 1} step={1} required value={draft.quantity} disabled={saving} onChange={e => setDraft({...draft, quantity: Number(e.target.value)})}/>}
      {(error || !currentRow || currentRow.item.version !== draft.version || (!!transfer&&!worldTransferStillValid(draft,worldTargets,transfer.policy))) && <p role="alert" className="text-sm text-red-600">{m.unavailable}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={transferDisabled || !draftValid}>{m.confirm}</Button>
        <Button type="button" variant="outline" disabled={saving} onClick={() => setDraft(null)}>{m.cancel}</Button>
      </div>
    </form>}
    <div ref={host} className={floating?'relative isolate overflow-hidden rounded-xl bg-surface-subtle':'grid gap-3 lg:grid-cols-2'} style={floating && (displayed.length || renderWorkspace) ? {height:bounds.height} : undefined}>
      {renderWorkspace && <WorldDropSurface id={worldId} enabled={!!worldDrop&&!transferDisabled} floating={floating}>{renderWorkspace(openLocation)}</WorldDropSurface>}
      {!desktop&&visible.length>0&&<div ref={panelJump} className="space-y-2 min-w-0" role="group" aria-label={mobileCopy.open}>
        {visible.length>1&&<div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant={mobileCount===1?'primary':'outline'} aria-pressed={mobileCount===1} onClick={()=>setMobileCount(1)}>{mobileCopy.single}</Button>
          <Button type="button" size="sm" variant={mobileCount===2?'primary':'outline'} aria-pressed={mobileCount===2} onClick={()=>setMobileCount(2)}>{mobileCopy.compare}</Button>
        </div>}
        <div className="flex flex-wrap gap-2">{openWindows.filter(w=>!w.minimized).map(w=><Button key={w.nodeId} type="button" variant={mobileShown.has(w.nodeId)?'primary':'outline'} aria-pressed={mobileShown.has(w.nodeId)} aria-label={mobileCopy.scroll+': '+breadcrumb(w.nodeId)} className="min-w-0 max-w-full min-h-11 whitespace-normal break-words" onClick={()=>session.focus(w.nodeId)}>{breadcrumb(w.nodeId)}</Button>)}</div>
      </div>}
      {displayed.map(w => {
        const id = w.nodeId;
        const rows = locationInventoryRows(model, id);
        const view = w.view;
        return <InventoryWindowFrame key={id} window={w} bounds={bounds} floating={floating} touchLayout={!desktop} zIndex={paintOrder.findIndex(entry=>entry.nodeId===id)+1} label={breadcrumb(id)} language={language} disabled={transferDisabled} onFocus={()=>{if(desktop)session.focus(id);}} onClose={()=>session.close(id)} onPatch={patch=>session.patch(id,patch,bounds)}>
          <div className="flex flex-wrap gap-1">
            {(['grid', 'compact', 'list'] as const).map(mode => <Button key={mode} type="button" size="sm" variant={view === mode ? 'primary' : 'ghost'} aria-pressed={view === mode} onClick={() => session.patch(id,{view:mode},bounds)}>{t[mode]}</Button>)}
          </div>
          {!rows.length ? <p className="text-sm text-ink-muted">{t.empty}</p> : <div className={layouts[view]}>
            {rows.map(({item, allocation}) => {
              const source: PanelTransferDraft = { scope: model.scope, itemId: item.id, version: item.version, allocationId: allocation.id, sourceNodeId: id, destinationNodeId: '', quantity: allocation.quantity };
              const identity=transfer?containerIdentity(model,item,id,transfer.policy):null;
              if(identity)source.container=identity;
              const movable=!!transfer&&(identity!==null||canTransferPanelRow(item,id,transfer.policy))&&destinationIds.some(other=>canTarget(source,other));
              const contents=(item as T & {containerNodeId?:string}).containerNodeId;
              return <div key={JSON.stringify([item.id, allocation.id])} className={"rounded-lg border bg-surface p-2 min-w-0 "+(reveal?.nodeId===id&&reveal.itemId===item.id?"border-accent ring-2 ring-accent":"border-border-hairline")}>
              <Link to={'/items/' + item.id} className={view === 'list' ? 'flex items-center gap-2' : 'block'}>
              <div className={view === 'list' ? 'w-14 h-14 shrink-0' : 'aspect-square w-full'}>{renderPhoto(item, nameOf(item))}</div>
              <div className="min-w-0 text-sm">
                <p className="font-medium break-words">{nameOf(item)}</p>
                <p className="tabular-nums text-ink-muted">×{allocation.quantity}</p>
              </div>
              </Link>
              {item.isContainer&&contents&&allowed.has(contents)&&<Button type="button" size="sm" variant="outline" onClick={()=>openLocation(contents)}>{language==='ar'?'فتح المحتويات':'Open contents'}</Button>}
              {movable && <MoveHandle draft={source} disabled={transferDisabled} label={m.move} accessibleName={m.drag + ': ' + nameOf(item)} onChoose={() => chooseTransfer(source)}/>}
              </div>;
            })}
          </div>}
        </InventoryWindowFrame>;
      })}
    </div>
  </section><DragOverlay style={{pointerEvents:'none'}}>{dragLabel && <div className="rounded-lg bg-surface border border-accent px-3 py-2 shadow-lg text-sm text-ink">{dragLabel}</div>}</DragOverlay></DndContext>;
}
