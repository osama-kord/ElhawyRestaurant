import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { AlertCircle, Check, ChefHat, Clock3, CreditCard, Flame, LoaderCircle, MessageCircle, PackageCheck, Phone, ReceiptText, RotateCcw, Truck, UtensilsCrossed } from 'lucide-react';
import { ArrowEnd } from '../components/DirectionalIcons';
import { ErrorState } from '../components/ErrorState';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { useCreatePaymobCheckout, useSettings, useTrackOrder, errorMessage } from '../hooks/useApi';
import { formatPrice, isPhoneConfigured, whatsappUrl } from '../lib/utils';
import type { OrderResponse } from '../types';
import styles from './OrderSuccessPage.module.css';
import { Eyebrow } from '../components/Eyebrow';
import { useDocumentMeta } from '../hooks/useDocumentMeta';
import { InstallCard } from '../components/InstallCard';
import { OrderAlerts } from '../components/OrderAlerts';
import type { TranslationKey } from '../i18n/translations';

export function OrderSuccessPage() {
  const { orderNumber = '' } = useParams();
  const location = useLocation();
  const { t, language, pick } = useLanguage();
  useDocumentMeta(t('titleOrderSuccess'));
  const { clearCart } = useCart();
  const { data: settings } = useSettings();
  const cleared = useRef(false);
  const query = useTrackOrder(orderNumber);
  const createPayment = useCreatePaymobCheckout();
  const locationState = location.state as { order?: OrderResponse; paymentError?: string } | null;
  const cachedOrder = locationState?.order;
  const order = query.data || cachedOrder;
  const [paymentError, setPaymentError] = useState(locationState?.paymentError || '');

  useEffect(() => { if (!cleared.current) { clearCart(); cleared.current = true; } }, [clearCart]);
  if (query.isLoading && !order) return <section className="pageBody"><div className={`container ${styles.loading}`}><LoaderCircle className={styles.spinner} size={35} /><h1>{t('trackOrder')}</h1><p>{t('loading')}</p></div></section>;
  if (query.isError && !order) return <section className="pageBody"><div className="container"><ErrorState message={query.error.message} onRetry={() => query.refetch()} /></div></section>;
  if (!order) return null;

  const paymentStatus = order.payment_status || (order.payment_method === 'paymob' ? 'pending' : 'not_required');
  const paymentIssue = order.payment_method === 'paymob' && (paymentStatus === 'pending' || paymentStatus === 'failed');
  const paymentLabel = paymentStatus === 'paid' ? t('paymentPaid') : paymentStatus === 'failed' ? t('paymentFailed') : paymentStatus === 'refunded' ? t('paymentRefunded') : t('paymentPending');
  const retryPayment = async () => {
    setPaymentError('');
    try {
      const checkout = await createPayment.mutateAsync(order.order_number);
      window.location.assign(checkout.checkout_url);
    } catch (error) {
      setPaymentError(errorMessage(error));
    }
  };
  const orderStatus = String(order.status || 'pending').toLowerCase();
  // Pickup orders stay "preparing" until handed over; the kitchen screen's "ready" tells the customer to come.
  const dineIn = order.fulfillment_type === 'dine_in';
  const pickupReady = (order.fulfillment_type === 'pickup' || dineIn) && orderStatus === 'preparing' && Boolean(order.kitchen_ready_at);
  const rawStatus = pickupReady ? 'ready' : orderStatus;
  const statusKeys: Record<string, TranslationKey> = {
    pending: 'orderStatusPending', confirmed: 'orderStatusConfirmed',
    preparing: 'orderStatusPreparing',
    ready: dineIn ? 'orderStatusReadyTable' : order.fulfillment_type === 'pickup' ? 'orderStatusReadyPickup' : 'orderStatusReady',
    out_for_delivery: 'orderStatusOnTheWay',
    on_the_way: 'orderStatusOnTheWay',
    delivered: 'orderStatusDelivered',
    completed: 'orderStatusCompleted',
    cancelled: 'orderStatusCancelled',
  };
  const statusLabel = statusKeys[rawStatus] ? t(statusKeys[rawStatus]) : order.status;
  const phoneConfigured = isPhoneConfigured(settings.phone);
  const whatsappConfigured = isPhoneConfigured(settings.whatsapp);
  const timeline = [
    { key: 'pending', icon: ReceiptText, label: t('stepReceived') },
    { key: 'preparing', icon: ChefHat, label: t('stepPreparing') },
    { key: 'on_the_way', icon: order.fulfillment_type === 'delivery' ? Truck : Check, label: t(dineIn ? 'stepReady' : order.fulfillment_type === 'pickup' ? 'stepReadyPickup' : 'stepDelivery') },
    { key: 'completed', icon: PackageCheck, label: t(dineIn ? 'stepServed' : order.fulfillment_type === 'pickup' ? 'stepPickedUp' : 'stepDelivered') },
  ];
  const stepStatuses: Record<string, string[]> = { pending: ['pending', 'confirmed'], preparing: ['preparing'], on_the_way: ['on_the_way'], completed: ['completed'] };
  const locale = language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  const formatClock = (value: string | Date) => new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(new Date(value));
  const stepTime = (key: string) => {
    const events = (order.timeline || []).filter((event) => stepStatuses[key]?.includes(event.status));
    if (events.length) return formatClock(events[events.length - 1].created_at);
    return key === 'on_the_way' && pickupReady ? formatClock(order.kitchen_ready_at!) : null;
  };
  const displayCode = order.code || order.order_number.slice(0, 8);
  const etaActive = Boolean(order.eta_minutes && order.created_at && !['completed', 'cancelled', 'ready'].includes(rawStatus) && !paymentIssue);
  const etaAt = etaActive ? new Date(new Date(order.created_at!).getTime() + order.eta_minutes! * 60000) : null;
  const timelineIndex = ['pending', 'confirmed'].includes(rawStatus) ? 0 : rawStatus === 'preparing' ? 1 : ['ready', 'out_for_delivery', 'on_the_way'].includes(rawStatus) ? 2 : ['delivered', 'completed'].includes(rawStatus) ? 3 : -1;

  return (
    <section className={styles.successSection}><div className={`container ${styles.container}`}>
      <div className={styles.heroCard}>
        <div className={`${styles.checkWrap} ${paymentIssue ? styles.paymentWrap : ''}`}><span />{paymentIssue ? paymentStatus === 'failed' ? <AlertCircle size={46} /> : <Clock3 size={46} /> : <Check size={46} strokeWidth={2.5} />}</div>
        {paymentIssue ? <Eyebrow k="eyebrowElhawySecurePayment" /> : <Eyebrow k="eyebrowElhawyOrderConfirmed" />}
        <h1>{paymentIssue ? paymentStatus === 'failed' ? t('paymentFailedTitle') : t('paymentPendingTitle') : t('orderSuccess')}</h1><p>{paymentIssue ? paymentStatus === 'failed' ? t('paymentFailedText') : t('paymentPendingText') : t('orderSuccessText')}</p>
        <div className={styles.orderMeta}><div><small>{t('orderNumber')}</small><strong dir="ltr" className={styles.orderCode}>#{displayCode}</strong></div><i /><div><small>{t('status')}</small><strong className={rawStatus === 'cancelled' ? styles.cancelled : ''}>{statusLabel}</strong></div><i /><div><small>{t('total')}</small><strong>{formatPrice(order.total, settings.currency)}</strong></div></div>
        {dineIn && order.table_label && <div className={styles.eta}><UtensilsCrossed size={18} /><span>{t('orderForTable')} <b>{t('tableNumber', { label: order.table_label })}</b>{order.branch_name ? ` · ${pick(order, 'branch_name')}` : ''}</span></div>}
        {etaAt && <div className={styles.eta}><Clock3 size={18} /><span>{dineIn ? t('orderSuccessAtYourTableAround') : order.fulfillment_type === 'pickup' ? t('orderSuccessReadyForPickupAround') : t('orderSuccessExpectedAtYourDoor')} <b>{formatClock(etaAt)}</b> <small>({t('withinMinutes', { minutes: order.eta_minutes ?? '' })})</small></span></div>}
        {query.isError && <div className={styles.trackingWarning}><RotateCcw size={15} />{t('orderSuccessStatusCouldNotBe')}<button type="button" onClick={() => query.refetch()}>{t('retry')}</button></div>}
      </div>

      <OrderAlerts orderNumber={order.order_number} finished={rawStatus === 'completed' || rawStatus === 'cancelled'} />
      {!paymentIssue && <InstallCard />}
      {paymentIssue && <div className={styles.paymentBox}><CreditCard size={25} /><div><strong>{t('paymentStatus')}: {paymentLabel}</strong><p>{paymentStatus === 'failed' ? t('paymentFailedText') : t('paymentPendingText')}</p>{paymentError && <span className={styles.paymentError} role="alert">{paymentError}</span>}<button type="button" className="btn btnPrimary btnSm" onClick={retryPayment} disabled={createPayment.isPending}>{createPayment.isPending ? <><LoaderCircle className={styles.spinner} size={15} />{t('redirectingPayment')}</> : t('retryPayment')}</button></div></div>}

      <div className={styles.detailGrid}>
        <div className={styles.trackingCard}><div className={styles.cardHeading}><div><Eyebrow k="eyebrowLiveOrder" /><h2>{t('trackOrder')}</h2></div><span className={styles.live}><i />{query.isFetching ? t('loading') :t('orderSuccessLive')}</span></div>
          {rawStatus === 'cancelled' ? <div className={styles.cancelledBox}><Clock3 size={27} /><h3>{t('orderSuccessOrderCancelled')}</h3><p>{t('orderSuccessContactUsIfYou')}</p></div> : <div className={styles.timeline}>{timeline.map(({ key, icon: Icon, label }, index) => <div className={`${styles.timelineStep} ${index <= timelineIndex ? styles.complete : ''} ${index === timelineIndex ? styles.current : ''}`} key={key}><span>{index < timelineIndex ? <Check size={18} /> : <Icon size={19} />}</span><div><strong>{label}</strong><small>{index <= timelineIndex && stepTime(key) ? `${index === timelineIndex ? t('orderSuccessNow') : ''}${stepTime(key)}` : index === timelineIndex ? t('orderSuccessCurrentStep') : index < timelineIndex ? t('orderSuccessDone') : t('orderSuccessUpNext')}</small></div></div>)}</div>}
          <div className={styles.estimated}><Flame size={19} /><p>{t(paymentIssue ? 'paymentPendingNote' : 'freshAutoRefreshNote')}</p></div>
        </div>
        <div className={styles.orderCard}><div className={styles.cardHeading}><div><Eyebrow k="eyebrowYourOrder" /><h2>{t('orderSummary')}</h2></div><ReceiptText size={25} /></div><div className={styles.orderItems}>{order.items?.length ? order.items.map((item, index) => <div key={item.id || `${item.product}-${index}`}><span className={styles.itemQty}>{item.quantity}×</span><div><strong>{pick(item, 'product_name')}</strong><small>{formatPrice(item.line_total, settings.currency)}</small></div></div>) : <p>{t('orderSuccessItemDetailsWillAppear')}</p>}</div><div className={styles.orderTotal}><span>{t('total')}</span><strong>{formatPrice(order.total, settings.currency)}</strong></div>{Number(order.discount) > 0 && <div className={styles.deliveryLine}><span>{t('discount')}{order.coupon_code ? ` (${order.coupon_code})` : ''}</span><span>− {formatPrice(order.discount ?? 0, settings.currency)}</span></div>}{order.fulfillment_type === 'delivery' && order.delivery_fee != null && <div className={styles.deliveryLine}><span>{t('deliveryFee')}</span><span>{formatPrice(order.delivery_fee, settings.currency)}</span></div>}{order.payment_method === 'paymob' && <div className={styles.deliveryLine}><span>{t('paymentStatus')}</span><strong>{paymentLabel}</strong></div>}<div className={styles.orderActions}><Link to="/menu" className="btn btnPrimary"><ArrowEnd size={17} />{t('continueShopping')}</Link><button type="button" className="btn btnOutline" onClick={() => window.print()}><ReceiptText size={16} />{t('orderSuccessPrint')}</button></div></div>
      </div>
      <div className={styles.help}><div><MessageCircle size={25} /><span><strong>{t('orderSuccessNeedHelpWithYour')}</strong><small>{t('orderSuccessKeepYourOrderNumber')}</small></span></div><div>{whatsappConfigured && <a href={whatsappUrl(settings.whatsapp, t('orderWhatsappAbout', { code: displayCode }))} target="_blank" rel="noreferrer" className="btn btnPrimary btnSm">{t('whatsapp')}</a>}{phoneConfigured && <a href={`tel:${settings.phone}`} className="btn btnOutline btnSm"><Phone size={15} />{t('callUs')}</a>}</div></div>
      <Link to="/" className={styles.homeLink}>{t('backHome')}<ArrowEnd size={15} /></Link>
    </div></section>
  );
}
