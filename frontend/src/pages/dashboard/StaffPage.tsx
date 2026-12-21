import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, ShieldCheck, UserPlus } from 'lucide-react';
import { api, fieldErrors } from '../../lib/api';
import { errorMessage } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import type { StaffInput, StaffMember, StaffRole } from '../../types';
import { Switch } from './Switch';
import { ROLE_HINTS, ROLE_LABELS } from './roles';
import styles from './Dashboard.module.css';
import menu from './MenuEditor.module.css';

const KEY = ['manage', 'staff'] as const;
const emptyDraft = { name: '', username: '', password: '', role: 'cashier' as StaffRole };

const lastSeen = (value: string | null) => (value
  ? `آخر دخول ${new Date(value).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', numberingSystem: 'latn' })}`
  : 'لسه ما دخلش');

function StaffCard({ member }: { member: StaffMember }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [resetting, setResetting] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const locked = member.is_superuser || member.is_me;

  const update = useMutation({
    mutationFn: (input: StaffInput) => api.manageUpdateStaff(member.id, input),
    onSuccess: (saved, input) => {
      if (input.password) { toast(`كلمة سر ${saved.name || saved.username} اتغيرت، وأي جهاز كان فاتح بيها اتقفل.`); setResetting(false); setPassword(''); }
      else if (input.is_active !== undefined) toast(saved.is_active ? `حساب ${saved.username} اشتغل.` : `حساب ${saved.username} اتوقف ومش هيقدر يدخل.`);
      else toast(`${saved.name || saved.username} بقى ${ROLE_LABELS[saved.role]}.`);
      queryClient.invalidateQueries({ queryKey: KEY });
    },
    onError: (err) => { const found = fieldErrors(err); setError(found.password || errorMessage(err)); toast(errorMessage(err), 'error'); },
  });

  return (
    <article className={`${menu.staffCard} ${member.is_active ? '' : menu.dishHidden}`} data-testid="staff-row">
      <div className={menu.staffHead}>
        <span className={menu.avatar} aria-hidden="true">{(member.name || member.username).slice(0, 1).toUpperCase()}</span>
        <div className={menu.staffText}>
          <strong>{member.name || member.username}{member.is_me && <span className={menu.pillMuted}>أنت</span>}</strong>
          <span dir="ltr" className={menu.username}>@{member.username}</span>
        </div>
        {member.is_superuser
          ? <span className={menu.pill}><ShieldCheck size={13} /> صاحب الحساب</span>
          : (
            <select className={menu.roleSelect} value={member.role} disabled={locked || update.isPending}
              onChange={(e) => update.mutate({ role: e.target.value as StaffRole })} aria-label={`صلاحية ${member.username}`}>
              <option value="cashier">{ROLE_LABELS.cashier}</option>
              <option value="kitchen">{ROLE_LABELS.kitchen}</option>
              <option value="kitchen">{ROLE_LABELS.kitchen}</option>
            <option value="manager">{ROLE_LABELS.manager}</option>
            </select>
          )}
      </div>
      <p className={menu.dishMeta}>{lastSeen(member.last_login)}</p>
      {!member.is_superuser && (
        <div className={menu.staffTools}>
          {!member.is_me && (
            <span className={menu.flag}>
              <Switch checked={member.is_active} onChange={(value) => update.mutate({ is_active: value })} label={`حساب ${member.username} شغال`} disabled={update.isPending} />
              <span>{member.is_active ? 'الحساب شغال' : 'متوقف'}</span>
            </span>
          )}
          <button type="button" className={menu.ghostBtn} onClick={() => { setResetting((open) => !open); setError(''); }}>
            <KeyRound size={15} /><span>كلمة سر جديدة</span>
          </button>
        </div>
      )}
      {resetting && (
        <form className={menu.resetRow} onSubmit={(e) => { e.preventDefault(); if (password.length < 8) { setError('8 حروف أو أرقام على الأقل.'); return; } update.mutate({ password }); }}>
          <input className={styles.input} type="text" autoComplete="new-password" dir="auto" value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} aria-label={`كلمة السر الجديدة لـ ${member.username}`} placeholder="8 حروف على الأقل" />
          <button type="submit" className={styles.priceSaveBtn} disabled={update.isPending}>حفظ</button>
          {error && <small className={styles.fieldErr} role="alert">{error}</small>}
        </form>
      )}
    </article>
  );
}

export function DashboardStaffPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: api.manageStaff, retry: 1 });
  const [draft, setDraft] = useState(emptyDraft);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (field: keyof typeof emptyDraft, value: string) => { setDraft((current) => ({ ...current, [field]: value })); setErrors({}); };

  const create = useMutation({
    mutationFn: (input: StaffInput) => api.manageCreateStaff(input),
    onSuccess: (member) => {
      toast(`حساب ${member.name || member.username} جاهز. ابعتله اسم الدخول وكلمة السر.`);
      setDraft(emptyDraft);
      queryClient.invalidateQueries({ queryKey: KEY });
    },
    onError: (error) => { setErrors(fieldErrors(error)); toast(errorMessage(error), 'error'); },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const local: Record<string, string> = {};
    if (!/^[A-Za-z0-9._-]{3,30}$/.test(draft.username)) local.username = 'حروف إنجليزي وأرقام بس (3 لـ 30)، من غير مسافات.';
    if (draft.password.length < 8) local.password = '8 حروف أو أرقام على الأقل.';
    if (Object.keys(local).length) { setErrors(local); return; }
    create.mutate({ name: draft.name.trim(), username: draft.username.trim(), password: draft.password, role: draft.role });
  };
  const err = (name: string) => errors[name] && <small className={styles.fieldErr} role="alert">{errors[name]}</small>;

  return (
    <section>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>الموظفين</h1>
          <p className={styles.pageSub}>كل موظف بحساب لوحده، وانت اللي بتحدد يشوف إيه.</p>
        </div>
      </div>

      <div className={menu.roleCards}>
        {(['cashier', 'kitchen', 'manager'] as const).map((role) => (
          <div key={role} className={menu.roleCard}><strong>{ROLE_LABELS[role]}</strong><span>{ROLE_HINTS[role]}</span></div>
        ))}
      </div>

      <form className={styles.couponForm} onSubmit={submit} aria-label="موظف جديد" noValidate>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="staff-name">الاسم</label>
          <input id="staff-name" className={styles.input} value={draft.name} onChange={(e) => set('name', e.target.value)} placeholder="محمد الكاشير" maxLength={60} />
          {err('name')}
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="staff-username">اسم الدخول</label>
          <input id="staff-username" className={styles.input} dir="ltr" autoCapitalize="none" autoComplete="off" value={draft.username} onChange={(e) => set('username', e.target.value.trim())} placeholder="mohamed" maxLength={30} required />
          {err('username')}
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="staff-password">كلمة السر</label>
          <input id="staff-password" className={styles.input} dir="auto" type="text" autoComplete="new-password" value={draft.password} onChange={(e) => set('password', e.target.value)} placeholder="8 حروف على الأقل" required />
          {err('password')}
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="staff-role">الصلاحية</label>
          <select id="staff-role" className={styles.input} value={draft.role} onChange={(e) => set('role', e.target.value)}>
            <option value="cashier">{ROLE_LABELS.cashier}</option>
            <option value="kitchen">{ROLE_LABELS.kitchen}</option>
            <option value="manager">{ROLE_LABELS.manager}</option>
          </select>
          {err('role')}
        </div>
        <button type="submit" className={styles.saveBtn} disabled={create.isPending}><UserPlus size={17} /><span>إضافة الموظف</span></button>
      </form>

      {query.isPending ? (
        <p className={styles.loading} role="status">جارٍ تحميل الموظفين…</p>
      ) : query.isError ? (
        <p className={styles.errorBox} role="alert">{errorMessage(query.error)}</p>
      ) : (
        <div className={styles.couponList}>
          {query.data.map((member) => <StaffCard key={member.id} member={member} />)}
        </div>
      )}
    </section>
  );
}
