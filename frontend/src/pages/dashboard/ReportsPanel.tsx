import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { BellRing, CalendarDays, FileSpreadsheet, TrendingDown, TrendingUp } from 'lucide-react';
import { api } from '../../lib/api';
import { errorMessage } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import { formatPrice } from '../../lib/utils';
import styles from './Dashboard.module.css';
import ui from './Reports.module.css';

/** Date-only arithmetic on "YYYY-MM-DD" strings, immune to time zones. */
export const shiftDay = (day: string, by: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + by);
  return date.toISOString().slice(0, 10);
};
const monthStart = (day: string, back = 0) => {
  const date = new Date(`${day.slice(0, 7)}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - back);
  return date.toISOString().slice(0, 10);
};

export type Preset = 'today' | 'yesterday' | 'week' | 'month' | 'last-month' | 'custom';
export const PRESETS: Array<[Preset, string]> = [
  ['today', 'النهارده'], ['yesterday', 'امبارح'], ['week', 'آخر 7 أيام'], ['month', 'الشهر ده'], ['last-month', 'الشهر اللي فات'], ['custom', 'فترة تانية'],
];

/** The date range of a preset, counted from the restaurant's current day. */
export const presetRange = (preset: Preset, today: string): [string, string] => {
  switch (preset) {
    case 'today': return [today, today];
    case 'yesterday': return [shiftDay(today, -1), shiftDay(today, -1)];
    case 'week': return [shiftDay(today, -6), today];
    case 'month': return [monthStart(today), today];
    case 'last-month': return [monthStart(today, 1), shiftDay(monthStart(today), -1)];
    default: return [today, today];
  }
};

const hourText = (hour: number) => {
  const shown = hour % 12 || 12;
  const part = hour >= 5 && hour < 12 ? 'الصبح' : hour >= 12 && hour < 15 ? 'الضهر' : hour >= 15 && hour < 18 ? 'العصر' : 'بالليل';
  return `${shown} ${part}`;
};

function DailySummaryCard() {
  const { toast } = useToast();
  const [date, setDate] = useState<string | undefined>();
  const query = useQuery({ queryKey: ['manage', 'daily-summary', date ?? 'last'], queryFn: () => api.manageDailySummary(date), retry: 1 });
  const summary = query.data;
  const send = useMutation({
    mutationFn: (day: string) => api.manageSendDailySummary(day),
    onSuccess: (result) => toast(result.sent ? 'الملخص اتبعت لموبايلك. بص على الإشعارات.' : 'ما وصلش لأي جهاز. فعّل إشعارات الطلبات تاني من صفحة الطلبات.', result.sent ? 'success' : 'error'),
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  const excel = useMutation({
    mutationFn: (day: string) => api.downloadOrdersExcel(day, day),
    onSuccess: (name) => toast(`نزل الملف ${name}.`),
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  const change = summary?.change_vs_last_week;

  return (
    <div className={styles.chartCard}>
      <div className={ui.cardHead}>
        <h2 className={styles.cardTitle}>ملخص يوم</h2>
        <label className={ui.dateField}>
          <CalendarDays size={15} />
          <input type="date" value={date ?? summary?.date ?? ''} max={summary?.current_day} onChange={(e) => setDate(e.target.value || undefined)} aria-label="اختار اليوم" />
        </label>
      </div>
      {query.isPending ? (
        <p className={styles.loading} role="status">جارٍ التحميل…</p>
      ) : query.isError ? (
        <p className={styles.errorBox} role="alert">{errorMessage(query.error)}</p>
      ) : summary ? (
        <>
          <p className={ui.dayLabel}>{summary.label}{summary.date === summary.current_day ? ' (لسه شغال)' : ''}</p>
          <div className={ui.numbers}>
            <div><span>الطلبات</span><strong>{summary.orders}</strong></div>
            <div className={ui.accent}><span>الإيراد</span><strong>{formatPrice(summary.revenue)}</strong></div>
            <div><span>متوسط الطلب</span><strong>{formatPrice(Math.round(Number(summary.avg_order)))}</strong></div>
            <div><span>ملغي</span><strong>{summary.cancelled}</strong></div>
          </div>
          <ul className={ui.facts}>
            {change !== null && change !== undefined && (
              <li className={change >= 0 ? ui.up : ui.down}>
                {change >= 0 ? <TrendingUp size={15} /> : <TrendingDown size={15} />}
                {change >= 0 ? 'أعلى' : 'أقل'} بـ {Math.abs(change)}% من نفس اليوم الأسبوع اللي فات ({formatPrice(summary.last_week_revenue)})
              </li>
            )}
            {summary.orders > 0 && <li>توصيل {summary.delivery} · استلام {summary.pickup}{summary.dine_in ? ` · في المطعم ${summary.dine_in}` : ''}{Number(summary.discounts) > 0 ? ` · خصومات ${formatPrice(summary.discounts)}` : ''}</li>}
            {summary.busiest_hour !== null && <li>أكتر ساعة فيها طلبات: {hourText(summary.busiest_hour)}</li>}
            {summary.top.length > 0 && <li>الأكثر طلبًا: {summary.top.map((item) => `${item.name} (${item.quantity})`).join('، ')}</li>}
          </ul>
          <div className={ui.actions}>
            <button type="button" className={styles.pageBtn} onClick={() => send.mutate(summary.date)} disabled={send.isPending}>
              <BellRing size={15} /> {send.isPending ? 'جارٍ الإرسال…' : 'ابعته لموبايلي دلوقتي'}
            </button>
            <button type="button" className={styles.pageBtn} onClick={() => excel.mutate(summary.date)} disabled={excel.isPending}>
              <FileSpreadsheet size={15} /> Excel لليوم ده
            </button>
          </div>
          <p className={styles.hint}>الملخص ده بيوصل لموبايلات المديرين لوحده كل يوم بعد القفل. اليوم بيبدأ من ميعاد الفتح، فطلبات بعد نص الليل بتتحسب على نفس اليوم.</p>
        </>
      ) : null}
    </div>
  );
}

function ExcelCard() {
  const { toast } = useToast();
  const today = useQuery({ queryKey: ['manage', 'daily-summary', 'last'], queryFn: () => api.manageDailySummary(), retry: 1 }).data?.current_day;
  const [preset, setPreset] = useState<Preset>('week');
  const [custom, setCustom] = useState<[string, string]>(['', '']);
  const range: [string, string] | null = !today ? null : preset === 'custom' ? custom : presetRange(preset, today);
  const valid = Boolean(range && range[0] && range[1] && range[0] <= range[1]);
  const download = useMutation({
    mutationFn: ([from, to]: [string, string]) => api.downloadOrdersExcel(from, to),
    onSuccess: (name) => toast(`نزل الملف ${name}.`),
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  return (
    <div className={styles.chartCard}>
      <h2 className={styles.cardTitle}>تنزيل الطلبات Excel</h2>
      <p className={styles.hint}>ملف فيه 3 صفحات: ملخص بالأيام وطرق الدفع، وكل طلب في سطر (العميل والأصناف والمبلغ)، والأصناف الأكثر مبيعًا. ينفع يتبعت للمحاسب على طول.</p>
      <div className={styles.dayChips} role="radiogroup" aria-label="الفترة">
        {PRESETS.map(([key, label]) => (
          <button key={key} type="button" role="radio" aria-checked={preset === key} className={`${styles.tab} ${preset === key ? styles.tabActive : ''}`} onClick={() => setPreset(key)}>{label}</button>
        ))}
      </div>
      {preset === 'custom' && (
        <div className={ui.customRange}>
          <label>من <input type="date" className={styles.input} value={custom[0]} max={today} onChange={(e) => setCustom([e.target.value, custom[1]])} /></label>
          <label>لحد <input type="date" className={styles.input} value={custom[1]} max={today} onChange={(e) => setCustom([custom[0], e.target.value])} /></label>
        </div>
      )}
      {range && valid && <p className={ui.rangeText}>{range[0] === range[1] ? range[0] : `${range[0]} ← ${range[1]}`}</p>}
      <button type="button" className={styles.saveBtn} disabled={!valid || download.isPending} onClick={() => range && download.mutate(range)}>
        <FileSpreadsheet size={17} /><span>{download.isPending ? 'جارٍ التجهيز…' : 'نزّل الملف'}</span>
      </button>
    </div>
  );
}

export function ReportsPanel() {
  return (
    <div className={ui.grid}>
      <DailySummaryCard />
      <ExcelCard />
    </div>
  );
}
