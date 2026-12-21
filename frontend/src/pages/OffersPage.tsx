import { BadgePercent, Flame, Sparkles, Tag } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { OfflineNotice } from '../components/OfflineNotice';
import { ProductCard } from '../components/ProductCard';
import { ProductGridSkeleton } from '../components/ProductGridSkeleton';
import { useLanguage } from '../context/LanguageContext';
import { useProducts } from '../hooks/useApi';
import styles from './OffersPage.module.css';
import { Eyebrow } from '../components/Eyebrow';
import { useDocumentMeta } from '../hooks/useDocumentMeta';

export function OffersPage() {
  useDocumentMeta('العروض');
  const { t, language } = useLanguage();
  const { data: products, isLoading, isFallback } = useProducts();
  const offers = products.filter((product) => product.old_price && Number(product.old_price) > Number(product.price)).sort((a, b) => (1 - Number(a.price) / Number(a.old_price!)) - (1 - Number(b.price) / Number(b.old_price!))).reverse();
  return (
    <>
      <section className="pageHero"><div className="container pageHeroContent"><span className="eyebrow"><BadgePercent size={15} />ELHAWY OFFERS</span><h1>{t('offerTitle')}</h1><p>{t('offerSubtitle')}</p></div></section>
      <section className="pageBody">
        <div className="container">
          {isFallback && <OfflineNotice />}
          <div className={styles.offerBanner}>
            <div className={styles.offerIcon}><Tag size={36} strokeWidth={1.5} /></div>
            <div><span className="eyebrow">{t('promoEyebrow')}</span><h2>{t('promoTitle')}</h2><p>{t('promoText')}</p></div>
            <div className={styles.bannerStats}><span><Flame size={17} />{t('charcoal')}</span><span><Sparkles size={17} />{t('freshDaily')}</span></div>
          </div>
          <div className={styles.resultsHeader}><div><Eyebrow ar="عروض الحاوي" en="ELHAWY SPECIALS" /><h2>{offers.length} {t('offers')}</h2></div><p>{t('offerSubtitle')}</p></div>
          {isLoading ? <ProductGridSkeleton count={8} /> : offers.length ? <div className={styles.grid}>{offers.map((product, index) => <ProductCard key={product.id} product={product} priority={index < 4} />)}</div> : <EmptyState icon={BadgePercent} title={t('noOffers')} text={t('noOffersText')} />}
          <p className={styles.disclaimer}>{language === 'ar' ? 'العروض متاحة حسب التوفر والفروع.' : 'Offers vary by availability and branch.'}</p>
        </div>
      </section>
    </>
  );
}
