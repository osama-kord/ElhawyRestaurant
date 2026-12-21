import { describe, expect, it } from 'vitest';
import { demoProducts, demoSettings } from '../lib/demo';
import { calculateCartTotals, formatPrice, sortProducts, whatsappUrl } from '../lib/utils';
import type { CartItem } from '../types';

const items: CartItem[] = [
  { key: String(demoProducts[0].id), product: demoProducts[0], quantity: 2, options: [] },
  { key: String(demoProducts[7].id), product: demoProducts[7], quantity: 1, options: [] },
];

describe('cart totals', () => {
  it('calculates live subtotal, delivery fee and server-style total inputs', () => {
    const totals = calculateCartTotals(items, { delivery_fee: 25, minimum_order: 500 }, 'delivery');
    expect(totals.subtotal).toBe(615);
    expect(totals.deliveryFee).toBe(25);
    expect(totals.total).toBe(640);
    expect(totals.meetsMinimum).toBe(true);
    expect(totals.remainingForMinimum).toBe(0);
  });

  it('sets delivery fee to zero for pickup', () => {
    const totals = calculateCartTotals(items, demoSettings, 'pickup');
    expect(totals.deliveryFee).toBe(0);
    expect(totals.total).toBe(totals.subtotal);
  });

  it('reports the remaining minimum without charging delivery on an empty cart', () => {
    const totals = calculateCartTotals([{ key: 'x', product: demoProducts[9], quantity: 1, options: [] }], { delivery_fee: 25, minimum_order: 150 }, 'delivery');
    expect(totals.subtotal).toBe(30);
    expect(totals.deliveryFee).toBe(25);
    expect(totals.total).toBe(55);
    expect(totals.meetsMinimum).toBe(false);
    expect(totals.remainingForMinimum).toBe(120);
    expect(calculateCartTotals([], demoSettings, 'delivery').deliveryFee).toBe(0);
  });
});

describe('menu helpers', () => {
  it('sorts without mutating the source collection', () => {
    const source = [demoProducts[1], demoProducts[0], demoProducts[2]];
    const sorted = sortProducts(source, 'price-asc');
    expect(sorted.map((item) => item.id)).toEqual([-102, -101, -103]);
    expect(source[0].id).toBe(-102);
  });

  it('creates an encoded WhatsApp link', () => {
    expect(whatsappUrl('+20 100 123 4567', 'مرحبا بالحاوي')).toContain('https://wa.me/201001234567?text=');
  });
});

describe('formatPrice', () => {
  it('uses Latin digits and the Arabic currency label by default', () => {
    document.documentElement.lang = 'ar';
    expect(formatPrice(45, 'EGP')).toBe('45 ج.م');
    expect(formatPrice('1250.5', 'EGP')).toBe('1,250.50 ج.م');
  });
  it('puts the currency code first in English', () => {
    document.documentElement.lang = 'en';
    expect(formatPrice(45, 'EGP')).toBe('EGP 45');
    document.documentElement.lang = 'ar';
  });
  it('treats invalid values as zero', () => {
    expect(formatPrice('abc', 'EGP')).toBe('0 ج.م');
  });
});
