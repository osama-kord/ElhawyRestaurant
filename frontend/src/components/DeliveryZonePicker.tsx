import { MapPin } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { useDeliveryZones, useSettings } from '../hooks/useApi';
import { formatPrice } from '../lib/utils';
import styles from './DeliveryZonePicker.module.css';

/** Area selector with the fee per area; renders nothing when the restaurant has no zones. */
export function DeliveryZonePicker({ error, id = 'delivery-zone' }: { error?: string; id?: string }) {
  const { t, pick } = useLanguage();
  const { data: zones } = useDeliveryZones();
  const { data: settings } = useSettings();
  const { deliveryZone, setDeliveryZoneId } = useCart();
  if (!zones.length) return null;
  return (
    <div className={`field ${styles.picker}`}>
      <label htmlFor={id}><MapPin size={15} />{t('deliveryZone')}</label>
      <select id={id} value={deliveryZone?.id ?? ''} onChange={(event) => setDeliveryZoneId(event.target.value ? Number(event.target.value) : null)} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined}>
        <option value="">{t('chooseZone')}</option>
        {zones.map((zone) => (
          <option key={zone.id} value={zone.id}>{pick(zone, 'name')} — {Number(zone.fee) === 0 ? t('free') : formatPrice(zone.fee, settings.currency)}</option>
        ))}
      </select>
      {error && <span className="fieldError" id={`${id}-error`}>{error}</span>}
      {deliveryZone?.minimum_order && <span className="fieldHint">{t('zoneMinimum')}: {formatPrice(deliveryZone.minimum_order, settings.currency)}</span>}
    </div>
  );
}
