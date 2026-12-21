import { Link } from 'react-router-dom';
import { Building2, Clock3, MapPin, Navigation, Phone } from 'lucide-react';
import { OfflineNotice } from '../components/OfflineNotice';
import { EmptyState } from '../components/EmptyState';
import { ProductGridSkeleton } from '../components/ProductGridSkeleton';
import { useLanguage } from '../context/LanguageContext';
import { useBranches } from '../hooks/useApi';
import { formatOpeningHours, isPhoneConfigured } from '../lib/utils';
import { SmartImage } from '../components/SmartImage';
import styles from './BranchesPage.module.css';
import { useDocumentMeta } from '../hooks/useDocumentMeta';

export function BranchesPage() {
  useDocumentMeta('الفروع');
  const { t, language } = useLanguage();
  const { data: branches, isLoading, isFallback } = useBranches();
  return (
    <>
      <section className="pageHero"><div className="container pageHeroContent"><span className="eyebrow"><MapPin size={15} />ELHAWY NEAR YOU</span><h1>{t('branchesTitle')}</h1><p>{t('branchesSubtitle')}</p></div></section>
      <section className="pageBody"><div className="container">
        {isFallback && <OfflineNotice />}
        {isLoading ? <div className="grid3">{Array.from({ length: 3 }, (_, i) => <div key={i} className="skeleton" style={{ height: 420, borderRadius: '1.4rem' }} />)}</div> : branches.length === 0 ? <EmptyState icon={MapPin} title={language === 'ar' ? 'مفيش فروع متاحة حاليًا' : 'No branches available right now'} text={language === 'ar' ? 'جرّب تحدّث الصفحة بعد شوية.' : 'Please try refreshing in a moment.'} /> : <div className={styles.branchGrid}>{branches.map((branch, index) => <article className={styles.card} key={branch.id}>
          <div className={styles.image}><SmartImage src={branch.image} alt={branch.name} loading={index < 2 ? 'eager' : 'lazy'} /><span className={styles.number}>0{index + 1}</span><span className={styles.open}><i />{language === 'ar' ? 'نستقبلكم' : 'Open for you'}</span></div>
          <div className={styles.content}><span className={styles.kicker}>ELHAWY GRILL</span><h2>{branch.name}</h2><div className={styles.details}><p><MapPin size={17} />{branch.address}</p><p><Clock3 size={17} />{formatOpeningHours(branch.opening_hours)}</p>{isPhoneConfigured(branch.phone) && <a href={`tel:${branch.phone}`}><Phone size={17} /><bdi>{branch.phone}</bdi></a>}</div><div className={styles.actions}>{branch.map_url && <a href={branch.map_url} target="_blank" rel="noreferrer" className="btn btnPrimary"><Navigation size={17} />{t('getDirections')}</a>}{isPhoneConfigured(branch.phone) && <a href={`tel:${branch.phone}`} className="btn btnOutline"><Phone size={16} />{t('callUs')}</a>}</div></div>
        </article>)}</div>}
        <div className={styles.helpBar}><span className={styles.helpIcon}><Building2 size={29} /></span><div><h3>{language === 'ar' ? 'مش لاقي فرع قريب؟' : 'Can’t find a nearby branch?'}</h3><p>{language === 'ar' ? 'كلّمنا وسنساعدك في اختيار أقرب مكان للاستلام.' : 'Talk to us and we will help you choose the closest pickup spot.'}</p></div><Link to="/contact" className="btn btnDark">{t('contact')}</Link></div>
      </div></section>
    </>
  );
}
