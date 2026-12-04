import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  ArrowRightLeft,
  Box,
  Camera,
  FolderOpen,
  Plus,
  QrCode,
  Star,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ItemCard } from '../components/items/ItemCard';
import { MoveBelongingDialog } from '../components/items/MoveBelongingDialog';
import { PhotoSurface } from '../components/items/PhotoSurface';
import { QrLabelDialog } from '../components/items/QrLabelDialog';
import { BreadcrumbTrail } from '../components/locations/BreadcrumbTrail';
import { CreateLocationDialog } from '../components/locations/CreateLocationDialog';
import { Button } from '../components/ui/button';
import { Dialog, DialogContent } from '../components/ui/dialog';
import { Select } from '../components/ui/input';
import { db, moveNodeContainer, toggleFavoriteNode } from '../db/dexie';
import {
  buildNodesMap,
  formatBreadcrumb,
  getValidParentOptions,
} from '../domain/containment';
import type { Belonging } from '../domain/types';
import { getLocalizedName } from '../lib/utils';
import { useAppStore } from '../store/useAppStore';

export function LocationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { activeSpaceId, language, activeUserName } = useAppStore();

  const [createSubOpen, setCreateSubOpen] = useState(false);
  const [moveNodeOpen, setMoveNodeOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [newParentId, setNewParentId] = useState<string>('');
  const [moveError, setMoveError] = useState<string | null>(null);
  const [movingItem, setMovingItem] = useState<Belonging | null>(null);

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

  const nodesMap = useMemo(() => buildNodesMap(nodes), [nodes]);
  const node = id ? nodesMap.get(id) : undefined;

  const validParents = useMemo(
    () => (node ? getValidParentOptions(node.id, nodes) : []),
    [node, nodes],
  );

  if (!node) {
    return (
      <div className="rounded-2xl border border-border-hairline bg-surface p-8 text-center">
        <p className="text-base font-semibold text-ink">{t('common.noResults')}</p>
        <Button asChild variant="secondary" className="mt-4">
          <Link to="/locations">{t('common.back')}</Link>
        </Button>
      </div>
    );
  }

  const displayName = getLocalizedName(node, language);
  const subLocations = nodes.filter((n) => n.parentId === node.id);
  const itemsHere = belongings.filter((b) =>
    b.allocations.some((a) => a.state === 'stored' && a.nodeId === node.id),
  );

  const openMoveNodeDialog = () => {
    setNewParentId(node.parentId ?? '');
    setMoveError(null);
    setMoveNodeOpen(true);
  };

  const handleMoveNode = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await moveNodeContainer({
        nodeId: node.id,
        expectedSpaceId: activeSpaceId,
        expectedVersion: node.version,
        newParentId: newParentId || null,
        movedByName: activeUserName,
      });
      setMoveNodeOpen(false);
    } catch (err) {
      setMoveError(err instanceof Error ? err.message : t('locations.cycleError'));
    }
  };

  return (
    <div className="space-y-6">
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
          <Button asChild>
            <Link to={`/capture?locationId=${node.id}`}>
              <Camera className="w-4 h-4" />
              <span>{t('nav.capture')}</span>
            </Link>
          </Button>
          <Button variant="outline" onClick={() => setCreateSubOpen(true)}>
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">{t('locations.addInside')}</span>
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label={t('locations.moveContainer')}
            onClick={openMoveNodeDialog}
          >
            <ArrowRightLeft className="w-4 h-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label={t('common.qrLabel')}
            onClick={() => setQrOpen(true)}
          >
            <QrCode className="w-4 h-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('locations.favorite')}
            onClick={() => void toggleFavoriteNode(node.id)}
            className={node.isFavorite ? 'text-amber-600 dark:text-amber-400' : ''}
          >
            <Star className="w-4 h-4" fill={node.isFavorite ? 'currentColor' : 'none'} />
          </Button>
        </div>
      </div>

      {/* Location Header */}
      <section className="rounded-2xl border border-border-hairline bg-surface p-5 flex flex-col sm:flex-row gap-5 items-start">
        {node.photoUrl && (
          <PhotoSurface
            src={node.photoUrl}
            alt={displayName}
            className="w-full sm:w-44 aspect-[4/3] rounded-xl shrink-0 border border-border-hairline"
          />
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <BreadcrumbTrail nodeId={node.id} nodesMap={nodesMap} lang={language} />
          <h1 className="text-2xl font-bold tracking-tight text-ink">{displayName}</h1>
          <p className="text-xs text-ink-muted tabular-nums">
            <span>{t(`locationTypes.${node.locationType}`)}</span>
            {node.kind === 'container' && (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="text-accent font-medium">{t('common.container')}</span>
              </>
            )}
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>{t('common.itemsCount', { count: itemsHere.length })}</span>
            {subLocations.length > 0 && (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{t('common.subLocationsCount', { count: subLocations.length })}</span>
              </>
            )}
          </p>
          {node.description && (
            <p className="text-sm text-ink-muted">{node.description}</p>
          )}
        </div>
      </section>

      {/* Nested Sub-Locations */}
      {subLocations.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-ink">{t('locations.subLocations')}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {subLocations.map((child) => (
              <Link
                key={child.id}
                to={`/locations/${child.id}`}
                className="group flex items-center gap-3 rounded-2xl border border-border-hairline bg-surface p-3.5 hover:border-accent/40 transition-colors"
              >
                {child.photoUrl ? (
                  <PhotoSurface
                    src={child.photoUrl}
                    alt={getLocalizedName(child, language)}
                    className="h-12 w-12 rounded-xl shrink-0"
                  />
                ) : (
                  <div className="h-12 w-12 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
                    {child.kind === 'container' ? (
                      <Box className="w-5 h-5" />
                    ) : (
                      <FolderOpen className="w-5 h-5" />
                    )}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink truncate group-hover:text-accent transition-colors">
                    {getLocalizedName(child, language)}
                  </p>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {t(`locationTypes.${child.locationType}`)}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Belongings stored here */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">{t('locations.contents')}</h2>
        {itemsHere.length === 0 ? (
          <div className="rounded-2xl border border-border-hairline bg-surface p-8 text-center">
            <p className="text-sm text-ink-muted">{t('items.noItemsInside')}</p>
            <Button asChild variant="secondary" className="mt-3">
              <Link to={`/capture?locationId=${node.id}`}>{t('nav.capture')}</Link>
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {itemsHere.map((item) => (
              <ItemCard
                key={item.id}
                belonging={item}
                nodesMap={nodesMap}
                onQuickMove={setMovingItem}
              />
            ))}
          </div>
        )}
      </section>

      <CreateLocationDialog
        open={createSubOpen}
        onOpenChange={setCreateSubOpen}
        spaceId={activeSpaceId}
        nodes={nodes}
        defaultParentId={node.id}
      />

      <Dialog open={moveNodeOpen} onOpenChange={setMoveNodeOpen}>
        <DialogContent title={`${t('locations.moveContainer')}: ${displayName}`}>
          <form onSubmit={handleMoveNode} className="space-y-4">
            <div>
              <label htmlFor="move-node-parent" className="block text-sm font-medium text-ink mb-1.5">
                {t('locations.parentLocation')}
              </label>
              <Select
                id="move-node-parent"
                value={newParentId}
                onChange={(e) => setNewParentId(e.target.value)}
              >
                <option value="">{t('locations.topLevel')}</option>
                {validParents.map((p) => (
                  <option key={p.id} value={p.id}>
                    {formatBreadcrumb(p.id, nodesMap, language)}
                  </option>
                ))}
              </Select>
            </div>
            {moveError && (
              <p role="alert" className="text-sm text-red-700 dark:text-red-400">
                {moveError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setMoveNodeOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit">{t('moveDialog.confirmMove')}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <QrLabelDialog
        open={qrOpen}
        onOpenChange={setQrOpen}
        title={displayName}
        subtitle={formatBreadcrumb(node.id, nodesMap, language)}
        urlPath={`/locations/${node.id}`}
      />

      <MoveBelongingDialog
        belonging={movingItem}
        nodes={nodes}
        open={Boolean(movingItem)}
        onOpenChange={(open) => !open && setMovingItem(null)}
      />
    </div>
  );
}
