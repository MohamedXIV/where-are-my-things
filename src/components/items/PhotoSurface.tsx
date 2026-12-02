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
  const [failed, setFailed] = useState(false);
  const Icon = CATEGORY_ICONS[category] ?? Package;

  if (src && !failed) {
    return (
      <div className={cn('relative overflow-hidden bg-surface-subtle', className)}>
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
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
