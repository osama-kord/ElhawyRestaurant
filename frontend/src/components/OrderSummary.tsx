import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Info, ShoppingBag } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { useSettings } from '../hooks/useApi';
import { cx, formatPrice, unitPrice } from '../lib/utils';
import { SmartImage } from './SmartImage';
import { CouponField } from './CouponField';
import styles from './OrderSummary.module.css';

export function OrderSummary({ showItems = false, showCheckoutLink = false, disabled = false, footer, showCoupon = true }: { showItems?: boolean; showCheckoutLink?: boolean; disabled?: boolean; footer?: ReactNode; showCoupon?: boolean }) {
  const { t, language } = useLanguage();
  const { items, itemCount, fulfillmentType, totals, coupon } = useCart();
  const { data: settings } = useSettings();
  return (
    <aside className={styles.summary} aria-label={t('orderSummary')}>
      <div className={styles.heading}><h2>{t('orderSummary')}</h2><span>{itemCount} {t('items')}</span></div>
      {showItems && <div className={styles.items}>{items.map((item) => <div className={styles.item} key={item.key}><SmartImage src={item.product.image} alt="" /><div><strong>{item.product.name}</strong>{item.options.length > 0 && <small>{item.options.map((option) => option.name).join(' · ')}</small>}<span>{item.quantity} × {formatPrice(unitPrice(item), settings.currency)}</span>{item.note && <small>{item.note}</small>}</div><b>{formatPrice(unitPrice(item) * item.quantity, settings.currency)}</b></div>)}</div>}
      <dl className={styles.totals}>
        <div><dt>{t('subtotal')}</dt><dd>{formatPrice(totals.subtotal, settings.currency)}</dd></div>
        {totals.discount > 0 && <div className={styles.discount}><dt>{language === 'ar' ? 'خصم' : 'Discount'} {coupon && <bdi dir="ltr">({coupon.code})</bdi>}</dt><dd>− {formatPrice(totals.discount, settings.currency)}</dd></div>}
        {fulfillmentType !== 'dine_in' && <div><dt>{t('deliveryFee')}</dt><dd className={totals.deliveryFee === 0 ? styles.free : ''}>{totals.deliveryFee === 0 ? t('free') : formatPrice(totals.deliveryFee, settings.currency)}</dd></div>}
        <div className={styles.grandTotal}><dt>{t('total')}</dt><dd>{formatPrice(totals.total, settings.currency)}</dd></div>
      </dl>
      {showCoupon && <CouponField />}
      {fulfillmentType === 'dine_in' ? null : !totals.meetsMinimum ? <div className={styles.minimum}><Info size={16} /><p>{t('minOrderError')}<strong>{formatPrice(totals.remainingForMinimum, settings.currency)}</strong></p></div> : <div className={styles.minimumMet}><span>✓</span>{t('minimumOrder')}: {formatPrice(totals.minimumOrder, settings.currency)}</div>}
      {showCheckoutLink && <Link to="/checkout" aria-disabled={disabled} onClick={(event) => { if (disabled) event.preventDefault(); }} className={`btn btnPrimary btnBlock ${styles.checkout}`}><ShoppingBag size={17} />{t('checkout')}<ArrowLeft size={17} /></Link>}
      {footer && <div className={styles.footer}>{footer}</div>}
      <p className={styles.taxNote}>{t('securePayment')} · {fulfillmentType === 'delivery' ? t('delivery') : fulfillmentType === 'dine_in' ? (language === 'ar' ? 'في المطعم' : 'Dine-in') : t('pickup')}</p>
    </aside>
  );
}
