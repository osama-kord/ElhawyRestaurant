import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock3, Flame, Info, Leaf, Plus, X } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { useDialog } from '../hooks/useDialog';
import { useProduct, useSettings } from '../hooks/useApi';
import { cx, formatPrice } from '../lib/utils';
import type { Product } from '../types';
import { QuantityControl } from './QuantityControl';
import { SmartImage } from './SmartImage';
import styles from './ProductDetailModal.module.css';

export function ProductDetailModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const { t, language } = useLanguage();
  const { addItem } = useCart();
  const { data: settings } = useSettings();
  const { data: fetched } = useProduct(product.slug);
  const current = fetched || product;
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, true, onClose);

  useEffect(() => { setQuantity(1); setNote(''); }, [product.id]);
  const add = () => { addItem(current, quantity, note.trim() || undefined); onClose(); };

  return (
    <div className={styles.overlay} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className={styles.modal} ref={ref} role="dialog" aria-modal="true" aria-labelledby="product-dialog-title">
        <button type="button" className={styles.close} data-autofocus onClick={onClose} aria-label={t('close')}><X size={22} /></button>
        <div className={styles.visual}>
          <SmartImage src={current.image} alt={current.name} loading="eager" />
          <div className={styles.visualBadges}>
            {current.is_popular && <span><Flame size={14} />{t('popular')}</span>}
            {current.old_price && <span className={styles.offerBadge}>{t('special')}</span>}
          </div>
          <div className={styles.visualShade} />
        </div>
        <div className={styles.content}>
          <span className={styles.category}>{current.category_name}</span>
          <h2 id="product-dialog-title">{current.name}</h2>
          <div className={styles.meta}>
            <span><Clock3 size={16} />{current.preparation_minutes} {t('minutes')}</span>
            {current.calories != null && <span><Leaf size={16} />{current.calories} {t('calories')}</span>}
          </div>
          <p className={styles.description}>{current.long_description || current.description}</p>
          {current.tags?.length > 0 && <div className={styles.tags}>{current.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>}
          <div className={styles.priceRow}>
            <div className={styles.prices}><span className="price">{formatPrice(current.price, settings.currency)}</span>{current.old_price && <span className="oldPrice">{formatPrice(current.old_price, settings.currency)}</span>}</div>
            {current.old_price && <span className="chip chipOlive">{t('saved')} {formatPrice(Number(current.old_price) - Number(current.price), settings.currency)}</span>}
          </div>
          <div className={styles.noteField}>
            <label htmlFor="product-note">{t('localNote')} <small>({language === 'ar' ? 'اختياري' : 'optional'})</small></label>
            <textarea id="product-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={160} placeholder={t('notesPlaceholder')} />
            <p><Info size={14} />{t('localNoteHint')}</p>
          </div>
          <div className={styles.addRow}>
            <QuantityControl value={quantity} onChange={setQuantity} />
            <button type="button" className="btn btnPrimary" onClick={add} disabled={!current.is_available}><Plus size={18} />{current.is_available ? t('addToCart') : t('unavailable')}</button>
          </div>
          {!current.is_available && <p className={styles.unavailable}>{t('outOfStock')}</p>}
        </div>
      </div>
    </div>
  );
}
