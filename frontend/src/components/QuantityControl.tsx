import { Minus, Plus } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import styles from './QuantityControl.module.css';

export function QuantityControl({ value, onChange, min = 1, max = 99, compact = false, label }: { value: number; onChange: (value: number) => void; min?: number; max?: number; compact?: boolean; label?: string }) {
  const { t } = useLanguage();
  return (
    <div className={`${styles.control} ${compact ? styles.compact : ''}`} role="group" aria-label={label || t('quantity')}>
      <button type="button" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={t('remove')}><Minus size={compact ? 14 : 17} /></button>
      <span aria-live="polite">{value}</span>
      <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={t('cartAdd')}><Plus size={compact ? 14 : 17} /></button>
    </div>
  );
}
