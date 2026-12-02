import { z } from 'zod';
import type { AiTagSuggestion, BelongingCategory } from '../domain/types';
import { isSupabaseConfigured, supabase } from './supabase';

const VALID_CATEGORIES: BelongingCategory[] = [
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

const TagSuggestionSchema = z.object({
  nameEn: z.string().min(1),
  nameAr: z.string().min(1),
  category: z.string().transform((val): BelongingCategory =>
    VALID_CATEGORIES.includes(val as BelongingCategory) ? (val as BelongingCategory) : 'other',
  ),
  description: z.string().optional(),
  color: z.string().optional(),
  tags: z.array(z.string()).default([]),
});

const SearchTranslationSchema = z.object({
  keywords: z.array(z.string()).default([]),
  category: z.string().optional(),
  color: z.string().optional(),
});

export interface AiServiceResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  unavailable?: boolean;
}

/**
 * Replaceable AI service layer.
 * Never embeds API keys in client bundles; delegates exclusively to authenticated
 * Supabase Edge Function (`ai-assist`) when configured and online.
 */
export const aiService = {
  isAvailable(): boolean {
    return isSupabaseConfigured && typeof navigator !== 'undefined' && navigator.onLine;
  },

  async suggestImageMetadata(params: {
    spaceId: string;
    dataUrl: string;
    imageHash?: string;
  }): Promise<AiServiceResult<AiTagSuggestion>> {
    if (!supabase || !isSupabaseConfigured) {
      return { ok: false, unavailable: true, error: 'Supabase Edge Function not configured.' };
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { ok: false, unavailable: true, error: 'Offline' };
    }

    try {
      const base64 = params.dataUrl.includes(',')
        ? params.dataUrl.split(',')[1]
        : params.dataUrl;

      const { data, error } = await supabase.functions.invoke('ai-assist', {
        body: {
          action: 'tag_image',
          spaceId: params.spaceId,
          imageBase64: base64,
          mimeType: 'image/jpeg',
          imageHash: params.imageHash,
        },
      });

      if (error) {
        return { ok: false, error: error.message };
      }
      const parsed = TagSuggestionSchema.safeParse(data?.suggestion);
      if (!parsed.success) {
        return { ok: false, error: 'Invalid AI response format' };
      }
      return { ok: true, data: parsed.data };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'AI request failed' };
    }
  },

  async translateNaturalSearch(params: {
    spaceId: string;
    query: string;
  }): Promise<AiServiceResult<{ keywords: string[]; category?: string; color?: string }>> {
    if (!supabase || !isSupabaseConfigured) {
      return { ok: false, unavailable: true, error: 'Supabase Edge Function not configured.' };
    }
    try {
      const { data, error } = await supabase.functions.invoke('ai-assist', {
        body: {
          action: 'translate_search',
          spaceId: params.spaceId,
          query: params.query,
        },
      });
      if (error) return { ok: false, error: error.message };
      const parsed = SearchTranslationSchema.safeParse(data?.parsed);
      if (!parsed.success) return { ok: false, error: 'Invalid AI search response' };
      return { ok: true, data: parsed.data };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'AI search failed' };
    }
  },
};
