import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Phone, RefreshCw } from 'lucide-react';
import { api } from '../../lib/api';
import { errorMessage } from '../../hooks/useApi';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useToast } from '../../context/ToastContext';
import type { ManageOrder, OrderStatus } from '../../types';
import styles from './Dashboard.module.css';

const STATUS_TABS: Array<{ value: OrderStatus | ''; label: string }> = [
  { value: '', label: 'الكل' },
  { value: 'pending', label: 'قيد الانتظار' },
  { value: 'confirmed', label: 'تم التأكيد' },
  { value: 'preparing', label: 'جارٍ التحضير' },
  { value: 'on_the_way', label: 'في الطريق' },
  { value: 'completed', label: 'مكتمل' },
  { value: 'cancelled', label: 'ملغي' },
];

const NEXT_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['on_the_way', 'cancelled'],
  on_the_way: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

const ACTION_LABELS: Record<OrderStatus, string> = {
  pending: 'قيد الانتظار',
  confirmed: 'تأكيد الطلب',
  preparing: 'بدء التحضير',
  on_the_way: 'خرج للتوصيل',
  completed: 'إكمال الطلب',
  cancelled: 'إلغاء الطلب',
};

const BADGE_STYLES: Record<OrderStatus, string> = {
  pending: styles.badgePending,
  confirmed: styles.badgeConfirmed,
  preparing: styles.badgePreparing,
  on_the_way: styles.badgeOnTheWay,
  completed: styles.badgeCompleted,
  cancelled: styles.badgeCancelled,
};

const PAGE_SIZE = 20;
const NEW_ORDER_WINDOW_MS = 2 * 60 * 1000;

const formatTime = (value: string) =>
  new Intl.DateTimeFormat('ar-EG', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));

const formatMoney = (value: number | string, currency: string) =>
  `${Number(value).toFixed(2)} ${currency}`;

const isNewPending = (order: ManageOrder) =>
  order.status === 'pending' && Date.now() - new Date(order.created_at).getTime() < NEW_ORDER_WINDOW_MS;

interface OrderCardProps {
  order: ManageOrder;
  onTransition: (order: ManageOrder, status: OrderStatus) => void;
  busy: boolean;
}

function OrderCard({ order, onTransition, busy }: OrderCardProps) {
  const unpaidOnline = order.payment_method === 'paymob' && order.payment_status !== 'paid';
  const transitions = NEXT_TRANSITIONS[order.status];

  return (
    <article className={`${styles.orderCard} ${isNewPending(order) ? styles.orderNew : ''}`}>
      <div className={styles.orderHead}>
        <span className={styles.orderNumber}>#{order.order_number.slice(0, 8)}</span>
        {isNewPending(order) && <span className={styles.newTag}>جديد</span>}
        <span className={`${styles.badge} ${BADGE_STYLES[order.status]}`}>{order.status_display}</span>
      </div>
      <div>
        <h3 className={styles.customerName}>{order.customer_name}</h3>
        <div className={styles.metaRow}>
          <a href={`tel:${order.phone}`}><Phone size={13} /> {order.phone}</a>
          <span>{order.fulfillment_display}</span>
          {order.branch_name && <span>{order.branch_name}</span>}
          <span className={styles.orderTime}>{formatTime(order.created_at)}</span>
        </div>
        {order.fulfillment_type === 'delivery' && (
          <p className={styles.metaRow}>{order.area} — {order.address}</p>
        )}
      </div>
      <ul className={styles.itemsList}>
        {order.items.map((item) => (
          <li key={item.id} className={styles.itemRow}>
            <span>{item.quantity} × {item.product_name}</span>
            <span>{formatMoney(item.line_total, order.currency)}</span>
          </li>
        ))}
      </ul>
      <div className={styles.totalsRow}>
        <span className={`${styles.badge} ${order.payment_status === 'paid' || order.payment_status === 'not_required' ? styles.badgePaid : styles.badgeUnpaid}`}>
          {order.payment_display}
        </span>
        <span className={styles.totalValue}>{formatMoney(order.total, order.currency)}</span>
      </div>
      {order.notes && <p className={styles.metaRow}>ملاحظات: {order.notes}</p>}
      {unpaidOnline && <p className={styles.paymobNote}>طلب أونلاين غير مدفوع — الإلغاء فقط متاح حتى إتمام الدفع.</p>}
      {transitions.length > 0 && (
        <div className={styles.actions}>
          {transitions.map((next) => (
            <button
              key={next}
              type="button"
              className={next === 'cancelled' ? styles.cancelBtn : styles.actionBtn}
              disabled={busy || (unpaidOnline && next !== 'cancelled')}
              onClick={() => onTransition(order, next)}
            >
              {ACTION_LABELS[next]}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

export function DashboardOrdersPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<OrderStatus | ''>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search, 350);

  const query = useQuery({
    queryKey: ['manage', 'orders', status, debouncedSearch, page],
    queryFn: () => api.manageOrders({
      status: status || undefined,
      search: debouncedSearch || undefined,
      page,
    }),
    refetchInterval: 8000,
    placeholderData: keepPreviousData,
    retry: 1,
  });

  const transition = useMutation({
    mutationFn: ({ order, next }: { order: ManageOrder; next: OrderStatus }) =>
      api.manageOrderStatus(order.order_number, next),
    onSuccess: (updated) => {
      toast(`تم تحديث الطلب إلى «${updated.status_display}».`);
      queryClient.invalidateQueries({ queryKey: ['manage', 'orders'] });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const count = query.data?.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));

  return (
    <section>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>الطلبات</h1>
          <p className={styles.pageSub}>تحديث تلقائي كل 8 ثوانٍ — {count} طلب</p>
        </div>
        <button
          type="button"
          className={styles.pageBtn}
          onClick={() => query.refetch()}
          disabled={query.isFetching}
        >
          <RefreshCw size={14} /> تحديث
        </button>
      </div>
      <div className={styles.toolbar}>
        <div className={styles.tabs} role="tablist" aria-label="تصفية حسب الحالة">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={status === tab.value}
              className={`${styles.tab} ${status === tab.value ? styles.tabActive : ''}`}
              onClick={() => { setStatus(tab.value); setPage(1); }}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <input
          className={styles.searchInput}
          placeholder="ابحث برقم الطلب أو اسم العميل أو الهاتف…"
          value={search}
          onChange={(event) => { setSearch(event.target.value); setPage(1); }}
          aria-label="بحث في الطلبات"
        />
      </div>
      {query.isPending ? (
        <p className={styles.loading} role="status">جارٍ تحميل الطلبات…</p>
      ) : query.isError ? (
        <p className={styles.errorBox} role="alert">{errorMessage(query.error)}</p>
      ) : (query.data?.results.length ?? 0) === 0 ? (
        <p className={styles.empty}>لا توجد طلبات مطابقة حاليًا.</p>
      ) : (
        <div className={styles.ordersGrid}>
          {query.data?.results.map((order) => (
            <OrderCard
              key={order.order_number}
              order={order}
              busy={transition.isPending}
              onTransition={(target, next) => transition.mutate({ order: target, next })}
            />
          ))}
        </div>
      )}
      {totalPages > 1 && (
        <div className={styles.pagination}>
          <button
            type="button"
            className={styles.pageBtn}
            disabled={page <= 1}
            onClick={() => setPage((current) => current - 1)}
          >
            السابق
          </button>
          <span className={styles.pageInfo}>صفحة {page} من {totalPages}</span>
          <button
            type="button"
            className={styles.pageBtn}
            disabled={page >= totalPages}
            onClick={() => setPage((current) => current + 1)}
          >
            التالي
          </button>
        </div>
      )}
    </section>
  );
}