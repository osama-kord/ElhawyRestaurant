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
  const { t, pick } = useLanguage();
  const { toast } = useToast();
  if (!table || pathname.startsWith('/t/')) return null;
  const leave = () => {
    setTable(null);
    toast(t('tableLeftToast'));
  };
  return (
    <div className={styles.banner} role="status">
      <UtensilsCrossed size={16} aria-hidden="true" />
      <span>{t('orderingForTable')} <b>{t('tableNumber', { label: table.label })}</b> · {pick(table, 'branch_name')}</span>
      <button type="button" className={styles.leave} onClick={leave}>
        <X size={14} aria-hidden="true" />{t('notAtRestaurant')}
      </button>
    </div>
  );
}
