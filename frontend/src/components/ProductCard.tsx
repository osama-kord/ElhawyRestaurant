import { useCallback, useState } from 'react';
import { ArrowUpLeft, Clock3, Flame, Leaf, Plus } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { useSettings } from '../hooks/useApi';
import { cx, formatPrice } from '../lib/utils';
import type { Product } from '../types';
import { ProductDetailModal } from './ProductDetailModal';
import { SmartImage } from './SmartImage';
import styles from './ProductCard.module.css';

export function ProductCard({ product, priority = false }: { product: Product; priority?: boolean }) {
  const { t } = useLanguage();
  const { addItem } = useCart();
  const { data: settings } = useSettings();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const discount = product.old_price ? Math.round((1 - Number(product.price) / Number(product.old_price)) * 100) : 0;

  return (
    <>
      <article className={cx(styles.card, !product.is_available && styles.unavailableCard)}>
        <div className={styles.imageWrap}>
          <button type="button" className={styles.imageButton} onClick={() => setOpen(true)} aria-label={`${t('details')}: ${product.name}`}>
            <SmartImage src={product.image} alt={product.name} loading={priority ? 'eager' : 'lazy'} />
          </button>
          <div className={styles.badges}>
            {product.is_popular && <span className={styles.popular}><Flame size={13} />{t('popular')}</span>}
            {discount > 0 && <span className={styles.discount}>-{discount}%</span>}
          </div>
          {!product.is_available && <div className={styles.unavailableOverlay}><span>{t('outOfStock')}</span></div>}
          <button type="button" className={styles.quickAdd} onClick={() => addItem(product)} disabled={!product.is_available} aria-label={`${t('addToCart')}: ${product.name}`}><Plus size={21} /></button>
        </div>
        <div className={styles.body}>
          <div className={styles.categoryRow}><span>{product.category_name}</span><div>{(product.preparation_minutes || product.calories != null) && <span><Clock3 size={12} />{product.preparation_minutes} {t('minutes')}</span>}</div></div>
          <button type="button" className={styles.titleButton} onClick={() => setOpen(true)}><h3>{product.name}</h3></button>
          <p>{product.description}</p>
          <div className={styles.bottom}>
            <div className={styles.priceWrap}><span className="price">{formatPrice(product.price, settings.currency)}</span>{product.old_price && <span className="oldPrice">{formatPrice(product.old_price, settings.currency)}</span>}</div>
            <button type="button" className={styles.detailsButton} onClick={() => setOpen(true)} aria-label={`${t('details')}: ${product.name}`}><ArrowUpLeft size={18} /></button>
          </div>
          {product.tags?.length > 0 && <div className={styles.tags}>{product.tags.slice(0, 2).map((tag) => <span key={tag}>{tag === 'نباتي' ? <Leaf size={11} /> : null}{tag}</span>)}</div>}
        </div>
      </article>
      {open && <ProductDetailModal product={product} onClose={close} />}
    </>
  );
}
