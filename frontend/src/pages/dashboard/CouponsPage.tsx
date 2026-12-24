import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, TicketPercent, Trash2 } from 'lucide-react';
import { api, fieldErrors } from '../../lib/api';
import { errorMessage } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import { formatPrice } from '../../lib/utils';
import type { ManageCoupon, ManageCouponInput } from '../../types';
import { Switch } from './Switch';
import styles from './Dashboard.module.css';

const COUPONS_KEY = ['manage', 'coupons'] as const;
const emptyDraft = { code: '', kind: 'percent' as 'percent' | 'fixed', value: '', max_discount: '', min_subtotal: '', ends_on: '', max_uses: '', max_uses_per_phone: '1', description: '', description_en: '' };

const nullable = (value: string) => (value.trim() === '' ? null : value.trim());
// "Valid until" is a calendar day in Cairo: the code works through the end of that day.
const endOfDay = (day: string) => (day ? `${day}T23:59:59+02:00` : null);

/** Human summary of a coupon's rule, e.g. "15% بحد أقصى 50 ج.م · من 200 ج.م". */
export const couponRule = (coupon: Pick<ManageCoupon, 'kind' | 'value' | 'max_discount' | 'min_subtotal'>) => {
  const head = coupon.kind === 'percent' ? `${Number(coupon.value)}%` : formatPrice(coupon.value);
  const cap = coupon.kind === 'percent' && coupon.max_discount ? ` بحد أقصى ${formatPrice(coupon.max_discount)}` : '';
  const min = Number(coupon.min_subtotal) > 0 ? ` · لطلب من ${formatPrice(coupon.min_subtotal)}` : '';
  return `خصم ${head}${cap}${min}`;
};

export function DashboardCouponsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(emptyDraft);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const query = useQuery({ queryKey: COUPONS_KEY, queryFn: api.manageCoupons, retry: 1 });
  const refresh = () => queryClient.invalidateQueries({ queryKey: COUPONS_KEY });
  const set = (field: keyof typeof emptyDraft, value: string) => { setDraft((current) => ({ ...current, [field]: value })); setErrors({}); };

  const create = useMutation({
    mutationFn: (input: ManageCouponInput) => api.manageCreateCoupon(input),
    onSuccess: (coupon) => { toast(`الكوبون ${coupon.code} جاهز.`); setDraft(emptyDraft); refresh(); },
    onError: (error) => { setErrors(fieldErrors(error)); toast(errorMessage(error), 'error'); },
  });
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: ManageCouponInput }) => api.manageUpdateCoupon(id, patch),
    onSuccess: (coupon) => { toast(coupon.is_active ? `${coupon.code} شغال.` : `${coupon.code} متوقف.`); refresh(); },
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  const remove = useMutation({
    mutationFn: (coupon: ManageCoupon) => api.manageDeleteCoupon(coupon.id),
    onSuccess: (_data, coupon) => { toast(coupon.uses_count ? `${coupon.code} اتستخدم قبل كده، فاتوقف بدل ما يتمسح.` : `تم حذف ${coupon.code}.`); refresh(); },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate({
      code: draft.code.trim(),
      description: draft.description.trim(),
      description_en: draft.description_en.trim(),
      kind: draft.kind,
      value: draft.value,
      max_discount: draft.kind === 'percent' ? nullable(draft.max_discount) : null,
      min_subtotal: draft.min_subtotal.trim() || '0',
      ends_at: endOfDay(draft.ends_on),
      max_uses: draft.max_uses ? Number(draft.max_uses) : null,
      max_uses_per_phone: draft.max_uses_per_phone ? Number(draft.max_uses_per_phone) : null,
      is_active: true,
    });
  };
  const field = (name: string) => errors[name] && <small className={styles.fieldErr}>{errors[name]}</small>;

  return (
    <section>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>كوبونات الخصم</h1>
          <p className={styles.pageSub}>اعمل كود للإعلانات والعروض. الخصم على الأكل بس، والتوصيل بيتحسب عادي.</p>
        </div>
      </div>

      <form className={styles.couponForm} onSubmit={submit} aria-label="كوبون جديد" noValidate>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="coupon-new-code">الكود</label>
          <input id="coupon-new-code" className={styles.input} dir="ltr" value={draft.code} onChange={(e) => set('code', e.target.value.toUpperCase())} placeholder="HAWY10" maxLength={32} required />
          {field('code')}
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="coupon-kind">نوع الخصم</label>
          <select id="coupon-kind" className={styles.input} value={draft.kind} onChange={(e) => set('kind', e.target.value)}>
            <option value="percent">نسبة %</option>
            <option value="fixed">مبلغ ثابت</option>
          </select>
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="coupon-value">{draft.kind === 'percent' ? 'النسبة %' : 'المبلغ'}</label>
          <input id="coupon-value" className={styles.input} type="number" min="0.01" max={draft.kind === 'percent' ? 100 : undefined} step="0.01" inputMode="decimal" value={draft.value} onChange={(e) => set('value', e.target.value)} required />
          {field('value')}
        </div>
        {draft.kind === 'percent' && (
          <div className={styles.field}>
            <label className={styles.label} htmlFor="coupon-cap">أقصى خصم</label>
            <input id="coupon-cap" className={styles.input} type="number" min="0" step="0.01" inputMode="decimal" value={draft.max_discount} onChange={(e) => set('max_discount', e.target.value)} placeholder="من غير حد" />
          </div>
        )}
        <div className={styles.field}>
          <label className={styles.label} htmlFor="coupon-min">أقل طلب</label>
          <input id="coupon-min" className={styles.input} type="number" min="0" step="0.01" inputMode="decimal" value={draft.min_subtotal} onChange={(e) => set('min_subtotal', e.target.value)} placeholder="0" />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="coupon-ends">شغال لحد يوم</label>
          <input id="coupon-ends" className={styles.input} type="date" value={draft.ends_on} onChange={(e) => set('ends_on', e.target.value)} />
          {field('ends_at')}
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="coupon-max">عدد الاستخدامات</label>
          <input id="coupon-max" className={styles.input} type="number" min="1" inputMode="numeric" value={draft.max_uses} onChange={(e) => set('max_uses', e.target.value)} placeholder="مفتوح" />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="coupon-per-phone">لكل رقم</label>
          <input id="coupon-per-phone" className={styles.input} type="number" min="1" inputMode="numeric" value={draft.max_uses_per_phone} onChange={(e) => set('max_uses_per_phone', e.target.value)} placeholder="مفتوح" />
        </div>
        <div className={`${styles.field} ${styles.couponWide}`}>
          <label className={styles.label} htmlFor="coupon-desc">وصف يظهر للعميل (اختياري)</label>
          <input id="coupon-desc" className={styles.input} value={draft.description} onChange={(e) => set('description', e.target.value)} maxLength={120} placeholder="خصم أول طلب" />
        </div>
        <div className={`${styles.field} ${styles.couponWide}`}>
          <label className={styles.label} htmlFor="coupon-desc-en">الوصف بالإنجليزي (اختياري)</label>
          <input id="coupon-desc-en" className={styles.input} dir="ltr" value={draft.description_en} onChange={(e) => set('description_en', e.target.value)} maxLength={120} placeholder="First order discount" />
        </div>
        <button type="submit" className={styles.saveBtn} disabled={create.isPending || !draft.code.trim() || !draft.value}><Plus size={17} /><span>إنشاء الكوبون</span></button>
      </form>

      {query.isPending ? (
        <p className={styles.loading} role="status">جارٍ تحميل الكوبونات…</p>
      ) : query.isError ? (
        <p className={styles.errorBox} role="alert">{errorMessage(query.error)}</p>
      ) : !query.data?.length ? (
        <p className={styles.empty}>مفيش كوبونات لسه.</p>
      ) : (
        <div className={styles.couponList}>
          {query.data.map((coupon) => {
            const expired = coupon.ends_at ? Date.parse(coupon.ends_at) <= Date.now() : false;
            return (
              <article key={coupon.id} className={`${styles.couponCard} ${coupon.is_active && !expired ? '' : styles.zoneRowInactive}`} data-testid="coupon-row">
                <div className={styles.couponHead}>
                  <TicketPercent size={18} />
                  <strong dir="ltr">{coupon.code}</strong>
                  {expired && <span className={styles.badgeMuted}>انتهى</span>}
                  <Switch checked={coupon.is_active} onChange={(checked) => update.mutate({ id: coupon.id, patch: { is_active: checked } })} label={`تشغيل ${coupon.code}`} disabled={update.isPending} />
                </div>
                <p className={styles.couponRule}>{couponRule(coupon)}</p>
                {coupon.description && <p className={styles.zoneMeta}>{coupon.description}</p>}
                <div className={styles.couponStats}>
                  <span><b>{coupon.uses_count}</b>{coupon.max_uses ? ` / ${coupon.max_uses}` : ''} استخدام</span>
                  <span>وفّر للعملاء <b>{formatPrice(coupon.discount_total)}</b></span>
                  {coupon.ends_at && <span>لحد {new Date(coupon.ends_at).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', numberingSystem: 'latn' })}</span>}
                </div>
                <button type="button" className={styles.iconDanger} onClick={() => { if (window.confirm(`حذف الكوبون ${coupon.code}؟`)) remove.mutate(coupon); }} aria-label={`حذف ${coupon.code}`} disabled={remove.isPending}><Trash2 size={16} /></button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
