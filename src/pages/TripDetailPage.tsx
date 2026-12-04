import { useMemo, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  GripVertical,
  Luggage,
  Plus,
  RotateCcw,
  ShoppingBag,
  SkipForward,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PhotoSurface } from '../components/items/PhotoSurface';
import { Button } from '../components/ui/button';
import { Input, Select } from '../components/ui/input';
import {
  addBagToTrip,
  addPackingEntry,
  applyTemplateToTrip,
  db,
  saveTripAsTemplate,
  updatePackingEntryState,
} from '../db/dexie';
import { buildNodesMap, formatBreadcrumb } from '../domain/containment';
import type { Belonging, ContainmentNode, PackingEntry, TripBag } from '../domain/types';
import { cn, formatLocalizedDay, getLocalizedName } from '../lib/utils';
import { useAppStore } from '../store/useAppStore';

function DraggablePackingItem({
  entry,
  belonging,
  nodesMap,
  bags,
  onPackIntoBag,
  onSkip,
  onUnpackToPending,
}: {
  entry: PackingEntry;
  belonging?: Belonging;
  nodesMap: Map<string, ContainmentNode>;
  bags: TripBag[];
  onPackIntoBag: (entryId: string, bagId: string) => void;
  onSkip: (entryId: string) => void;
  onUnpackToPending?: (entryId: string) => void;
}) {
  const { t } = useTranslation();
  const { language } = useAppStore();
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: entry.id,
  });

  const style = {
    transform: CSS.Translate.toString(transform),
  };

  const title = belonging ? getLocalizedName(belonging, language) : entry.customName || 'Item';
  const currentAllocNodeId = belonging?.allocations.find((a) => a.state === 'stored')?.nodeId;
  const currentPath = currentAllocNodeId
    ? formatBreadcrumb(currentAllocNodeId, nodesMap, language)
    : undefined;

  return (
    <div
      ref={setNodeRef}
      data-packing-entry={entry.id}
      style={style}
      className={cn(
        'rounded-xl border border-border-hairline bg-surface p-3 space-y-2.5 transition-shadow',
        isDragging && 'opacity-70 shadow-lg ring-2 ring-accent z-20',
      )}
    >
      <div className="flex items-start gap-2.5">
        <button
          type="button"
          {...listeners}
          {...attributes}
          aria-label="Drag to bag"
          className="mt-0.5 p-1 text-ink-muted hover:text-ink cursor-grab active:cursor-grabbing touch-none"
        >
          <GripVertical className="w-4 h-4" />
        </button>

        {belonging && (
          <PhotoSurface
            src={belonging.photos[0]?.thumbUrl}
            alt={title}
            category={belonging.category}
            className="h-10 w-10 rounded-lg shrink-0 border border-border-hairline"
            iconClassName="w-4 h-4"
          />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-semibold text-ink truncate">
              {title}
              {entry.quantity > 1 && (
                <span className="ms-1 font-mono text-xs text-ink-muted tabular-nums">
                  ×{entry.quantity}
                </span>
              )}
            </p>
            {entry.needsPurchase && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 shrink-0">
                <ShoppingBag className="w-3 h-3" />
                <span>{t('trips.needsPurchase')}</span>
              </span>
            )}
          </div>

          {currentPath && entry.state !== 'packed' && (
            <p className="mt-0.5 text-xs text-ink-muted truncate">
              {t('trips.missingNotice', { path: currentPath })}
            </p>
          )}
        </div>
      </div>

      {/* Tap-based accessible packing control (works effortlessly on mobile & desktop) */}
      <div className="flex flex-wrap items-center gap-1.5 ps-7">
        {entry.state !== 'packed' &&
          bags.map((bag) => {
            const bagNode = nodesMap.get(bag.containerNodeId);
            const bagLabel = bagNode ? getLocalizedName(bagNode, language) : bag.label;
            return (
              <button
                key={bag.id}
                type="button"
                onClick={() => onPackIntoBag(entry.id, bag.id)}
                className="min-h-[34px] rounded-lg bg-accent-soft px-2.5 text-xs font-medium text-accent hover:bg-accent hover:text-accent-ink transition-colors cursor-pointer"
              >
                + {bagLabel}
              </button>
            );
          })}

        {entry.state === 'planned' && (
          <button
            type="button"
            onClick={() => onSkip(entry.id)}
            aria-label={t('trips.stateSkipped')}
            className="min-h-[34px] rounded-lg px-2 text-xs text-ink-muted hover:text-ink hover:bg-surface-subtle inline-flex items-center gap-1 cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
            <span>{t('trips.stateSkipped')}</span>
          </button>
        )}

        {entry.state === 'packed' && onUnpackToPending && (
          <button
            type="button"
            onClick={() => onUnpackToPending(entry.id)}
            className="min-h-[34px] rounded-lg px-2.5 text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-subtle inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('trips.stateUnpacked')}</span>
          </button>
        )}
      </div>
    </div>
  );
}

function BagDropZone({
  bag,
  entries,
  belongingsMap,
  nodesMap,
  allBags,
  onPackIntoBag,
  onSkip,
  onUnpackToPending,
}: {
  bag: TripBag;
  entries: PackingEntry[];
  belongingsMap: Map<string, Belonging>;
  nodesMap: Map<string, ContainmentNode>;
  allBags: TripBag[];
  onPackIntoBag: (entryId: string, bagId: string) => void;
  onSkip: (entryId: string) => void;
  onUnpackToPending: (entryId: string) => void;
}) {
  const { t } = useTranslation();
  const { language } = useAppStore();
  const { setNodeRef, isOver } = useDroppable({ id: `bag:${bag.id}` });
  const bagNode = nodesMap.get(bag.containerNodeId);
  const bagLabel = bagNode ? getLocalizedName(bagNode, language) : bag.label;

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'rounded-2xl border p-4 space-y-3 transition-colors',
        isOver
          ? 'border-accent bg-accent-soft/40'
          : 'border-border-hairline bg-surface',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <Link
          to={`/locations/${bag.containerNodeId}`}
          className="inline-flex items-center gap-2 text-sm font-semibold text-ink hover:text-accent transition-colors"
        >
          <Luggage className="w-4 h-4 text-accent" />
          <span>{bagLabel}</span>
        </Link>
        <span className="font-mono text-xs text-ink-muted tabular-nums">
          {t('common.itemsCount', { count: entries.length })}
        </span>
      </div>

      {entries.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border-hairline p-4 text-center text-xs text-ink-muted">
          {t('trips.dragHint')}
        </p>
      ) : (
        <div className="space-y-2">
          {entries.map((entry) => (
            <DraggablePackingItem
              key={entry.id}
              entry={entry}
              belonging={entry.belongingId ? belongingsMap.get(entry.belongingId) : undefined}
              nodesMap={nodesMap}
              bags={allBags}
              onPackIntoBag={onPackIntoBag}
              onSkip={onSkip}
              onUnpackToPending={onUnpackToPending}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function TripDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { activeSpaceId, language, activeUserName } = useAppStore();

  const [tab, setTab] = useState<'pack' | 'unpack'>('pack');
  const [selectedBelongingId, setSelectedBelongingId] = useState('');
  const [customItemName, setCustomItemName] = useState('');
  const [customNeedsPurchase, setCustomNeedsPurchase] = useState(false);
  const [addBagNodeId, setAddBagNodeId] = useState('');
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);
  const [packingError,setPackingError]=useState(false);
  const [returnSpotByEntry, setReturnSpotByEntry] = useState<Record<string, string>>({});

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const trip = useLiveQuery(() => (id ? db.trips.get(id) : undefined), [id]);
  const nodes =
    useLiveQuery(
      () => db.nodes.where('spaceId').equals(activeSpaceId).filter((n) => !n.deletedAt).toArray(),
      [activeSpaceId],
    ) ?? [];
  const belongings =
    useLiveQuery(
      () =>
        db.belongings
          .where('spaceId')
          .equals(activeSpaceId)
          .filter((b) => !b.deletedAt)
          .toArray(),
      [activeSpaceId],
    ) ?? [];
  const templates =
    useLiveQuery(
      () => db.packingTemplates.where('spaceId').equals(activeSpaceId).toArray(),
      [activeSpaceId],
    ) ?? [];

  const nodesMap = useMemo(() => buildNodesMap(nodes), [nodes]);
  const belongingsMap = useMemo(() => new Map(belongings.map((b) => [b.id, b])), [belongings]);

  if (!trip || trip.deletedAt) {
    return (
      <div className="rounded-2xl border border-border-hairline bg-surface p-8 text-center">
        <p className="text-base font-semibold text-ink">{t('common.noResults')}</p>
        <Button asChild variant="secondary" className="mt-4">
          <Link to="/trips">{t('common.back')}</Link>
        </Button>
      </div>
    );
  }

  const pendingEntries = trip.entries.filter((e) => e.state === 'planned' || e.state === 'unpacked');
  const packedEntries = trip.entries.filter((e) => e.state === 'packed');
  const skippedEntries = trip.entries.filter((e) => e.state === 'skipped');
  const activeCount = pendingEntries.length + packedEntries.length;
  const pct = activeCount > 0 ? Math.round((packedEntries.length / activeCount) * 100) : 0;

  const availableBagsToAdd = nodes.filter(
    (n) =>
      (n.kind === 'container' || n.isReusableBag) &&
      !trip.bags.some((b) => b.containerNodeId === n.id),
  );

  const changePacking=async(input:Parameters<typeof updatePackingEntryState>[0])=>{setPackingError(false);try{await updatePackingEntryState(input);}catch{setPackingError(true);}};
  const handlePackIntoBag = async (entryId: string, bagId: string) => {
    await changePacking({
      tripId: trip.id,
      entryId,
      nextState: 'packed',
      tripBagId: bagId,
      movedByName: activeUserName,
    });
  };

  const handleSkip = async (entryId: string) => {
    await changePacking({
      tripId: trip.id,
      entryId,
      nextState: 'skipped',
      movedByName: activeUserName,
    });
  };

  const handleUnpackItem = async (entry: PackingEntry, destNodeId?: string | null) => {
    await changePacking({
      tripId: trip.id,
      entryId: entry.id,
      nextState: 'unpacked',
      returnToNodeId: destNodeId ?? entry.previousNodeId ?? null,
      movedByName: activeUserName,
    });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const overId = event.over?.id?.toString();
    const entryId = event.active.id.toString();
    if (!overId) return;
    if (overId.startsWith('bag:')) {
      const bagId = overId.slice(4);
      void handlePackIntoBag(entryId, bagId);
    }
  };

  const handleAddInventoryItem = async () => {
    if (!selectedBelongingId) return;
    const b = belongingsMap.get(selectedBelongingId);
    const prevNode = b?.allocations.find((a) => a.state === 'stored')?.nodeId ?? null;
    await addPackingEntry(trip.id, {
      belongingId: selectedBelongingId,
      quantity: 1,
      previousNodeId: prevNode,
    });
    setSelectedBelongingId('');
  };

  const handleAddCustomItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customItemName.trim()) return;
    await addPackingEntry(trip.id, {
      customName: customItemName.trim(),
      quantity: 1,
      needsPurchase: customNeedsPurchase,
    });
    setCustomItemName('');
    setCustomNeedsPurchase(false);
  };

  const handleSaveTemplate = async () => {
    await saveTripAsTemplate(trip.id, `${trip.name} Template`);
    setTemplateNotice(t('trips.templateSaved'));
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/trips')}
          className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          <span>{t('trips.title')}</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void handleSaveTemplate()}>
            <BookmarkPlus className="w-4 h-4" />
            <span>{t('trips.saveTemplate')}</span>
          </Button>
          {templates.length > 0 && (
            <Select
              aria-label={t('trips.applyTemplate')}
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  void applyTemplateToTrip(trip.id, e.target.value);
                  e.target.value = '';
                }
              }}
              className="w-auto min-h-[38px] text-xs"
            >
              <option value="">{t('trips.applyTemplate')}...</option>
              {templates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name}
                </option>
              ))}
            </Select>
          )}
        </div>
      </div>

      {packingError&&<p role="alert" className="rounded-xl border border-border-hairline p-3 text-sm">{language==='ar'?'تعذر تحديث التعبئة. تحقق من الكمية والموقع والحقيبة؛ لم تُحفظ العملية.':'Packing update rejected. Check quantity, location and bag; the operation was not saved.'}</p>}
      {templateNotice && (
        <p role="status" className="rounded-xl bg-accent-soft px-4 py-2.5 text-xs font-medium text-accent">
          {templateNotice}
        </p>
      )}

      {/* Trip Summary & Progress */}
      <section className="rounded-2xl border border-border-hairline bg-surface p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              {getLocalizedName(trip, language)}
            </h1>
            <p className="mt-1 text-sm text-ink-muted tabular-nums">
              {language === 'ar' ? trip.destinationAr || trip.destination : trip.destination}
              <span className="mx-1.5" aria-hidden="true">·</span>
              {formatLocalizedDay(trip.departureDate, language)}
              {trip.returnDate ? ` — ${formatLocalizedDay(trip.returnDate, language)}` : ''}
              {trip.travelers.length > 0 && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{trip.travelers.join(', ')}</span>
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-surface-subtle self-start">
            <button
              type="button"
              onClick={() => setTab('pack')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium cursor-pointer ${
                tab === 'pack' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t('trips.packingBoard')}
            </button>
            <button
              type="button"
              onClick={() => setTab('unpack')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium cursor-pointer ${
                tab === 'unpack' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t('trips.unpackWorkflow')} ({packedEntries.length})
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-ink-muted tabular-nums">
            <span>{t('home.packedSummary', { packed: packedEntries.length, total: activeCount })}</span>
            <span>{pct}%</span>
          </div>
          <div className="h-2.5 rounded-full bg-surface-subtle overflow-hidden">
            <div
              className="h-full bg-accent rounded-full transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="text-xs text-ink-muted">{t('trips.packedUpdatesLocation')}</p>
        </div>
      </section>

      {tab === 'pack' ? (
        <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Pending Packing List Column */}
            <section className="lg:col-span-5 rounded-2xl border border-border-hairline bg-surface p-4 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-ink">
                  {t('trips.pendingList')} ({pendingEntries.length})
                </h2>
              </div>

              {/* Add from Inventory */}
              <div className="flex gap-2">
                <Select
                  aria-label={t('trips.addFromInventory')}
                  value={selectedBelongingId}
                  onChange={(e) => setSelectedBelongingId(e.target.value)}
                >
                  <option value="">{t('trips.addFromInventory')}...</option>
                  {belongings
                    .filter((b) => !b.isContainer)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {getLocalizedName(b, language)}
                      </option>
                    ))}
                </Select>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!selectedBelongingId}
                  onClick={() => void handleAddInventoryItem()}
                >
                  <Plus className="w-4 h-4" />
                </Button>
              </div>

              {/* Add Unregistered Checklist Entry */}
              <form onSubmit={handleAddCustomItem} className="space-y-2">
                <div className="flex gap-2">
                  <Input
                    value={customItemName}
                    onChange={(e) => setCustomItemName(e.target.value)}
                    placeholder={t('trips.customItemPlaceholder')}
                    aria-label={t('trips.addCustomItem')}
                  />
                  <Button type="submit" variant="outline" disabled={!customItemName.trim()}>
                    {t('common.add')}
                  </Button>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-ink-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={customNeedsPurchase}
                    onChange={(e) => setCustomNeedsPurchase(e.target.checked)}
                    className="h-3.5 w-3.5 accent-accent"
                  />
                  <span>{t('trips.needsPurchase')}</span>
                </label>
              </form>

              <div className="space-y-2.5 pt-2 border-t border-border-hairline">
                {pendingEntries.length === 0 ? (
                  <p className="text-sm text-ink-muted text-center py-4">
                    <Check className="w-5 h-5 mx-auto mb-1 text-accent" />
                    {t('home.packedSummary', { packed: packedEntries.length, total: activeCount })}
                  </p>
                ) : (
                  pendingEntries.map((entry) => (
                    <DraggablePackingItem
                      key={entry.id}
                      entry={entry}
                      belonging={entry.belongingId ? belongingsMap.get(entry.belongingId) : undefined}
                      nodesMap={nodesMap}
                      bags={trip.bags}
                      onPackIntoBag={(entryId, bagId) => void handlePackIntoBag(entryId, bagId)}
                      onSkip={(entryId) => void handleSkip(entryId)}
                    />
                  ))
                )}
              </div>

              {skippedEntries.length > 0 && (
                <div className="pt-3 border-t border-border-hairline space-y-1.5">
                  <p className="text-xs font-medium text-ink-muted">
                    {t('trips.stateSkipped')} ({skippedEntries.length})
                  </p>
                  {skippedEntries.map((e) => {
                    const b = e.belongingId ? belongingsMap.get(e.belongingId) : undefined;
                    return (
                      <div key={e.id} className="flex items-center justify-between text-xs text-ink-muted">
                        <span className="line-through">
                          {b ? getLocalizedName(b, language) : e.customName}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void changePacking({
                              tripId: trip.id,
                              entryId: e.id,
                              nextState: 'planned',
                              movedByName: activeUserName,
                            })
                          }
                          className="text-accent hover:underline cursor-pointer"
                        >
                          {t('common.add')}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Bags Columns */}
            <section className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-ink">{t('trips.bagsTitle')}</h2>
                {availableBagsToAdd.length > 0 && (
                  <div className="flex items-center gap-2">
                    <Select
                      aria-label={t('trips.addBag')}
                      value={addBagNodeId}
                      onChange={(e) => setAddBagNodeId(e.target.value)}
                      className="w-auto min-h-[38px] text-xs"
                    >
                      <option value="">{t('trips.addBag')}...</option>
                      {availableBagsToAdd.map((n) => (
                        <option key={n.id} value={n.id}>
                          {getLocalizedName(n, language)}
                        </option>
                      ))}
                    </Select>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={!addBagNodeId}
                      onClick={async () => {
                        await addBagToTrip(trip.id, addBagNodeId);
                        setAddBagNodeId('');
                      }}
                    >
                      {t('common.add')}
                    </Button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {trip.bags.map((bag) => (
                  <BagDropZone
                    key={bag.id}
                    bag={bag}
                    entries={packedEntries.filter((e) => e.tripBagId === bag.id)}
                    belongingsMap={belongingsMap}
                    nodesMap={nodesMap}
                    allBags={trip.bags}
                    onPackIntoBag={(entryId, bagId) => void handlePackIntoBag(entryId, bagId)}
                    onSkip={(entryId) => void handleSkip(entryId)}
                    onUnpackToPending={(entryId) => {
                      const found = trip.entries.find((e) => e.id === entryId);
                      if (found) void handleUnpackItem(found);
                    }}
                  />
                ))}
              </div>
            </section>
          </div>
        </DndContext>
      ) : (
        /* Post-Trip Unpacking Workflow */
        <section className="rounded-2xl border border-border-hairline bg-surface p-5 space-y-4">
          <h2 className="text-base font-semibold text-ink">{t('trips.unpackWorkflow')}</h2>
          {packedEntries.length === 0 ? (
            <p className="text-sm text-ink-muted py-4">{t('items.noItemsInside')}</p>
          ) : (
            <div className="divide-y divide-border-hairline">
              {packedEntries.map((entry) => {
                const b = entry.belongingId ? belongingsMap.get(entry.belongingId) : undefined;
                const title = b ? getLocalizedName(b, language) : entry.customName || 'Item';
                const prevPath = entry.previousNodeId
                  ? formatBreadcrumb(entry.previousNodeId, nodesMap, language)
                  : null;
                const selectedReturn = returnSpotByEntry[entry.id] ?? entry.previousNodeId ?? '';

                return (
                  <div
                    key={entry.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">{title}</p>
                      {prevPath && (
                        <p className="text-xs text-ink-muted mt-0.5">
                          {t('trips.returnToPrevious')}: {prevPath}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {b && (
                        <Select
                          aria-label={t('trips.chooseReturnSpot')}
                          value={selectedReturn}
                          onChange={(e) =>
                            setReturnSpotByEntry((prev) => ({ ...prev, [entry.id]: e.target.value }))
                          }
                          className="w-auto max-w-[220px] min-h-[38px] text-xs"
                        >
                          <option value="">{t('trips.chooseReturnSpot')}</option>
                          {nodes.map((n) => (
                            <option key={n.id} value={n.id}>
                              {formatBreadcrumb(n.id, nodesMap, language)}
                            </option>
                          ))}
                        </Select>
                      )}
                      <Button
                        size="sm"
                        onClick={() => void handleUnpackItem(entry, selectedReturn || null)}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{t('trips.stateUnpacked')}</span>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
