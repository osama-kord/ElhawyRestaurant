import type { CartItem, FulfillmentType, OpeningHours, Settings } from '../types';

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

export const calculateCartTotals = (
  items: CartItem[],
  settings: Pick<Settings, 'delivery_fee' | 'minimum_order'>,
  fulfillmentType: FulfillmentType,
) => {
  const subtotal = items.reduce((sum, item) => sum + Number(item.product.price || 0) * item.quantity, 0);
  const deliveryFee = fulfillmentType === 'delivery' && items.length > 0 ? Number(settings.delivery_fee || 0) : 0;
  const minimumOrder = Number(settings.minimum_order || 0);
  const remainingForMinimum = Math.max(0, minimumOrder - subtotal);
  return {
    subtotal,
    deliveryFee,
    total: subtotal + deliveryFee,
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

export const formatOpeningHours = (hours?: OpeningHours) => {
  if (!hours) return '';
  return typeof hours === 'string'
    ? hours
    : Object.values(hours).filter(Boolean).join(' • ');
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

export const sortProducts = <T extends { order: number; price: number | string; name: string }>(products: T[], sort: string) => {
  const copy = [...products];
  switch (sort) {
    case 'price-asc':
      return copy.sort((a, b) => Number(a.price) - Number(b.price));
    case 'price-desc':
      return copy.sort((a, b) => Number(b.price) - Number(a.price));
    case 'name':
      return copy.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    default:
      return copy.sort((a, b) => a.order - b.order);
  }
};

export const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });
