import { Link } from 'react-router-dom';
import { Bike, Info, ShieldCheck, ShoppingBag, Store, Trash2, UtensilsCrossed } from 'lucide-react';
import { ArrowEnd } from '../components/DirectionalIcons';
import { EmptyState } from '../components/EmptyState';
import { OfflineNotice } from '../components/OfflineNotice';
import { OrderSummary } from '../components/OrderSummary';
import { QuantityControl } from '../components/QuantityControl';
import { SmartImage } from '../components/SmartImage';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { useSettings } from '../hooks/useApi';
import { cx, formatPrice, isLineAvailable, unitPrice } from '../lib/utils';
import { DeliveryZonePicker } from '../components/DeliveryZonePicker';
import { StoreClosedBanner } from '../components/StoreStatus';
import { CartSuggestions } from '../components/CartSuggestions';
import styles from './CartPage.module.css';
import { Eyebrow } from '../components/Eyebrow';
import { useDocumentMeta } from '../hooks/useDocumentMeta';

export function CartPage() {
  const { t, pick } = useLanguage();
  useDocumentMeta(t('titleCart'));
  const { table, items, itemCount, fulfillmentType, setFulfillmentType, updateQuantity, removeItem, clearCart, totals, isProductsFallback, deliveryZone } = useCart();
  const { data: settings } = useSettings();
  const { toast } = useToast();
  const allAvailable = items.every(isLineAvailable);
  const canCheckout = totals.meetsMinimum && allAvailable;
  const deliveryFeeLabel = settings.has_delivery_zones && !deliveryZone ? t('chooseZone') : formatPrice(totals.deliveryFee || (deliveryZone ? deliveryZone.fee : settings.delivery_fee), settings.currency);
  const clear = () => { if (window.confirm(t('clearCart'))) { clearCart(); toast(t('clearCart'), 'info'); } };
  return (
    <>
      <section className="pageHero"><div className="container pageHeroContent"><Eyebrow k="eyebrowElhawyCart" /><h1>{t('cartBreadcrumb')}</h1><p>{t('cart')}</p></div></section>
      <section className="pageBody"><div className="container">
        {isProductsFallback && items.length > 0 && <OfflineNotice />}
        {!items.length ? <EmptyState icon={ShoppingBag} title={t('emptyCart')} text={t('emptyCartText')} action={<Link to="/menu" className="btn btnPrimary"><ArrowEnd size={17} />{t('continueShopping')}</Link>} /> : <div className={styles.layout}>
          <div className={styles.cartColumn}>
            <StoreClosedBanner /><div className={styles.cartTop}><div><Eyebrow k="eyebrowElhawyOrder" /><h2>{itemCount} {t('items')}</h2></div><button type="button" className={styles.clearButton} onClick={clear}><Trash2 size={16} />{t('clearCart')}</button></div>
            {table ? (
              <div className={styles.fulfillment}>
                <div className={cx(styles.fulfillmentOption, styles.selected)}><span><UtensilsCrossed size={22} /></span><div><strong>{t('toTable', { label: table.label })}</strong><small>{pick(table, 'branch_name')} · {t('free')}</small></div><i /></div>
              </div>
            ) : (<>
            <div className={styles.fulfillment} role="radiogroup" aria-label={t('checkout')}>
              <button type="button" role="radio" aria-checked={fulfillmentType === 'delivery'} className={cx(styles.fulfillmentOption, fulfillmentType === 'delivery' && styles.selected)} onClick={() => setFulfillmentType('delivery')}><span><Bike size={22} /></span><div><strong>{t('delivery')}</strong><small>{t('deliveryFee')}: {deliveryFeeLabel}</small></div><i /></button>
              <button type="button" role="radio" aria-checked={fulfillmentType === 'pickup'} className={cx(styles.fulfillmentOption, fulfillmentType === 'pickup' && styles.selected)} onClick={() => setFulfillmentType('pickup')}><span><Store size={22} /></span><div><strong>{t('pickup')}</strong><small>{t('free')} · {t('chooseBranch')}</small></div><i /></button>
            </div>
            {fulfillmentType === 'delivery' && <DeliveryZonePicker id="cart-zone" />}
            </>)}
            <div className={styles.items}>{items.map((item) => <article className={cx(styles.item, !isLineAvailable(item) && styles.itemUnavailable)} key={item.key}>
              <Link to={`/menu?search=${encodeURIComponent(pick(item.product, 'name'))}`} className={styles.image}><SmartImage src={item.product.image} alt={pick(item.product, 'name')} /></Link>
              <div className={styles.itemInfo}><span className={styles.category}>{pick(item.product, 'category_name')}</span><h3>{pick(item.product, 'name')}</h3>{item.options.length > 0 ? <p className={styles.options}>{item.options.map((option) => pick(option, 'name')).join(' · ')}</p> : <p>{pick(item.product, 'description')}</p>}{item.note && <span className={styles.note}><Info size={12} />{item.note}</span>}{!isLineAvailable(item) && <span className={styles.unavailable}>{t('unavailable')}</span>}</div>
              <div className={styles.itemActions}><b>{formatPrice(unitPrice(item) * item.quantity, settings.currency)}</b><QuantityControl value={item.quantity} onChange={(quantity) => updateQuantity(item.key, quantity)} min={0} compact /><button type="button" className={styles.remove} onClick={() => removeItem(item.key)} aria-label={`${t('remove')}: ${pick(item.product, 'name')}`}><Trash2 size={16} /></button></div>
            </article>)}</div><CartSuggestions />
            <Link to="/menu" className={styles.continue}><ArrowEnd size={16} />{t('continueShopping')}</Link>
          </div>
          <div className={styles.summaryColumn}><OrderSummary showCheckoutLink disabled={!canCheckout} footer={<div className={styles.secure}><ShieldCheck size={17} /><span>{t('securePayment')}</span></div>} />{!allAvailable && <p className={styles.unavailableWarning}>{t('unavailable')}</p>}</div>
        </div>}
      </div></section>
    </>
  );
}
