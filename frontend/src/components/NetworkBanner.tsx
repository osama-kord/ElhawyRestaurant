import { WifiOff } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useOnline } from '../lib/pwa';
import styles from './NetworkBanner.module.css';

/** Tells people when they are offline: the menu still shows, but ordering needs a connection. */
export function NetworkBanner() {
  const online = useOnline();
  const { language } = useLanguage();
  if (online) return null;
  return (
    <div className={styles.banner} role="status">
      <WifiOff size={17} aria-hidden />
      <span>{language === 'ar' ? 'مفيش نت دلوقتي — بتشوف آخر منيو محفوظ، والطلب محتاج نت.' : "You're offline — showing the last saved menu. Ordering needs a connection."}</span>
    </div>
  );
}
