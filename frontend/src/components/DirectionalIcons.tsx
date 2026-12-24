import { ArrowLeft, ArrowRight, ArrowUpLeft, ArrowUpRight, ChevronLeft, ChevronRight, type LucideProps } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

/**
 * Arrows that point toward the end of the line: left in Arabic (RTL), right in English (LTR).
 * The design was drawn right-to-left, so each one mirrors the left-pointing icon it replaces.
 */
export function ArrowEnd(props: LucideProps) {
  const { dir } = useLanguage();
  return dir === 'rtl' ? <ArrowLeft {...props} /> : <ArrowRight {...props} />;
}

export function ArrowUpEnd(props: LucideProps) {
  const { dir } = useLanguage();
  return dir === 'rtl' ? <ArrowUpLeft {...props} /> : <ArrowUpRight {...props} />;
}

export function ChevronEnd(props: LucideProps) {
  const { dir } = useLanguage();
  return dir === 'rtl' ? <ChevronLeft {...props} /> : <ChevronRight {...props} />;
}
