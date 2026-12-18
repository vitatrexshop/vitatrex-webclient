import { LanguageCode } from '../services/language.service';

/**
 * Resolves a localized string field from an API entity, supporting:
 *   1. Nested `translations.en[field]`
 *   2. Sibling `${field}En` (used on activeIngredients / keyBenefits sub-items)
 *   3. Direct `{ ar, en }` maps (e.g., product badges)
 *   4. Legacy plain string fields (falls back cleanly so old DB docs still display)
 */
export function localizeField(
  entity: any,
  field: string,
  lang: LanguageCode,
  fallback = ''
): string {
  if (entity === null || entity === undefined) return fallback;

  if (typeof entity === 'string') {
    return entity || fallback;
  }

  // Handle `{ ar, en }` objects directly
  if (typeof entity === 'object' && ('ar' in entity || 'en' in entity) && !(field in entity)) {
    const val = lang === 'en' ? entity.en || entity.ar : entity.ar || entity.en;
    return typeof val === 'string' && val.trim() ? val : fallback;
  }

  const baseVal = entity?.[field];
  if (baseVal && typeof baseVal === 'object' && ('ar' in baseVal || 'en' in baseVal)) {
    const val = lang === 'en' ? baseVal.en || baseVal.ar : baseVal.ar || baseVal.en;
    return typeof val === 'string' && val.trim() ? val : fallback;
  }

  if (lang === 'en') {
    const fromTranslations = entity?.translations?.en?.[field];
    if (typeof fromTranslations === 'string' && fromTranslations.trim()) {
      return fromTranslations;
    }
    const enSibling = entity?.[`${field}En`];
    if (typeof enSibling === 'string' && enSibling.trim()) {
      return enSibling;
    }
  }

  if (typeof baseVal === 'string' && baseVal.trim()) {
    return baseVal;
  }

  // Fallback to EN if AR happens to be blank
  const enFallback = entity?.translations?.en?.[field] ?? entity?.[`${field}En`];
  if (typeof enFallback === 'string' && enFallback.trim()) {
    return enFallback;
  }

  return fallback;
}

/**
 * Resolves a localized string array (`benefits`, marquee `items`, etc.),
 * keeping index alignment or falling back cleanly when EN entries are missing.
 */
export function localizeArray(
  entity: any,
  field: string,
  lang: LanguageCode
): string[] {
  if (!entity) return [];
  const baseArr: string[] = Array.isArray(entity[field]) ? entity[field] : [];
  if (lang !== 'en') return baseArr;

  const enArr: string[] | undefined = entity?.translations?.en?.[field];
  if (!Array.isArray(enArr) || enArr.length === 0) {
    return baseArr;
  }

  if (baseArr.length === enArr.length) {
    return baseArr.map((arVal, idx) => (enArr[idx] && enArr[idx].trim() ? enArr[idx] : arVal));
  }

  const cleanEn = enArr.map((s) => (typeof s === 'string' ? s.trim() : '')).filter(Boolean);
  return cleanEn.length > 0 ? cleanEn : baseArr;
}
