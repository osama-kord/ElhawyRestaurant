import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowUpLeft, BadgeCheck, Check, ChevronLeft, Clock3, Flame, Leaf, MapPin, MessageCircle, ShieldCheck, ShoppingBag, Smartphone, Sparkles, Truck, UtensilsCrossed } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useBranches, useCategories, useProducts } from '../hooks/useApi';
import { formatOpeningHours, isPhoneConfigured } from '../lib/utils';
import { SmartImage } from '../components/SmartImage';
import { ProductCard } from '../components/ProductCard';
import { ProductGridSkeleton } from '../components/ProductGridSkeleton';
import { SectionHeading } from '../components/SectionHeading';
import styles from './HomePage.module.css';
import { Eyebrow } from '../components/Eyebrow';
import { StoreStatusBadge } from '../components/StoreStatus';
import { RecentOrderCard } from '../components/RecentOrderCard';
import { useDocumentMeta } from '../hooks/useDocumentMeta';

export function HomePage() {
  useDocumentMeta(undefined);
  const { t, language } = useLanguage();
  const { data: products, isLoading } = useProducts({ popular: true });
  const { data: categories, isLoading: categoriesLoading } = useCategories();
  const { data: branches } = useBranches();
  const steps = [
    { icon: ShoppingBag, number: '01', title: t('step1'), text: t('step1Text') },
    { icon: BadgeCheck, number: '02', title: t('step2'), text: t('step2Text') },
    { icon: UtensilsCrossed, number: '03', title: t('step3'), text: t('step3Text') },
  ];
  return (
    <>
      <RecentOrderCard />
      <section className={styles.hero}>
        <div className={`container ${styles.heroInner}`}>
          <div className={styles.heroContent}>
            <span className={styles.heroEyebrow}><Flame size={16} />{t('heroEyebrow')}</span>
            <h1>{language === 'ar' ? <>نكهة الحاوي..<br /><span>مش رائعة بس،</span><br />حكاية</> : <>A flavour that<br /><span>becomes</span><br />a story.</>}</h1>
            <p>{t('heroCopy')}</p>
            <div className={styles.heroActions}>
              <Link to="/menu" className="btn btnPrimary btnLg">{t('orderNow')}<ArrowLeft size={18} /></Link>
              <Link to="/menu" className="btn btnGhostLight btnLg">{t('exploreMenu')}<ArrowUpLeft size={17} /></Link>
            </div>
            <StoreStatusBadge className={styles.heroStatus} />
            <div className={styles.heroTrust}><span><ShieldCheck size={17} />{t('freshDaily')}</span><span><Flame size={17} />{t('charcoal')}</span><span><Truck size={17} />{t('freeDelivery')}</span></div>
          </div>
          <div className={styles.heroVisual}>
            <div className={styles.arcs} aria-hidden="true"><i /><i /><i /></div>
            <div className={styles.imageFrame}>
              <SmartImage src="/images/hero-grill.webp" alt={language === 'ar' ? 'مشويات الحاوي الطازجة على الفحم' : 'Fresh Elhawy charcoal grills'} loading="eager" />
              <div className={styles.imageOverlay} />
              <div className={styles.imageCaption}><span>ELHAWY GRILL</span><strong>{language === 'ar' ? 'من الفحم.. للمائدة' : 'From fire to table'}</strong></div>
            </div>
            <div className={`${styles.floatCard} ${styles.fireCard}`}><span><Flame size={23} fill="currentColor" /></span><div><strong>{t('fireBadge')}</strong><small>{language === 'ar' ? 'عطر دخاني أحلى' : 'That signature smoky aroma'}</small></div></div>
            <div className={`${styles.floatCard} ${styles.freshCard}`}><span><Leaf size={23} /></span><div><strong>{t('freshBadge')}</strong><small>{language === 'ar' ? 'مكونات بنختارها بعناية' : 'Ingredients chosen with care'}</small></div></div>
            <div className={styles.roundStamp} aria-hidden="true"><svg viewBox="0 0 100 100"><defs><path id="stamp-circle" d="M50,50 m-35,0 a35,35 0 1,1 70,0 a35,35 0 1,1 -70,0" /></defs><text><textPath href="#stamp-circle">ELHAWY GRILL • CHARCOAL • </textPath></text></svg><Flame size={26} /></div>
          </div>
        </div>
        <div className={styles.heroBottomLine} />
      </section>

      <section className={styles.trustStrip} aria-label={t('heroEyebrow')}>
        <div className={`container ${styles.trustInner}`}>
          <div><strong>100<span>%</span></strong><p>{t('charcoal')}</p></div>
          <div><strong>3</strong><p>{language === 'ar' ? 'خطوات لطلبك' : 'steps to order'}</p></div>
          <div><strong>{categories.length || 6}</strong><p>{t('categories')}</p></div>
          <div><strong><Clock3 size={30} /></strong><p>{language === 'ar' ? 'نخدمك طول اليوم' : 'Made throughout the day'}</p></div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <SectionHeading eyebrow={t('bestSellersEyebrow')} title={t('bestSellersTitle')} text={t('bestSellersText')} action={<Link to="/menu" className="linkArrow">{t('viewAll')}<ArrowLeft size={18} /></Link>} />
          {isLoading ? <ProductGridSkeleton /> : <div className="grid4">{products.slice(0, 4).map((product, index) => <ProductCard product={product} priority={index < 2} key={product.id} />)}</div>}
        </div>
      </section>

      <section className={`section ${styles.promoSection}`}>
        <div className={`container ${styles.promoInner}`}>
          <div className={styles.promoVisual}>
            <SmartImage src="/images/offer-feast.webp" alt={language === 'ar' ? 'سفرة الحاوي المشكلة' : 'Elhawy mixed grill feast'} loading="lazy" />
            <div className={styles.promoImageShade} />
            <span className={styles.promoTag}><Sparkles size={16} />{t('promoEyebrow')}</span>
            <div className={styles.promoImageText}><small>ELHAWY FEAST</small><strong>{language === 'ar' ? 'سفرة تكفي الوحش' : 'A feast for the table'}</strong></div>
          </div>
          <div className={styles.promoContent}>
            <span className="eyebrow">{t('promoEyebrow')}</span>
            <h2>{t('promoTitle')}</h2>
            <p>{t('promoText')}</p>
            <ul>{[language === 'ar' ? 'تشكيلة مشاوي على الفحم' : 'A charcoal grill selection', language === 'ar' ? 'أطباق جانبية وسلطات' : 'Sides and fresh salads', language === 'ar' ? 'مشروبات باردة لكل الضيوف' : 'Cold drinks for everyone'].map((item) => <li key={item}><span><Check size={14} /></span>{item}</li>)}</ul>
            <Link to="/offers" className="btn btnPrimary btnLg">{t('promoButton')}<ArrowLeft size={18} /></Link>
            <small className={styles.promoFine}>{language === 'ar' ? 'العروض متاحة حسب التوفر والفروع.' : 'Offers vary by availability and branch.'}</small>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <SectionHeading eyebrow={t('categoriesEyebrow')} title={t('categoriesTitle')} text={t('categoriesText')} align="center" />
          {categoriesLoading ? <div className="grid3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton" style={{ height: 260, borderRadius: '1.3rem' }} />)}</div> : <div className={styles.categoriesGrid}>{categories.map((category, index) => <Link to={`/menu?category=${category.slug}`} className={styles.categoryCard} key={category.id}><SmartImage src={category.image} alt={category.name} /><div className={styles.categoryShade} /><span className={styles.categoryNumber}>0{index + 1}</span><div className={styles.categoryContent}><h3>{category.name}</h3><p>{category.description}</p><span className={styles.categoryArrow}><ArrowUpLeft size={19} /></span></div></Link>)}</div>}
        </div>
      </section>

      <section className={`section ${styles.stepsSection}`}>
        <div className="container">
          <SectionHeading eyebrow={t('stepsEyebrow')} title={t('stepsTitle')} align="center" />
          <div className={styles.stepsGrid}>{steps.map(({ icon: Icon, number, title, text }) => <article className={styles.step} key={number}><div className={styles.stepIcon}><Icon size={29} strokeWidth={1.6} /><span>{number}</span></div><h3>{title}</h3><p>{text}</p>{number !== '03' && <ChevronLeft className={styles.stepArrow} size={23} />}</article>)}</div>
          <div className={styles.stepsCta}><Link to="/menu" className="btn btnDark">{t('orderNow')}<ArrowLeft size={17} /></Link></div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <SectionHeading eyebrow={t('branchEyebrow')} title={t('branchTitle')} text={t('branchText')} action={<Link to="/branches" className="linkArrow">{t('allBranches')}<ArrowLeft size={18} /></Link>} />
          <div className={styles.branchGrid}>{branches.slice(0, 2).map((branch) => <article className={styles.branchCard} key={branch.id}><div className={styles.branchImage}><SmartImage src={branch.image} alt={branch.name} /><span><MapPin size={14} />{language === 'ar' ? 'مطعم الحاوي' : 'Elhawy Grill'}</span></div><div className={styles.branchContent}><h3>{branch.name}</h3><p><MapPin size={16} />{branch.address}</p><p><Clock3 size={16} />{formatOpeningHours(branch.opening_hours)}</p><div><a href={branch.map_url} target="_blank" rel="noreferrer" className="linkArrow">{t('getDirections')}<ArrowUpLeft size={16} /></a>{branch.phone && isPhoneConfigured(branch.phone) && <a href={`tel:${branch.phone}`}><MessageCircle size={16} />{t('callUs')}</a>}</div></div></article>)}</div>
        </div>
      </section>

      <section className={styles.appSection}>
        <div className={`container ${styles.appInner}`}>
          <div className={styles.appIcon}><Smartphone size={43} strokeWidth={1.4} /><span><Flame size={19} fill="currentColor" /></span></div>
          <div><Eyebrow ar="الحاوي أونلاين" en="ELHAWY ONLINE" /><h2>{t('appTitle')}</h2><p>{t('appText')}</p></div>
          <div className={styles.appActions}><Link to="/menu" className="btn btnPrimary">{t('orderNow')}<ArrowLeft size={17} /></Link><Link to="/contact" className="btn btnGhostLight">{t('contact')}</Link></div>
        </div>
      </section>
    </>
  );
}
