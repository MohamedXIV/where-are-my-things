import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, LayoutGrid, List } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ItemCard } from '../components/items/ItemCard';
import { MoveBelongingDialog } from '../components/items/MoveBelongingDialog';
import { Button } from '../components/ui/button';
import { Select } from '../components/ui/input';
import { db } from '../db/dexie';
import { buildNodesMap } from '../domain/containment';
import type { Belonging, BelongingCategory } from '../domain/types';
import { getLocalizedName } from '../lib/utils';
import { useAppStore } from '../store/useAppStore';

type FilterTab = 'all' | 'containers' | 'lent' | 'unknown';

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

export function ItemsPage() {
  const { t } = useTranslation();
  const { activeSpaceId, language } = useAppStore();

  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'name'>('recent');
  const [viewMode, setViewMode] = useState<'grid' | 'row'>('grid');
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

  const filtered = useMemo(() => {
    return belongings
      .filter((b) => {
        if (filterTab === 'containers' && !b.isContainer) return false;
        if (filterTab === 'lent' && !b.allocations.some((a) => a.state === 'lent')) return false;
        if (filterTab === 'unknown' && !b.allocations.some((a) => a.state === 'unknown')) return false;
        if (categoryFilter !== 'all' && b.category !== categoryFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'name') {
          return getLocalizedName(a, language).localeCompare(getLocalizedName(b, language));
        }
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [belongings, filterTab, categoryFilter, sortBy, language]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{t('items.title')}</h1>
          <p className="mt-0.5 text-sm text-ink-muted tabular-nums">
            {t('common.itemsCount', { count: filtered.length })}
          </p>
        </div>
        <Button asChild>
          <Link to="/capture">
            <Camera className="w-4 h-4" />
            <span>{t('nav.capture')}</span>
          </Link>
        </Button>
      </div>

      {/* Filter & View Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-surface-subtle overflow-x-auto">
          {(
            [
              ['all', t('items.filterAll')],
              ['containers', t('items.filterContainers')],
              ['lent', t('items.filterLent')],
              ['unknown', t('items.filterUnknown')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilterTab(id)}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                filterTab === id
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Select
            aria-label={t('common.category')}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-auto min-w-[130px]"
          >
            <option value="all">{t('common.all')}</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {t(`categories.${cat}`)}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Sort items"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'name')}
            className="w-auto"
          >
            <option value="recent">{t('items.sortRecent')}</option>
            <option value="name">{t('items.sortName')}</option>
          </Select>

          <div className="flex items-center rounded-xl border border-border-hairline bg-surface p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                viewMode === 'grid' ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('row')}
              aria-label="List view"
              className={`min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                viewMode === 'row' ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Results */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-border-hairline bg-surface p-10 text-center">
          <p className="text-base font-semibold text-ink">{t('items.emptyTitle')}</p>
          <p className="mt-1 text-sm text-ink-muted">{t('items.emptySubtitle')}</p>
          <Button asChild className="mt-5">
            <Link to="/capture">{t('nav.capture')}</Link>
          </Button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
          {filtered.map((item) => (
            <ItemCard
              key={item.id}
              belonging={item}
              nodesMap={nodesMap}
              onQuickMove={setMovingItem}
              layout="grid"
            />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-border-hairline bg-surface px-4">
          {filtered.map((item) => (
            <ItemCard
              key={item.id}
              belonging={item}
              nodesMap={nodesMap}
              onQuickMove={setMovingItem}
              layout="row"
            />
          ))}
        </div>
      )}

      <MoveBelongingDialog
        belonging={movingItem}
        nodes={nodes}
        open={Boolean(movingItem)}
        onOpenChange={(open) => !open && setMovingItem(null)}
      />
    </div>
  );
}
