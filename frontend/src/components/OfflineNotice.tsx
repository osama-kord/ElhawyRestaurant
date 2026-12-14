import { WifiOff } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import styles from './OfflineNotice.module.css';

export function OfflineNotice() {
  const { t } = useLanguage();
  return <div className={styles.notice} role="status"><WifiOff size={18} /><div><strong>{t('offlineTitle')}</strong><span>{t('offlineText')}</span></div></div>;
}
