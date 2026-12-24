import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { History, MapPinned, RotateCcw } from 'lucide-react';
import { ArrowEnd } from './DirectionalIcons';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { useProducts, useSettings } from '../hooks/useApi';
import { ACTIVE_ORDER_MS, describeRecentLine, readRecentOrders, rebuildOrder } from '../lib/recentOrders';
import { localized } from '../lib/localize';
import { formatPrice } from '../lib/utils';
import styles from './RecentOrderCard.module.css';

/** "Your last order" with one-tap reorder, plus a tracking shortcut while it is still in progress. */
export function RecentOrderCard() {
  const { language, t } = useLanguage();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { addItem } = useCart();
  const { data: products, isFallback } = useProducts();
  const { data: settings } = useSettings();
  const [last] = useState(() => readRecentOrders()[0]);
  const summary = useMemo(() => last?.lines.map((line) => describeRecentLine(line, language)).join(' · '), [last, language]);
  if (!last || !last.lines.length) return null;
  const active = Date.now() - Date.parse(last.created_at) < ACTIVE_ORDER_MS;

  const reorder = () => {
    const { lines, skipped } = rebuildOrder(last, products);
    if (!lines.length) { toast(t('reorderNoneAvailable'), 'error'); return; }
    lines.forEach((line) => addItem(line.product, line.quantity, undefined, line.options));
    if (skipped.length) {
      const names = skipped.map((name) => localized(last.lines.find((line) => line.name === name), 'name', language) || name);
      toast(t('reorderSkipped', { names: names.join(t('listSeparator')) }), 'info');
    }
    navigate('/cart');
  };

  return (
    <section className={styles.wrap} aria-labelledby="recent-order-title">
      <div className={`container ${styles.card}`}>
        <span className={styles.icon}><History size={22} /></span>
        <div className={styles.text}>
          <h2 id="recent-order-title">{t('lastOrderTitle')}</h2>
          <p title={summary}>{summary}</p>
          <small>{t('lastTime')}: {formatPrice(last.total, settings.currency)}{last.code ? ` · #${last.code}` : ''}</small>
        </div>
        <div className={styles.actions}>
          {active && <Link className="btn btnOutline btnSm" to={`/order-success/${encodeURIComponent(last.order_number)}`}><MapPinned size={16} />{t('trackYourOrder')}</Link>}
          <button type="button" className="btn btnPrimary btnSm" onClick={reorder} disabled={isFallback}><RotateCcw size={16} />{t('orderAgain')}<ArrowEnd size={15} /></button>
        </div>
      </div>
    </section>
  );
}
