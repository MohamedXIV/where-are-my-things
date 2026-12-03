import { useRef, useState, type ReactNode } from 'react';
import { DndContext, DragOverlay, pointerWithin, PointerSensor, useSensor, useSensors, useDraggable, useDroppable, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core';
import { Link } from 'react-router-dom';
import type { InventoryReadModel } from '../../domain/inventoryReadModel';
import { locationInventoryRows, openLocationPanel, canTransferPanelRow, preparePanelTransfer, type LocationInventoryItem, type PanelTransferDraft, type PanelTransferPolicy } from '../../domain/locationInventory';
import type { SearchNode } from '../../domain/search';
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

function DropPanel({ id, disabled, children, label }: { id: string; disabled: boolean; children: ReactNode; label: string }) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled });
  return <article ref={setNodeRef} aria-label={label} className={'rounded-xl border bg-surface-subtle p-3 space-y-3 min-w-0 ' + (isOver ? 'border-accent ring-2 ring-accent' : 'border-border-hairline')}>{children}</article>;
}

function MoveHandle({ draft, disabled, label, accessibleName, onChoose }: { draft: PanelTransferDraft; disabled: boolean; label: string; accessibleName: string; onChoose: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: JSON.stringify([draft.itemId, draft.allocationId]), data: { draft }, disabled });
  return <button ref={setNodeRef} type="button" {...attributes} {...listeners} disabled={disabled} onClick={onChoose} aria-label={accessibleName} className={'mt-1 min-h-10 w-full rounded-lg border border-border-hairline text-xs touch-none ' + (isDragging ? 'opacity-50' : 'cursor-grab')}>{label}</button>;
}

type View = 'grid' | 'list' | 'compact';
const layouts: Record<View, string> = {
  grid: 'grid grid-cols-2 gap-2',
  compact: 'grid grid-cols-3 gap-2',
  list: 'grid gap-2',
};

interface Props<T extends LocationInventoryItem & { isContainer: boolean }, N extends SearchNode> {
  model: InventoryReadModel<T, N>;
  renderPhoto: (item: T, name: string) => ReactNode;
  transfer?: TransferConfig;
}

/** Scope changes must remount this component. Transfers are optional and use the existing writer. */
export function LocationInventoryPanels<T extends LocationInventoryItem & { isContainer: boolean }, N extends SearchNode>({ model, renderPhoto, transfer }: Props<T, N>) {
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
  const [open, setOpen] = useState<string[]>([]);
  const [views, setViews] = useState<Record<string, View>>({});
  const visible = open.filter(id => model.nodesMap.has(id));
  const available = model.nodes.filter(node => !visible.includes(node.id));
  const nameOf = (item: T) => language === 'ar' ? item.nameAr || item.name : item.name;
  const breadcrumb = (id: string) => formatBreadcrumb(id, model.nodesMap, language);
  const candidate = available.some(node => node.id === selected) ? selected : '';

  const transferDisabled = !transfer || transfer.disabled || saving;
  const targets = draft ? visible.filter(id => id !== draft.sourceNodeId && !transfer?.policy.blockedNodeIds.has(id)) : [];
  const currentRow = draft ? locationInventoryRows(model, draft.sourceNodeId).find(r => r.item.id === draft.itemId && r.allocation.id === draft.allocationId) : undefined;
  const draftValid = !!draft && !!currentRow && !!transfer && draft.scope === model.scope && visible.includes(draft.sourceNodeId) && currentRow.item.version === draft.version && canTransferPanelRow(currentRow.item, draft.sourceNodeId, transfer.policy) && targets.includes(draft.destinationNodeId) && Number.isInteger(draft.quantity) && draft.quantity >= 1 && draft.quantity <= currentRow.allocation.quantity;
  const chooseTransfer = (next: PanelTransferDraft) => { if (!transferDisabled) { setDraft(next); setError(false); } };
  function handleDragStart(event: DragStartEvent) {
    const source = event.active.data.current?.draft as PanelTransferDraft | undefined;
    const item = source && model.items.find(i => i.id === source.itemId);
    setDragLabel(item && source ? nameOf(item) + ' ×' + source.quantity : null);
  }
  function handleDrop(event: DragEndEvent) {
    setDragLabel(null);
    const source = event.active.data.current?.draft as PanelTransferDraft | undefined;
    if (!source || !event.over || typeof event.over.id !== 'string' || source.sourceNodeId === event.over.id || !visible.includes(event.over.id)) return;
    if (!transfer || transfer.policy.blockedNodeIds.has(event.over.id)) return;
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

  return <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={handleDragStart} onDragCancel={()=>setDragLabel(null)} onDragEnd={handleDrop}><section className="rounded-2xl border border-border-hairline bg-surface p-3 space-y-3" aria-label={t.title}>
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
        setOpen(ids => openLocationPanel(ids.filter(id => model.nodesMap.has(id)), candidate, model.nodesMap));
        setSelected('');
      }}>{t.open}</Button>
    </div>
    {draft && <form onSubmit={submitTransfer} className="rounded-xl border border-accent bg-surface p-3 space-y-2">
      <p className="font-semibold">{m.move}: {currentRow ? nameOf(currentRow.item) : draft.itemId} · {breadcrumb(draft.sourceNodeId)}</p>
      <Select aria-label={m.target} value={targets.includes(draft.destinationNodeId) ? draft.destinationNodeId : ''} disabled={saving} onChange={e => setDraft({...draft, destinationNodeId: e.target.value})}>
        <option value="">{m.target}</option>
        {targets.map(id => <option key={id} value={id}>{breadcrumb(id)}</option>)}
      </Select>
      <Input aria-label={m.quantity} type="number" min={1} max={currentRow?.allocation.quantity ?? 1} step={1} required value={draft.quantity} disabled={saving} onChange={e => setDraft({...draft, quantity: Number(e.target.value)})}/>
      {(error || !currentRow || currentRow.item.version !== draft.version) && <p role="alert" className="text-sm text-red-600">{m.unavailable}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={transferDisabled || !draftValid}>{m.confirm}</Button>
        <Button type="button" variant="outline" disabled={saving} onClick={() => setDraft(null)}>{m.cancel}</Button>
      </div>
    </form>}
    <div className="grid gap-3 lg:grid-cols-2">
      {visible.map(id => {
        const rows = locationInventoryRows(model, id);
        const view = views[id] ?? 'grid';
        return <DropPanel key={id} id={id} label={breadcrumb(id)} disabled={transferDisabled || !!transfer?.policy.blockedNodeIds.has(id)}>
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-sm break-words">{breadcrumb(id)}</h3>
            <Button type="button" size="sm" variant="outline" aria-label={t.close + ' ' + breadcrumb(id)} onClick={() => {
              setOpen(ids => ids.filter(value => value !== id));
              setViews(previous => { const next = {...previous}; delete next[id]; return next; });
            }}>{t.close}</Button>
          </header>
          <div className="flex flex-wrap gap-1">
            {(['grid', 'compact', 'list'] as const).map(mode => <Button key={mode} type="button" size="sm" variant={view === mode ? 'primary' : 'ghost'} aria-pressed={view === mode} onClick={() => setViews(previous => ({...previous, [id]: mode}))}>{t[mode]}</Button>)}
          </div>
          {!rows.length ? <p className="text-sm text-ink-muted">{t.empty}</p> : <div className={layouts[view]}>
            {rows.map(({item, allocation}) => {
              const source: PanelTransferDraft = { scope: model.scope, itemId: item.id, version: item.version, allocationId: allocation.id, sourceNodeId: id, destinationNodeId: '', quantity: allocation.quantity };
              const movable = !!transfer && canTransferPanelRow(item, id, transfer.policy) && visible.some(other => other !== id && !transfer.policy.blockedNodeIds.has(other));
              return <div key={JSON.stringify([item.id, allocation.id])} className="rounded-lg border border-border-hairline bg-surface p-2 min-w-0">
              <Link to={'/items/' + item.id} className={view === 'list' ? 'flex items-center gap-2' : 'block'}>
              <div className={view === 'list' ? 'w-14 h-14 shrink-0' : 'aspect-square w-full'}>{renderPhoto(item, nameOf(item))}</div>
              <div className="min-w-0 text-sm">
                <p className="font-medium break-words">{nameOf(item)}</p>
                <p className="tabular-nums text-ink-muted">×{allocation.quantity}</p>
              </div>
              </Link>
              {movable && <MoveHandle draft={source} disabled={transferDisabled} label={m.move} accessibleName={m.drag + ': ' + nameOf(item)} onChoose={() => chooseTransfer(source)}/>}
              </div>;
            })}
          </div>}
        </DropPanel>;
      })}
    </div>
  </section><DragOverlay>{dragLabel && <div className="rounded-lg bg-surface border border-accent px-3 py-2 shadow-lg text-sm text-ink">{dragLabel}</div>}</DragOverlay></DndContext>;
}
