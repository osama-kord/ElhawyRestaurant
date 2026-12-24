import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Language } from '../types';
import { setSiteLanguage } from '../lib/api';
import { localized, localizedList } from '../lib/localize';
import { translate, type TranslationKey } from '../i18n/translations';


interface LanguageContextValue {
  language: Language;
  dir: 'rtl' | 'ltr';
  locale: string;
  setLanguage: (language: Language) => void;
  toggleLanguage: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  /** English copy of a database field (name_en…) in English, falling back to the Arabic one. */
  pick: <T extends object>(item: T | null | undefined, field: keyof T & string) => string;
  pickList: <T extends object>(item: T | null | undefined, field: keyof T & string) => string[];
}

const LanguageContext = createContext<LanguageContextValue | null>(null);
const STORAGE_KEY = 'elhawy-language';

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar';
    }
  });

  // Before the first render: the very first requests already carry the language.
  setSiteLanguage(language);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // Storage can be unavailable in private browsing.
    }
  }, [language]);

  const toggleLanguage = useCallback(() => setLanguage((current) => (current === 'ar' ? 'en' : 'ar')), []);
  const value = useMemo<LanguageContextValue>(
    () => ({ language, dir: language === 'ar' ? 'rtl' : 'ltr', locale: language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', setLanguage, toggleLanguage,
      t: (key, vars) => translate(language, key, vars),
      pick: (item, field) => localized(item, field, language),
      pickList: (item, field) => localizedList(item, field, language),
    }),
    [language, toggleLanguage],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage must be used inside LanguageProvider');
  return context;
};
