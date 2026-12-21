import { useCallback, useEffect, useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Clock3, MessageCircle, Phone, Printer, RefreshCw } from 'lucide-react';
import { api } from '../../lib/api';
import { errorMessage } from '../../hooks/useApi';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useToast } from '../../context/ToastContext';
import type { ManageOrder, OrderStatus } from '../../types';
import { formatPrice, whatsappUrl } from '../../lib/utils';
import { Switch } from './Switch';
import { KitchenTicket } from './KitchenTicket';
import styles from './Dashboard.module.css';
import { StaffAlertsToggle } from './StaffAlertsToggle';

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
  new Intl.DateTimeFormat('ar-EG-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));

const formatMoney = (value: number | string, currency: string) => formatPrice(value, currency);

// Pickup orders never go "on the way": the kitchen hands them over at the branch.
const transitionsFor = (order: ManageOrder): OrderStatus[] =>
  order.fulfillment_type === 'pickup' && order.status === 'preparing'
    ? ['completed', 'cancelled']
    : NEXT_TRANSITIONS[order.status];

const actionLabel = (order: ManageOrder, next: OrderStatus) =>
  next === 'completed' && order.fulfillment_type === 'pickup' ? 'تم التسليم للعميل' : ACTION_LABELS[next];

const minutesSince = (value: string) => Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));

/** Short two-tone chime for new orders, generated so no audio file is needed. */
const playChime = () => {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const context = new AudioCtx();
    [880, 1320].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, context.currentTime + index * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.25, context.currentTime + index * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + index * 0.18 + 0.3);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(context.currentTime + index * 0.18);
      oscillator.stop(context.currentTime + index * 0.18 + 0.32);
    });
  } catch { /* audio not available */ }
};

const isNewPending = (order: ManageOrder) =>
  order.status === 'pending' && Date.now() - new Date(order.created_at).getTime() < NEW_ORDER_WINDOW_MS;

interface OrderCardProps {
  order: ManageOrder;
  onTransition: (order: ManageOrder, status: OrderStatus) => void;
  busy: boolean;
}

function OrderCard({ order, onTransition, busy }: OrderCardProps) {
  const [printing, setPrinting] = useState(false);
  const donePrinting = useCallback(() => setPrinting(false), []);
  const unpaidOnline = order.payment_method === 'paymob' && order.payment_status !== 'paid';
  const transitions = transitionsFor(order);
  const waiting = ['pending', 'confirmed', 'preparing', 'on_the_way'].includes(order.status) ? minutesSince(order.created_at) : null;

  return (
    <article className={`${styles.orderCard} ${isNewPending(order) ? styles.orderNew : ''}`}>
      <div className={styles.orderHead}>
        <span className={styles.orderNumber} title={order.order_number}>#{order.code || order.order_number.slice(0, 8)}</span>
        {waiting !== null && <span className={`${styles.waitTag} ${waiting >= Math.max(order.eta_minutes || 30, 10) ? styles.waitLate : ''}`}><Clock3 size={12} /> {waiting} د</span>}
        {isNewPending(order) && <span className={styles.newTag}>جديد</span>}
        <span className={`${styles.badge} ${BADGE_STYLES[order.status]}`}>{order.status_display}</span>
        <button type="button" className={styles.printBtn} onClick={() => setPrinting(true)} aria-label={`اطبع بون الطلب #${order.code}`} title="اطبع بون المطبخ"><Printer size={15} /></button>
      </div>
      {printing && <KitchenTicket order={order} onDone={donePrinting} />}
      <div>
        <h3 className={styles.customerName}>{order.customer_name}</h3>
        <div className={styles.metaRow}>
          <a href={`tel:${order.phone}`}><Phone size={13} /> {order.phone}</a>
          <a href={whatsappUrl(order.phone, `أهلًا ${order.customer_name}، بخصوص طلبك رقم #${order.code} من مطعم الحاوي`)} target="_blank" rel="noreferrer"><MessageCircle size={13} /> واتساب</a>
          <span>{order.fulfillment_display}</span>
          {order.branch_name && <span>{order.branch_name}</span>}
          <span className={styles.orderTime}>{formatTime(order.created_at)}</span>
        </div>
        {order.fulfillment_type === 'delivery' && (
          <p className={styles.metaRow}>{order.delivery_zone_name && order.delivery_zone_name !== order.area ? `${order.delivery_zone_name} · ` : ''}{order.area} — {order.address}</p>
        )}
      </div>
      <ul className={styles.itemsList}>
        {order.items.map((item) => (
          <li key={item.id} className={styles.itemRow}>
            <span>
              {item.quantity} × {item.product_name}
              {item.options && item.options.length > 0 && (
                <small className={styles.itemOptions}>{item.options.map((option) => option.name).join(' · ')}</small>
              )}
            </span>
            <span>{formatMoney(item.line_total, order.currency)}</span>
          </li>
        ))}
      </ul>
      <div className={styles.totalsRow}>
        <span className={`${styles.badge} ${order.payment_status === 'paid' || order.payment_status === 'not_required' ? styles.badgePaid : styles.badgeUnpaid}`}>
          {order.payment_display}
        </span>
        <span className={styles.totalValue}>
          {Number(order.discount) > 0 && <small className={styles.couponTag}>{order.coupon_code} −{formatMoney(order.discount ?? 0, order.currency)}</small>}
          {formatMoney(order.total, order.currency)}
        </span>
      </div>
      {order.notes && <p className={styles.notesBox}>{order.notes}</p>}
      {unpaidOnline && <p className={styles.paymobNote}>طلب أونلاين غير مدفوع — الإلغاء فقط متاح حتى إتمام الدفع.</p>}
      {transitions.length > 0 && (
        <div className={styles.actions}>
          {transitions.map((next) => (
            <button
              key={next}
              type="button"
              className={next === 'cancelled' ? styles.cancelBtn : styles.actionBtn}
              disabled={busy || (unpaidOnline && next !== 'cancelled')}
              onClick={() => {
                if (next === 'cancelled' && !window.confirm(`إلغاء الطلب #${order.code}؟ سيتم إبلاغ العميل.`)) return;
                onTransition(order, next);
              }}
            >
              {actionLabel(order, next)}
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

  // Alert staff when a pending order shows up that was not on screen before.
  const seen = useRef<Set<string> | null>(null);
  const [newCount, setNewCount] = useState(0);
  useEffect(() => {
    const results = query.data?.results;
    if (!results) return;
    const pending = results.filter((order) => order.status === 'pending').map((order) => order.order_number);
    if (seen.current === null) { seen.current = new Set(pending); return; }
    const fresh = pending.filter((number) => !seen.current!.has(number));
    pending.forEach((number) => seen.current!.add(number));
    if (fresh.length) { playChime(); setNewCount((value) => value + fresh.length); }
  }, [query.data]);
  useEffect(() => {
    const base = 'لوحة تحكم الحاوي';
    document.title = newCount ? `(${newCount}) طلب جديد — ${base}` : base;
    return () => { document.title = base; };
  }, [newCount]);

  const count = query.data?.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));

  return (
    <section>
      <AcceptingOrdersToggle />
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>الطلبات</h1>
          <p className={styles.pageSub}>تحديث تلقائي كل 8 ثوانٍ — {count} طلب</p>
        </div>
        <div className={styles.pageActions}>
          <StaffAlertsToggle />
          <button
            type="button"
            className={styles.pageBtn}
            onClick={() => query.refetch()}
            disabled={query.isFetching}
          >
            <RefreshCw size={14} /> تحديث
          </button>
        </div>
      </div>
      {newCount > 0 && (
        <button type="button" className={styles.newOrdersBanner} onClick={() => { setNewCount(0); setStatus('pending'); setPage(1); }}>
          <BellRing size={18} /> {newCount === 1 ? 'وصل طلب جديد' : `وصل ${newCount} طلبات جديدة`} — اضغط للعرض
        </button>
      )}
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
          placeholder="ابحث بكود الطلب (#123456) أو الاسم أو الهاتف…"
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
/** One-tap "pause new orders" for rush hours; mirrors the setting on the settings page. */
function AcceptingOrdersToggle() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: ['manage', 'settings'], queryFn: api.manageSettings, refetchInterval: 60_000 });
  const toggle = useMutation({
    mutationFn: (accepting: boolean) => api.manageSettingsPatch({ is_accepting_orders: accepting }),
    onSuccess: (_data, accepting) => {
      toast(accepting ? 'رجعنا نستقبل طلبات.' : 'الطلبات الجديدة اتوقفت مؤقتًا.');
      queryClient.invalidateQueries({ queryKey: ['manage', 'settings'] });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  if (!settings.data) return null;
  const accepting = settings.data.is_accepting_orders !== false;
  const status = settings.data.status;
  return (
    <div className={`${styles.acceptBar} ${accepting ? styles.acceptOn : styles.acceptOff}`} data-testid="accepting-toggle">
      <div>
        <strong>{accepting ? 'بنستقبل طلبات' : 'الطلبات متوقفة'}</strong>
        {status && !status.is_open && <small>المطعم خارج مواعيد العمل دلوقتي</small>}
      </div>
      <Switch checked={accepting} onChange={(checked) => toggle.mutate(checked)} label="استقبال الطلبات" disabled={toggle.isPending} />
    </div>
  );
}
