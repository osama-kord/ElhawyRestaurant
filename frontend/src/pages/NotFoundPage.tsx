import { Link } from 'react-router-dom';
import { ArrowLeft, Flame } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import styles from './NotFoundPage.module.css';
import { useDocumentMeta } from '../hooks/useDocumentMeta';

export function NotFoundPage() {
  useDocumentMeta('الصفحة دي مش موجودة');
  const { t } = useLanguage();
  return <section className={styles.page}><div className={styles.arc} aria-hidden="true" /><div className={styles.content}><span className={styles.icon}><Flame size={42} /></span><strong className={styles.code}>404</strong><h1>{t('notFoundTitle')}</h1><p>{t('notFoundText')}</p><Link to="/" className="btn btnPrimary btnLg"><ArrowLeft size={18} />{t('notFoundButton')}</Link></div></section>;
}
