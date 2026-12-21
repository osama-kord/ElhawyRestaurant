import { describe, expect, it } from 'vitest';
import { readStoredItems } from '../context/CartContext';
import { demoProducts } from '../lib/demo';
import {
  calculateCartTotals, cartLineKey, describeStoreStatus, formatClock, isLineAvailable,
  optionSelectionErrors, unitPrice,
} from '../lib/utils';
import type { CartItem, Product, ProductOptionGroup, StoreStatus } from '../types';

const groups: ProductOptionGroup[] = [
  { id: 1, name: 'الحجم', min_select: 1, max_select: 1, options: [
    { id: 11, name: 'ربع كيلو', price_delta: 0, is_available: true },
    { id: 12, name: 'نص كيلو', price_delta: '120.00', is_available: true },
  ] },
  { id: 2, name: 'إضافات', min_select: 0, max_select: 2, options: [
    { id: 21, name: 'طحينة', price_delta: 10, is_available: true },
    { id: 22, name: 'بابا غنوج', price_delta: 15, is_available: true },
    { id: 23, name: 'مخلل', price_delta: 5, is_available: false },
  ] },
];
const kebab: Product = { ...demoProducts[0], id: 7, price: '150.00', option_groups: groups, is_available: true };
const line = (optionIds: number[], quantity = 1): CartItem => ({
  key: cartLineKey(kebab.id, optionIds),
  product: kebab,
  quantity,
  options: optionIds.map((id) => {
    const group = groups.find((g) => g.options.some((o) => o.id === id))!;
    const option = group.options.find((o) => o.id === id)!;
    return { id, group_id: group.id, group: group.name, name: option.name, price_delta: option.price_delta };
  }),
});

describe('cart lines with options', () => {
  it('keys lines by product and sorted option ids', () => {
    expect(cartLineKey(7)).toBe('7');
    expect(cartLineKey(7, [22, 12])).toBe('7:12-22');
    expect(cartLineKey(7, [12, 22])).toBe(cartLineKey(7, [22, 12]));
  });

  it('prices a unit as dish price plus option deltas', () => {
    expect(unitPrice(line([]))).toBe(150);
    expect(unitPrice(line([12, 21, 22]))).toBe(295);
  });

  it('totals options into the subtotal', () => {
    const totals = calculateCartTotals([line([12], 2), line([11])], { delivery_fee: 25, minimum_order: 100 }, 'delivery');
    expect(totals.subtotal).toBe(690);
    expect(totals.total).toBe(715);
  });

  it('marks a line unavailable when a chosen option is sold out or removed', () => {
    expect(isLineAvailable(line([12, 21]))).toBe(true);
    expect(isLineAvailable(line([23]))).toBe(false);
    expect(isLineAvailable({ product: kebab, options: [{ id: 999, group_id: 1, group: 'x', name: 'x', price_delta: 0 }] })).toBe(false);
    expect(isLineAvailable({ product: { ...kebab, is_available: false }, options: [] })).toBe(false);
  });

  it('validates required and maximum choices per group', () => {
    expect(optionSelectionErrors(groups, [])).toEqual({ 1: 'اختر الحجم' });
    expect(optionSelectionErrors(groups, [11, 21, 22])).toEqual({});
    expect(optionSelectionErrors(groups, [11, 12], 'en')).toEqual({ 1: 'Pick up to 1' });
    expect(optionSelectionErrors(undefined, [])).toEqual({});
  });
});

describe('delivery zones in totals', () => {
  it('uses the zone fee and minimum instead of the global ones', () => {
    const items = [line([11])];
    const zone = { fee: '55.00', minimum_order: '250.00' };
    const totals = calculateCartTotals(items, { delivery_fee: 25, minimum_order: 100 }, 'delivery', zone);
    expect(totals.deliveryFee).toBe(55);
    expect(totals.minimumOrder).toBe(250);
    expect(totals.meetsMinimum).toBe(false);
    expect(totals.remainingForMinimum).toBe(100);
  });

  it('falls back to the global minimum when the zone has none, and ignores zones for pickup', () => {
    const items = [line([11])];
    expect(calculateCartTotals(items, { delivery_fee: 25, minimum_order: 100 }, 'delivery', { fee: 0, minimum_order: null }).minimumOrder).toBe(100);
    const pickup = calculateCartTotals(items, { delivery_fee: 25, minimum_order: 100 }, 'pickup', { fee: 55, minimum_order: 250 });
    expect(pickup.deliveryFee).toBe(0);
    expect(pickup.minimumOrder).toBe(100);
  });
});

describe('stored cart migration', () => {
  it('upgrades v1 lines (no key, no options) to v2 lines', () => {
    localStorage.clear();
    localStorage.setItem('elhawy-cart-v1', JSON.stringify([{ product: kebab, quantity: 3 }]));
    const items = readStoredItems();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ key: '7', quantity: 3, options: [] });
  });

  it('prefers v2 data and drops corrupt entries', () => {
    localStorage.clear();
    localStorage.setItem('elhawy-cart-v1', JSON.stringify([{ product: kebab, quantity: 1 }]));
    localStorage.setItem('elhawy-cart-v2', JSON.stringify([line([12], 2), { product: null, quantity: 1 }]));
    const items = readStoredItems();
    expect(items).toHaveLength(1);
    expect(items[0].key).toBe('7:12');
    localStorage.setItem('elhawy-cart-v2', '{oops');
    expect(readStoredItems()).toEqual([]);
  });
});

describe('store status copy', () => {
  const base: StoreStatus = { is_open: true, accepting_orders: true, closes_at: '2026-12-22T02:00:00+02:00', next_open_at: null, message: '' };
  const now = new Date('2026-12-21T14:00:00+02:00'); // Monday afternoon in Cairo

  it('formats clock times in 12h with Arabic or English suffixes', () => {
    expect(formatClock('02:00', 'ar')).toBe('2:00 ص');
    expect(formatClock('2026-12-21T13:30:00+02:00', 'ar')).toBe('1:30 م');
    expect(formatClock('00:15', 'en')).toBe('12:15 AM');
    expect(formatClock('12:00', 'en')).toBe('12:00 PM');
  });

  it('describes open, paused and closed states', () => {
    expect(describeStoreStatus(base, 'ar', now)).toBe('مفتوح دلوقتي · بيقفل 2:00 ص');
    expect(describeStoreStatus({ ...base, accepting_orders: false }, 'en', now)).toBe('Orders paused');
    expect(describeStoreStatus({ ...base, is_open: false, accepting_orders: false, closes_at: null, next_open_at: '2026-12-21T18:00:00+02:00' }, 'ar', now)).toBe('مقفول دلوقتي · بيفتح 6:00 م');
    expect(describeStoreStatus({ ...base, is_open: false, accepting_orders: false, closes_at: null, next_open_at: '2026-12-22T12:00:00+02:00' }, 'en', now)).toBe('Closed now · opens tomorrow 12:00 PM');
    expect(describeStoreStatus({ ...base, is_open: false, accepting_orders: false, closes_at: null, next_open_at: null }, 'en', now)).toBe('Closed now');
  });

  it('uses the restaurant day, not the browser day, near midnight', () => {
    // 23:30 UTC is already 01:30 on the 22nd in Cairo, so a 12:00 opening on the 22nd is "today".
    const lateNight = new Date('2026-12-21T23:30:00Z');
    const closed: StoreStatus = { ...base, is_open: false, accepting_orders: false, closes_at: null, next_open_at: '2026-12-22T12:00:00+02:00' };
    expect(describeStoreStatus(closed, 'en', lateNight)).toBe('Closed now · opens 12:00 PM');
  });
});
