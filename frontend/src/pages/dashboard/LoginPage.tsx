import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { errorMessage } from '../../hooks/useApi';
import styles from './Dashboard.module.css';

export function DashboardLoginPage() {
  const { user, isLoading, login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isLoading && user) return <Navigate to="/dashboard" replace />;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      navigate('/dashboard', { replace: true });
    } catch (loginError) {
      setError(errorMessage(loginError));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.loginShell} dir="rtl">
      <div className={styles.loginCard}>
        <h1 className={styles.loginTitle}>لوحة تحكم الحاوي</h1>
        <p className={styles.loginSub}>سجّل الدخول بحساب الإدارة لمتابعة الطلبات والمنيو.</p>
        <form className={styles.form} onSubmit={handleSubmit}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="dashboard-username">اسم المستخدم</label>
            <input
              id="dashboard-username"
              className={styles.input}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              required
            />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="dashboard-password">كلمة المرور</label>
            <input
              id="dashboard-password"
              className={styles.input}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
          {error && <p className={styles.errorBox} role="alert">{error}</p>}
          <button type="submit" className={styles.saveBtn} disabled={submitting}>
            <LogIn size={17} />
            <span>{submitting ? 'جارٍ تسجيل الدخول…' : 'تسجيل الدخول'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}