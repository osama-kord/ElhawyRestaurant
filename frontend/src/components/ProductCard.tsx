import { useCallback, useState } from 'react';
import { Clock3, Flame, Leaf, Minus, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import { ArrowUpEnd } from './DirectionalIcons';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { useSettings } from '../hooks/useApi';
import { cx, formatPrice } from '../lib/utils';
import { isVegetarianTag } from '../lib/localize';
import type { Product } from '../types';
import { ProductDetailModal } from './ProductDetailModal';
import { SmartImage } from './SmartImage';
import styles from './ProductCard.module.css';

export function ProductCard({ product, priority = false }: { product: Product; priority?: boolean }) {
  const { t, pick, pickList } = useLanguage();
  const name = pick(product, 'name');
  const tags = pickList(product, 'tags');
  const { addItem, plainQuantity, updateQuantity } = useCart();
  const { data: settings } = useSettings();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const hasOptions = (product.option_groups?.length ?? 0) > 0;
  const quantity = hasOptions ? 0 : plainQuantity(product.id);
  const key = String(product.id);
  const discount = product.old_price ? Math.round((1 - Number(product.price) / Number(product.old_price)) * 100) : 0;

  return (
    <>
      <article className={cx(styles.card, !product.is_available && styles.unavailableCard)}>
        <div className={styles.imageWrap}>
          <button type="button" className={styles.imageButton} onClick={() => setOpen(true)} aria-label={`${t('details')}: ${name}`}>
            <SmartImage src={product.image} alt={name} loading={priority ? 'eager' : 'lazy'} />
          </button>
          <div className={styles.badges}>
            {product.is_popular && <span className={styles.popular}><Flame size={13} />{t('popular')}</span>}
            {discount > 0 && <span className={styles.discount}>-{discount}%</span>}
          </div>
          {!product.is_available && <div className={styles.unavailableOverlay}><span>{t('outOfStock')}</span></div>}
          {quantity > 0 ? (
            <div className={styles.stepper} role="group" aria-label={`${t('quantity')}: ${name}`}>
              <button type="button" onClick={() => updateQuantity(key, quantity - 1)} aria-label={`${t('remove')}: ${name}`}>{quantity === 1 ? <Trash2 size={15} /> : <Minus size={16} />}</button>
              <span aria-live="polite">{quantity}</span>
              <button type="button" onClick={() => addItem(product)} disabled={quantity >= 99} aria-label={`${t('addToCart')}: ${name}`}><Plus size={16} /></button>
            </div>
          ) : (
            <button type="button" className={styles.quickAdd} onClick={() => (hasOptions ? setOpen(true) : addItem(product))} disabled={!product.is_available} aria-label={`${hasOptions ? t('chooseOptions') : t('addToCart')}: ${name}`}><Plus size={21} /></button>
          )}
        </div>
        <div className={styles.body}>
          <div className={styles.categoryRow}><span>{pick(product, 'category_name')}</span><div>{(product.preparation_minutes || product.calories != null) && <span><Clock3 size={12} />{product.preparation_minutes} {t('minutes')}</span>}</div></div>
          <button type="button" className={styles.titleButton} onClick={() => setOpen(true)}><h3>{name}</h3></button>
          <p>{pick(product, 'description')}</p>
          {hasOptions && <span className={styles.customizable}><SlidersHorizontal size={11} />{t('customizable')}</span>}
          <div className={styles.bottom}>
            <div className={styles.priceWrap}>{hasOptions && <small className={styles.from}>{t('from')}</small>}<span className="price">{formatPrice(product.price, settings.currency)}</span>{product.old_price && <span className="oldPrice">{formatPrice(product.old_price, settings.currency)}</span>}</div>
            <button type="button" className={styles.detailsButton} onClick={() => setOpen(true)} aria-label={`${t('details')}: ${name}`}><ArrowUpEnd size={18} /></button>
          </div>
          {tags.length > 0 && <div className={styles.tags}>{tags.slice(0, 2).map((tag) => <span key={tag}>{isVegetarianTag(tag) ? <Leaf size={11} /> : null}{tag}</span>)}</div>}
        </div>
      </article>
      {open && <ProductDetailModal product={product} onClose={close} />}
    </>
  );
}
