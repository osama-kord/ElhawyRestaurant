import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Check, ChefHat, Clock3, CreditCard, Flame, LoaderCircle, MessageCircle, PackageCheck, Phone, ReceiptText, RotateCcw, Truck, UtensilsCrossed } from 'lucide-react';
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

export function OrderSuccessPage() {
  useDocumentMeta('تم استلام طلبك');
  const { orderNumber = '' } = useParams();
  const location = useLocation();
  const { t, language } = useLanguage();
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
  const statusLabels: Record<string, { ar: string; en: string }> = {
    pending: { ar: 'تم استلام الطلب', en: 'Order received' }, confirmed: { ar: 'تم تأكيد الطلب', en: 'Confirmed' },
    preparing: { ar: 'جاري التحضير على النار', en: 'On the grill' },
    ready: dineIn ? { ar: 'طلبك جاهز وجايلك على الترابيزة 🎉', en: 'Ready, coming to your table' } : order.fulfillment_type === 'pickup' ? { ar: 'طلبك جاهز للاستلام 🎉', en: 'Ready for pickup' } : { ar: 'طلبك جاهز', en: 'Ready' },
    out_for_delivery: { ar: 'في الطريق إليك', en: 'On the way' },
    on_the_way: { ar: 'في الطريق إليك', en: 'On the way' },
    delivered: { ar: 'تم التسليم، بالهناء', en: 'Delivered' },
    completed: { ar: 'تم التسليم، بالهناء', en: 'Completed' },
    cancelled: { ar: 'تم إلغاء الطلب', en: 'Cancelled' },
  };
  const status = statusLabels[rawStatus] || { ar: order.status, en: order.status };
  const phoneConfigured = isPhoneConfigured(settings.phone);
  const whatsappConfigured = isPhoneConfigured(settings.whatsapp);
  const timeline = [
    { key: 'pending', icon: ReceiptText, ar: 'استلام الطلب', en: 'Order received' },
    { key: 'preparing', icon: ChefHat, ar: 'التحضير', en: 'Preparing' },
    { key: 'on_the_way', icon: order.fulfillment_type === 'delivery' ? Truck : Check, ar: dineIn ? 'جاهز' : order.fulfillment_type === 'pickup' ? 'جاهز للاستلام' : 'التوصيل', en: dineIn ? 'Ready' : order.fulfillment_type === 'pickup' ? 'Ready for pickup' : 'Delivery' },
    { key: 'completed', icon: PackageCheck, ar: dineIn ? 'على الترابيزة، بالهنا' : order.fulfillment_type === 'pickup' ? 'تم الاستلام' : 'تم التسليم', en: dineIn ? 'Served, enjoy' : order.fulfillment_type === 'pickup' ? 'Picked up' : 'Delivered' },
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
        {paymentIssue ? <Eyebrow ar="الدفع الآمن" en="ELHAWY SECURE PAYMENT" /> : <Eyebrow ar="طلبك اتأكد" en="ELHAWY ORDER CONFIRMED" />}
        <h1>{paymentIssue ? paymentStatus === 'failed' ? t('paymentFailedTitle') : t('paymentPendingTitle') : t('orderSuccess')}</h1><p>{paymentIssue ? paymentStatus === 'failed' ? t('paymentFailedText') : t('paymentPendingText') : t('orderSuccessText')}</p>
        <div className={styles.orderMeta}><div><small>{t('orderNumber')}</small><strong dir="ltr" className={styles.orderCode}>#{displayCode}</strong></div><i /><div><small>{t('status')}</small><strong className={rawStatus === 'cancelled' ? styles.cancelled : ''}>{language === 'ar' ? status.ar : status.en}</strong></div><i /><div><small>{t('total')}</small><strong>{formatPrice(order.total, settings.currency)}</strong></div></div>
        {dineIn && order.table_label && <div className={styles.eta}><UtensilsCrossed size={18} /><span>{language === 'ar' ? <>الطلب على <b>ترابيزة {order.table_label}</b>{order.branch_name ? ` · ${order.branch_name}` : ''}</> : <>Order for <b>table {order.table_label}</b>{order.branch_name ? ` · ${order.branch_name}` : ''}</>}</span></div>}
        {etaAt && <div className={styles.eta}><Clock3 size={18} /><span>{dineIn ? (language === 'ar' ? 'هيوصلك على الترابيزة حوالي' : 'At your table around') : order.fulfillment_type === 'pickup' ? (language === 'ar' ? 'هيكون جاهز للاستلام حوالي' : 'Ready for pickup around') : (language === 'ar' ? 'متوقع يوصلك حوالي' : 'Expected at your door around')} <b>{formatClock(etaAt)}</b> <small>({language === 'ar' ? `خلال ~${order.eta_minutes} دقيقة` : `~${order.eta_minutes} min`})</small></span></div>}
        {query.isError && <div className={styles.trackingWarning}><RotateCcw size={15} />{language === 'ar' ? 'تعذر تحديث الحالة الآن. بنعرض آخر بيانات وصلت.' : 'Status could not be refreshed. Showing the last update.'}<button type="button" onClick={() => query.refetch()}>{t('retry')}</button></div>}
      </div>

      <OrderAlerts orderNumber={order.order_number} finished={rawStatus === 'completed' || rawStatus === 'cancelled'} />
      {!paymentIssue && <InstallCard />}
      {paymentIssue && <div className={styles.paymentBox}><CreditCard size={25} /><div><strong>{t('paymentStatus')}: {paymentLabel}</strong><p>{paymentStatus === 'failed' ? t('paymentFailedText') : t('paymentPendingText')}</p>{paymentError && <span className={styles.paymentError} role="alert">{paymentError}</span>}<button type="button" className="btn btnPrimary btnSm" onClick={retryPayment} disabled={createPayment.isPending}>{createPayment.isPending ? <><LoaderCircle className={styles.spinner} size={15} />{t('redirectingPayment')}</> : t('retryPayment')}</button></div></div>}

      <div className={styles.detailGrid}>
        <div className={styles.trackingCard}><div className={styles.cardHeading}><div><Eyebrow ar="متابعة مباشرة" en="LIVE ORDER" /><h2>{t('trackOrder')}</h2></div><span className={styles.live}><i />{query.isFetching ? t('loading') : language === 'ar' ? 'مباشر' : 'Live'}</span></div>
          {rawStatus === 'cancelled' ? <div className={styles.cancelledBox}><Clock3 size={27} /><h3>{language === 'ar' ? 'الطلب ملغي' : 'Order cancelled'}</h3><p>{language === 'ar' ? 'لو محتاج مساعدة، تواصل معنا.' : 'Contact us if you need help.'}</p></div> : <div className={styles.timeline}>{timeline.map(({ key, icon: Icon, ar, en }, index) => <div className={`${styles.timelineStep} ${index <= timelineIndex ? styles.complete : ''} ${index === timelineIndex ? styles.current : ''}`} key={key}><span>{index < timelineIndex ? <Check size={18} /> : <Icon size={19} />}</span><div><strong>{language === 'ar' ? ar : en}</strong><small>{index <= timelineIndex && stepTime(key) ? `${index === timelineIndex ? (language === 'ar' ? 'الآن · ' : 'Now · ') : ''}${stepTime(key)}` : index === timelineIndex ? (language === 'ar' ? 'الخطوة الحالية' : 'Current step') : index < timelineIndex ? (language === 'ar' ? 'تم' : 'Done') : (language === 'ar' ? 'قريبًا' : 'Up next')}</small></div></div>)}</div>}
          <div className={styles.estimated}><Flame size={19} /><p>{language === 'ar' ? paymentIssue ? 'طلبك محفوظ، والمطبخ هيبدأ التحضير بعد تأكيد الدفع. الصفحة بتتحدّث تلقائيًا.' : 'كل طلب بيتحضّر طازة على الفحم. الصفحة دي بتتحدّث تلقائيًا عشان تقدر تتابع حالة طلبك.' : paymentIssue ? 'Your order is saved. The kitchen starts after payment is confirmed. This page refreshes automatically.' : 'Every order is made fresh on charcoal. This page refreshes automatically so you can follow your order status.'}</p></div>
        </div>
        <div className={styles.orderCard}><div className={styles.cardHeading}><div><Eyebrow ar="تفاصيل طلبك" en="YOUR ORDER" /><h2>{t('orderSummary')}</h2></div><ReceiptText size={25} /></div><div className={styles.orderItems}>{order.items?.length ? order.items.map((item, index) => <div key={item.id || `${item.product}-${index}`}><span className={styles.itemQty}>{item.quantity}×</span><div><strong>{item.product_name}</strong><small>{formatPrice(item.line_total, settings.currency)}</small></div></div>) : <p>{language === 'ar' ? 'تفاصيل الأطباق هتظهر مع تحديث حالة الطلب.' : 'Item details will appear with the order update.'}</p>}</div><div className={styles.orderTotal}><span>{t('total')}</span><strong>{formatPrice(order.total, settings.currency)}</strong></div>{Number(order.discount) > 0 && <div className={styles.deliveryLine}><span>{language === 'ar' ? 'خصم' : 'Discount'}{order.coupon_code ? ` (${order.coupon_code})` : ''}</span><span>− {formatPrice(order.discount ?? 0, settings.currency)}</span></div>}{order.fulfillment_type === 'delivery' && order.delivery_fee != null && <div className={styles.deliveryLine}><span>{t('deliveryFee')}</span><span>{formatPrice(order.delivery_fee, settings.currency)}</span></div>}{order.payment_method === 'paymob' && <div className={styles.deliveryLine}><span>{t('paymentStatus')}</span><strong>{paymentLabel}</strong></div>}<div className={styles.orderActions}><Link to="/menu" className="btn btnPrimary"><ArrowLeft size={17} />{t('continueShopping')}</Link><button type="button" className="btn btnOutline" onClick={() => window.print()}><ReceiptText size={16} />{language === 'ar' ? 'طباعة' : 'Print'}</button></div></div>
      </div>
      <div className={styles.help}><div><MessageCircle size={25} /><span><strong>{language === 'ar' ? 'محتاج مساعدة في طلبك؟' : 'Need help with your order?'}</strong><small>{language === 'ar' ? 'احتفظ برقم الطلب وكلّمنا.' : 'Keep your order number and contact us.'}</small></span></div><div>{whatsappConfigured && <a href={whatsappUrl(settings.whatsapp, `السلام عليكم، نفسي أستفسر عن الطلب #${displayCode}`)} target="_blank" rel="noreferrer" className="btn btnPrimary btnSm">{t('whatsapp')}</a>}{phoneConfigured && <a href={`tel:${settings.phone}`} className="btn btnOutline btnSm"><Phone size={15} />{t('callUs')}</a>}</div></div>
      <Link to="/" className={styles.homeLink}>{t('backHome')}<ArrowLeft size={15} /></Link>
    </div></section>
  );
}
