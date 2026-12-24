import { Link } from 'react-router-dom';
import { Flame, HandHeart, HeartHandshake, Leaf, Sparkles, Timer, UtensilsCrossed } from 'lucide-react';
import { ArrowEnd } from '../components/DirectionalIcons';
import { SectionHeading } from '../components/SectionHeading';
import { SmartImage } from '../components/SmartImage';
import { useLanguage } from '../context/LanguageContext';
import styles from './AboutPage.module.css';
import { Eyebrow } from '../components/Eyebrow';
import { useDocumentMeta } from '../hooks/useDocumentMeta';

export function AboutPage() {
  const { t, language } = useLanguage();
  useDocumentMeta(t('titleAbout'));
  const ar = language === 'ar';
  const values = [
    { icon: Flame, title:t('aboutFireFirst'), text:t('aboutEveryOrderMeetsCharcoal')},
    { icon: Leaf, title:t('aboutHonestIngredients'), text:t('aboutMeatProduceAndSpices')},
    { icon: HeartHandshake, title:t('aboutATableForEveryone'), text:t('aboutFromAQuickSandwich')},
    { icon: Timer, title:t('aboutYourTimeMatters'), text:t('aboutWeStartAfterConfirmation')},
  ];
  return (
    <>
      <section className="pageHero"><div className="container pageHeroContent"><Eyebrow k="eyebrowTheElhawyStory" /><h1>{t('aboutTitle')}</h1><p>{t('aboutSubtitle')}</p></div></section>
      <section className="section"><div className={`container ${styles.story}`}>
        <div className={styles.storyVisual}><SmartImage src="/images/story-grill.webp" alt={t('aboutPreparingCharcoalGrillsAt')} loading="eager" /><div className={styles.storyShade} /><div className={styles.storyCaption}><Flame size={25} /><span>ELHAWY GRILL</span><strong>{t('aboutFlavourStartsAtThe')}</strong></div></div>
        <div className={styles.storyContent}><span className="eyebrow">{t('ourStory')}</span><h2>{t('aboutOurStoryIsSimple')}</h2><p>{t('aboutElhawyBeganWithA')}</p><p>{t('aboutFromTheFirstCut')}</p><div className={styles.signature}><span>ELHAWY</span><small>{t('aboutFromElhawyWithLove')}</small></div></div>
      </div></section>

      <section className={`section ${styles.valuesSection}`}><div className="container"><SectionHeading eyebrow={t('aboutWhatWeBelieve')} title={t('aboutSmallDetailsABig')} text={t('aboutWeDoNotJust')} align="center" /><div className={styles.valuesGrid}>{values.map(({ icon: Icon, title, text }) => <article key={title}><span><Icon size={28} strokeWidth={1.5} /></span><h3>{title}</h3><p>{text}</p></article>)}</div></div></section>

      <section className="section"><div className={`container ${styles.craft}`}><div><span className="eyebrow">{t('aboutTheFlavourCraft')}</span><h2>{t('aboutNothingFromMarinadeTo')}</h2><p>{t('aboutOurMarinadesBalanceWarm')}</p><Link to="/menu" className="btn btnDark">{t('viewMenu')}<ArrowEnd size={17} /></Link></div><ol className={styles.craftSteps}>{[
        [t('aboutSelectAndCut'),t('aboutConsistentCutsForAn')],
        [t('aboutMarinateAndRest'),t('aboutFreshSpicesAndEnough')],
        [t('aboutCharcoalAndGrill'),t('aboutBalancedHeatAndThe')],
      ].map(([title, text], index) => <li key={title}><span>0{index + 1}</span><div><h3>{title}</h3><p>{text}</p></div>{index === 0 ? <Sparkles size={20} /> : index === 1 ? <HandHeart size={20} /> : <UtensilsCrossed size={20} />}</li>)}</ol></div></section>

      <section className={styles.cta}><div className={`container ${styles.ctaInner}`}><div><Eyebrow k="eyebrowElhawyGrill" /><h2>{t('aboutYourOrderIsThe')}</h2><p>{t('aboutPickYourPlateLeave')}</p></div><Link to="/menu" className="btn btnPrimary btnLg">{t('orderNow')}<ArrowEnd size={18} /></Link></div></section>
    </>
  );
}
