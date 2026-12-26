export type Lang = 'ru' | 'en';

export const asLang = (value: unknown): Lang => (typeof value === 'string' && value.toLowerCase().startsWith('en') ? 'en' : 'ru');

/** Picks the text for the reader's language; both languages are always given together. */
export const tr = (lang: string | null | undefined, ru: string, en: string): string => (asLang(lang) === 'en' ? en : ru);
