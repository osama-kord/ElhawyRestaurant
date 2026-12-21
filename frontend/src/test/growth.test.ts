import { describe, expect, it } from 'vitest';
import { firstFieldMessage } from '../lib/api';
import { demoProducts } from '../lib/demo';
import { readRecentOrders, rebuildOrder, rememberOrder, type RecentOrder } from '../lib/recentOrders';
import { calculateCartTotals, cartSuggestions, couponDiscount } from '../lib/utils';
import type { AppliedCoupon, CartItem, Product } from '../types';

const product = (id: number, extra: Partial<Product> = {}): Product => ({ ...demoProducts[0], id, slug: `p${id}`, name: `صنف ${id}`, price: '100.00', is_available: true, is_popular: false, option_groups: [], ...extra });
const coupon = (extra: Partial<AppliedCoupon> = {}): AppliedCoupon => ({ code: 'HAWY10', description: '', kind: 'percent', value: '10.00', max_discount: null, min_subtotal: '0.00', discount: '0', ...extra });
const line = (p: Product, quantity = 1): CartItem => ({ key: String(p.id), product: p, quantity, options: [] });

describe('coupon maths (mirrors the server)', () => {
  it('computes percent, capped percent and fixed discounts', () => {
    expect(couponDiscount(coupon(), 215)).toBe(21.5);
    expect(couponDiscount(coupon({ value: '50.00', max_discount: '60.00' }), 200)).toBe(60);
    expect(couponDiscount(coupon({ kind: 'fixed', value: '500.00' }), 120)).toBe(120);
  });

  it('subtracts the discount from items only and keeps delivery', () => {
    const totals = calculateCartTotals([line(product(1), 2)], { delivery_fee: 35, minimum_order: 100 }, 'delivery', null, coupon());
    expect(totals).toMatchObject({ subtotal: 200, discount: 20, deliveryFee: 35, total: 215, couponShortfall: 0, meetsMinimum: true });
  });

  it('pauses the code below its minimum and reports the shortfall', () => {
    const totals = calculateCartTotals([line(product(1))], { delivery_fee: 35, minimum_order: 50 }, 'delivery', null, coupon({ min_subtotal: '250.00' }));
    expect(totals).toMatchObject({ discount: 0, couponShortfall: 150, total: 135 });
  });
});

describe('order again', () => {
  const kebab = product(7, { option_groups: [{ id: 1, name: 'الحجم', min_select: 1, max_select: 1, options: [
    { id: 11, name: 'ربع', price_delta: 0, is_available: true }, { id: 12, name: 'نص', price_delta: '90.00', is_available: true },
  ] }] });
  const last: RecentOrder = { order_number: 'u1', created_at: '2026-12-20T10:00:00Z', total: 300, lines: [
    { product_id: 7, name: 'كباب', quantity: 2, option_ids: [12], option_names: ['نص'] },
    { product_id: 8, name: 'بيبسي', quantity: 1, option_ids: [], option_names: [] },
    { product_id: 9, name: 'طبق قديم', quantity: 1, option_ids: [], option_names: [] },
  ] };

  it('rebuilds lines with today\'s prices and skips what is gone or sold out', () => {
    const { lines, skipped } = rebuildOrder(last, [{ ...kebab, price: '120.00' }, product(8, { is_available: false })]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ quantity: 2, product: { price: '120.00' } });
    expect(lines[0].options).toEqual([{ id: 12, group_id: 1, group: 'الحجم', name: 'نص', price_delta: '90.00' }]);
    expect(skipped).toEqual(['بيبسي', 'طبق قديم']);
  });

  it('skips a line whose chosen option no longer exists', () => {
    const noHalf = { ...kebab, option_groups: [{ ...kebab.option_groups![0], options: [kebab.option_groups![0].options[0]] }] };
    expect(rebuildOrder(last, [noHalf]).skipped).toContain('كباب');
  });

  it('remembers the newest five orders, newest first, without duplicates', () => {
    localStorage.clear();
    for (let i = 0; i < 7; i += 1) rememberOrder({ order_number: `o${i}`, total: i }, [line(product(1))], new Date(2026, 0, i + 1));
    rememberOrder({ order_number: 'o6', code: '123456', total: 99 }, [line(product(1), 3)]);
    const stored = readRecentOrders();
    expect(stored.map((o) => o.order_number)).toEqual(['o6', 'o5', 'o4', 'o3', 'o2']);
    expect(stored[0]).toMatchObject({ code: '123456', total: 99, lines: [{ product_id: 1, quantity: 3 }] });
    localStorage.setItem('elhawy-recent-orders-v1', 'nonsense');
    expect(readRecentOrders()).toEqual([]);
  });
});

describe('cart suggestions', () => {
  const drink = (id: number, extra: Partial<Product> = {}) => product(id, { category: 60, category_slug: 'drinks', ...extra });
  const side = (id: number, extra: Partial<Product> = {}) => product(id, { category: 50, category_slug: 'sides', ...extra });
  const grill = product(1, { category: 10, category_slug: 'grills' });

  it('offers one drink and one side, popular and cheaper first', () => {
    const products = [grill, drink(2, { price: '30.00' }), drink(3, { price: '20.00' }), drink(4, { price: '40.00', is_popular: true }), side(5)];
    expect(cartSuggestions(products, [line(grill)]).map((p) => p.id)).toEqual([4, 5]);
  });

  it('skips categories already in the cart, sold-out dishes and dishes that need a choice', () => {
    const needsChoice = side(6, { option_groups: [{ id: 1, name: 'x', min_select: 1, max_select: 1, options: [] }] });
    const products = [grill, drink(2), side(5, { is_available: false }), needsChoice];
    expect(cartSuggestions(products, [line(grill), line(drink(9))])).toEqual([]);
  });
});

describe('server error messages', () => {
  it('finds the first readable message in nested field errors', () => {
    expect(firstFieldMessage({ items: { 0: { option_ids: ['الاختيار ده خلص.'] } } })).toBe('الاختيار ده خلص.');
    expect(firstFieldMessage({ coupon_code: ['الكود ده انتهى.'] })).toBe('الكود ده انتهى.');
    expect(firstFieldMessage(null)).toBe('');
  });
});
