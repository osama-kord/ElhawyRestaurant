import { AlertTriangle, RotateCcw } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { EmptyState } from './EmptyState';

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const { t } = useLanguage();
  return <EmptyState icon={AlertTriangle} title={t('serviceUnavailable')} text={message || t('offlineText')} action={onRetry ? <button type="button" className="btn btnOutline" onClick={onRetry}><RotateCcw size={17} />{t('retry')}</button> : undefined} />;
}
