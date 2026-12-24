import { Clock3 } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useSettings } from '../hooks/useApi';
import { cx, describeStoreStatus } from '../lib/utils';
import styles from './StoreStatus.module.css';

/** Small live pill: green when taking orders, amber when paused, red when closed. */
export function StoreStatusBadge({ className, tone = 'light' }: { className?: string; tone?: 'light' | 'dark' }) {
  const { language } = useLanguage();
  const { data: settings } = useSettings();
  const status = settings.status;
  if (!status) return null;
  const state = status.accepting_orders ? 'open' : status.is_open ? 'paused' : 'closed';
  return (
    <span className={cx(styles.badge, styles[state], tone === 'dark' && styles.dark, className)} role="status" data-state={state}>
      <i aria-hidden="true" />{describeStoreStatus(status, language)}
    </span>
  );
}

/** Explains why checkout is blocked; renders nothing while orders are accepted. */
export function StoreClosedBanner() {
  const { t, language, pick } = useLanguage();
  const { data: settings } = useSettings();
  const status = settings.status;
  if (!status || status.accepting_orders) return null;
  return (
    <div className={styles.banner} role="alert" data-testid="store-closed">
      <span><Clock3 size={20} /></span>
      <div>
        <strong>{status.is_open ? t('ordersPaused') : t('closedOrderingTitle')}</strong>
        <p>{pick(status, 'message') ? `${pick(status, 'message')} ` : ''}{describeStoreStatus(status, language)}. {t('closedOrderingText')}</p>
      </div>
    </div>
  );
}
