import { ArrowRightLeft, Box } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { formatBreadcrumb } from '../../domain/containment';
import type { Belonging, ContainmentNode } from '../../domain/types';
import { getLocalizedName } from '../../lib/utils';
import { useAppStore } from '../../store/useAppStore';
import { PhotoSurface } from './PhotoSurface';

interface ItemCardProps {
  belonging: Belonging;
  nodesMap: ReadonlyMap<string, ContainmentNode>;
  onQuickMove?: (belonging: Belonging) => void;
  layout?: 'grid' | 'row';
}

export function ItemCard({
  belonging,
  nodesMap,
  onQuickMove,
  layout = 'grid',
}: ItemCardProps) {
  const { t } = useTranslation();
  const { language } = useAppStore();
  const displayName = getLocalizedName(belonging, language);

  const primaryAlloc = belonging.allocations[0];
  let locationSummary = t('common.unknownLocation');
  let isWarningState = false;

  if (primaryAlloc?.state === 'stored' && primaryAlloc.nodeId) {
    locationSummary = formatBreadcrumb(primaryAlloc.nodeId, nodesMap, language);
  } else if (primaryAlloc?.state === 'lent') {
    locationSummary = t('common.lentTo', { person: primaryAlloc.lentTo || '—' });
    isWarningState = true;
  } else {
    isWarningState = true;
  }

  const photo = belonging.photos[0]?.thumbUrl || belonging.photos[0]?.dataUrl;

  if (layout === 'row') {
    return (
      <div className="group flex items-center gap-3.5 py-3 border-b border-border-hairline last:border-b-0">
        <Link
          to={`/items/${belonging.id}`}
          className="flex flex-1 items-center gap-3.5 min-w-0"
        >
          <PhotoSurface
            src={photo}
            alt={displayName}
            category={belonging.category}
            className="h-14 w-16 shrink-0 rounded-xl border border-border-hairline"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-semibold text-ink truncate group-hover:text-accent transition-colors">
                {displayName}
              </h3>
              {belonging.isContainer && (
                <Box className="w-3.5 h-3.5 text-accent shrink-0" aria-label={t('common.container')} />
              )}
            </div>
            <p
              className={`mt-0.5 text-xs truncate ${
                isWarningState ? 'text-amber-700 dark:text-amber-400 font-medium' : 'text-ink-muted'
              }`}
            >
              {locationSummary}
            </p>
            <p className="mt-0.5 text-xs text-ink-muted/90 tabular-nums">
              <span>{t(`categories.${belonging.category}`)}</span>
              {belonging.totalQuantity > 1 && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>
                    {belonging.totalQuantity} {belonging.unit ?? ''}
                  </span>
                </>
              )}
              {belonging.allocations.length > 1 && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{belonging.allocations.length} spots</span>
                </>
              )}
            </p>
          </div>
        </Link>

        {onQuickMove && (
          <button
            type="button"
            onClick={() => onQuickMove(belonging)}
            aria-label={`${t('common.move')} ${displayName}`}
            className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-xl border border-border-hairline bg-surface text-xs font-medium text-ink hover:bg-surface-subtle transition-colors shrink-0 cursor-pointer"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('common.move')}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-border-hairline bg-surface transition-colors hover:border-accent/40">
      <Link to={`/items/${belonging.id}`} className="block">
        <PhotoSurface
          src={photo}
          alt={displayName}
          category={belonging.category}
          className="aspect-[4/3] w-full"
          iconClassName="w-9 h-9"
        />
      </Link>

      <div className="flex flex-1 flex-col p-3.5">
        <Link to={`/items/${belonging.id}`} className="min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink line-clamp-1 group-hover:text-accent transition-colors">
              {displayName}
            </h3>
            {belonging.totalQuantity > 1 && (
              <span className="font-mono text-xs font-medium text-ink-muted tabular-nums shrink-0">
                ×{belonging.totalQuantity}
              </span>
            )}
          </div>
          <p
            className={`mt-1 text-xs line-clamp-1 ${
              isWarningState ? 'text-amber-700 dark:text-amber-400 font-medium' : 'text-ink-muted'
            }`}
          >
            {locationSummary}
          </p>
        </Link>

        <div className="mt-3 pt-2.5 border-t border-border-hairline flex items-center justify-between gap-2 text-xs text-ink-muted">
          <span className="truncate">
            {t(`categories.${belonging.category}`)}
            {belonging.isContainer ? ` · ${t('common.container')}` : ''}
          </span>
          {onQuickMove && (
            <button
              type="button"
              onClick={() => onQuickMove(belonging)}
              aria-label={`${t('common.move')} ${displayName}`}
              className="min-h-[34px] px-2 -me-1 inline-flex items-center gap-1 rounded-lg text-xs font-medium text-accent hover:bg-accent-soft transition-colors cursor-pointer shrink-0"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>{t('common.move')}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
