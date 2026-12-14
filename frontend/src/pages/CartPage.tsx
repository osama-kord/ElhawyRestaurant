import { Link } from 'react-router-dom';
import { ArrowLeft, Bike, Info, ShieldCheck, ShoppingBag, Store, Trash2 } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { OfflineNotice } from '../components/OfflineNotice';
import { OrderSummary } from '../components/OrderSummary';
import { QuantityControl } from '../components/QuantityControl';
import { SmartImage } from '../components/SmartImage';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { useSettings } from '../hooks/useApi';
import { cx, formatPrice } from '../lib/utils';
import styles from './CartPage.module.css';

export function CartPage() {
  const { t } = useLanguage();
  const { items, itemCount, fulfillmentType, setFulfillmentType, updateQuantity, removeItem, clearCart, totals, isProductsFallback } = useCart();
  const { data: settings } = useSettings();
  const { toast } = useToast();
  const canCheckout = totals.meetsMinimum && items.every((item) => item.product.is_available);
  const clear = () => { if (window.confirm(t('clearCart'))) { clearCart(); toast(t('clearCart'), 'info'); } };
  return (
    <>
      <section className="pageHero"><div className="container pageHeroContent"><span className="eyebrow">ELHAWY CART</span><h1>{t('cartBreadcrumb')}</h1><p>{t('cart')}</p></div></section>
      <section className="pageBody"><div className="container">
        {isProductsFallback && items.length > 0 && <OfflineNotice />}
        {!items.length ? <EmptyState icon={ShoppingBag} title={t('emptyCart')} text={t('emptyCartText')} action={<Link to="/menu" className="btn btnPrimary"><ArrowLeft size={17} />{t('continueShopping')}</Link>} /> : <div className={styles.layout}>
          <div className={styles.cartColumn}>
            <div className={styles.cartTop}><div><span className="eyebrow">ELHAWY ORDER</span><h2>{itemCount} {t('items')}</h2></div><button type="button" className={styles.clearButton} onClick={clear}><Trash2 size={16} />{t('clearCart')}</button></div>
            <div className={styles.fulfillment} role="radiogroup" aria-label={t('checkout')}>
              <button type="button" role="radio" aria-checked={fulfillmentType === 'delivery'} className={cx(styles.fulfillmentOption, fulfillmentType === 'delivery' && styles.selected)} onClick={() => setFulfillmentType('delivery')}><span><Bike size={22} /></span><div><strong>{t('delivery')}</strong><small>{t('deliveryFee')}: {formatPrice(settings.delivery_fee, settings.currency)}</small></div><i /></button>
              <button type="button" role="radio" aria-checked={fulfillmentType === 'pickup'} className={cx(styles.fulfillmentOption, fulfillmentType === 'pickup' && styles.selected)} onClick={() => setFulfillmentType('pickup')}><span><Store size={22} /></span><div><strong>{t('pickup')}</strong><small>{t('free')} · {t('chooseBranch')}</small></div><i /></button>
            </div>
            <div className={styles.items}>{items.map((item) => <article className={cx(styles.item, !item.product.is_available && styles.itemUnavailable)} key={item.product.id}>
              <Link to={`/menu?search=${encodeURIComponent(item.product.name)}`} className={styles.image}><SmartImage src={item.product.image} alt={item.product.name} /></Link>
              <div className={styles.itemInfo}><span className={styles.category}>{item.product.category_name}</span><h3>{item.product.name}</h3><p>{item.product.description}</p>{item.note && <span className={styles.note}><Info size={12} />{item.note}</span>}{!item.product.is_available && <span className={styles.unavailable}>{t('unavailable')}</span>}</div>
              <div className={styles.itemActions}><b>{formatPrice(Number(item.product.price) * item.quantity, settings.currency)}</b><QuantityControl value={item.quantity} onChange={(quantity) => updateQuantity(item.product.id, quantity)} min={0} compact /><button type="button" className={styles.remove} onClick={() => removeItem(item.product.id)} aria-label={`${t('remove')}: ${item.product.name}`}><Trash2 size={16} /></button></div>
            </article>)}</div>
            <Link to="/menu" className={styles.continue}><ArrowLeft size={16} />{t('continueShopping')}</Link>
          </div>
          <div className={styles.summaryColumn}><OrderSummary showCheckoutLink disabled={!canCheckout} footer={<div className={styles.secure}><ShieldCheck size={17} /><span>{t('securePayment')}</span></div>} />{!items.every((item) => item.product.is_available) && <p className={styles.unavailableWarning}>{t('unavailable')}</p>}</div>
        </div>}
      </div></section>
    </>
  );
}
