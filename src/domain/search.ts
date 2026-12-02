import { formatBreadcrumb } from './containment';
import type { Belonging, ItemAllocation } from './types';

export type SearchNode={id:string;parentId:string|null;name:string;nameAr?:string|null};
export type SearchableBelonging=Pick<Belonging,'id'|'name'|'nameAr'|'deletedAt'|'description'|'color'|'notes'|'ownerLabel'> & {
 tags?:readonly string[];category?:string;allocations:readonly Pick<ItemAllocation,'nodeId'|'state'>[];
};

const ARABIC_DIACRITICS_REGEX = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

/**
 * Normalizes Arabic and English text for forgiving offline search:
 * - Removes Arabic diacritics (tashkeel) and tatweel
 * - Normalizes hamza forms (أ/إ/آ -> ا), taa marbuta (ة -> ه), alef maqsura (ى -> ي)
 * - Strips leading Arabic definite article "ال" on tokens during matching
 * - Lowercases Latin characters and collapses whitespace
 */
export function normalizeSearchText(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(ARABIC_DIACRITICS_REGEX, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const EGYPTIAN_SYNONYM_GROUPS: string[][] = [
  ['مفتاح', 'مفاتيح', 'key', 'keys'],
  ['شاحن', 'شواحن', 'charger', 'adapter', 'power'],
  ['كابل', 'وصله', 'سلك', 'وصلة', 'cable', 'cord', 'hdmi', 'usb', 'tv', 'تلفزيون', 'لابتوب', 'laptop'],
  ['باسبور', 'جواز', 'سفر', 'اوراق', 'passport', 'documents', 'travel'],
  ['شنطه', 'حقيبه', 'سفر', 'شنطة', 'suitcase', 'bag', 'backpack', 'luggage'],
  ['هدوم', 'ملابس', 'شتوي', 'شتاء', 'بلوفر', 'سويتر', 'clothes', 'winter', 'sweater', 'jacket'],
  ['بطاريه', 'بطاريات', 'حجاره', 'حجارة', 'battery', 'batteries'],
  ['شقه', 'بيت', 'منزل', 'apartment', 'home', 'flat', 'cairo', 'قاهره'],
  ['اوضه', 'غرفه', 'نوم', 'bedroom', 'room'],
  ['دولاب', 'خزانه', 'wardrobe', 'closet'],
  ['درج', 'كومودينو', 'drawer', 'bedside', 'table'],
  ['احمر', 'حمراء', 'red', 'crimson'],
  ['ازرق', 'كحلي', 'blue', 'navy'],
  ['ابيض', 'white'],
  ['صندوق', 'بوكس', 'علبه', 'box', 'container', 'storage'],
  ['احتياطي', 'سبير', 'spare', 'extra'],
  ['مطبخ', 'kitchen'],
];

const SYNONYM_LOOKUP = new Map<string, Set<string>>();
for (const group of EGYPTIAN_SYNONYM_GROUPS) {
  const normalizedGroup = group.map(normalizeSearchText);
  for (const term of normalizedGroup) {
    const existing = SYNONYM_LOOKUP.get(term) ?? new Set<string>();
    for (const peer of normalizedGroup) {
      existing.add(peer);
    }
    SYNONYM_LOOKUP.set(term, existing);
  }
}

const STOP_WORDS = new Set(
  [
    'فين', 'أين', 'اين', 'اللي', 'بنوصل', 'بيها', 'في', 'من', 'على', 'كل', 'حاجات', 'حاجه', 'حاجة', 'الحاجه', 'الحاجة',
    'where', 'is', 'are', 'my', 'the', 'in', 'on', 'of', 'for', 'to', 'with', 'all', 'find',
  ].map(normalizeSearchText),
);

function stripArabicDefiniteArticle(token: string): string {
  for (const prefix of ['بال', 'وال', 'فال', 'كال', 'لل', 'ال']) {
    if (token.startsWith(prefix) && token.length > prefix.length + 2) {
      return token.slice(prefix.length);
    }
  }
  return token;
}

export function tokenizeQuery(query: string): string[] {
  const normalized = normalizeSearchText(query);
  if (!normalized) return [];
  const rawTokens = normalized.split(' ').filter(Boolean);
  const meaningful = rawTokens.filter((t) => !STOP_WORDS.has(t));
  return meaningful.length > 0 ? meaningful : rawTokens;
}

export interface SearchMatch<T extends SearchableBelonging=Belonging> {
  belonging: T;
  score: number;
  matchedFields: string[];
  primaryBreadcrumbEn: string;
  primaryBreadcrumbAr: string;
}

export function searchInventory<T extends SearchableBelonging>(
  query: string,
  belongings: readonly T[],
  nodesMap: ReadonlyMap<string,SearchNode>,
): SearchMatch<T>[] {
  const tokens = tokenizeQuery(query);
  const activeBelongings = belongings.filter((b) => !b.deletedAt);

  if (tokens.length === 0) {
    return activeBelongings.map((b) => {
      const primaryNodeId = b.allocations.find((a) => a.state === 'stored')?.nodeId ?? null;
      return {
        belonging: b,
        score: 0,
        matchedFields: [],
        primaryBreadcrumbEn: formatBreadcrumb(primaryNodeId, nodesMap, 'en'),
        primaryBreadcrumbAr: formatBreadcrumb(primaryNodeId, nodesMap, 'ar'),
      };
    });
  }

  const results: SearchMatch<T>[] = [];

  for (const b of activeBelongings) {
    const primaryNodeId = b.allocations.find((a) => a.state === 'stored')?.nodeId ?? null;
    const allBreadcrumbsEn = b.allocations
      .map((a) => formatBreadcrumb(a.nodeId, nodesMap, 'en'))
      .join(' ');
    const allBreadcrumbsAr = b.allocations
      .map((a) => formatBreadcrumb(a.nodeId, nodesMap, 'ar'))
      .join(' ');

    const fields: Array<{ label: string; weight: number; text: string }> = [
      { label: 'name', weight: 10, text: normalizeSearchText(`${b.name} ${b.nameAr ?? ''}`) },
      { label: 'tags', weight: 7, text: normalizeSearchText((b.tags??[]).join(' ')) },
      { label: 'color', weight: 6, text: normalizeSearchText(b.color ?? '') },
      { label: 'category', weight: 5, text: normalizeSearchText(b.category??'') },
      { label: 'location', weight: 6, text: normalizeSearchText(`${allBreadcrumbsEn} ${allBreadcrumbsAr}`) },
      { label: 'description', weight: 4, text: normalizeSearchText(`${b.description ?? ''} ${b.notes ?? ''}`) },
      { label: 'owner', weight: 4, text: normalizeSearchText(b.ownerLabel ?? '') },
    ];

    let totalScore = 0;
    let matchedTokenCount = 0;
    const matchedFields = new Set<string>();

    for (const token of tokens) {
      const stripped = stripArabicDefiniteArticle(token);
      const variants = new Set<string>([token, stripped]);
      const synonyms = SYNONYM_LOOKUP.get(token) ?? SYNONYM_LOOKUP.get(stripped);
      if (synonyms) {
        for (const s of synonyms) variants.add(s);
      }

      let tokenBestScore = 0;
      for (const field of fields) {
        if (!field.text) continue;
        for (const variant of variants) {
          if (!variant) continue;
          if (field.text.includes(variant)) {
            const isDirectMatch = variant === token || variant === stripped;
            const bonus = isDirectMatch ? field.weight : field.weight * 0.65;
            if (bonus > tokenBestScore) {
              tokenBestScore = bonus;
            }
            matchedFields.add(field.label);
          }
        }
      }

      if (tokenBestScore > 0) {
        matchedTokenCount += 1;
        totalScore += tokenBestScore;
      }
    }

    // Require either all tokens matched (for 1-2 word queries) or >= 50% of tokens for longer natural-language queries
    const minTokensRequired = tokens.length <= 2 ? tokens.length : Math.ceil(tokens.length * 0.5);
    if (matchedTokenCount >= minTokensRequired && totalScore > 0) {
      const coverageBonus = (matchedTokenCount / tokens.length) * 5;
      results.push({
        belonging: b,
        score: totalScore + coverageBonus,
        matchedFields: Array.from(matchedFields),
        primaryBreadcrumbEn: formatBreadcrumb(primaryNodeId, nodesMap, 'en'),
        primaryBreadcrumbAr: formatBreadcrumb(primaryNodeId, nodesMap, 'ar'),
      });
    }
  }

  return results.sort((a, b) => b.score - a.score);
}
