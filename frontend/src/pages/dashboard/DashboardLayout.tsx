import { useEffect } from 'react';
import { Navigate, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { BarChart3, Bike, ChefHat, ClipboardList, History, LogOut, MapPin, QrCode, Settings, TicketPercent, Users, UtensilsCrossed } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { KITCHEN_PATH, ROLE_LABELS, isKitchenOnly, isManager } from './roles';
import styles from './Dashboard.module.css';

// Cashiers see the first three; everything else is for the owner and managers.
const links = [
  { to: '/dashboard', label: 'الطلبات', icon: ClipboardList, end: true, managers: false },
  { to: '/dashboard/menu', label: 'المنيو', icon: UtensilsCrossed, end: false, managers: false },
  { to: KITCHEN_PATH, label: 'شاشة المطبخ', icon: ChefHat, end: false, managers: false },
  { to: '/dashboard/stats', label: 'الإحصائيات', icon: BarChart3, end: false, managers: true },
  { to: '/dashboard/coupons', label: 'الكوبونات', icon: TicketPercent, end: false, managers: true },
  { to: '/dashboard/zones', label: 'المناطق', icon: Bike, end: false, managers: true },
  { to: '/dashboard/branches', label: 'الفروع', icon: MapPin, end: false, managers: true },
  { to: '/dashboard/tables', label: 'الترابيزات و QR', icon: QrCode, end: false, managers: true },
  { to: '/dashboard/staff', label: 'الموظفين', icon: Users, end: false, managers: true },
  { to: '/dashboard/activity', label: 'سجل الحركات', icon: History, end: false, managers: true },
  { to: '/dashboard/settings', label: 'الإعدادات', icon: Settings, end: false, managers: true },
];

export function DashboardLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const manager = isManager(user);
  const visible = links.filter((link) => manager || !link.managers);
  // The orders page adds a "(2) new orders" prefix on top of this.
  useEffect(() => { document.title = 'لوحة تحكم الحاوي'; }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/dashboard/login', { replace: true });
  };

  if (isKitchenOnly(user)) return <Navigate to={KITCHEN_PATH} replace />;

  return (
    <div className={styles.shell} dir="rtl">
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <span className={styles.brandName}>لوحة تحكم الحاوي</span>
          <span className={styles.brandSub}>إدارة المطعم</span>
        </div>
        <nav className={styles.nav} aria-label="أقسام لوحة التحكم">
          {visible.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`}
            >
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className={styles.sidebarFooter}>
          <span className={styles.userName}>
            {user?.name || user?.username}
            <span className={styles.roleTag}>{ROLE_LABELS[manager ? 'manager' : 'cashier']}</span>
          </span>
          <button type="button" className={styles.logoutBtn} onClick={handleLogout}>
            <LogOut size={16} />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>
      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  );
}