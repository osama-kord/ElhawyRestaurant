import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { api } from '../../lib/api';
import { errorMessage } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import { Switch } from './Switch';
import styles from './Dashboard.module.css';

interface SettingsForm {
  name: string;
  name_en: string;
  phone: string;
  whatsapp: string;
  address: string;
  address_en: string;
  delivery_fee: string;
  minimum_order: string;
  opens_at: string;
  closes_at: string;
  closed_days: number[];
  is_accepting_orders: boolean;
  pause_message: string;
  pause_message_en: string;
}

const emptyForm: SettingsForm = {
  name: '', name_en: '', phone: '', whatsapp: '', address: '', address_en: '', delivery_fee: '', minimum_order: '',
  opens_at: '12:00', closes_at: '02:00', closed_days: [], is_accepting_orders: true, pause_message: '', pause_message_en: '',
};

// Backend weekday numbers: 0 = Monday … 6 = Sunday. Listed in the Egyptian week order.
const WEEKDAYS: Array<[number, string]> = [[5, 'السبت'], [6, 'الأحد'], [0, 'الاتنين'], [1, 'التلات'], [2, 'الأربع'], [3, 'الخميس'], [4, 'الجمعة']];

export function DashboardSettingsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<SettingsForm>(emptyForm);

  const query = useQuery({
    queryKey: ['manage', 'settings'],
    queryFn: api.manageSettings,
    retry: 1,
  });

  useEffect(() => {
    if (!query.data) return;
    setForm({
      name: query.data.name,
      name_en: query.data.name_en ?? '',
      phone: query.data.phone,
      whatsapp: query.data.whatsapp,
      address: query.data.address,
      address_en: query.data.address_en ?? '',
      delivery_fee: String(query.data.delivery_fee),
      minimum_order: String(query.data.minimum_order),
      opens_at: (query.data.opens_at ?? '12:00').slice(0, 5),
      closes_at: (query.data.closes_at ?? '02:00').slice(0, 5),
      closed_days: query.data.closed_days ?? [],
      is_accepting_orders: query.data.is_accepting_orders !== false,
      pause_message: query.data.pause_message ?? '',
      pause_message_en: query.data.pause_message_en ?? '',
    });
  }, [query.data]);

  const save = useMutation({
    mutationFn: () => api.manageSettingsPatch({
      name: form.name.trim(),
      name_en: form.name_en.trim(),
      phone: form.phone.trim(),
      whatsapp: form.whatsapp.trim(),
      address: form.address.trim(),
      address_en: form.address_en.trim(),
      delivery_fee: form.delivery_fee,
      minimum_order: form.minimum_order,
      opens_at: form.opens_at,
      closes_at: form.closes_at,
      closed_days: form.closed_days,
      is_accepting_orders: form.is_accepting_orders,
      pause_message: form.pause_message.trim(),
      pause_message_en: form.pause_message_en.trim(),
    }),
    onSuccess: () => {
      toast('تم حفظ إعدادات المطعم.');
      queryClient.invalidateQueries({ queryKey: ['manage', 'settings'] });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const setField = (field: keyof SettingsForm) =>
    (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((current) => ({ ...current, [field]: event.target.value }));

  const toggleDay = (day: number) => setForm((current) => ({
    ...current,
    closed_days: current.closed_days.includes(day) ? current.closed_days.filter((value) => value !== day) : [...current.closed_days, day].sort(),
  }));
  const status = query.data?.status;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  return (
    <section>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>إعدادات المطعم</h1>
          <p className={styles.pageSub}>بيانات التواصل، مواعيد العمل، رسوم التوصيل والحد الأدنى للطلب.</p>
        </div>
      </div>
      {query.isPending ? (
        <p className={styles.loading} role="status">جارٍ تحميل الإعدادات…</p>
      ) : query.isError ? (
        <p className={styles.errorBox} role="alert">{errorMessage(query.error)}</p>
      ) : (
        <form className={styles.form} onSubmit={handleSubmit}>
          <div className={styles.formGrid}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="settings-name">اسم المطعم</label>
              <input id="settings-name" className={styles.input} value={form.name} onChange={setField('name')} required />
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="settings-name-en">اسم المطعم بالإنجليزي</label>
              <input id="settings-name-en" className={styles.input} dir="ltr" value={form.name_en} onChange={setField('name_en')} placeholder="Elhawy Grill" />
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="settings-phone">رقم الهاتف</label>
              <input id="settings-phone" className={styles.input} value={form.phone} onChange={setField('phone')} required />
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="settings-whatsapp">رقم واتساب</label>
              <input id="settings-whatsapp" className={styles.input} value={form.whatsapp} onChange={setField('whatsapp')} required />
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="settings-delivery">رسوم التوصيل</label>
              <input id="settings-delivery" className={styles.input} type="number" min="0" step="0.01" value={form.delivery_fee} onChange={setField('delivery_fee')} required />
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="settings-minimum">الحد الأدنى للطلب</label>
              <input id="settings-minimum" className={styles.input} type="number" min="0.01" step="0.01" value={form.minimum_order} onChange={setField('minimum_order')} required />
            </div>
            <div className={`${styles.field} ${styles.fieldWide}`}>
              <label className={styles.label} htmlFor="settings-address">العنوان</label>
              <input id="settings-address" className={styles.input} value={form.address} onChange={setField('address')} />
            </div>
            <div className={`${styles.field} ${styles.fieldWide}`}>
              <label className={styles.label} htmlFor="settings-address-en">العنوان بالإنجليزي</label>
              <input id="settings-address-en" className={styles.input} dir="ltr" value={form.address_en} onChange={setField('address_en')} />
            </div>
          </div>

          <fieldset className={styles.hoursBox}>
            <legend className={styles.label}>مواعيد العمل</legend>
            {status && (
              <p className={`${styles.statusLine} ${status.accepting_orders ? styles.statusOpen : styles.statusClosed}`} role="status">
                {status.accepting_orders ? 'المطعم بيستقبل طلبات دلوقتي' : status.message}
              </p>
            )}
            <div className={styles.formGrid}>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="settings-opens">بيفتح الساعة</label>
                <input id="settings-opens" className={styles.input} type="time" value={form.opens_at} onChange={setField('opens_at')} required />
              </div>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="settings-closes">بيقفل الساعة</label>
                <input id="settings-closes" className={styles.input} type="time" value={form.closes_at} onChange={setField('closes_at')} required />
                <small className={styles.hint}>لو وقت القفل قبل وقت الفتح يبقى بعد نص الليل. نفس الوقت = 24 ساعة.</small>
              </div>
            </div>
            <div className={styles.field}>
              <span className={styles.label}>أيام الإجازة</span>
              <div className={styles.dayChips}>
                {WEEKDAYS.map(([day, label]) => (
                  <label key={day} className={`${styles.dayChip} ${form.closed_days.includes(day) ? styles.dayChipOn : ''}`}>
                    <input type="checkbox" checked={form.closed_days.includes(day)} onChange={() => toggleDay(day)} />
                    {label}
                  </label>
                ))}
              </div>
            </div>
            <div className={styles.pauseRow}>
              <Switch checked={!form.is_accepting_orders} onChange={(checked) => setForm((current) => ({ ...current, is_accepting_orders: !checked }))} label="إيقاف الطلبات مؤقتًا" />
              <div>
                <strong>إيقاف الطلبات مؤقتًا</strong>
                <small className={styles.hint}>استخدمها وقت الزحمة — العملاء يقدروا يتصفحوا بس مش هيقدروا يأكدوا طلب.</small>
              </div>
            </div>
            {!form.is_accepting_orders && (
              <div className={styles.field}>
                <label className={styles.label} htmlFor="settings-pause">رسالة للعملاء (اختياري)</label>
                <input id="settings-pause" className={styles.input} value={form.pause_message} onChange={setField('pause_message')} maxLength={160} placeholder="المطبخ عليه ضغط كبير دلوقتي…" />
              </div>
            )}
            {!form.is_accepting_orders && (
              <div className={styles.field}>
                <label className={styles.label} htmlFor="settings-pause-en">الرسالة بالإنجليزي (اختياري)</label>
                <input id="settings-pause-en" className={styles.input} dir="ltr" value={form.pause_message_en} onChange={setField('pause_message_en')} maxLength={160} placeholder="The kitchen is very busy right now…" />
              </div>
            )}
          </fieldset>

          <div className={styles.formActions}>
            <button type="submit" className={styles.saveBtn} disabled={save.isPending}>
              <Save size={17} />
              <span>{save.isPending ? 'جارٍ الحفظ…' : 'حفظ التغييرات'}</span>
            </button>
            {save.isSuccess && <span className={styles.savedNote}>تم الحفظ بنجاح.</span>}
          </div>
        </form>
      )}
    </section>
  );
}