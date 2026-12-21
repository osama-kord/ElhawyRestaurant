import type { AuthUser, StaffRole } from '../../types';

export const isManager = (user: AuthUser | null | undefined) => Boolean(user && (user.is_superuser || user.role === 'manager'));

/** Kitchen accounts only ever see the kitchen screen. */
export const isKitchenOnly = (user: AuthUser | null | undefined) => Boolean(user && !user.is_superuser && user.role === 'kitchen');

export const KITCHEN_PATH = '/dashboard/kitchen';

export const ROLE_LABELS: Record<StaffRole, string> = { manager: 'مدير', cashier: 'كاشير', kitchen: 'مطبخ' };

export const ROLE_HINTS: Record<StaffRole, string> = {
  manager: 'كل اللوحة: المنيو والأسعار والإحصائيات والكوبونات والإعدادات والموظفين.',
  cashier: 'الطلبات بس، ويقدر يقفل صنف خلص أو يوقف استقبال الطلبات مؤقتًا.',
  kitchen: 'شاشة المطبخ بس: يشوف الأصناف المطلوبة ويعلّم الطلب «جاهز». مش هيشوف أسعار ولا أرقام تليفونات.',
};
