import { describe, expect, it } from 'vitest';
import { demoProducts, demoSettings } from '../lib/demo';
import { calculateCartTotals, sortProducts, whatsappUrl } from '../lib/utils';
import type { CartItem } from '../types';

const items: CartItem[] = [
  { product: demoProducts[0], quantity: 2 },
  { product: demoProducts[7], quantity: 1 },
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
    const totals = calculateCartTotals([{ product: demoProducts[9], quantity: 1 }], { delivery_fee: 25, minimum_order: 150 }, 'delivery');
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
