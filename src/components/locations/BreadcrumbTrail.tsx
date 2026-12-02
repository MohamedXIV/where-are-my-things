import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { resolveBreadcrumb } from '../../domain/containment';
import type { ContainmentNode, Language } from '../../domain/types';
import { cn, getLocalizedName } from '../../lib/utils';

interface BreadcrumbTrailProps {
  nodeId: string | null | undefined;
  nodesMap: Map<string, ContainmentNode>;
  lang: Language;
  interactive?: boolean;
  className?: string;
}

export function BreadcrumbTrail({
  nodeId,
  nodesMap,
  lang,
  interactive = true,
  className,
}: BreadcrumbTrailProps) {
  const trail = resolveBreadcrumb(nodeId, nodesMap);
  if (trail.length === 0) return null;

  return (
    <nav aria-label="Location path" className={cn('flex flex-wrap items-center gap-1 text-xs text-ink-muted', className)}>
      {trail.map((node, index) => {
        const label = getLocalizedName(node, lang);
        const isLast = index === trail.length - 1;
        return (
          <span key={node.id} className="inline-flex items-center gap-1 min-w-0">
            {index > 0 && (
              <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60 rtl:rotate-180" aria-hidden="true" />
            )}
            {interactive ? (
              <Link
                to={`/locations/${node.id}`}
                className={cn(
                  'hover:text-accent hover:underline transition-colors truncate max-w-[180px]',
                  isLast && 'text-ink font-medium',
                )}
              >
                {label}
              </Link>
            ) : (
              <span className={cn('truncate max-w-[180px]', isLast && 'text-ink font-medium')}>
                {label}
              </span>
            )}
          </span>
        );
      })}
    </nav>
  );
}
