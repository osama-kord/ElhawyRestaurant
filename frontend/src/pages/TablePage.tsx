import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { LoaderCircle, QrCode, UtensilsCrossed, BellRing } from 'lucide-react';
import { ArrowEnd } from '../components/DirectionalIcons';
import { api } from '../lib/api';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentMeta } from '../hooks/useDocumentMeta';
import styles from './TablePage.module.css';

/** Where a table's QR code lands: remembers the table, then sends the customer to the menu. */
export function TablePage() {
  const { token = '' } = useParams();
  const { language, t, pick } = useLanguage();
  const { setTable } = useCart();
  const ar = language === 'ar';
  useDocumentMeta(t('titleTable'));
  const query = useQuery({ queryKey: ['table', token], queryFn: () => api.table(token), retry: false, staleTime: 0 });

  useEffect(() => {
    if (query.data) setTable({ ...query.data, at: Date.now() });
  }, [query.data, setTable]);

  return (
    <section className={styles.page}>
      <div className={styles.card}>
        {query.isLoading && (
          <p className={styles.loading} role="status"><LoaderCircle className={styles.spin} size={22} />{t('tableFindingYourTable')}</p>
        )}
        {query.data && (
          <>
            <span className={styles.icon}><UtensilsCrossed size={34} /></span>
            <p className={styles.hello}>{t('tableWelcomeToElhawy')}</p>
            <h1 className={styles.table}>{t('tableTitle', { label: query.data.label })}</h1>
            <p className={styles.branch}>{pick(query.data, 'branch_name')}</p>
            <ol className={styles.steps}>
              <li>{t('tablePickWhatYouLike')}</li>
              <li>{t('tableAddYourNameAnd')}</li>
              <li>{t('tableItGoesStraightTo')}</li>
            </ol>
            <Link to="/menu" className="btn btnPrimary btnLg"><ArrowEnd size={18} />{t('tableOpenTheMenu')}</Link>
            <p className={styles.bellHint}><BellRing size={16} aria-hidden="true" />{t('tableNeedTheWaiterOr')}</p>
          </>
        )}
        {query.isError && (
          <>
            <span className={styles.icon}><QrCode size={34} /></span>
            <h1 className={styles.errorTitle}>{t('tableThisCodeIsNot')}</h1>
            <p className={styles.branch}>{t('tableAskTheStaffFor')}</p>
            <Link to="/menu" className="btn btnOutline"><ArrowEnd size={18} />{t('titleMenu')}</Link>
          </>
        )}
      </div>
    </section>
  );
}
