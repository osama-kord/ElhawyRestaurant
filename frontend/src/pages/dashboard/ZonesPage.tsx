import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { errorMessage } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import type { ManageDeliveryZone, ManageDeliveryZoneInput } from '../../types';
import { Switch } from './Switch';
import styles from './Dashboard.module.css';

const ZONES_KEY = ['manage', 'zones'] as const;
const emptyZone = { name: '', name_en: '', fee: '', minimum_order: '', extra_minutes: '0' };

/** Delivery areas with their own fee, minimum order and extra delivery time. */
export function DashboardZonesPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(emptyZone);
  const query = useQuery({ queryKey: ZONES_KEY, queryFn: api.manageZones, retry: 1 });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ZONES_KEY });
    queryClient.invalidateQueries({ queryKey: ['delivery-zones'] });
    queryClient.invalidateQueries({ queryKey: ['settings'] });
  };

  const create = useMutation({
    mutationFn: (zone: ManageDeliveryZoneInput) => api.manageCreateZone(zone),
    onSuccess: (zone) => { toast(`تمت إضافة منطقة «${zone.name}».`); setDraft(emptyZone); refresh(); },
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: Partial<ManageDeliveryZoneInput> }) => api.manageUpdateZone(id, patch),
    onSuccess: () => { toast('تم حفظ المنطقة.'); refresh(); },
    onError: (error) => { toast(errorMessage(error), 'error'); refresh(); },
  });
  const remove = useMutation({
    mutationFn: (zone: ManageDeliveryZone) => api.manageDeleteZone(zone.id),
    onSuccess: (_data, zone) => { toast(zone.order_count ? `«${zone.name}» عليها طلبات قديمة، فاتوقفت بدل ما تتمسح.` : `تم حذف «${zone.name}».`); refresh(); },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.name.trim() || draft.fee === '') return;
    create.mutate({
      name: draft.name.trim(),
      name_en: draft.name_en.trim(),
      fee: draft.fee,
      minimum_order: draft.minimum_order === '' ? null : draft.minimum_order,
      extra_minutes: Number(draft.extra_minutes || 0),
      is_active: true,
    });
  };
  const saveField = (zone: ManageDeliveryZone, field: 'name' | 'name_en' | 'fee' | 'minimum_order' | 'extra_minutes', raw: string) => {
    const current = zone[field] === null || zone[field] === undefined ? '' : String(zone[field]);
    if (raw.trim() === current) return;
    if (field === 'name' && !raw.trim()) return;
    const value = field === 'extra_minutes' ? Number(raw || 0) : field === 'minimum_order' ? (raw === '' ? null : raw) : raw.trim();
    update.mutate({ id: zone.id, patch: { [field]: value } as Partial<ManageDeliveryZoneInput> });
  };
  const confirmRemove = (zone: ManageDeliveryZone) => {
    if (window.confirm(`حذف منطقة «${zone.name}»؟`)) remove.mutate(zone);
  };

  return (
    <section>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>مناطق التوصيل</h1>
          <p className={styles.pageSub}>لكل منطقة رسوم توصيل وحد أدنى ووقت إضافي. لو فيه مناطق مفعلة، العميل لازم يختار منطقته.</p>
        </div>
      </div>

      <form className={styles.zoneForm} onSubmit={submit} aria-label="إضافة منطقة">
        <div className={styles.field}>
          <label className={styles.label} htmlFor="zone-name">اسم المنطقة</label>
          <input id="zone-name" className={styles.input} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={80} required placeholder="مثال: مدينة نصر" />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="zone-name-en">الاسم بالإنجليزي</label>
          <input id="zone-name-en" className={styles.input} dir="ltr" value={draft.name_en} onChange={(e) => setDraft({ ...draft, name_en: e.target.value })} maxLength={100} placeholder="Nasr City" />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="zone-fee">رسوم التوصيل</label>
          <input id="zone-fee" className={styles.input} type="number" min="0" step="0.01" inputMode="decimal" value={draft.fee} onChange={(e) => setDraft({ ...draft, fee: e.target.value })} required />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="zone-minimum">حد أدنى</label>
          <input id="zone-minimum" className={styles.input} type="number" min="0" step="0.01" inputMode="decimal" value={draft.minimum_order} onChange={(e) => setDraft({ ...draft, minimum_order: e.target.value })} placeholder="العام" />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="zone-minutes">دقايق زيادة</label>
          <input id="zone-minutes" className={styles.input} type="number" min="0" max="240" inputMode="numeric" value={draft.extra_minutes} onChange={(e) => setDraft({ ...draft, extra_minutes: e.target.value })} />
        </div>
        <button type="submit" className={styles.saveBtn} disabled={create.isPending}><Plus size={17} /><span>إضافة</span></button>
      </form>

      {query.isPending ? (
        <p className={styles.loading} role="status">جارٍ تحميل المناطق…</p>
      ) : query.isError ? (
        <p className={styles.errorBox} role="alert">{errorMessage(query.error)}</p>
      ) : !query.data?.length ? (
        <p className={styles.empty}>مفيش مناطق لسه — رسوم التوصيل العامة من الإعدادات هي اللي بتتطبق.</p>
      ) : (
        <div className={styles.zoneList}>
          {query.data.map((zone) => (
            <article key={`${zone.id}-${zone.name}-${zone.name_en ?? ''}-${zone.fee}-${zone.minimum_order}-${zone.extra_minutes}`} className={`${styles.zoneRow} ${zone.is_active ? '' : styles.zoneRowInactive}`} data-testid="zone-row">
              <div>
                <input className={`${styles.input} ${styles.zoneName}`} defaultValue={zone.name} aria-label="اسم المنطقة" onBlur={(e) => saveField(zone, 'name', e.target.value)} />
                <input className={styles.input} dir="ltr" defaultValue={zone.name_en ?? ''} placeholder="English name" aria-label={`اسم ${zone.name} بالإنجليزي`} onBlur={(e) => saveField(zone, 'name_en', e.target.value)} maxLength={100} />
                <span className={styles.zoneMeta}>{zone.order_count} طلب</span>
              </div>
              <input className={styles.input} type="number" min="0" step="0.01" defaultValue={String(zone.fee)} aria-label={`رسوم توصيل ${zone.name}`} onBlur={(e) => saveField(zone, 'fee', e.target.value)} />
              <input className={styles.input} type="number" min="0" step="0.01" defaultValue={zone.minimum_order ?? ''} placeholder="الحد العام" aria-label={`الحد الأدنى ${zone.name}`} onBlur={(e) => saveField(zone, 'minimum_order', e.target.value)} />
              <input className={styles.input} type="number" min="0" max="240" defaultValue={zone.extra_minutes} aria-label={`دقايق زيادة ${zone.name}`} onBlur={(e) => saveField(zone, 'extra_minutes', e.target.value)} />
              <Switch checked={zone.is_active} onChange={(checked) => update.mutate({ id: zone.id, patch: { is_active: checked } })} label={`تفعيل ${zone.name}`} disabled={update.isPending} />
              <button type="button" className={styles.iconDanger} onClick={() => confirmRemove(zone)} aria-label={`حذف ${zone.name}`} disabled={remove.isPending}><Trash2 size={16} /></button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
