import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Phone } from 'lucide-react';
import { api } from '../../lib/api';
import type { ManageBranch, ManageBranchPatch } from '../../types';
import { errorMessage } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import { Switch } from './Switch';
import styles from './Dashboard.module.css';

export function DashboardBranchesPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['manage', 'branches'],
    queryFn: api.manageBranches,
    retry: 1,
  });

  const patch = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) =>
      api.manageBranchPatch(id, { is_active: isActive }),
    onSuccess: (updated) => {
      toast(updated.is_active ? `تم تفعيل فرع «${updated.name}».` : `تم إيقاف فرع «${updated.name}».`);
      queryClient.invalidateQueries({ queryKey: ['manage', 'branches'] });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const english = useMutation({
    mutationFn: ({ id, change }: { id: number; change: ManageBranchPatch }) => api.manageBranchPatch(id, change),
    onSuccess: (updated) => {
      toast(`تم حفظ بيانات فرع «${updated.name}» بالإنجليزي.`);
      queryClient.invalidateQueries({ queryKey: ['manage', 'branches'] });
      queryClient.invalidateQueries({ queryKey: ['branches'] });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  const saveEnglish = (branch: ManageBranch, field: 'name_en' | 'address_en', raw: string) => {
    const value = raw.trim();
    if (value === (branch[field] ?? '')) return;
    english.mutate({ id: branch.id, change: { [field]: value } });
  };

  return (
    <section>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>الفروع</h1>
          <p className={styles.pageSub}>فعّل أو أوقف الفروع المتاحة للطلب.</p>
        </div>
      </div>
      {query.isPending ? (
        <p className={styles.loading} role="status">جارٍ تحميل الفروع…</p>
      ) : query.isError ? (
        <p className={styles.errorBox} role="alert">{errorMessage(query.error)}</p>
      ) : (query.data?.length ?? 0) === 0 ? (
        <p className={styles.empty}>لا توجد فروع مسجلة.</p>
      ) : (
        <div className={styles.branchesList}>
          {query.data?.map((branch) => (
            <article key={branch.id} className={styles.branchCard}>
              <div className={styles.branchInfo}>
                <h2 className={styles.branchName}><MapPin size={15} /> {branch.name}</h2>
                <p className={styles.branchMeta}>{branch.address}</p>
                <p className={styles.branchMeta}><Phone size={13} /> {branch.phone}</p>
                <input key={`name-${branch.name_en ?? ''}`} className={styles.input} dir="ltr" defaultValue={branch.name_en ?? ''} placeholder="English name" aria-label={`اسم فرع ${branch.name} بالإنجليزي`} maxLength={120} onBlur={(e) => saveEnglish(branch, 'name_en', e.target.value)} />
                <input key={`address-${branch.address_en ?? ''}`} className={styles.input} dir="ltr" defaultValue={branch.address_en ?? ''} placeholder="English address" aria-label={`عنوان فرع ${branch.name} بالإنجليزي`} maxLength={250} onBlur={(e) => saveEnglish(branch, 'address_en', e.target.value)} />
              </div>
              <div className={styles.branchToggle}>
                <Switch
                  checked={branch.is_active}
                  onChange={(checked) => patch.mutate({ id: branch.id, isActive: checked })}
                  label={`تفعيل فرع ${branch.name}`}
                  disabled={patch.isPending}
                />
                <span className={styles.toggleLabel}>{branch.is_active ? 'نشط' : 'موقوف'}</span>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}