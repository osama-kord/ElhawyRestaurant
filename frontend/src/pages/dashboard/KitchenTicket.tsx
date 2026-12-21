import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { ManageOrder } from '../../types';
import { formatPrice } from '../../lib/utils';
import { useSettings } from '../../hooks/useApi';
import styles from './KitchenTicket.module.css';

/** 80 mm receipt for the kitchen/cashier printer. Rendered only while printing. */
export function KitchenTicket({ order, onDone }: { order: ManageOrder; onDone: () => void }) {
  const { data: settings } = useSettings();
  const restaurant = settings.name;
  useEffect(() => {
    document.body.classList.add('printing-ticket');
    const finish = () => { document.body.classList.remove('printing-ticket'); onDone(); };
    window.addEventListener('afterprint', finish, { once: true });
    // Let the portal paint before opening the print dialog.
    const timer = window.setTimeout(() => window.print(), 50);
    return () => { window.clearTimeout(timer); window.removeEventListener('afterprint', finish); document.body.classList.remove('printing-ticket'); };
  }, [onDone]);

  const time = new Date(order.created_at).toLocaleString('ar-EG', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'numeric', numberingSystem: 'latn' });
  return createPortal(
    <div className={`${styles.ticket} kitchen-ticket`} dir="rtl" data-testid="kitchen-ticket">
      <header>
        <strong>{restaurant}</strong>
        <span className={styles.code}>#{order.code}</span>
        <span>{order.fulfillment_display}{order.delivery_zone_name ? ` · ${order.delivery_zone_name}` : ''}{order.branch_name ? ` · ${order.branch_name}` : ''}</span>
        <span>{time}</span>
      </header>
      <ul>
        {order.items.map((item) => (
          <li key={item.id}>
            <b>{item.quantity}×</b>
            <div>
              <span>{item.product_name}</span>
              {item.options?.map((option) => <small key={`${option.group}-${option.name}`}>+ {option.name}</small>)}
            </div>
          </li>
        ))}
      </ul>
      {order.notes && <p className={styles.notes}>ملاحظات: {order.notes}</p>}
      <section>
        {order.table_label && <div><strong>ترابيزة {order.table_label}</strong></div>}
        <div>{order.customer_name}{order.phone && <> — <bdi>{order.phone}</bdi></>}</div>
        {order.fulfillment_type === 'delivery' && <div>{order.area} — {order.address}</div>}
      </section>
      <footer>
        <div><span>المجموع</span><span>{formatPrice(order.subtotal, order.currency)}</span></div>
        {Number(order.discount) > 0 && <div><span>خصم {order.coupon_code}</span><span>− {formatPrice(order.discount ?? 0, order.currency)}</span></div>}
        {Number(order.delivery_fee) > 0 && <div><span>التوصيل</span><span>{formatPrice(order.delivery_fee, order.currency)}</span></div>}
        <div className={styles.total}><span>الإجمالي</span><span>{formatPrice(order.total, order.currency)}</span></div>
        <div><span>الدفع</span><span>{order.payment_display}</span></div>
      </footer>
    </div>,
    document.body,
  );
}
