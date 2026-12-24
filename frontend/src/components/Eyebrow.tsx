import { useLanguage } from '../context/LanguageContext';
import type { TranslationKey } from '../i18n/translations';

/** Small kicker above a heading, written natively in each language. */
export function Eyebrow({ k }: { k: TranslationKey }) {
  const { t } = useLanguage();
  return <span className="eyebrow">{t(k)}</span>;
}
