import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../lib/api';
import { demoCategories, demoProducts } from '../lib/demo';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => vi.unstubAllGlobals());

describe('typed API client', () => {
  it('collects paginated and plain-array category responses', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ results: [demoCategories[0]], next: '/api/categories/?page=2' }))
      .mockResolvedValueOnce(json([demoCategories[1]]));
    vi.stubGlobal('fetch', fetchMock);
    const result = await api.categories();
    expect(result.map((item) => item.id)).toEqual([-1, -2]);
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/categories/?page=2', expect.any(Object));
  });

  it('serializes menu filters', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ results: demoProducts }));
    vi.stubGlobal('fetch', fetchMock);
    await api.products({ category: 'grills', search: 'كebab', popular: true });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/products/?category=grills&search=%D9%83ebab&popular=true');
  });

  it('posts only supported order fields', async () => {
    const payload = {
      customer_name: 'ضيف الحاوي', phone: '01000000000', email: '', address: 'القاهرة', area: 'مدينة نصر', notes: '',
      branch: 1, fulfillment_type: 'delivery' as const, payment_method: 'cash' as const, delivery_zone: 3, items: [{ product_id: 12, quantity: 2, option_ids: [4] }],
    };
    const fetchMock = vi.fn().mockResolvedValue(json({ order_number: 'EH-100', status: 'pending', total: 300, items: [] }, 201));
    vi.stubGlobal('fetch', fetchMock);
    const order = await api.createOrder(payload);
    expect(order.order_number).toBe('EH-100');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(payload);
  });

  it('creates a Paymob checkout session', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({
      order_number: 'EH-100',
      payment_status: 'pending',
      checkout_url: 'https://eg.checkout.paymob.com/?publicKey=pk&clientSecret=cs',
    }));
    vi.stubGlobal('fetch', fetchMock);
    const checkout = await api.createPaymobCheckout('EH-100');
    expect(checkout.payment_status).toBe('pending');
    expect(checkout.checkout_url).toContain('eg.checkout.paymob.com');
    expect(fetchMock).toHaveBeenCalledWith('/api/orders/EH-100/payments/paymob/', expect.objectContaining({ method: 'POST' }));
  });

  it('fetches owner stats', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({
      currency: 'EGP',
      today: { orders: 2, revenue: '635.00', pending: 1 },
      totals: { orders: 3, revenue: '935.00', avg_order: '311.67', completed: 2 },
      status_counts: { pending: 1, confirmed: 0, preparing: 0, on_the_way: 0, completed: 2, cancelled: 1 },
      daily: [],
      top_products: [],
    }));
    vi.stubGlobal('fetch', fetchMock);
    const stats = await api.manageStats();
    expect(stats.today.revenue).toBe('635.00');
    expect(fetchMock).toHaveBeenCalledWith('/api/manage/stats/', expect.any(Object));
  });
});
