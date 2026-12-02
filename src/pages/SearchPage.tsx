import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Search, Sparkles, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { ItemCard } from '../components/items/ItemCard';
import { MoveBelongingDialog } from '../components/items/MoveBelongingDialog';
import { Button } from '../components/ui/button';
import { db } from '../db/dexie';
import { buildNodesMap } from '../domain/containment';
import { searchInventory } from '../domain/search';
import type { Belonging } from '../domain/types';
import { aiService } from '../services/aiService';
import { useAppStore } from '../store/useAppStore';

export function SearchPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeSpaceId } = useAppStore();

  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [expandedKeywords, setExpandedKeywords] = useState<string>('');
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [movingItem, setMovingItem] = useState<Belonging | null>(null);

  useEffect(() => {
    const paramQ = searchParams.get('q') ?? '';
    if (paramQ && paramQ !== query) {
      setQuery(paramQ);
    }
  }, [searchParams]);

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

  const effectiveQuery = expandedKeywords ? `${query} ${expandedKeywords}` : query;
  const matches = useMemo(
    () => searchInventory(effectiveQuery, belongings, nodesMap),
    [effectiveQuery, belongings, nodesMap],
  );

  const handleQueryChange = (val: string) => {
    setQuery(val);
    setExpandedKeywords('');
    setAiNotice(null);
    if (val.trim()) {
      setSearchParams({ q: val }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const handleAiSearch = async () => {
    if (!query.trim()) return;
    setAiBusy(true);
    setAiNotice(null);
    const res = await aiService.translateNaturalSearch({
      spaceId: activeSpaceId,
      query: query.trim(),
    });
    setAiBusy(false);
    if (!res.ok || !res.data) {
      setAiNotice(t('capture.aiUnavailable'));
      return;
    }
    setExpandedKeywords(res.data.keywords.join(' '));
  };

  const exampleQueries = [
    t('search.example1'),
    t('search.example2'),
    t('search.example3'),
    t('search.example4'),
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">{t('search.title')}</h1>
      </div>

      {/* Prominent Search Input */}
      <div className="space-y-3">
        <div className="relative">
          <Search
            className="w-5 h-5 text-ink-muted absolute top-1/2 -translate-y-1/2 start-4 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder={t('search.placeholder')}
            aria-label={t('search.title')}
            autoFocus
            className="w-full min-h-[52px] rounded-2xl border border-border-hairline bg-surface ps-12 pe-12 text-base text-ink placeholder:text-ink-muted/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
          {query && (
            <button
              type="button"
              onClick={() => handleQueryChange('')}
              aria-label={t('common.clear')}
              className="absolute top-1/2 -translate-y-1/2 end-2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Example quick queries */}
        {!query.trim() && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-ink-muted">{t('search.tryExamples')}</span>
            {exampleQueries.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => handleQueryChange(ex)}
                className="min-h-[36px] rounded-xl bg-surface-subtle px-3 text-xs font-medium text-ink hover:bg-border-hairline/70 transition-colors cursor-pointer"
              >
                {ex}
              </button>
            ))}
          </div>
        )}

        {query.trim() && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-muted tabular-nums">
              {t('search.resultsCount', { count: matches.length })}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={aiBusy}
              onClick={() => void handleAiSearch()}
            >
              <Sparkles className="w-3.5 h-3.5 text-accent" />
              <span>{t('search.aiSearchBtn')}</span>
            </Button>
          </div>
        )}

        {aiNotice && (
          <p className="text-xs text-amber-700 dark:text-amber-400">{aiNotice}</p>
        )}
      </div>

      {/* Results with direct Move button */}
      {matches.length === 0 ? (
        <div className="rounded-2xl border border-border-hairline bg-surface p-10 text-center">
          <p className="text-base font-semibold text-ink">{t('common.noResults')}</p>
        </div>
      ) : (
        <div className="rounded-2xl border border-border-hairline bg-surface px-4">
          {matches.map(({ belonging }) => (
            <ItemCard
              key={belonging.id}
              belonging={belonging}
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
