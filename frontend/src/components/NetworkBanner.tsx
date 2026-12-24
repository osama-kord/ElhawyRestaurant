import { WifiOff } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useOnline } from '../lib/pwa';
import styles from './NetworkBanner.module.css';

/** Tells people when they are offline: the menu still shows, but ordering needs a connection. */
export function NetworkBanner() {
  const online = useOnline();
  const { t } = useLanguage();
  if (online) return null;
  return (
    <div className={styles.banner} role="status">
      <WifiOff size={17} aria-hidden />
      <span>{t('offlineBanner')}</span>
    </div>
  );
}
