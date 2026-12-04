import { useState } from 'react';
import {
  BookOpen,
  Briefcase,
  Cpu,
  FileText,
  HeartPulse,
  KeyRound,
  Package,
  Shirt,
  Utensils,
  Wrench,
} from 'lucide-react';
import type { BelongingCategory } from '../../domain/types';
import { cn } from '../../lib/utils';
import { resolveDemoAssetUrl } from '../../db/demoAssets';

const CATEGORY_ICONS: Record<BelongingCategory, typeof Package> = {
  keys: KeyRound,
  electronics: Cpu,
  documents: FileText,
  clothes: Shirt,
  travel: Briefcase,
  tools: Wrench,
  kitchen: Utensils,
  health: HeartPulse,
  books: BookOpen,
  other: Package,
};

interface PhotoSurfaceProps {
  src?: string;
  alt: string;
  category?: BelongingCategory;
  className?: string;
  iconClassName?: string;
}

export function PhotoSurface({
  src,
  alt,
  category = 'other',
  className,
  iconClassName,
}: PhotoSurfaceProps) {
  const url=resolveDemoAssetUrl(src);
  const [failedUrl, setFailedUrl] = useState<string>();
  const Icon = CATEGORY_ICONS[category] ?? Package;

  if (url && failedUrl!==url) {
    return (
      <div className={cn('relative overflow-hidden bg-surface-subtle', className)}>
        <img
          src={url}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailedUrl(url)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'relative flex items-center justify-center overflow-hidden bg-surface-subtle text-ink-muted',
        className,
      )}
      aria-label={alt}
    >
      <Icon className={cn('w-7 h-7 opacity-60', iconClassName)} strokeWidth={1.6} />
    </div>
  );
}
