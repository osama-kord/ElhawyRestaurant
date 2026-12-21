import { formatPrice } from '../../lib/utils';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { api } from '../../lib/api';
import { errorMessage } from '../../hooks/useApi';
import type { OrderStatus } from '../../types';
import { ReportsPanel } from './ReportsPanel';
import styles from './Dashboard.module.css';

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'قيد الانتظار',
  confirmed: 'تم التأكيد',
  preparing: 'جارٍ التحضير',
  on_the_way: 'في الطريق',
  completed: 'مكتمل',
  cancelled: 'ملغي',
};

const BADGE_STYLES: Record<OrderStatus, string> = {
  pending: styles.badgePending,
  confirmed: styles.badgeConfirmed,
  preparing: styles.badgePreparing,
  on_the_way: styles.badgeOnTheWay,
  completed: styles.badgeCompleted,
  cancelled: styles.badgeCancelled,
};

const money = (value: number | string, currency: string) => formatPrice(value, currency);
const dayLabel = (date: string) =>
  new Intl.DateTimeFormat('ar-EG', { weekday: 'short' }).format(new Date(`${date}T12:00:00`));

export function DashboardStatsPage() {
  const query = useQuery({
    queryKey: ['manage', 'stats'],
    queryFn: () => api.manageStats(),
    refetchInterval: 30_000,
    retry: 1,
  });

  const stats = query.data;
  const currency = stats?.currency ?? 'EGP';
  const maxRevenue = Math.max(1, ...(stats?.daily.map((d) => Number(d.revenue)) ?? [0]));

  return (
    <section>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>الإحصائيات</h1>
          <p className={styles.pageSub}>تحديث تلقائي كل 30 ثانية — الإيراد يستثني الطلبات الملغاة</p>
        </div>
        <button type="button" className={styles.pageBtn} onClick={() => query.refetch()} disabled={query.isFetching}>
          <RefreshCw size={14} /> تحديث
        </button>
      </div>

      {query.isPending ? (
        <p className={styles.loading} role="status">جارٍ تحميل الإحصائيات…</p>
      ) : query.isError ? (
        <p className={styles.errorBox} role="alert">{errorMessage(query.error)}</p>
      ) : stats ? (
        <>
          <div className={styles.statsCards}>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>طلبات اليوم</span>
              <span className={styles.statValue}>{stats.today.orders}</span>
            </div>
            <div className={`${styles.statCard} ${styles.statAccent}`}>
              <span className={styles.statLabel}>إيراد اليوم</span>
              <span className={styles.statValue}>{money(stats.today.revenue, currency)}</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>قيد الانتظار الآن</span>
              <span className={styles.statValue}>{stats.today.pending}</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>متوسط الطلب</span>
              <span className={styles.statValue}>{money(stats.totals.avg_order, currency)}</span>
            </div>
          </div>

          <div className={styles.statsGrid}>
            <div className={styles.chartCard}>
              <h2 className={styles.cardTitle}>إيراد آخر 7 أيام</h2>
              <div className={styles.chart} role="img" aria-label="مخطط إيراد آخر سبعة أيام">
                {stats.daily.map((day) => (
                  <div key={day.date} className={styles.chartCol} title={`${day.date}: ${money(day.revenue, currency)} — ${day.orders} طلب`}>
                    <span className={styles.chartValue}>{Number(day.revenue) > 0 ? Number(day.revenue).toFixed(0) : ''}</span>
                    <div className={styles.chartBar}>
                      <div
                        className={styles.chartBarFill}
                        style={{ height: `${Math.round((Number(day.revenue) / maxRevenue) * 100)}%` }}
                      />
                    </div>
                    <span className={styles.chartLabel}>{dayLabel(day.date)}</span>
                  </div>
                ))}
              </div>
              <div className={styles.statusChips}>
                {(Object.keys(STATUS_LABELS) as OrderStatus[]).map((key) => (
                  <span key={key} className={`${styles.badge} ${BADGE_STYLES[key]}`}>
                    {STATUS_LABELS[key]}: {stats.status_counts[key]}
                  </span>
                ))}
              </div>
            </div>

            <div className={styles.chartCard}>
              <h2 className={styles.cardTitle}>الأعلى مبيعًا</h2>
              {stats.top_products.length === 0 ? (
                <p className={styles.empty}>لا توجد مبيعات بعد.</p>
              ) : (
                <ul className={styles.topList}>
                  {stats.top_products.map((item) => (
                    <li key={item.name} className={styles.topRow}>
                      <span className={styles.topName}>{item.name}</span>
                      <span className={styles.topQty}>{item.quantity} قطعة</span>
                      <span className={styles.topRevenue}>{money(item.revenue, currency)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className={styles.pageSub}>
                الإجمالي: {stats.totals.orders} طلب — {money(stats.totals.revenue, currency)}
              </p>
            </div>
          </div>
          <ReportsPanel />
        </>
      ) : null}
    </section>
  );
}