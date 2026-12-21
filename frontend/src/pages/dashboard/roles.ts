import type { AuthUser, StaffRole } from '../../types';

export const isManager = (user: AuthUser | null | undefined) => Boolean(user && (user.is_superuser || user.role === 'manager'));

export const ROLE_LABELS: Record<StaffRole, string> = { manager: 'مدير', cashier: 'كاشير' };

export const ROLE_HINTS: Record<StaffRole, string> = {
  manager: 'كل اللوحة: المنيو والأسعار والإحصائيات والكوبونات والإعدادات والموظفين.',
  cashier: 'الطلبات بس، ويقدر يقفل صنف خلص أو يوقف استقبال الطلبات مؤقتًا.',
};
