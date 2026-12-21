import { useLanguage } from '../context/LanguageContext';

/** Small kicker above a heading, written natively in each language. */
export function Eyebrow({ ar, en }: { ar: string; en: string }) {
  const { language } = useLanguage();
  return <span className="eyebrow">{language === 'ar' ? ar : en}</span>;
}
