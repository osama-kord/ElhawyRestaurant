import { localized } from './localize';
import { translate } from '../i18n/translations';
import type { CartItem, Language, Product, SelectedOption } from '../types';

/** What we remember about an order on this device, so the customer can repeat or track it. */
export interface RecentOrder {
  order_number: string;
  code?: string;
  created_at: string;
  total: number;
  lines: Array<{
    product_id: number; name: string; name_en?: string; quantity: number;
    option_ids: number[]; option_names: string[]; option_names_en?: string[];
  }>;
}

const KEY = 'elhawy-recent-orders-v1';
const LIMIT = 5;
/** Orders younger than this show a "track your order" shortcut. */
export const ACTIVE_ORDER_MS = 3 * 60 * 60 * 1000;

export const readRecentOrders = (): RecentOrder[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((order) => order && typeof order.order_number === 'string' && Array.isArray(order.lines)) : [];
  } catch { return []; }
};

export const rememberOrder = (order: { order_number: string; code?: string; total: number | string }, items: CartItem[], now = new Date()) => {
  const entry: RecentOrder = {
    order_number: order.order_number,
    code: order.code,
    created_at: now.toISOString(),
    total: Number(order.total) || 0,
    lines: items.map((item) => ({
      product_id: item.product.id,
      name: item.product.name,
      name_en: item.product.name_en || '',
      quantity: item.quantity,
      option_ids: item.options.map((option) => option.id),
      option_names: item.options.map((option) => option.name),
      option_names_en: item.options.map((option) => option.name_en || option.name),
    })),
  };
  try {
    const rest = readRecentOrders().filter((existing) => existing.order_number !== order.order_number);
    localStorage.setItem(KEY, JSON.stringify([entry, ...rest].slice(0, LIMIT)));
  } catch { /* storage unavailable: nothing to remember */ }
};

export interface RebuiltLine { product: Product; quantity: number; options: SelectedOption[] }

/**
 * Turns a remembered order back into cart lines using *today's* menu: current prices,
 * and only dishes/options that still exist and are available. Skipped dish names are returned.
 */
export const rebuildOrder = (order: RecentOrder, products: Product[]) => {
  const lines: RebuiltLine[] = [];
  const skipped: string[] = [];
  for (const line of order.lines) {
    const product = products.find((candidate) => candidate.id === line.product_id);
    if (!product || !product.is_available) { skipped.push(line.name); continue; }
    const groups = product.option_groups || [];
    const options: SelectedOption[] = [];
    let missing = false;
    for (const id of line.option_ids) {
      const group = groups.find((candidate) => candidate.options.some((option) => option.id === id));
      const option = group?.options.find((candidate) => candidate.id === id);
      if (!group || !option || !option.is_available) { missing = true; break; }
      options.push({ id, group_id: group.id, group: group.name, group_en: group.name_en, name: option.name, name_en: option.name_en, price_delta: option.price_delta });
    }
    if (missing) { skipped.push(line.name); continue; }
    lines.push({ product, quantity: line.quantity, options });
  }
  return { lines, skipped };
};

/** A remembered line in the site language ("2× Kebab (Half kilo)"), falling back to Arabic. */
export const describeRecentLine = (line: RecentOrder['lines'][number], language: Language) => {
  const name = localized(line, 'name', language);
  const options = language === 'en' && line.option_names_en?.length ? line.option_names_en : line.option_names;
  return `${line.quantity}× ${name}${options.length ? ` (${options.join(translate(language, 'listSeparator'))})` : ''}`;
};
