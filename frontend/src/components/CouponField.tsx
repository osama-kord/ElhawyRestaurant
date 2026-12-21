import { useState, type FormEvent } from 'react';
import { LoaderCircle, TicketPercent, X } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { useSettings } from '../hooks/useApi';
import { api, ApiError, fieldErrors } from '../lib/api';
import { formatPrice } from '../lib/utils';
import styles from './CouponField.module.css';

/** Promo code box: checks the code with the server, then the cart applies it live. */
export function CouponField() {
  const { language } = useLanguage();
  const ar = language === 'ar';
  const { coupon, setCoupon, totals } = useCart();
  const { data: settings } = useSettings();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const apply = async (event: FormEvent) => {
    event.preventDefault();
    if (!code.trim() || checking) return;
    setChecking(true);
    setError('');
    try {
      setCoupon(await api.checkCoupon(code.trim(), totals.subtotal));
      setCode('');
      setOpen(false);
    } catch (err) {
      setError(fieldErrors(err).code || (err instanceof ApiError ? err.message : ar ? 'تعذر التحقق من الكود.' : 'Could not check the code.'));
    } finally {
      setChecking(false);
    }
  };

  if (coupon) {
    return (
      <div className={styles.applied} data-testid="coupon-applied">
        <TicketPercent size={18} />
        <div>
          <strong dir="ltr">{coupon.code}</strong>
          <small>
            {totals.couponShortfall > 0
              ? (ar ? `ضيف ${formatPrice(totals.couponShortfall, settings.currency)} كمان عشان الكود يشتغل` : `Add ${formatPrice(totals.couponShortfall, settings.currency)} more to use this code`)
              : coupon.description || (ar ? `وفّرت ${formatPrice(totals.discount, settings.currency)}` : `You save ${formatPrice(totals.discount, settings.currency)}`)}
          </small>
        </div>
        <button type="button" onClick={() => setCoupon(null)} aria-label={ar ? 'شيل الكود' : 'Remove code'}><X size={16} /></button>
      </div>
    );
  }

  if (!open) {
    return <button type="button" className={styles.toggle} onClick={() => setOpen(true)}><TicketPercent size={17} />{ar ? 'معاك كود خصم؟' : 'Have a promo code?'}</button>;
  }

  return (
    <form className={styles.form} onSubmit={apply} noValidate>
      <label htmlFor="coupon-code" className="srOnly">{ar ? 'كود الخصم' : 'Promo code'}</label>
      <div className={styles.row}>
        <input id="coupon-code" dir="ltr" autoComplete="off" autoCapitalize="characters" spellCheck={false} value={code} maxLength={32}
          onChange={(event) => { setCode(event.target.value); setError(''); }} placeholder={ar ? 'كود الخصم' : 'Promo code'}
          aria-invalid={Boolean(error)} aria-describedby={error ? 'coupon-error' : undefined} autoFocus />
        <button type="submit" className="btn btnDark btnSm" disabled={!code.trim() || checking}>
          {checking ? <LoaderCircle size={16} className={styles.spin} /> : ar ? 'تطبيق' : 'Apply'}
        </button>
      </div>
      {error && <p className={styles.error} id="coupon-error" role="alert">{error}</p>}
    </form>
  );
}
