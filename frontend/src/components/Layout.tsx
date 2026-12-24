import { useEffect } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Home, MessageCircle, ShoppingBag } from 'lucide-react';
import { ChevronEnd } from './DirectionalIcons';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { useSettings } from '../hooks/useApi';
import { formatPrice, isPhoneConfigured, whatsappUrl } from '../lib/utils';
import { Header } from './Header';
import { Footer } from './Footer';
import { NetworkBanner } from './NetworkBanner';
import { TableBanner } from './TableBanner';
import { TableService } from './TableService';
import styles from './Layout.module.css';

function Breadcrumb() {
  const { pathname } = useLocation();
  const { t } = useLanguage();
  if (pathname === '/' || pathname.startsWith('/t/')) return null;
  const names: Record<string, string> = {
    '/menu': t('menuBreadcrumb'), '/offers': t('offersBreadcrumb'), '/branches': t('branchesBreadcrumb'),
    '/about': t('aboutBreadcrumb'), '/contact': t('contactBreadcrumb'), '/cart': t('cartBreadcrumb'),
    '/checkout': t('checkoutBreadcrumb'),
  };
  const current = pathname.startsWith('/order-success/') ? t('successBreadcrumb') : names[pathname] || t('notFoundTitle');
  return (
    <nav className={`container ${styles.breadcrumb}`} aria-label={t('breadcrumbs')}>
      <Link to="/"><Home size={14} />{t('home')}</Link>
      <ChevronEnd size={14} />
      <span aria-current="page">{current}</span>
    </nav>
  );
}

function FloatingWhatsapp() {
  const { data: settings } = useSettings();
  const { t } = useLanguage();
  const { table } = useCart();
  if (table) return <TableService />; // at a table the waiter is nearer than WhatsApp
  if (!isPhoneConfigured(settings.whatsapp)) return null;
  return (
    <a className={styles.whatsapp} href={whatsappUrl(settings.whatsapp, t('orderWhatsappMessage'))} target="_blank" rel="noreferrer" aria-label={t('whatsapp')}>
      <MessageCircle size={27} fill="currentColor" />
      <span>{t('whatsapp')}</span>
    </a>
  );
}

function MobileCartBar() {
  const { pathname } = useLocation();
  const { itemCount, totals } = useCart();
  const { data: settings } = useSettings();
  const { t } = useLanguage();
  if (itemCount === 0 || ['/cart', '/checkout'].includes(pathname) || pathname.startsWith('/order-success/')) return null;
  return (
    <div className={styles.mobileCartBar}>
      <Link to="/cart" className="btn btnPrimary">
        <span className={styles.mobileCartCount}>{itemCount}</span>
        <ShoppingBag size={18} />
        <span>{t('viewCart')}</span>
        <b>{formatPrice(totals.total, settings.currency)}</b>
      </Link>
    </div>
  );
}

export function Layout() {
  const { pathname } = useLocation();
  const { t } = useLanguage();
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'auto' }); }, [pathname]);
  return (
    <>
      <a href="#main-content" className="skipLink">{t('skipToContent')}</a>
      <NetworkBanner />
      <TableBanner />
      <Header />
      <Breadcrumb />
      <main id="main-content"><Outlet /></main>
      <Footer />
      <FloatingWhatsapp />
      <MobileCartBar />
    </>
  );
}
