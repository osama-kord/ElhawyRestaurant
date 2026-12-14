import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { api } from '../../lib/api';
import { errorMessage } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import styles from './Dashboard.module.css';

interface SettingsForm {
  name: string;
  phone: string;
  whatsapp: string;
  address: string;
  delivery_fee: string;
  minimum_order: string;
}

const emptyForm: SettingsForm = {
  name: '', phone: '', whatsapp: '', address: '', delivery_fee: '', minimum_order: '',
};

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
      phone: query.data.phone,
      whatsapp: query.data.whatsapp,
      address: query.data.address,
      delivery_fee: String(query.data.delivery_fee),
      minimum_order: String(query.data.minimum_order),
    });
  }, [query.data]);

  const save = useMutation({
    mutationFn: () => api.manageSettingsPatch({
      name: form.name.trim(),
      phone: form.phone.trim(),
      whatsapp: form.whatsapp.trim(),
      address: form.address.trim(),
      delivery_fee: form.delivery_fee,
      minimum_order: form.minimum_order,
    }),
    onSuccess: () => {
      toast('تم حفظ إعدادات المطعم.');
      queryClient.invalidateQueries({ queryKey: ['manage', 'settings'] });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const setField = (field: keyof SettingsForm) =>
    (event: ChangeEvent<HTMLInputElement>) =>
      setForm((current) => ({ ...current, [field]: event.target.value }));

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  return (
    <section>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>إعدادات المطعم</h1>
          <p className={styles.pageSub}>بيانات التواصل ورسوم التوصيل والحد الأدنى للطلب.</p>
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
          </div>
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