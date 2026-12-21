import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, Clock3, Flame, Languages, MapPin, Menu, Phone, Search, ShoppingBag, X } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useDialog } from '../hooks/useDialog';
import { useProducts, useSettings } from '../hooks/useApi';
import { cx, formatOpeningHours, formatPrice, isPhoneConfigured, whatsappUrl } from '../lib/utils';
import { Logo } from './Logo';
import { StoreStatusBadge } from './StoreStatus';
import { SmartImage } from './SmartImage';
import styles from './Header.module.css';
import { InstallCard } from './InstallCard';

export function Header() {
  const { t, language, toggleLanguage } = useLanguage();
  const { itemCount, totals, addSignal } = useCart();
  // Replays the bump animation each time something is added (key change remounts the badge).
  const [bumping, setBumping] = useState(false);
  useEffect(() => {
    if (!addSignal) return;
    setBumping(true);
    const timer = window.setTimeout(() => setBumping(false), 650);
    return () => window.clearTimeout(timer);
  }, [addSignal]);
  const { data: settings } = useSettings();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  // Publish the real header height so sticky bars (menu categories) sit right under it.
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = headerRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const update = () => document.documentElement.style.setProperty('--sticky-offset', `${element.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebouncedValue(searchTerm);
  const searchRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const closeSearch = useCallback(() => setSearchOpen(false), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  useDialog(searchRef, searchOpen, closeSearch);
  useDialog(drawerRef, drawerOpen, closeDrawer);

  const navItems = useMemo(() => [
    { to: '/', label: t('home'), end: true },
    { to: '/menu', label: t('menu') },
    { to: '/offers', label: t('offers') },
    { to: '/branches', label: t('branches') },
    { to: '/about', label: t('about') },
    { to: '/contact', label: t('contact') },
  ], [t]);

  const { data: searchResults, isLoading: searchLoading } = useProducts(
    { search: debouncedSearch, popular: !debouncedSearch },
    searchOpen,
  );

  useEffect(() => { closeSearch(); closeDrawer(); }, [location.pathname, location.search, closeSearch, closeDrawer]);
  useEffect(() => { if (searchOpen) searchInputRef.current?.focus(); }, [searchOpen]);

  const openSearch = () => { setDrawerOpen(false); setSearchOpen(true); };
  const submitSearch = (event?: FormEvent) => {
    event?.preventDefault();
    if (!searchTerm.trim()) return;
    navigate(`/menu?search=${encodeURIComponent(searchTerm.trim())}`);
    closeSearch();
  };
  const goToResult = (name: string) => {
    navigate(`/menu?search=${encodeURIComponent(name)}`);
    closeSearch();
  };
  const hasPhone = isPhoneConfigured(settings.phone);
  const hasWhatsapp = isPhoneConfigured(settings.whatsapp);
  const openingHours = formatOpeningHours(settings.opening_hours);

  return (
    <header ref={headerRef} className={styles.header}>
      <div className={styles.utilityBar}>
        <div className={`container ${styles.utilityInner}`}>
          {settings.status ? <StoreStatusBadge className={styles.status} /> : <span className={styles.fireNote}><Flame size={14} /> {language === 'ar' ? 'النار شغالة.. والطعم أحلى' : 'The grill is on'}</span>}
          <div className={styles.utilityLinks}>
            {openingHours && <span><Clock3 size={14} /> {openingHours}</span>}
            {hasPhone && <a href={`tel:${settings.phone}`}><Phone size={14} /> <bdi>{settings.phone}</bdi></a>}
            {hasWhatsapp && <a href={whatsappUrl(settings.whatsapp, 'السلام عليكم، نفسي أستفسر عن طلب.')} target="_blank" rel="noreferrer">{t('whatsapp')}</a>}
          </div>
        </div>
      </div>

      <div className={styles.mainBar}>
        <div className={`container ${styles.mainInner}`}>
          <button type="button" className={styles.mobileMenu} onClick={() => setDrawerOpen(true)} aria-label={t('menuLabel')} aria-expanded={drawerOpen}><Menu size={23} /></button>
          <Logo />
          <nav className={styles.desktopNav} aria-label={language === 'ar' ? 'التنقل الرئيسي' : 'Main navigation'}>
            {navItems.map((item) => <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cx(styles.navLink, isActive && styles.active)}>{item.label}</NavLink>)}
          </nav>
          <div className={styles.actions}>
            <button type="button" className={styles.searchButton} onClick={openSearch} aria-label={t('searchOpen')}><Search size={20} /><span>{t('search')}</span><kbd>/</kbd></button>
            <button type="button" className={styles.languageButton} onClick={toggleLanguage} aria-label={language === 'ar' ? 'Switch to English' : 'التبديل للعربية'}><Languages size={17} /><span>{t('language')}</span></button>
            <Link to="/cart" className={cx(styles.cartButton, bumping && styles.bump)} aria-label={`${t('cart')} (${itemCount})`} data-testid="header-cart">
              <ShoppingBag size={21} />
              {itemCount > 0 && <span key={addSignal} className={styles.cartBadge}>{itemCount > 99 ? '99+' : itemCount}</span>}
            </Link>
          </div>
        </div>
      </div>

      {searchOpen && (
        <div className={styles.overlay} onMouseDown={(event) => { if (event.target === event.currentTarget) closeSearch(); }}>
          <div className={styles.searchPanel} ref={searchRef} role="dialog" aria-modal="true" aria-labelledby="search-title">
            <div className={styles.searchTop}>
              <Logo compact />
              <button type="button" className="iconButton" onClick={closeSearch} aria-label={t('close')}><X size={24} /></button>
            </div>
            <form className={styles.searchForm} onSubmit={submitSearch}>
              <Search size={25} />
              <input ref={searchInputRef} data-autofocus type="search" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder={t('searchPlaceholder')} aria-label={t('search')} />
              {searchTerm && <button type="button" onClick={() => setSearchTerm('')} aria-label={t('clearCart')}><X size={18} /></button>}
              <button type="submit" className="btn btnPrimary btnSm">{t('search')}</button>
            </form>
            <div className={styles.searchContent}>
              <div className={styles.searchHeading}><h2 id="search-title">{searchTerm ? t('results') : t('popular')}</h2>{searchLoading && <span className="skeleton" style={{ width: 80, height: 12 }} />}</div>
              <div className={styles.searchResults}>
                {(searchTerm ? searchResults : searchResults.slice(0, 5)).map((product) => (
                  <button type="button" className={styles.searchResult} key={product.id} onClick={() => goToResult(product.name)}>
                    <SmartImage src={product.image} alt="" />
                    <span><strong>{product.name}</strong><small>{product.category_name}</small></span>
                    <b>{formatPrice(product.price, settings.currency)}</b>
                    <ChevronLeft size={18} />
                  </button>
                ))}
                {!searchLoading && !searchResults.length && <p className="textMuted">{t('noResults')}</p>}
              </div>
              {!searchTerm && <div className={styles.quickSearches}><span>{t('popularSearches')}</span>{['كebab', 'شيش طاووق', 'ساندويتش'].map((term) => <button type="button" key={term} onClick={() => setSearchTerm(term)}>{term}</button>)}</div>}
            </div>
          </div>
        </div>
      )}

      {drawerOpen && (
        <div className={styles.overlay} onMouseDown={(event) => { if (event.target === event.currentTarget) closeDrawer(); }}>
          <div className={`${styles.drawer} ${styles.drawerOpen}`} ref={drawerRef} role="dialog" aria-modal="true" aria-label={t('menuLabel')}>
            <div className={styles.drawerTop}><Logo compact /><button type="button" className="iconButton" data-autofocus onClick={closeDrawer} aria-label={t('close')}><X size={24} /></button></div>
            <nav className={styles.drawerNav}>
              {navItems.map((item, index) => <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cx(styles.drawerLink, isActive && styles.active)}><span>0{index + 1}</span>{item.label}<ChevronLeft size={18} /></NavLink>)}
            </nav>
            <div className={styles.drawerInfo}>
              <p><MapPin size={17} /> {settings.address}</p>
              {openingHours && <p><Clock3 size={17} /> {openingHours}</p>}
              {hasPhone && <a href={`tel:${settings.phone}`}><Phone size={17} /> <bdi>{settings.phone}</bdi></a>}
            </div>
            <InstallCard compact />
            <Link to="/cart" className={`btn btnPrimary ${styles.drawerCart}`} onClick={closeDrawer}><ShoppingBag size={18} />{t('viewCart')}<span>{formatPrice(totals.total, settings.currency)}</span></Link>
          </div>
        </div>
      )}
    </header>
  );
}
