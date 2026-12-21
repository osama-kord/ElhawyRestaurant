import { Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { Layout } from './components/Layout';
import { AboutPage } from './pages/AboutPage';
import { BranchesPage } from './pages/BranchesPage';
import { CartPage } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { ContactPage } from './pages/ContactPage';
import { HomePage } from './pages/HomePage';
import { MenuPage } from './pages/MenuPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { OffersPage } from './pages/OffersPage';
import { OrderSuccessPage } from './pages/OrderSuccessPage';
import { TablePage } from './pages/TablePage';
import { DashboardBranchesPage } from './pages/dashboard/BranchesPage';
import { DashboardLayout } from './pages/dashboard/DashboardLayout';
import { DashboardLoginPage } from './pages/dashboard/LoginPage';
import { DashboardMenuPage } from './pages/dashboard/MenuPage';
import { DashboardOrdersPage } from './pages/dashboard/OrdersPage';
import { DashboardSettingsPage } from './pages/dashboard/SettingsPage';
import { DashboardStatsPage } from './pages/dashboard/StatsPage';
import { DashboardZonesPage } from './pages/dashboard/ZonesPage';
import { DashboardCouponsPage } from './pages/dashboard/CouponsPage';
import { RequireStaff } from './pages/dashboard/RequireStaff';
import { RequireManager } from './pages/dashboard/RequireManager';
import { DashboardStaffPage } from './pages/dashboard/StaffPage';
import { DashboardActivityPage } from './pages/dashboard/ActivityPage';
import { DashboardKitchenPage } from './pages/dashboard/KitchenScreenPage';
import { DashboardTablesPage } from './pages/dashboard/TablesPage';

export default function App() {
  return (
    <Routes>
      {/* Staff session checks only run inside the dashboard, never for customers. */}
      <Route element={<AuthProvider><Outlet /></AuthProvider>}>
        <Route path="dashboard/login" element={<DashboardLoginPage />} />
        <Route path="dashboard" element={<RequireStaff />}>
          {/* Full screen, for a tablet on the kitchen wall. */}
          <Route path="kitchen" element={<DashboardKitchenPage />} />
          <Route element={<DashboardLayout />}>
            <Route index element={<DashboardOrdersPage />} />
            <Route path="menu" element={<DashboardMenuPage />} />
            <Route element={<RequireManager />}>
              <Route path="stats" element={<DashboardStatsPage />} />
              <Route path="settings" element={<DashboardSettingsPage />} />
              <Route path="branches" element={<DashboardBranchesPage />} />
              <Route path="tables" element={<DashboardTablesPage />} />
              <Route path="zones" element={<DashboardZonesPage />} />
              <Route path="coupons" element={<DashboardCouponsPage />} />
              <Route path="staff" element={<DashboardStaffPage />} />
              <Route path="activity" element={<DashboardActivityPage />} />
            </Route>
          </Route>
        </Route>
      </Route>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="menu" element={<MenuPage />} />
        <Route path="menu/:slug" element={<MenuPage />} />
        <Route path="offers" element={<OffersPage />} />
        <Route path="branches" element={<BranchesPage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="contact" element={<ContactPage />} />
        <Route path="cart" element={<CartPage />} />
        <Route path="checkout" element={<CheckoutPage />} />
        <Route path="order-success/:orderNumber" element={<OrderSuccessPage />} />
        <Route path="t/:token" element={<TablePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
