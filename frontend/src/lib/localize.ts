import type { Language } from '../types';

/**
 * Database text comes in two copies: `name` (Arabic) and `name_en`. English shows the English
 * copy when the restaurant filled it in, otherwise the Arabic one.
 */
export const localized = <T extends object>(item: T | null | undefined, field: keyof T & string, language: Language): string => {
  if (!item) return '';
  const record = item as Record<string, unknown>;
  const arabic = typeof record[field] === 'string' ? (record[field] as string) : '';
  if (language !== 'en') return arabic;
  const english = record[`${field}_en`];
  return typeof english === 'string' && english.trim() ? english : arabic;
};

export const localizedList = <T extends object>(item: T | null | undefined, field: keyof T & string, language: Language): string[] => {
  if (!item) return [];
  const record = item as Record<string, unknown>;
  const arabic = Array.isArray(record[field]) ? (record[field] as string[]) : [];
  if (language !== 'en') return arabic;
  const english = record[`${field}_en`];
  return Array.isArray(english) && english.length ? (english as string[]) : arabic;
};

/** Dishes tagged vegetarian get a leaf next to the tag, in either language. */
export const isVegetarianTag = (tag: string) => ['نباتي', 'vegetarian', 'vegan'].includes(tag.trim().toLowerCase());
