import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowDownUp, Flame, Search, SlidersHorizontal, UtensilsCrossed, X } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { OfflineNotice } from '../components/OfflineNotice';
import { ProductCard } from '../components/ProductCard';
import { ProductGridSkeleton } from '../components/ProductGridSkeleton';
import { useLanguage } from '../context/LanguageContext';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useCategories, useProduct, useProducts } from '../hooks/useApi';
import { useDocumentMeta } from '../hooks/useDocumentMeta';
import { ProductDetailModal } from '../components/ProductDetailModal';
import { cx, sortProducts } from '../lib/utils';
import styles from './MenuPage.module.css';
import { Eyebrow } from '../components/Eyebrow';

export function MenuPage() {
  const { t, language } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  // /menu/<slug> is a shareable link to one dish: the menu with that dish open.
  const { slug } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: sharedProduct, isError: sharedMissing } = useProduct(slug ?? '');
  const closeShared = () => navigate({ pathname: '/menu', search: location.search }, { replace: true });
  useEffect(() => { if (slug && sharedMissing) navigate({ pathname: '/menu', search: location.search }, { replace: true }); }, [slug, sharedMissing, navigate, location.search]);
  useDocumentMeta(slug && sharedProduct ? sharedProduct.name : 'المنيو', slug && sharedProduct ? sharedProduct.description : undefined);
  const categoryParam = searchParams.get('category') || 'all';
  const searchParam = searchParams.get('search') || '';
  const [search, setSearch] = useState(searchParam);
  const [sort, setSort] = useState('recommended');
  const [availableOnly, setAvailableOnly] = useState(false);
  const debouncedSearch = useDebouncedValue(search);
  const { data: categories, isLoading: categoriesLoading } = useCategories();
  const { data: products, isLoading, isFallback } = useProducts({ category: categoryParam === 'all' ? undefined : categoryParam, search: debouncedSearch });

  useEffect(() => setSearch(searchParam), [searchParam]);
  useEffect(() => {
    if (debouncedSearch === searchParam) return;
    const timeout = window.setTimeout(() => {
      const next = new URLSearchParams(searchParams);
      if (debouncedSearch.trim()) next.set('search', debouncedSearch.trim()); else next.delete('search');
      setSearchParams(next, { replace: true });
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [debouncedSearch, searchParam, searchParams, setSearchParams]);

  const setCategory = (slug: string) => {
    const next = new URLSearchParams(searchParams);
    if (slug === 'all') next.delete('category'); else next.set('category', slug);
    setSearchParams(next, { replace: true });
  };
  const clearFilters = () => { setSearch(''); setSort('recommended'); setAvailableOnly(false); setSearchParams({}, { replace: true }); };
  const visibleProducts = useMemo(() => sortProducts(availableOnly ? products.filter((product) => product.is_available) : products, sort), [products, sort, availableOnly]);
  const activeCategory = categories.find((category) => category.slug === categoryParam);

  return (
    <>
      <section className="pageHero">
        <div className="container pageHeroContent"><Eyebrow ar="قائمة الحاوي" en="ELHAWY GRILL — MENU" /><h1>{t('menuTitle')}</h1><p>{t('menuSubtitle')}</p></div>
      </section>
      <section className="pageBody">
        <div className="container">
          {isFallback && <OfflineNotice />}
          <div className={styles.toolbar}>
            <div className={styles.searchBox}><Search size={21} /><label htmlFor="menu-search" className="srOnly">{t('search')}</label><input id="menu-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('searchPlaceholder')} />{search && <button type="button" onClick={() => setSearch('')} aria-label={t('resetFilters')}><X size={17} /></button>}</div>
            <div className={styles.toolbarActions}>
              <label className={styles.availableFilter}><input type="checkbox" checked={availableOnly} onChange={(event) => setAvailableOnly(event.target.checked)} /><span className={styles.checkmark}>{availableOnly && '✓'}</span>{t('available')}</label>
              <div className={styles.sortBox}><ArrowDownUp size={17} /><label htmlFor="menu-sort" className="srOnly">{t('sort')}</label><select id="menu-sort" value={sort} onChange={(event) => setSort(event.target.value)}><option value="recommended">{t('recommended')}</option><option value="price-asc">{t('priceLow')}</option><option value="price-desc">{t('priceHigh')}</option><option value="name">{t('nameSort')}</option></select></div>
            </div>
          </div>

          <div className={styles.categoryBar} role="group" aria-label={t('categories')}>
            {categoriesLoading ? Array.from({ length: 5 }, (_, i) => <span key={i} className="skeleton" style={{ width: 90, height: 40, borderRadius: 999 }} />) : <>
              <button type="button" className={cx(styles.categoryPill, categoryParam === 'all' && styles.active)} onClick={() => setCategory('all')} aria-pressed={categoryParam === 'all'}><UtensilsCrossed size={16} />{t('all')}<span>{products.length}</span></button>
              {categories.map((category) => <button type="button" key={category.id} className={cx(styles.categoryPill, categoryParam === category.slug && styles.active)} onClick={() => setCategory(category.slug)} aria-pressed={categoryParam === category.slug}>{category.name}</button>)}
            </>}
          </div>

          <div className={styles.resultsHeader}>
            <div><span className={styles.resultsKicker}>{activeCategory?.name || t('menu')}</span><h2>{search ? `«${search}»` : activeCategory?.name || t('popular')}</h2></div>
            <p><SlidersHorizontal size={15} />{visibleProducts.length} {t('results')}</p>
          </div>

          {isLoading ? <ProductGridSkeleton count={8} /> : visibleProducts.length ? <div className={styles.productGrid}>{visibleProducts.map((product, index) => <ProductCard product={product} priority={index < 4} key={product.id} />)}</div> : <EmptyState icon={Search} title={t('noResults')} text={t('noResultsText')} action={<button type="button" className="btn btnPrimary" onClick={clearFilters}><X size={16} />{t('resetFilters')}</button>} />}
          {!isLoading && visibleProducts.length > 0 && <div className={styles.menuFooterNote}><Flame size={17} /><span>{language === 'ar' ? 'كل طلب بيتحضّر طازة بعد ما تأكده. الأسعار بالجنيه المصري.' : 'Every order is prepared fresh after confirmation. Prices are in EGP.'}</span></div>}
        </div>
      </section>
      {slug && sharedProduct && <ProductDetailModal product={sharedProduct} onClose={closeShared} />}
    </>
  );
}
