import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, History, MapPinned, RotateCcw } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { useProducts, useSettings } from '../hooks/useApi';
import { ACTIVE_ORDER_MS, readRecentOrders, rebuildOrder } from '../lib/recentOrders';
import { formatPrice } from '../lib/utils';
import styles from './RecentOrderCard.module.css';

/** "Your last order" with one-tap reorder, plus a tracking shortcut while it is still in progress. */
export function RecentOrderCard() {
  const { language } = useLanguage();
  const ar = language === 'ar';
  const navigate = useNavigate();
  const { toast } = useToast();
  const { addItem } = useCart();
  const { data: products, isFallback } = useProducts();
  const { data: settings } = useSettings();
  const [last] = useState(() => readRecentOrders()[0]);
  const summary = useMemo(() => last?.lines.map((line) => `${line.quantity}× ${line.name}${line.option_names.length ? ` (${line.option_names.join('، ')})` : ''}`).join(' · '), [last]);
  if (!last || !last.lines.length) return null;
  const active = Date.now() - Date.parse(last.created_at) < ACTIVE_ORDER_MS;

  const reorder = () => {
    const { lines, skipped } = rebuildOrder(last, products);
    if (!lines.length) { toast(ar ? 'الأصناف دي مش متاحة دلوقتي.' : 'These dishes are not available right now.', 'error'); return; }
    lines.forEach((line) => addItem(line.product, line.quantity, undefined, line.options));
    if (skipped.length) toast(ar ? `مش متاح دلوقتي: ${skipped.join('، ')}` : `Not available now: ${skipped.join(', ')}`, 'info');
    navigate('/cart');
  };

  return (
    <section className={styles.wrap} aria-labelledby="recent-order-title">
      <div className={`container ${styles.card}`}>
        <span className={styles.icon}><History size={22} /></span>
        <div className={styles.text}>
          <h2 id="recent-order-title">{ar ? 'طلبك اللي فات' : 'Your last order'}</h2>
          <p title={summary}>{summary}</p>
          <small>{ar ? 'آخر مرة' : 'Last time'}: {formatPrice(last.total, settings.currency)}{last.code ? ` · #${last.code}` : ''}</small>
        </div>
        <div className={styles.actions}>
          {active && <Link className="btn btnOutline btnSm" to={`/order-success/${encodeURIComponent(last.order_number)}`}><MapPinned size={16} />{ar ? 'تابع طلبك' : 'Track order'}</Link>}
          <button type="button" className="btn btnPrimary btnSm" onClick={reorder} disabled={isFallback}><RotateCcw size={16} />{ar ? 'اطلبه تاني' : 'Order again'}<ArrowLeft size={15} /></button>
        </div>
      </div>
    </section>
  );
}
