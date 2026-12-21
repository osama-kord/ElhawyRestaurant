import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, LoaderCircle, QrCode, UtensilsCrossed, BellRing } from 'lucide-react';
import { api } from '../lib/api';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentMeta } from '../hooks/useDocumentMeta';
import styles from './TablePage.module.css';

/** Where a table's QR code lands: remembers the table, then sends the customer to the menu. */
export function TablePage() {
  const { token = '' } = useParams();
  const { language } = useLanguage();
  const { setTable } = useCart();
  const ar = language === 'ar';
  useDocumentMeta(ar ? 'اطلب من ترابيزتك' : 'Order from your table');
  const query = useQuery({ queryKey: ['table', token], queryFn: () => api.table(token), retry: false, staleTime: 0 });

  useEffect(() => {
    if (query.data) setTable({ ...query.data, at: Date.now() });
  }, [query.data, setTable]);

  return (
    <section className={styles.page}>
      <div className={styles.card}>
        {query.isLoading && (
          <p className={styles.loading} role="status"><LoaderCircle className={styles.spin} size={22} />{ar ? 'بنجهّز ترابيزتك…' : 'Finding your table…'}</p>
        )}
        {query.data && (
          <>
            <span className={styles.icon}><UtensilsCrossed size={34} /></span>
            <p className={styles.hello}>{ar ? 'أهلًا بيك في الحاوي 👋' : 'Welcome to Elhawy 👋'}</p>
            <h1 className={styles.table}>{ar ? `ترابيزة ${query.data.label}` : `Table ${query.data.label}`}</h1>
            <p className={styles.branch}>{query.data.branch_name}</p>
            <ol className={styles.steps}>
              <li>{ar ? 'اختار اللي نفسك فيه من المنيو' : 'Pick what you like from the menu'}</li>
              <li>{ar ? 'اكتب اسمك وأكّد الطلب، من غير عنوان ولا رسوم توصيل' : 'Add your name and confirm. No address, no delivery fee'}</li>
              <li>{ar ? 'الطلب يدخل المطبخ على طول ويوصلك على الترابيزة' : 'It goes straight to the kitchen and comes to your table'}</li>
            </ol>
            <Link to="/menu" className="btn btnPrimary btnLg"><ArrowLeft size={18} />{ar ? 'افتح المنيو واطلب' : 'Open the menu'}</Link>
            <p className={styles.bellHint}><BellRing size={16} aria-hidden="true" />{ar ? 'محتاج الجرسون أو الحساب؟ دوس على الجرس اللي في جنب الشاشة.' : 'Need the waiter or the bill? Tap the bell at the side of the screen.'}</p>
          </>
        )}
        {query.isError && (
          <>
            <span className={styles.icon}><QrCode size={34} /></span>
            <h1 className={styles.errorTitle}>{ar ? 'الكود ده مش شغال' : 'This code is not active'}</h1>
            <p className={styles.branch}>{ar ? 'اسأل الجرسون عن الكود الجديد للترابيزة، أو اطلب عادي من المنيو.' : 'Ask the staff for the table’s new code, or order from the menu as usual.'}</p>
            <Link to="/menu" className="btn btnOutline"><ArrowLeft size={18} />{ar ? 'المنيو' : 'Menu'}</Link>
          </>
        )}
      </div>
    </section>
  );
}
