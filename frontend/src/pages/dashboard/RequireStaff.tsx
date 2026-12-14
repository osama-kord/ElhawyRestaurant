import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import styles from './Dashboard.module.css';

export function RequireStaff() {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className={styles.loginShell} dir="rtl">
        <p className={styles.loading} role="status">جارٍ التحقق من الصلاحيات…</p>
      </div>
    );
  }
  if (!user) return <Navigate to="/dashboard/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}