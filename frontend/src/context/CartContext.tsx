import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useDeliveryZones, useProducts, useSettings } from '../hooks/useApi';
import { calculateCartTotals, cartLineKey } from '../lib/utils';
import type { AppliedCoupon, CartItem, DeliveryZone, FulfillmentType, Product, SelectedOption } from '../types';
import { useToast } from './ToastContext';
import { useLanguage } from './LanguageContext';
import { readTableSession, writeTableSession, type TableSession } from '../lib/table';

const CART_KEY = 'elhawy-cart-v2';
const LEGACY_CART_KEY = 'elhawy-cart-v1';
const FULFILLMENT_KEY = 'elhawy-fulfillment-v1';
const ZONE_KEY = 'elhawy-zone-v1';
const COUPON_KEY = 'elhawy-coupon-v1';
const MAX_QUANTITY = 99;

const isValidItem = (item: Partial<CartItem> | null | undefined): item is CartItem =>
  Boolean(item?.product?.id) && Number.isFinite(Number(item!.product!.price)) && Number.isInteger(item!.quantity) && item!.quantity! > 0;

/** Reads the cart, upgrading carts saved before options existed (v1 had no line keys). */
export const readStoredItems = (): CartItem[] => {
  try {
    const current = localStorage.getItem(CART_KEY);
    const raw = JSON.parse(current ?? localStorage.getItem(LEGACY_CART_KEY) ?? '[]') as Array<Partial<CartItem>>;
    if (!Array.isArray(raw)) return [];
    return raw.filter(isValidItem).map((item) => {
      const options = Array.isArray(item.options) ? item.options : [];
      return { ...item, options, key: item.key || cartLineKey(item.product.id, options.map((option) => option.id)), quantity: Math.min(MAX_QUANTITY, item.quantity) };
    });
  } catch {
    return [];
  }
};

interface CartContextValue {
  items: CartItem[];
  itemCount: number;
  fulfillmentType: FulfillmentType;
  setFulfillmentType: (type: FulfillmentType) => void;
  deliveryZone: DeliveryZone | null;
  setDeliveryZoneId: (id: number | null) => void;
  addItem: (product: Product, quantity?: number, note?: string, options?: SelectedOption[]) => void;
  updateQuantity: (key: string, quantity: number) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
  /** Quantity of the plain (no options) line of a product, used by the card stepper. */
  plainQuantity: (productId: number) => number;
  totals: ReturnType<typeof calculateCartTotals>;
  isProductsFallback: boolean;
  /** Increments on every add, so the header can play a small "bump" animation. */
  addSignal: number;
  /** Promo code the customer applied; the server re-checks it when the order is placed. */
  coupon: AppliedCoupon | null;
  setCoupon: (coupon: AppliedCoupon | null) => void;
  /** Set after scanning a table's QR code: orders go to that table (dine-in). */
  table: TableSession | null;
  setTable: (table: TableSession | null) => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [storedItems, setStoredItems] = useState<CartItem[]>(readStoredItems);
  const [chosenFulfillment, setFulfillmentType] = useState<FulfillmentType>(() => {
    try { return localStorage.getItem(FULFILLMENT_KEY) === 'pickup' ? 'pickup' : 'delivery'; } catch { return 'delivery'; }
  });
  const [table, setTableState] = useState<TableSession | null>(readTableSession);
  const setTable = useCallback((next: TableSession | null) => { writeTableSession(next); setTableState(next); }, []);
  // At a table everything is dine-in; leaving the table brings back the customer's own choice.
  const fulfillmentType: FulfillmentType = table ? 'dine_in' : chosenFulfillment;
  const [zoneId, setDeliveryZoneId] = useState<number | null>(() => {
    try { const value = Number(localStorage.getItem(ZONE_KEY)); return Number.isInteger(value) && value > 0 ? value : null; } catch { return null; }
  });
  const [addSignal, setAddSignal] = useState(0);
  const [coupon, setCoupon] = useState<AppliedCoupon | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(COUPON_KEY) || 'null');
      return saved && typeof saved.code === 'string' && (saved.kind === 'percent' || saved.kind === 'fixed') ? saved : null;
    } catch { return null; }
  });
  const { data: currentProducts, isFallback } = useProducts();
  const { data: settings } = useSettings();
  const { data: zones } = useDeliveryZones();
  const { toast } = useToast();
  const { t } = useLanguage();

  // Always price from the latest menu: prices and availability can change after adding.
  const items = useMemo(
    () => storedItems.map((item) => {
      const current = currentProducts.find((product) => product.id === item.product.id);
      if (!current) return item;
      const options = item.options.map((selected) => {
        const fresh = current.option_groups?.flatMap((group) => group.options).find((option) => option.id === selected.id);
        return fresh ? { ...selected, name: fresh.name, name_en: fresh.name_en, price_delta: fresh.price_delta } : selected;
      });
      return { ...item, product: current, options };
    }),
    [storedItems, currentProducts],
  );
  const deliveryZone = useMemo(() => zones.find((zone) => zone.id === zoneId) ?? null, [zones, zoneId]);

  useEffect(() => {
    try { localStorage.setItem(CART_KEY, JSON.stringify(items)); localStorage.removeItem(LEGACY_CART_KEY); } catch { /* Keep cart usable without storage. */ }
  }, [items]);
  useEffect(() => {
    try { localStorage.setItem(FULFILLMENT_KEY, chosenFulfillment); } catch { /* Ignore unavailable storage. */ }
  }, [chosenFulfillment]);
  useEffect(() => {
    try { if (zoneId) localStorage.setItem(ZONE_KEY, String(zoneId)); else localStorage.removeItem(ZONE_KEY); } catch { /* Ignore unavailable storage. */ }
  }, [zoneId]);

  useEffect(() => {
    try { if (coupon) localStorage.setItem(COUPON_KEY, JSON.stringify(coupon)); else localStorage.removeItem(COUPON_KEY); } catch { /* Ignore unavailable storage. */ }
  }, [coupon]);

  const addItem = useCallback((product: Product, quantity = 1, note?: string, options: SelectedOption[] = []) => {
    if (!product.is_available) return;
    const key = cartLineKey(product.id, options.map((option) => option.id));
    setStoredItems((current) => {
      const existing = current.find((item) => item.key === key);
      if (existing) return current.map((item) => item.key === key ? { ...item, quantity: Math.min(MAX_QUANTITY, item.quantity + quantity), note: note ?? item.note } : item);
      return [...current, { key, product, options, quantity: Math.min(MAX_QUANTITY, Math.max(1, quantity)), note }];
    });
    setAddSignal((value) => value + 1);
    toast(t('addedToCart'));
  }, [t, toast]);

  const updateQuantity = useCallback((key: string, quantity: number) => {
    if (quantity <= 0) {
      setStoredItems((current) => current.filter((item) => item.key !== key));
      return;
    }
    setStoredItems((current) => current.map((item) => item.key === key ? { ...item, quantity: Math.min(MAX_QUANTITY, quantity) } : item));
  }, []);

  const removeItem = useCallback((key: string) => setStoredItems((current) => current.filter((item) => item.key !== key)), []);
  // A placed order uses up the code, so it is cleared with the cart.
  const clearCart = useCallback(() => { setStoredItems([]); setCoupon(null); }, []);
  const plainQuantity = useCallback((productId: number) => items.find((item) => item.key === String(productId))?.quantity ?? 0, [items]);
  const totals = useMemo(
    () => calculateCartTotals(items, settings, fulfillmentType, fulfillmentType === 'delivery' ? deliveryZone : null, coupon),
    [items, settings, fulfillmentType, deliveryZone, coupon],
  );
  const itemCount = useMemo(() => items.reduce((sum, item) => sum + item.quantity, 0), [items]);

  const value = useMemo<CartContextValue>(() => ({
    items, itemCount, fulfillmentType, setFulfillmentType, deliveryZone, setDeliveryZoneId, addItem, updateQuantity,
    removeItem, clearCart, plainQuantity, totals, isProductsFallback: isFallback, addSignal, coupon, setCoupon, table, setTable,
  }), [items, itemCount, fulfillmentType, deliveryZone, addItem, updateQuantity, removeItem, clearCart, plainQuantity, totals, isFallback, addSignal, coupon, table, setTable]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used inside CartProvider');
  return context;
};
