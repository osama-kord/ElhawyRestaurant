import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { cx } from '../lib/utils';
import styles from './Logo.module.css';

export function Logo({ compact = false, inverse = false }: { compact?: boolean; inverse?: boolean }) {
  const { language } = useLanguage();
  return (
    <Link to="/" className={cx(styles.logo, inverse && styles.inverse, compact && styles.compact)} aria-label={language === 'ar' ? 'الحاوي — الرئيسية' : 'Elhawy Grill — Home'}>
      <span className={styles.mark} aria-hidden="true">
        <svg viewBox="0 0 48 52" fill="none">
          <path d="M26 3c1 11-9 14-6 26 2-6 7-8 10-14 9 9 14 18 10 29-4 12-19 16-29 10C1 48-1 35 7 23c4-6 10-10 16-13-1 8 1 13 5 16-2-10 0-17-2-23Z" fill="currentColor" />
          <path d="M24 30c7 6 9 12 4 18-5 5-14 3-15-4-1-6 5-10 11-14Z" fill={inverse ? '#23150f' : '#f8f3eb'} />
          <path d="M8 43h32M12 48h24" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      </span>
      <span className={styles.words}>
        <strong>{language === 'ar' ? 'الحاوي' : 'ELHAWY'}</strong>
        <small>ELHAWY GRILL</small>
      </span>
    </Link>
  );
}
