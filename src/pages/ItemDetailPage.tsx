import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  ArrowRightLeft,
  Box,
  History,
  MapPin,
  Pencil,
  QrCode,
  Trash2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ItemCard } from '../components/items/ItemCard';
import { MoveBelongingDialog } from '../components/items/MoveBelongingDialog';
import { PhotoSurface } from '../components/items/PhotoSurface';
import { QrLabelDialog } from '../components/items/QrLabelDialog';
import { BreadcrumbTrail } from '../components/locations/BreadcrumbTrail';
import { Button } from '../components/ui/button';
import { Dialog, DialogContent } from '../components/ui/dialog';
import { Input, Select, Textarea } from '../components/ui/input';
import { db, softDeleteBelonging, updateBelongingDetails } from '../db/dexie';
import { buildNodesMap, formatBreadcrumb } from '../domain/containment';
import type { BelongingCategory } from '../domain/types';
import { formatLocalizedDate, getLocalizedName } from '../lib/utils';
import { useAppStore } from '../store/useAppStore';

const CATEGORIES: BelongingCategory[] = [
  'keys',
  'electronics',
  'documents',
  'clothes',
  'travel',
  'tools',
  'kitchen',
  'health',
  'books',
  'other',
];

export function ItemDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { activeSpaceId, language } = useAppStore();

  const [moveOpen, setMoveOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const belonging = useLiveQuery(() => (id ? db.belongings.get(id) : undefined), [id]);
  const nodes =
    useLiveQuery(
      () => db.nodes.where('spaceId').equals(activeSpaceId).filter((n) => !n.deletedAt).toArray(),
      [activeSpaceId],
    ) ?? [];
  const allBelongings =
    useLiveQuery(
      () =>
        db.belongings
          .where('spaceId')
          .equals(activeSpaceId)
          .filter((b) => !b.deletedAt)
          .toArray(),
      [activeSpaceId],
    ) ?? [];
  const movements =
    useLiveQuery(
      () =>
        id
          ? db.movements
              .where('belongingId')
              .equals(id)
              .reverse()
              .sortBy('movedAt')
          : [],
      [id],
    ) ?? [];

  const nodesMap = useMemo(() => buildNodesMap(nodes), [nodes]);

  // Edit form state
  const [editName, setEditName] = useState('');
  const [editNameAr, setEditNameAr] = useState('');
  const [editCategory, setEditCategory] = useState<BelongingCategory>('other');
  const [editColor, setEditColor] = useState('');
  const [editOwner, setEditOwner] = useState('');
  const [editTags, setEditTags] = useState('');
  const [editNotes, setEditNotes] = useState('');

  if (!belonging || belonging.deletedAt) {
    return (
      <div className="rounded-2xl border border-border-hairline bg-surface p-8 text-center">
        <p className="text-base font-semibold text-ink">{t('common.noResults')}</p>
        <Button asChild variant="secondary" className="mt-4">
          <Link to="/items">{t('common.back')}</Link>
        </Button>
      </div>
    );
  }

  const displayName = getLocalizedName(belonging, language);
  const primaryPhoto = belonging.photos[0]?.dataUrl || belonging.photos[0]?.thumbUrl;

  const containedItems = belonging.containerNodeId
    ? allBelongings.filter((b) =>
        b.allocations.some((a) => a.nodeId === belonging.containerNodeId && a.state === 'stored'),
      )
    : [];

  const openEditDialog = () => {
    setEditName(belonging.name);
    setEditNameAr(belonging.nameAr ?? '');
    setEditCategory(belonging.category);
    setEditColor(belonging.color ?? '');
    setEditOwner(belonging.ownerLabel ?? '');
    setEditTags(belonging.tags.join(', '));
    setEditNotes(belonging.notes ?? '');
    setEditOpen(true);
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;
    await updateBelongingDetails(belonging.id, {
      name: editName.trim(),
      nameAr: editNameAr.trim() || undefined,
      category: editCategory,
      color: editColor.trim() || undefined,
      ownerLabel: editOwner.trim() || undefined,
      tags: editTags
        .split(/[,،]/)
        .map((s) => s.trim())
        .filter(Boolean),
      notes: editNotes.trim() || undefined,
    });
    setEditOpen(false);
  };

  const handleDelete = async () => {
    await softDeleteBelonging(belonging.id);
    navigate('/items');
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          <span>{t('common.back')}</span>
        </button>

        <div className="flex items-center gap-2">
          <Button variant="primary" onClick={() => setMoveOpen(true)}>
            <ArrowRightLeft className="w-4 h-4" />
            <span>{t('common.move')}</span>
          </Button>
          <Button variant="outline" size="icon" aria-label={t('common.edit')} onClick={openEditDialog}>
            <Pencil className="w-4 h-4" />
          </Button>
          <Button variant="outline" size="icon" aria-label={t('common.qrLabel')} onClick={() => setQrOpen(true)}>
            <QrCode className="w-4 h-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('common.delete')}
            onClick={() => setDeleteConfirmOpen(true)}
            className="text-red-700 hover:text-red-800 dark:text-red-400"
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Main Item Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Photo Column */}
        <div className="lg:col-span-5 space-y-3">
          <PhotoSurface
            src={primaryPhoto}
            alt={displayName}
            category={belonging.category}
            className="aspect-[4/3] w-full rounded-2xl border border-border-hairline"
            iconClassName="w-12 h-12"
          />
          {belonging.photos.length > 1 && (
            <div className="grid grid-cols-4 gap-2">
              {belonging.photos.map((ph) => (
                <PhotoSurface
                  key={ph.id}
                  src={ph.thumbUrl || ph.dataUrl}
                  alt={displayName}
                  category={belonging.category}
                  className="aspect-square rounded-xl border border-border-hairline"
                />
              ))}
            </div>
          )}
        </div>

        {/* Details & Location Column */}
        <div className="lg:col-span-7 space-y-6">
          <div>
            <p className="text-xs text-ink-muted">
              <span>{t(`categories.${belonging.category}`)}</span>
              {belonging.color && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{belonging.color}</span>
                </>
              )}
              {belonging.ownerLabel && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>
                    {t('common.owner')}: {belonging.ownerLabel}
                  </span>
                </>
              )}
              {belonging.isContainer && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className="text-accent font-medium">{t('common.container')}</span>
                </>
              )}
            </p>
            <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-ink">
              {displayName}
            </h1>
            {belonging.nameAr && language === 'en' && (
              <p className="mt-0.5 text-sm text-ink-muted">{belonging.nameAr}</p>
            )}
            {belonging.description && (
              <p className="mt-3 text-sm text-ink-muted leading-relaxed">{belonging.description}</p>
            )}
          </div>

          {/* Current Location(s) */}
          <section className="rounded-2xl border border-border-hairline bg-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink inline-flex items-center gap-2">
                <MapPin className="w-4 h-4 text-accent" />
                <span>{t('items.whereIsIt')}</span>
              </h2>
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                {t('common.quantity')}: {belonging.totalQuantity} {belonging.unit ?? ''}
              </span>
            </div>

            <div className="divide-y divide-border-hairline">
              {belonging.allocations.map((alloc) => (
                <div key={alloc.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    {alloc.state === 'stored' && alloc.nodeId ? (
                      <BreadcrumbTrail
                        nodeId={alloc.nodeId}
                        nodesMap={nodesMap}
                        lang={language}
                        className="text-sm"
                      />
                    ) : alloc.state === 'lent' ? (
                      <p className="text-sm font-medium text-amber-700 dark:text-amber-400">
                        {t('common.lentTo', { person: alloc.lentTo || '—' })}
                      </p>
                    ) : (
                      <p className="text-sm font-medium text-red-700 dark:text-red-400">
                        {t('common.unknownLocation')}
                      </p>
                    )}
                  </div>
                  {belonging.allocations.length > 1 && (
                    <span className="font-mono text-xs font-medium text-ink tabular-nums shrink-0">
                      ×{alloc.quantity}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Extra Metadata (clean unboxed text) */}
          {(belonging.tags.length > 0 || belonging.notes) && (
            <div className="space-y-2 text-sm">
              {belonging.tags.length > 0 && (
                <p className="text-xs text-ink-muted">
                  <span className="font-medium text-ink">{t('common.tags')}: </span>
                  {belonging.tags.join(' · ')}
                </p>
              )}
              {belonging.notes && (
                <p className="text-sm text-ink-muted">
                  <span className="font-medium text-ink">{t('common.notes')}: </span>
                  {belonging.notes}
                </p>
              )}
            </div>
          )}

          {/* If Movable Container: Items Inside */}
          {belonging.isContainer && belonging.containerNodeId && (
            <section className="rounded-2xl border border-border-hairline bg-surface p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink inline-flex items-center gap-2">
                  <Box className="w-4 h-4 text-accent" />
                  <span>{t('items.insideContainer')}</span>
                </h2>
                <Link
                  to={`/locations/${belonging.containerNodeId}`}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  {t('home.viewAll')}
                </Link>
              </div>
              {containedItems.length === 0 ? (
                <p className="text-sm text-ink-muted">{t('items.noItemsInside')}</p>
              ) : (
                <div>
                  {containedItems.map((child) => (
                    <ItemCard key={child.id} belonging={child} nodesMap={nodesMap} layout="row" />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Movement History Timeline */}
          <section className="rounded-2xl border border-border-hairline bg-surface p-5 space-y-4">
            <h2 className="text-sm font-semibold text-ink inline-flex items-center gap-2">
              <History className="w-4 h-4 text-ink-muted" />
              <span>{t('items.movementHistory')}</span>
            </h2>

            {movements.length === 0 ? (
              <p className="text-sm text-ink-muted">{t('items.noMovements')}</p>
            ) : (
              <ol className="space-y-4">
                {movements.map((mov) => {
                  const fromText =
                    mov.fromState === 'stored' && mov.fromNodeId
                      ? formatBreadcrumb(mov.fromNodeId, nodesMap, language)
                      : mov.fromState === 'lent'
                        ? t('common.lentTo', { person: mov.lentTo || '—' })
                        : t('common.unknownLocation');

                  const toText =
                    mov.toState === 'stored' && mov.toNodeId
                      ? formatBreadcrumb(mov.toNodeId, nodesMap, language)
                      : mov.toState === 'lent'
                        ? t('common.lentTo', { person: mov.lentTo || '—' })
                        : t('common.unknownLocation');

                  return (
                    <li
                      key={mov.id}
                      className="pb-4 border-b border-border-hairline last:pb-0 last:border-b-0 text-sm"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="font-medium text-ink">
                          {t('items.movedTo')}: {toText}
                        </p>
                        <span className="text-xs text-ink-muted tabular-nums">
                          {formatLocalizedDate(mov.movedAt, language)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {t('items.movedFrom')}: {fromText}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{t('items.movedBy', { name: mov.movedByName })}</span>
                        {mov.quantity > 1 && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">×{mov.quantity}</span>
                          </>
                        )}
                      </p>
                      {mov.note && (
                        <p className="mt-1 text-xs text-ink-muted italic">{mov.note}</p>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      </div>

      {/* Modals */}
      <MoveBelongingDialog
        belonging={belonging}
        nodes={nodes}
        open={moveOpen}
        onOpenChange={setMoveOpen}
      />

      <QrLabelDialog
        open={qrOpen}
        onOpenChange={setQrOpen}
        title={displayName}
        subtitle={
          belonging.allocations[0]?.nodeId
            ? formatBreadcrumb(belonging.allocations[0].nodeId, nodesMap, language)
            : undefined
        }
        urlPath={`/items/${belonging.id}`}
      />

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent title={t('items.editItem')}>
          <form onSubmit={handleEditSave} className="space-y-3.5">
            <div>
              <label htmlFor="edit-name" className="block text-sm font-medium text-ink mb-1">
                {t('capture.nameLabel')} *
              </label>
              <Input id="edit-name" value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
            <div>
              <label htmlFor="edit-name-ar" className="block text-sm font-medium text-ink mb-1">
                {t('capture.nameArLabel')}
              </label>
              <Input id="edit-name-ar" value={editNameAr} onChange={(e) => setEditNameAr(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-cat" className="block text-sm font-medium text-ink mb-1">
                  {t('common.category')}
                </label>
                <Select
                  id="edit-cat"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value as BelongingCategory)}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {t(`categories.${c}`)}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label htmlFor="edit-color" className="block text-sm font-medium text-ink mb-1">
                  {t('common.color')}
                </label>
                <Input id="edit-color" value={editColor} onChange={(e) => setEditColor(e.target.value)} />
              </div>
            </div>
            <div>
              <label htmlFor="edit-owner" className="block text-sm font-medium text-ink mb-1">
                {t('common.owner')}
              </label>
              <Input id="edit-owner" value={editOwner} onChange={(e) => setEditOwner(e.target.value)} />
            </div>
            <div>
              <label htmlFor="edit-tags" className="block text-sm font-medium text-ink mb-1">
                {t('common.tags')}
              </label>
              <Input id="edit-tags" value={editTags} onChange={(e) => setEditTags(e.target.value)} />
            </div>
            <div>
              <label htmlFor="edit-notes" className="block text-sm font-medium text-ink mb-1">
                {t('common.notes')}
              </label>
              <Textarea id="edit-notes" value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setEditOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit">{t('common.save')}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent title={t('common.confirmDelete')} description={displayName}>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setDeleteConfirmOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="destructive" onClick={() => void handleDelete()}>
              {t('common.delete')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
