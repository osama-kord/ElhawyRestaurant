import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useProducts, useSettings } from '../hooks/useApi';
import { calculateCartTotals } from '../lib/utils';
import type { CartItem, FulfillmentType, Product } from '../types';
import { useToast } from './ToastContext';
import { useLanguage } from './LanguageContext';

const CART_KEY = 'elhawy-cart-v1';
const FULFILLMENT_KEY = 'elhawy-fulfillment-v1';

const readStoredItems = (): CartItem[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(CART_KEY) || '[]') as CartItem[];
    if (!Array.isArray(raw)) return [];
    return raw.filter((item) => item?.product?.id && Number.isFinite(Number(item.product.price)) && Number.isInteger(item.quantity) && item.quantity > 0).map((item) => ({ ...item, quantity: Math.min(99, item.quantity) }));
  } catch {
    return [];
  }
};

interface CartContextValue {
  items: CartItem[];
  itemCount: number;
  fulfillmentType: FulfillmentType;
  setFulfillmentType: (type: FulfillmentType) => void;
  addItem: (product: Product, quantity?: number, note?: string) => void;
  updateQuantity: (productId: number, quantity: number) => void;
  removeItem: (productId: number) => void;
  clearCart: () => void;
  totals: ReturnType<typeof calculateCartTotals>;
  isProductsFallback: boolean;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [storedItems, setStoredItems] = useState<CartItem[]>(readStoredItems);
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>(() => {
    try { return localStorage.getItem(FULFILLMENT_KEY) === 'pickup' ? 'pickup' : 'delivery'; } catch { return 'delivery'; }
  });
  const { data: currentProducts, isFallback } = useProducts();
  const { data: settings } = useSettings();
  const { toast } = useToast();
  const { t } = useLanguage();

  const items = useMemo(
    () => storedItems.map((item) => {
      const current = currentProducts.find((product) => product.id === item.product.id);
      return current ? { ...item, product: current } : item;
    }),
    [storedItems, currentProducts],
  );

  useEffect(() => {
    try { localStorage.setItem(CART_KEY, JSON.stringify(items)); } catch { /* Keep cart usable without storage. */ }
  }, [items]);

  useEffect(() => {
    try { localStorage.setItem(FULFILLMENT_KEY, fulfillmentType); } catch { /* Ignore unavailable storage. */ }
  }, [fulfillmentType]);

  const addItem = useCallback((product: Product, quantity = 1, note?: string) => {
    if (!product.is_available) return;
    setStoredItems((current) => {
      const existing = current.find((item) => item.product.id === product.id);
      if (existing) return current.map((item) => item.product.id === product.id ? { ...item, quantity: Math.min(99, item.quantity + quantity), note: note ?? item.note } : item);
      return [...current, { product, quantity: Math.min(99, Math.max(1, quantity)), note }];
    });
    toast(t('addedToCart'));
  }, [t, toast]);

  const updateQuantity = useCallback((productId: number, quantity: number) => {
    if (quantity <= 0) {
      setStoredItems((current) => current.filter((item) => item.product.id !== productId));
      return;
    }
    setStoredItems((current) => current.map((item) => item.product.id === productId ? { ...item, quantity: Math.min(99, quantity) } : item));
  }, []);

  const removeItem = useCallback((productId: number) => setStoredItems((current) => current.filter((item) => item.product.id !== productId)), []);
  const clearCart = useCallback(() => setStoredItems([]), []);
  const totals = useMemo(() => calculateCartTotals(items, settings, fulfillmentType), [items, settings, fulfillmentType]);
  const itemCount = useMemo(() => items.reduce((sum, item) => sum + item.quantity, 0), [items]);

  const value = useMemo<CartContextValue>(() => ({ items, itemCount, fulfillmentType, setFulfillmentType, addItem, updateQuantity, removeItem, clearCart, totals, isProductsFallback: isFallback }), [items, itemCount, fulfillmentType, addItem, updateQuantity, removeItem, clearCart, totals, isFallback]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used inside CartProvider');
  return context;
};
