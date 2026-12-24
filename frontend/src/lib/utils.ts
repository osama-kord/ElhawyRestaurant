import { translate } from '../i18n/translations';
import { localized } from './localize';
import type { AppliedCoupon, CartItem, DeliveryZone, FulfillmentType, OpeningHours, Product, ProductOptionGroup, Settings, StoreStatus } from '../types';

const CURRENCY_LABELS: Record<string, { ar: string; en: string }> = {
  EGP: { ar: 'ج.م', en: 'EGP' },
  'ج.م': { ar: 'ج.م', en: 'EGP' },
};

/** Prices always use Latin digits (like phone numbers) and a localized currency label. */
export const formatPrice = (value: number | string | null | undefined, currency = 'EGP') => {
  const amount = Number(value ?? 0);
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const language = typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'ar';
  const label = CURRENCY_LABELS[currency]?.[language] ?? currency;
  const digits = Number.isInteger(safeAmount) ? 0 : 2;
  const number = new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: 2 }).format(safeAmount);
  return language === 'en' ? `${label} ${number}` : `${number} ${label}`;
};

export const cartLineKey = (productId: number, optionIds: number[] = []) =>
  optionIds.length ? `${productId}:${[...optionIds].sort((a, b) => a - b).join('-')}` : String(productId);

export const optionsTotal = (options: Array<{ price_delta: number | string }> = []) =>
  options.reduce((sum, option) => sum + Number(option.price_delta || 0), 0);

/** Price of one unit of a cart line: dish price plus the chosen options. */
export const unitPrice = (item: Pick<CartItem, 'product' | 'options'>) =>
  Number(item.product.price || 0) + optionsTotal(item.options);

/** A line is orderable only if the dish and every chosen option are still available. */
export const isLineAvailable = (item: Pick<CartItem, 'product' | 'options'>) => {
  if (!item.product.is_available) return false;
  const groups = item.product.option_groups || [];
  return (item.options || []).every((selected) => groups.some((group) => group.options.some((option) => option.id === selected.id && option.is_available)));
};

/** Arabic/English message per group that breaks its min/max rule, keyed by group id. */
export const optionSelectionErrors = (groups: ProductOptionGroup[] = [], selectedIds: number[], language: 'ar' | 'en' = 'ar') => {
  const errors: Record<number, string> = {};
  for (const group of groups) {
    const count = group.options.filter((option) => selectedIds.includes(option.id)).length;
    if (count < group.min_select) errors[group.id] = translate(language, 'chooseGroup', { group: localized(group, 'name', language) });
    else if (count > group.max_select) errors[group.id] = translate(language, 'pickUpToCount', { count: group.max_select });
  }
  return errors;
};

/** Mirrors the server: percent (capped) or fixed, off the items only, never below zero. */
export const couponDiscount = (coupon: Pick<AppliedCoupon, 'kind' | 'value' | 'max_discount'>, subtotal: number) => {
  let discount = coupon.kind === 'percent' ? Math.round(subtotal * Number(coupon.value)) / 100 : Number(coupon.value);
  if (coupon.kind === 'percent' && coupon.max_discount != null) discount = Math.min(discount, Number(coupon.max_discount));
  return Math.max(0, Math.min(discount, subtotal));
};

export const calculateCartTotals = (
  items: CartItem[],
  settings: Pick<Settings, 'delivery_fee' | 'minimum_order'>,
  fulfillmentType: FulfillmentType,
  zone?: Pick<DeliveryZone, 'fee' | 'minimum_order'> | null,
  coupon?: AppliedCoupon | null,
) => {
  const subtotal = items.reduce((sum, item) => sum + unitPrice(item) * item.quantity, 0);
  const isDelivery = fulfillmentType === 'delivery';
  const baseFee = zone ? Number(zone.fee || 0) : Number(settings.delivery_fee || 0);
  const deliveryFee = isDelivery && items.length > 0 ? baseFee : 0;
  // Ordering from a table has no minimum: the minimum exists to make delivery worth the trip.
  const minimumOrder = fulfillmentType === 'dine_in' ? 0 : Number((isDelivery && zone?.minimum_order) || settings.minimum_order || 0);
  const remainingForMinimum = Math.max(0, minimumOrder - subtotal);
  const couponShortfall = coupon ? Math.max(0, Number(coupon.min_subtotal) - subtotal) : 0;
  const discount = coupon && !couponShortfall ? couponDiscount(coupon, subtotal) : 0;
  return {
    subtotal,
    deliveryFee,
    discount,
    /** How much more the items must cost before the applied code counts again. */
    couponShortfall,
    total: Math.round((subtotal - discount + deliveryFee) * 100) / 100,
    minimumOrder,
    remainingForMinimum,
    meetsMinimum: subtotal >= minimumOrder,
  };
};

export const getImageUrl = (image?: string | null) => {
  if (!image) return '';
  if (/^(https?:)?\/\//.test(image) || image.startsWith('data:')) return image;
  const apiBase = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '');
  if (apiBase) {
    try {
      return `${new URL(apiBase).origin}${image.startsWith('/') ? image : `/${image}`}`;
    } catch {
      return image;
    }
  }
  return image.startsWith('/') ? image : `/${image}`;
};

export const PLACEHOLDER_IMAGE =
  "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 600'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop stop-color='%233b2419'/%3E%3Cstop offset='1' stop-color='%23171412'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='800' height='600' fill='url(%23g)'/%3E%3Ccircle cx='400' cy='265' r='95' fill='none' stroke='%23f6a51c' stroke-width='9' opacity='.32'/%3E%3Cpath d='M385 155c10 50-32 59-20 107 7-19 24-32 34-53 35 39 49 71 36 110-15 45-69 64-113 44-48-21-65-69-39-123 14-29 37-50 62-68-4 35 7 52 24 62-4-37 8-60 16-79Z' fill='%23f6a51c' opacity='.78'/%3E%3Ctext x='400' y='455' text-anchor='middle' font-family='Arial' font-size='30' fill='%23f8f3eb'%3EELHAWY GRILL%3C/text%3E%3C/svg%3E";

export const handleImageError = (event: React.SyntheticEvent<HTMLImageElement>) => {
  const image = event.currentTarget;
  if (image.src !== PLACEHOLDER_IMAGE) {
    image.src = PLACEHOLDER_IMAGE;
    image.classList.add('imageFallback');
  }
};

const EASTERN_DIGITS = /[٠-٩]/g;
const HOURS_WORDS_EN: Array<[RegExp, string]> = [
  [/يوميًا|يوميا|كل يوم/g, 'Daily'],
  [/الجمعة/g, 'Friday'], [/السبت/g, 'Saturday'], [/الأحد/g, 'Sunday'], [/الاثنين/g, 'Monday'],
  [/الثلاثاء/g, 'Tuesday'], [/الأربعاء/g, 'Wednesday'], [/الخميس/g, 'Thursday'],
  [/\s*(?:إلى|لـ|لحد)\s*/g, ' – '],
];

/**
 * Opening hours as the restaurant typed them ("12:00 م – 2:00 ص"). In English the Arabic
 * م/ص become PM/AM, e.g. "12:00 PM – 2:00 AM".
 */
const hoursToEnglish = (text: string) => {
  let result = text.replace(EASTERN_DIGITS, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
  result = result
    .replace(/(\d{1,2}(?::\d{2})?)\s*(?:م|مساءً|مساء|ظهرًا|ظهرا)(?![\u0600-\u06FF])/g, '$1 PM')
    .replace(/(\d{1,2}(?::\d{2})?)\s*(?:ص|صباحًا|صباحا)(?![\u0600-\u06FF])/g, '$1 AM');
  for (const [pattern, english] of HOURS_WORDS_EN) result = result.replace(pattern, english);
  return result;
};

export const formatOpeningHours = (hours?: OpeningHours, language: 'ar' | 'en' = 'ar') => {
  if (!hours) return '';
  const text = typeof hours === 'string'
    ? hours
    : Object.values(hours).filter(Boolean).join(' • ');
  return language === 'en' ? hoursToEnglish(text) : text;
};

export const normalizePhone = (phone: string) => phone.replace(/[^\d]/g, '').replace(/^00/, '');

export const isPhoneConfigured = (phone: string) => {
  const normalized = normalizePhone(phone);
  return normalized.length >= 8 && normalized.length <= 15 && !['01000000000', '201000000000'].includes(normalized);
};

export const whatsappUrl = (phone: string, message: string) => {
  const normalized = normalizePhone(phone);
  const international = normalized.startsWith('0') ? `20${normalized.slice(1)}` : normalized;
  return `https://wa.me/${international}?text=${encodeURIComponent(message)}`;
};

export const cx = (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(' ');

export const sortProducts = <T extends { order: number; price: number | string; name: string; name_en?: string }>(products: T[], sort: string, language: 'ar' | 'en' = 'ar') => {
  const copy = [...products];
  switch (sort) {
    case 'price-asc':
      return copy.sort((a, b) => Number(a.price) - Number(b.price));
    case 'price-desc':
      return copy.sort((a, b) => Number(b.price) - Number(a.price));
    case 'name':
      return copy.sort((a, b) => localized(a, 'name', language).localeCompare(localized(b, 'name', language), language));
    default:
      return copy.sort((a, b) => a.order - b.order);
  }
};

export const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

/** "14:30" / ISO datetime → "2:30 م" (ar) or "2:30 PM" (en), read in the restaurant's own clock. */
export const formatClock = (value: string, language: 'ar' | 'en' = 'ar') => {
  const match = /(\d{2}):(\d{2})/.exec(value.includes('T') ? value.split('T')[1] : value);
  if (!match) return value;
  const hours = Number(match[1]);
  const suffix = translate(language, hours < 12 ? 'clockAm' : 'clockPm');
  return `${hours % 12 || 12}:${match[2]} ${suffix}`;
};

/** One short line for the open/closed badge, e.g. "مفتوح دلوقتي · بيقفل 2:00 ص". */
export const describeStoreStatus = (status: StoreStatus, language: 'ar' | 'en' = 'ar', now: Date = new Date()) => {
  const ar = language === 'ar';
  const text = (key: Parameters<typeof translate>[1]) => translate(language, key);
  if (status.accepting_orders) {
    const head = text('statusOpenNow');
    return status.closes_at ? `${head} · ${text('statusCloses')} ${formatClock(status.closes_at, language)}` : head;
  }
  if (status.is_open) return text('statusPaused');
  const head = text('statusClosedNow');
  if (!status.next_open_at) return head;
  // Compare calendar days in the restaurant's offset, not the browser's.
  const offset = /([+-]\d{2}):?(\d{2})$/.exec(status.next_open_at);
  const offsetMinutes = offset ? (offset[1].startsWith('-') ? -1 : 1) * (Math.abs(Number(offset[1])) * 60 + Number(offset[2])) : 0;
  const localToday = new Date(now.getTime() + offsetMinutes * 60_000).toISOString().slice(0, 10);
  const openDay = status.next_open_at.slice(0, 10);
  const tomorrow = new Date(Date.parse(`${localToday}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const day = openDay === localToday ? '' : openDay === tomorrow ? ` ${text('statusTomorrow')}` : ` ${new Date(`${openDay}T12:00:00Z`).toLocaleDateString(ar ? 'ar-EG' : 'en-GB', { weekday: 'long', timeZone: 'UTC' })}`;
  return `${head} · ${text('statusOpens')}${day} ${formatClock(status.next_open_at, language)}`;
};

/** Categories that complete a meal; suggested in the cart when missing from it. */
const ADD_ON_SLUGS = ['drinks', 'sides', 'desserts', 'salads'];

/**
 * Up to `limit` quick-add suggestions for the cart: available dishes from add-on categories
 * (drinks, sides…) the cart has nothing from, popular and cheaper first. Dishes that need a
 * required choice are skipped because they cannot be added in one tap.
 */
export const cartSuggestions = (products: Product[], cartItems: Pick<CartItem, 'product'>[], limit = 3) => {
  const inCart = new Set(cartItems.map((item) => item.product.id));
  const coveredCategories = new Set(cartItems.map((item) => item.product.category));
  return products
    .filter((product) => product.is_available && product.id > 0 && !inCart.has(product.id))
    .filter((product) => ADD_ON_SLUGS.includes(product.category_slug || '') && !coveredCategories.has(product.category))
    .filter((product) => !(product.option_groups || []).some((group) => group.min_select > 0))
    .sort((a, b) => Number(b.is_popular) - Number(a.is_popular) || Number(a.price) - Number(b.price))
    // One suggestion per category first, so we offer a drink AND a side rather than two drinks.
    .reduce<Product[]>((picked, product, _index, all) => {
      if (picked.length >= limit) return picked;
      if (!picked.some((p) => p.category === product.category)) picked.push(product);
      return picked;
    }, [])
    .slice(0, limit);
};
