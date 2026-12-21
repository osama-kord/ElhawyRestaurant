import { Plus, Sparkles } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { useProducts, useSettings } from '../hooks/useApi';
import { cartSuggestions, formatPrice } from '../lib/utils';
import { SmartImage } from './SmartImage';
import styles from './CartSuggestions.module.css';

/** "Anything else?" row in the cart: one-tap drinks and sides the order is missing. */
export function CartSuggestions() {
  const { language } = useLanguage();
  const ar = language === 'ar';
  const { items, addItem } = useCart();
  const { data: products } = useProducts();
  const { data: settings } = useSettings();
  const suggestions = cartSuggestions(products, items);
  if (!items.length || !suggestions.length) return null;
  return (
    <section className={styles.wrap} aria-labelledby="cart-suggestions-title">
      <h3 id="cart-suggestions-title"><Sparkles size={17} />{ar ? 'ناقصك حاجة؟' : 'Anything else?'}</h3>
      <div className={styles.list}>
        {suggestions.map((product) => (
          <article key={product.id} className={styles.item}>
            <SmartImage src={product.image} alt="" />
            <div>
              <strong>{product.name}</strong>
              <span>{formatPrice(product.price, settings.currency)}</span>
            </div>
            <button type="button" onClick={() => addItem(product)} aria-label={`${ar ? 'أضف' : 'Add'}: ${product.name}`}><Plus size={18} /></button>
          </article>
        ))}
      </div>
    </section>
  );
}
