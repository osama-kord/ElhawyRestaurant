import { useLocation } from 'react-router-dom';
import { UtensilsCrossed, X } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import styles from './TableBanner.module.css';

/** Reminds a customer who scanned a table code that the order goes to that table. */
export function TableBanner() {
  const { table, setTable } = useCart();
  const { pathname } = useLocation();
  const { language } = useLanguage();
  const { toast } = useToast();
  if (!table || pathname.startsWith('/t/')) return null;
  const ar = language === 'ar';
  const leave = () => {
    setTable(null);
    toast(ar ? 'تمام، رجعنا للطلب العادي (توصيل أو استلام).' : 'Back to delivery or pickup.');
  };
  return (
    <div className={styles.banner} role="status">
      <UtensilsCrossed size={16} aria-hidden="true" />
      <span>{ar ? <>بتطلب لـ <b>ترابيزة {table.label}</b> · {table.branch_name}</> : <>Ordering for <b>table {table.label}</b> · {table.branch_name}</>}</span>
      <button type="button" className={styles.leave} onClick={leave}>
        <X size={14} aria-hidden="true" />{ar ? 'مش في المطعم؟' : 'Not here?'}
      </button>
    </div>
  );
}
