import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { isManager } from './roles';

/** Pages only the owner or a manager may open; cashiers land back on the orders board. */
export function RequireManager() {
  const { user } = useAuth();
  return isManager(user) ? <Outlet /> : <Navigate to="/dashboard" replace />;
}
