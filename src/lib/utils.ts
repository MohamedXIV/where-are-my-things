import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { Language } from '../domain/types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getLocalizedName(
  item: { name: string; nameAr?: string | null },
  lang: Language,
): string {
  if (lang === 'ar') {
    return item.nameAr?.trim() || item.name;
  }
  return item.name;
}

export function formatLocalizedDate(iso: string, lang: Language): string {
  try {
    const date = new Date(iso);
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return iso;
  }
}

export function formatLocalizedDay(iso: string, lang: Language): string {
  try {
    const date = new Date(iso);
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  } catch {
    return iso;
  }
}
