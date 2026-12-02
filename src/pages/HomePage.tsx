import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight,
  FolderOpen,
  History,
  Luggage,
  Search,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { ItemCard } from '../components/items/ItemCard';
import { MoveBelongingDialog } from '../components/items/MoveBelongingDialog';
import { PhotoSurface } from '../components/items/PhotoSurface';
import { Button } from '../components/ui/button';
import { db } from '../db/dexie';
import { buildNodesMap, formatBreadcrumb, getDescendantIds } from '../domain/containment';
import type { Belonging } from '../domain/types';
import { formatLocalizedDate, formatLocalizedDay, getLocalizedName } from '../lib/utils';
import { isSupabaseConfigured } from '../services/supabase';
import { useAppStore } from '../store/useAppStore';

export function HomePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { activeSpaceId, language } = useAppStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [movingItem, setMovingItem] = useState<Belonging | null>(null);

  const space = useLiveQuery(() => db.spaces.get(activeSpaceId), [activeSpaceId]);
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
  const movements =
    useLiveQuery(
      () =>
        db.movements
          .where('spaceId')
          .equals(activeSpaceId)
          .reverse()
          .sortBy('movedAt')
          .then((list) => list.slice(0, 6)),
      [activeSpaceId],
    ) ?? [];
  const trips =
    useLiveQuery(
      () =>
        db.trips
          .where('spaceId')
          .equals(activeSpaceId)
          .filter((tr) => !tr.deletedAt)
          .toArray(),
      [activeSpaceId],
    ) ?? [];

  const nodesMap = useMemo(() => buildNodesMap(nodes), [nodes]);
  const belongingsMap = useMemo(
    () => new Map(belongings.map((b) => [b.id, b])),
    [belongings],
  );

  const quickLocations = useMemo(() => {
    const favorites = nodes.filter((n) => n.isFavorite);
    const others = nodes.filter((n) => !n.isFavorite && n.parentId === null);
    return [...favorites, ...others].slice(0, 4);
  }, [nodes]);

  const recentBelongings = useMemo(
    () =>
      [...belongings]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 6),
    [belongings],
  );

  const upcomingTrip = trips.find((tr) => tr.status !== 'returned') ?? trips[0];

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search');
  };

  return (
    <div className="space-y-8">
      {/* Hero Search Anchor */}
      <section className="space-y-4">
        <div>
          <p className="text-xs text-ink-muted">
            {space ? getLocalizedName(space, language) : ''}
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>{isSupabaseConfigured ? t('app.cloudMode') : t('app.localMode')}</span>
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-ink text-balance">
            {t('home.greeting')}
          </h1>
        </div>

        <form onSubmit={handleSearchSubmit} className="relative">
          <Search
            className="w-5 h-5 text-ink-muted absolute top-1/2 -translate-y-1/2 start-4 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('home.searchPlaceholder')}
            aria-label={t('nav.search')}
            className="w-full min-h-[52px] rounded-2xl border border-border-hairline bg-surface ps-12 pe-24 text-sm sm:text-base text-ink placeholder:text-ink-muted/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent shadow-xs"
          />
          <button
            type="submit"
            className="absolute top-1/2 -translate-y-1/2 end-2 min-h-[38px] rounded-xl bg-accent px-4 text-xs font-semibold text-accent-ink hover:bg-accent-hover transition-colors cursor-pointer"
          >
            {t('nav.search')}
          </button>
        </form>
      </section>

      {/* Quick Places */}
      {quickLocations.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">{t('home.quickLocations')}</h2>
            <Link
              to="/locations"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
            >
              <span>{t('home.viewAll')}</span>
              <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
            </Link>
          </div>
          <div
            className={`grid grid-cols-2 gap-3 ${
              quickLocations.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
            }`}
          >
            {quickLocations.map((loc) => {
              const subtreeIds = getDescendantIds(loc.id, nodes);
              subtreeIds.add(loc.id);
              const subtreeItemsCount = belongings.filter((b) =>
                b.allocations.some((a) => a.state === 'stored' && a.nodeId && subtreeIds.has(a.nodeId)),
              ).length;
              const childCount = nodes.filter((n) => n.parentId === loc.id).length;

              return (
                <Link
                  key={loc.id}
                  to={`/locations/${loc.id}`}
                  className="group flex items-center gap-3 rounded-2xl border border-border-hairline bg-surface p-3 hover:border-accent/40 transition-colors"
                >
                  {loc.photoUrl ? (
                    <PhotoSurface
                      src={loc.photoUrl}
                      alt={getLocalizedName(loc, language)}
                      className="h-12 w-12 rounded-xl shrink-0"
                    />
                  ) : (
                    <div className="h-12 w-12 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
                      <FolderOpen className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink truncate group-hover:text-accent transition-colors">
                      {getLocalizedName(loc, language)}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-muted truncate tabular-nums">
                      {subtreeItemsCount > 0
                        ? t('common.itemsCount', { count: subtreeItemsCount })
                        : t('common.subLocationsCount', { count: childCount })}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Main Responsive Split: Recent Belongings + Trip & Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        <section className="lg:col-span-2 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">{t('home.recentItems')}</h2>
            <Link
              to="/items"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
            >
              <span>{t('home.viewAll')}</span>
              <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
            </Link>
          </div>

          {recentBelongings.length === 0 ? (
            <div className="rounded-2xl border border-border-hairline bg-surface p-8 text-center">
              <p className="text-base font-semibold text-ink">{t('items.emptyTitle')}</p>
              <p className="mt-1 text-sm text-ink-muted">{t('items.emptySubtitle')}</p>
              <Button asChild className="mt-4">
                <Link to="/capture">{t('home.addFirstItem')}</Link>
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              {recentBelongings.map((item) => (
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

        {/* Secondary Column: Upcoming Trip + Recent Movement History */}
        <div className="space-y-6">
          {upcomingTrip && (
            <section className="rounded-2xl border border-border-hairline bg-surface p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-accent">
                  <Luggage className="w-4 h-4" />
                  <span>{t('home.upcomingTrip')}</span>
                </span>
                <span className="text-xs text-ink-muted tabular-nums">
                  {formatLocalizedDay(upcomingTrip.departureDate, language)}
                </span>
              </div>

              <div>
                <h2 className="text-lg font-semibold text-ink">
                  {getLocalizedName(upcomingTrip, language)}
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  {language === 'ar'
                    ? upcomingTrip.destinationAr || upcomingTrip.destination
                    : upcomingTrip.destination}
                  {upcomingTrip.travelers.length > 0 && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{upcomingTrip.travelers.join(', ')}</span>
                    </>
                  )}
                </p>
              </div>

              {(() => {
                const total = upcomingTrip.entries.filter((e) => e.state !== 'skipped').length;
                const packed = upcomingTrip.entries.filter((e) => e.state === 'packed').length;
                const pct = total > 0 ? Math.round((packed / total) * 100) : 0;
                return (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-ink-muted tabular-nums">
                      <span>{t('home.packedSummary', { packed, total })}</span>
                      <span>{pct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-surface-subtle overflow-hidden">
                      <div
                        className="h-full bg-accent rounded-full transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })()}

              <Button asChild variant="secondary" className="w-full">
                <Link to={`/trips/${upcomingTrip.id}`}>{t('home.openPackingBoard')}</Link>
              </Button>
            </section>
          )}

          <section className="rounded-2xl border border-border-hairline bg-surface p-5 space-y-3">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-ink-muted" />
              <h2 className="text-base font-semibold text-ink">{t('home.recentlyMoved')}</h2>
            </div>

            {movements.length === 0 ? (
              <p className="text-sm text-ink-muted py-2">{t('home.noRecentActivity')}</p>
            ) : (
              <ul className="divide-y divide-border-hairline">
                {movements.map((mov) => {
                  const item = belongingsMap.get(mov.belongingId);
                  if (!item) return null;
                  const toLabel =
                    mov.toState === 'stored'
                      ? formatBreadcrumb(mov.toNodeId, nodesMap, language)
                      : mov.toState === 'lent'
                        ? t('common.lentTo', { person: mov.lentTo || '—' })
                        : t('common.unknownLocation');

                  return (
                    <li key={mov.id} className="py-2.5 first:pt-0 last:pb-0">
                      <Link to={`/items/${item.id}`} className="block group">
                        <p className="text-sm font-medium text-ink group-hover:text-accent transition-colors truncate">
                          {getLocalizedName(item, language)}
                          {mov.quantity > 1 && (
                            <span className="ms-1 font-mono text-xs text-ink-muted tabular-nums">
                              ×{mov.quantity}
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-muted truncate">
                          {t('items.movedTo')}: {toLabel}
                        </p>
                        <p className="mt-0.5 text-[11px] text-ink-muted/80 tabular-nums">
                          {mov.movedByName} · {formatLocalizedDate(mov.movedAt, language)}
                        </p>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

      <MoveBelongingDialog
        belonging={movingItem}
        nodes={nodes}
        open={Boolean(movingItem)}
        onOpenChange={(open) => !open && setMovingItem(null)}
      />
    </div>
  );
}
