import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Banknote, Bike, Check, CreditCard, LoaderCircle, LockKeyhole, MapPin, ShoppingBag, Store, UserRound, UtensilsCrossed } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { OfflineNotice } from '../components/OfflineNotice';
import { OrderSummary } from '../components/OrderSummary';
import { DeliveryZonePicker } from '../components/DeliveryZonePicker';
import { StoreClosedBanner } from '../components/StoreStatus';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, fieldErrors } from '../lib/api';
import { rememberOrder } from '../lib/recentOrders';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { queryKeys, useBranches, useCreateOrder, useCreatePaymobCheckout, useSettings, errorMessage } from '../hooks/useApi';
import { cx, isLineAvailable, normalizePhone } from '../lib/utils';
import type { PaymentMethod } from '../types';
import styles from './CheckoutPage.module.css';
import { useDocumentMeta } from '../hooks/useDocumentMeta';

interface CheckoutFields { customer_name: string; phone: string; email: string; address: string; area: string; branch: string; notes: string; }

// Returning customers should not have to type their details again.
const PROFILE_KEY = 'elhawy-customer-v1';
const EMPTY_FIELDS: CheckoutFields = { customer_name: '', phone: '', email: '', address: '', area: '', branch: '', notes: '' };
const readProfile = (): CheckoutFields => {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}') as Partial<CheckoutFields>;
    return { ...EMPTY_FIELDS, ...Object.fromEntries(Object.entries(saved).filter(([key, value]) => key !== 'notes' && typeof value === 'string')) };
  } catch { return EMPTY_FIELDS; }
};
const saveProfile = (fields: CheckoutFields) => {
  try { const { notes: _notes, ...profile } = fields; localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch { /* storage unavailable */ }
};
const newIdempotencyKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k${Date.now()}${Math.random().toString(36).slice(2, 12)}`);

export function CheckoutPage() {
  useDocumentMeta('إتمام الطلب');
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const { table, items, fulfillmentType, setFulfillmentType, totals, isProductsFallback, clearCart, deliveryZone, coupon, setCoupon } = useCart();
  const queryClient = useQueryClient();
  const { data: branches } = useBranches();
  const { data: settings } = useSettings();
  const onlinePayment = settings.online_payment_enabled === true;
  const usesZones = settings.has_delivery_zones === true;
  const acceptingOrders = settings.status?.accepting_orders !== false;
  const [zoneError, setZoneError] = useState('');
  useEffect(() => { if (deliveryZone) setZoneError(''); }, [deliveryZone]);
  const createOrder = useCreateOrder();
  const createPaymobCheckout = useCreatePaymobCheckout();
  const [fields, setFields] = useState<CheckoutFields>(readProfile);
  const [payment, setPayment] = useState<PaymentMethod>('cash');
  const idempotencyKey = useRef(newIdempotencyKey());
  useEffect(() => { if (!onlinePayment && payment === 'paymob') setPayment('cash'); }, [onlinePayment, payment]);
  const [errors, setErrors] = useState<Partial<Record<keyof CheckoutFields, string>>>({});
  const [formError, setFormError] = useState('');
  const [redirecting, setRedirecting] = useState(false);
  

  const setField = (name: keyof CheckoutFields, value: string) => {
    setFields((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
    setFormError('');
  };
  const validate = () => {
    const next: Partial<Record<keyof CheckoutFields, string>> = {};
    if (fields.customer_name.trim().length < 2) next.customer_name = t('required');
    const phone = normalizePhone(fields.phone);
    // At a table the phone is optional, unless paying online.
    const phoneNeeded = !table || payment === 'paymob' || phone.length > 0;
    if (phoneNeeded && (phone.length < 10 || phone.length > 15)) next.phone = t('invalidPhone');
    if (fields.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email.trim())) next.email = t('invalidEmail');
    if (table) {
      // The table decides the branch.
    } else if (fulfillmentType === 'delivery') {
      if (fields.address.trim().length < 5) next.address = t('deliveryAddressRequired');
      if (!usesZones && !fields.area.trim()) next.area = t('deliveryAddressRequired');
    } else if (!fields.branch) next.branch = t('branchRequired');
    return next;
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);
    const missingZone = fulfillmentType === 'delivery' && usesZones && !deliveryZone;
    setZoneError(missingZone ? t('zoneRequired') : '');
    const firstInvalid = Object.keys(nextErrors)[0];
    if (missingZone && !firstInvalid) {
      const element = document.getElementById('checkout-zone');
      element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      element?.focus({ preventScroll: true });
    }
    if (firstInvalid) {
      const id = { customer_name: 'checkout-name', phone: 'checkout-phone', email: 'checkout-email', address: 'checkout-address', area: 'checkout-area', branch: 'checkout-branch', notes: 'checkout-notes' }[firstInvalid as keyof CheckoutFields];
      const element = document.getElementById(id);
      element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      element?.focus({ preventScroll: true });
    }
    if (Object.keys(nextErrors).length || missingZone) { setFormError(language === 'ar' ? 'راجع البيانات المطلوبة قبل تأكيد الطلب.' : 'Please review the required fields.'); return; }
    if (!items.length || !totals.meetsMinimum) { setFormError(t('minOrderError')); return; }
    if (isProductsFallback || items.some((item) => item.product.id < 0)) { setFormError(t('serviceUnavailable')); return; }
    if (!items.every(isLineAvailable)) { setFormError(t('unavailable')); return; }
    if (!acceptingOrders) { setFormError(t('closedOrderingTitle')); return; }
    setFormError('');
    // Per-item notes from the cart are folded into the order notes so the kitchen sees them.
    const itemNotes = items.filter((item) => item.note?.trim()).map((item) => `• ${item.product.name}: ${item.note!.trim()}`);
    const notes = [fields.notes.trim(), ...itemNotes].filter(Boolean).join('\n').slice(0, 500);
    try {
      const order = await createOrder.mutateAsync({ idempotencyKey: idempotencyKey.current, payload: {
        customer_name: fields.customer_name.trim(),
        phone: fields.phone.trim(),
        email: fields.email.trim(),
        address: fulfillmentType === 'delivery' ? fields.address.trim() : '',
        area: fulfillmentType === 'delivery' ? (usesZones ? (deliveryZone?.name ?? '') : fields.area.trim()) : '',
        delivery_zone: fulfillmentType === 'delivery' && deliveryZone ? deliveryZone.id : null,
        branch: table ? table.branch : fields.branch ? Number(fields.branch) : null,
        fulfillment_type: fulfillmentType,
        ...(table ? { table_token: table.token } : {}),
        payment_method: payment,
        notes,
        items: items.map((item) => ({ product_id: item.product.id, quantity: item.quantity, option_ids: item.options.map((option) => option.id) })),
        ...(coupon && !totals.couponShortfall ? { coupon_code: coupon.code } : {}),
      } });
      saveProfile(fields);
      rememberOrder(order, items);
      idempotencyKey.current = newIdempotencyKey();
      if (payment === 'paymob') {
        clearCart();
        setRedirecting(true);
        try {
          const checkout = await createPaymobCheckout.mutateAsync(order.order_number);
          window.location.assign(checkout.checkout_url);
        } catch (error) {
          navigate(`/order-success/${encodeURIComponent(order.order_number)}`, { replace: true, state: { order, paymentError: errorMessage(error) } });
        }
        return;
      }
      navigate(`/order-success/${encodeURIComponent(order.order_number)}`, { replace: true, state: { order } });
    } catch (error) {
      // 409 = the restaurant closed or paused while the customer was filling the form.
      if (error instanceof ApiError && error.status === 409) void queryClient.invalidateQueries({ queryKey: queryKeys.settings });
      const couponProblem = fieldErrors(error).coupon_code;
      if (couponProblem) {
        // e.g. "you already used this code": drop it so the customer can still order at full price.
        setCoupon(null);
        setFormError(`${couponProblem} ${language === 'ar' ? 'شلنا الكود، راجع الإجمالي وأكد تاني.' : 'We removed the code; check the total and confirm again.'}`);
        return;
      }
      setFormError(errorMessage(error));
    }
  };
  const submitDisabled = createOrder.isPending || createPaymobCheckout.isPending || redirecting || isProductsFallback || !items.length || !totals.meetsMinimum || !items.every(isLineAvailable) || !acceptingOrders;
  const formErrorId = useMemo(() => `checkout-error-${Date.now()}`, []);

  if (!items.length) return <section className="pageBody"><div className="container"><EmptyState icon={ShoppingBag} title={t('emptyCart')} text={t('emptyCartText')} action={<Link to="/menu" className="btn btnPrimary"><ArrowLeft size={17} />{t('continueShopping')}</Link>} /></div></section>;

  return (
    <>
      <section className="pageHero"><div className="container pageHeroContent"><span className="eyebrow">{language === 'ar' ? 'دفع آمن' : 'SECURE CHECKOUT'}</span><h1>{t('checkout')}</h1><p>{language === 'ar' ? 'خطوة أخيرة.. وطلبك يبدأ من المطبخ.' : 'One last step, then your order starts in the kitchen.'}</p></div></section>
      <section className="pageBody"><div className="container">
        <div className={styles.steps} aria-label={t('checkout')}><span className={styles.done}><Check size={14} />{t('cart')}</span><i /><span className={styles.current}><b>2</b>{t('checkout')}</span><i /><span><b>3</b>{t('orderSuccess')}</span></div>
        {isProductsFallback && <OfflineNotice />}
        <StoreClosedBanner />
        <form className={styles.layout} onSubmit={submit} noValidate>
          <div className={styles.formColumn}>
            <section className={styles.formSection}><div className={styles.sectionTitle}><span><UserRound size={20} /></span><div><h2>{t('contactInfo')}</h2><p>{language === 'ar' ? 'هنستخدم البيانات دي لتأكيد الطلب والتواصل معاك.' : 'We will use these details to confirm and deliver your order.'}</p></div></div><div className="formGrid">
              <div className="field full"><label htmlFor="checkout-name">{t('name')}</label><input id="checkout-name" value={fields.customer_name} onChange={(event) => setField('customer_name', event.target.value)} autoComplete="name" placeholder={t('contactNamePlaceholder')} aria-invalid={Boolean(errors.customer_name)} aria-describedby={errors.customer_name ? 'checkout-name-error' : undefined} />{errors.customer_name && <span className="fieldError" id="checkout-name-error">{errors.customer_name}</span>}</div>
              <div className="field"><label htmlFor="checkout-phone">{t('phone')}{table && payment !== 'paymob' && <> <small className="textMuted">({language === 'ar' ? 'اختياري' : 'optional'})</small></>}</label><input id="checkout-phone" type="tel" inputMode="tel" dir="ltr" value={fields.phone} onChange={(event) => setField('phone', event.target.value)} autoComplete="tel" placeholder="01xxxxxxxxx" aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? 'checkout-phone-error' : undefined} />{errors.phone && <span className="fieldError" id="checkout-phone-error">{errors.phone}</span>}</div>
              <div className="field"><label htmlFor="checkout-email">{t('email')} <small className="textMuted">({language === 'ar' ? 'اختياري' : 'optional'})</small></label><input id="checkout-email" type="email" dir="ltr" value={fields.email} onChange={(event) => setField('email', event.target.value)} autoComplete="email" placeholder="name@example.com" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'checkout-email-error' : undefined} />{errors.email && <span className="fieldError" id="checkout-email-error">{errors.email}</span>}</div>
            </div></section>

            {table ? (
            <section className={styles.formSection}><div className={styles.sectionTitle}><span><UtensilsCrossed size={20} /></span><div><h2>{language === 'ar' ? `الطلب على ترابيزة ${table.label}` : `Order to table ${table.label}`}</h2><p>{language === 'ar' ? `${table.branch_name} · الطلب هيدخل المطبخ على طول ويوصلك على الترابيزة.` : `${table.branch_name} · it goes straight to the kitchen and comes to your table.`}</p></div></div></section>
            ) : (
            <section className={styles.formSection}><div className={styles.sectionTitle}><span><Bike size={20} /></span><div><h2>{language === 'ar' ? 'طريقة الاستلام' : 'Fulfilment'}</h2><p>{language === 'ar' ? 'اختار التوصيل أو الاستلام من أقرب فرع.' : 'Choose delivery or pickup from your nearest branch.'}</p></div></div><div className={styles.fulfillment} role="radiogroup" aria-label={language === 'ar' ? 'طريقة الاستلام' : 'Fulfilment'}>
              <button type="button" role="radio" aria-checked={fulfillmentType === 'delivery'} className={cx(styles.choice, fulfillmentType === 'delivery' && styles.selected)} onClick={() => setFulfillmentType('delivery')}><Bike size={23} /><strong>{t('delivery')}</strong><small>{language === 'ar' ? 'طلبك يوصلك سخن' : 'Hot at your door'}</small><i>{fulfillmentType === 'delivery' && <Check size={12} />}</i></button>
              <button type="button" role="radio" aria-checked={fulfillmentType === 'pickup'} className={cx(styles.choice, fulfillmentType === 'pickup' && styles.selected)} onClick={() => setFulfillmentType('pickup')}><Store size={23} /><strong>{t('pickup')}</strong><small>{language === 'ar' ? 'من غير رسوم توصيل' : 'No delivery fee'}</small><i>{fulfillmentType === 'pickup' && <Check size={12} />}</i></button>
            </div>
            {fulfillmentType === 'delivery' ? <div className="formGrid"><div className="field full"><label htmlFor="checkout-address">{t('address')}</label><input id="checkout-address" value={fields.address} onChange={(event) => setField('address', event.target.value)} autoComplete="street-address" placeholder={language === 'ar' ? 'الشارع، رقم العقار، الدور' : 'Street, building and floor'} aria-invalid={Boolean(errors.address)} aria-describedby={errors.address ? 'checkout-address-error' : undefined} />{errors.address && <span className="fieldError" id="checkout-address-error">{errors.address}</span>}</div>{usesZones ? <div className="full"><DeliveryZonePicker id="checkout-zone" error={zoneError} /></div> : <div className="field full"><label htmlFor="checkout-area">{t('area')}</label><input id="checkout-area" value={fields.area} onChange={(event) => setField('area', event.target.value)} autoComplete="address-level2" placeholder={language === 'ar' ? 'مثال: مدينة نصر' : 'e.g. Nasr City'} aria-invalid={Boolean(errors.area)} aria-describedby={errors.area ? 'checkout-area-error' : undefined} />{errors.area && <span className="fieldError" id="checkout-area-error">{errors.area}</span>}</div>}</div> : <div className="field"><label htmlFor="checkout-branch">{t('branch')}</label><select id="checkout-branch" value={fields.branch} onChange={(event) => setField('branch', event.target.value)} aria-invalid={Boolean(errors.branch)} aria-describedby={errors.branch ? 'checkout-branch-error' : undefined}><option value="">{t('chooseBranch')}</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name} — {branch.address}</option>)}</select>{errors.branch && <span className="fieldError" id="checkout-branch-error">{errors.branch}</span>}</div>}
            </section>
            )}

            <section className={styles.formSection}><div className={styles.sectionTitle}><span><CreditCard size={20} /></span><div><h2>{t('payment')}</h2><p>{onlinePayment ? (language === 'ar' ? 'اختار الدفع أونلاين بأمان أو عند الاستلام.' : 'Pay securely online or choose payment on arrival.') : (language === 'ar' ? 'ادفع براحتك عند الاستلام.' : 'Pay when your order arrives.')}</p></div></div><div className={styles.payments} role="radiogroup" aria-label={t('payment')}>
              {onlinePayment && <button type="button" role="radio" aria-checked={payment === 'paymob'} className={cx(styles.payment, payment === 'paymob' && styles.selected)} onClick={() => setPayment('paymob')}><CreditCard size={23} /><span><strong>{t('onlinePayment')}</strong><small>{language === 'ar' ? 'كارت أو محفظة إلكترونية عبر Paymob' : 'Card or mobile wallet through Paymob'}</small></span><i>{payment === 'paymob' && <Check size={12} />}</i></button>}
              <button type="button" role="radio" aria-checked={payment === 'cash'} className={cx(styles.payment, payment === 'cash' && styles.selected)} onClick={() => setPayment('cash')}><Banknote size={23} /><span><strong>{t('cash')}</strong><small>{table ? (language === 'ar' ? 'ادفع كاش في المطعم' : 'Pay cash at the restaurant') : language === 'ar' ? 'ادفع نقدًا للمندوب أو الفرع' : 'Pay the driver or branch'}</small></span><i>{payment === 'cash' && <Check size={12} />}</i></button>
              <button type="button" role="radio" aria-checked={payment === 'card_on_delivery'} className={cx(styles.payment, payment === 'card_on_delivery' && styles.selected)} onClick={() => setPayment('card_on_delivery')}><CreditCard size={23} /><span><strong>{t('cardOnDelivery')}</strong><small>{table ? (language === 'ar' ? 'ادفع بكارتك في المطعم' : 'Pay by card at the restaurant') : language === 'ar' ? 'ادفع بكارتك عند الاستلام' : 'Use your card on arrival'}</small></span><i>{payment === 'card_on_delivery' && <Check size={12} />}</i></button>
            </div><div className="field" style={{ marginTop: '1.1rem' }}><label htmlFor="checkout-notes">{t('notes')} <small className="textMuted">({language === 'ar' ? 'اختياري' : 'optional'})</small></label><textarea id="checkout-notes" value={fields.notes} onChange={(event) => setField('notes', event.target.value)} placeholder={t('notesPlaceholder')} maxLength={500} /></div></section>
          </div>

          <div className={styles.summaryColumn}><OrderSummary showItems />{formError && <div className={styles.error} id={formErrorId} role="alert"><AlertCircle size={18} /><span>{formError}</span></div>}<button type="submit" className={`btn btnPrimary btnLg ${styles.submit}`} disabled={submitDisabled} aria-describedby={formError ? formErrorId : undefined}>{createOrder.isPending ? <><LoaderCircle className={styles.spinner} size={19} />{t('processing')}</> : createPaymobCheckout.isPending || redirecting ? <><LoaderCircle className={styles.spinner} size={19} />{t('redirectingPayment')}</> : <><LockKeyhole size={18} />{payment === 'paymob' ? t('payOnline') : t('placeOrder')}<ArrowLeft size={17} /></>}</button><p className={styles.secure}><LockKeyhole size={14} />{language === 'ar' ? 'بياناتك بتستخدم لتأكيد طلبك فقط.' : 'Your details are only used to confirm this order.'}</p><Link to="/cart" className={styles.back}><ArrowLeft size={15} />{t('cart')}</Link></div>
        </form>
      </div></section>
    </>
  );
}
