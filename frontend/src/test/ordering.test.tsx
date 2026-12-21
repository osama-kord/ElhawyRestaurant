import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { CartProvider } from '../context/CartContext';
import { LanguageProvider } from '../context/LanguageContext';
import { ToastProvider } from '../context/ToastContext';
import { demoBranches, demoCategories, demoProducts, demoSettings } from '../lib/demo';
import type { DeliveryZone, Product, Settings, StoreStatus } from '../types';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

const plain: Product = { ...demoProducts[0], id: 101, slug: 'plain', name: 'كفتة سادة', price: '100.00', category: demoCategories[0].id, is_available: true, option_groups: [] };
const kebab: Product = {
  ...demoProducts[0], id: 102, slug: 'kebab', name: 'كباب مشوي', price: '150.00', category: demoCategories[0].id, is_available: true,
  option_groups: [
    { id: 1, name: 'الحجم', min_select: 1, max_select: 1, options: [
      { id: 11, name: 'ربع كيلو', price_delta: '0.00', is_available: true },
      { id: 12, name: 'نص كيلو', price_delta: '120.00', is_available: true },
    ] },
    { id: 2, name: 'إضافات', min_select: 0, max_select: 2, options: [
      { id: 21, name: 'طحينة', price_delta: '10.00', is_available: true },
    ] },
  ],
};
const zones: DeliveryZone[] = [
  { id: 5, name: 'مدينة نصر', fee: '25.00', minimum_order: null, extra_minutes: 0 },
  { id: 6, name: 'التجمع الخامس', fee: '55.00', minimum_order: '150.00', extra_minutes: 20 },
];
const openStatus: StoreStatus = { is_open: true, accepting_orders: true, closes_at: '2026-12-22T02:00:00+02:00', next_open_at: null, message: '' };

let settings: Settings;
let orderResponse: () => Response;
let fetchMock: ReturnType<typeof vi.fn>;
let couponResponse: (body: { code: string; subtotal: string }) => Response;

const renderApp = (route: string) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider><ToastProvider><CartProvider>
        <MemoryRouter initialEntries={[route]}><App /></MemoryRouter>
      </CartProvider></ToastProvider></LanguageProvider>
    </QueryClientProvider>,
  );
};
const seedCart = (lines: unknown[]) => localStorage.setItem('elhawy-cart-v2', JSON.stringify(lines));
const postedOrder = () => {
  const call = fetchMock.mock.calls.find(([url, init]) => String(url).includes('/orders/') && init?.method === 'POST');
  return call ? JSON.parse(call[1].body) : null;
};
const fillContact = () => {
  fireEvent.change(screen.getByLabelText('الاسم بالكامل'), { target: { value: 'ضيف الحاوي' } });
  fireEvent.change(screen.getByLabelText('رقم الموبايل'), { target: { value: '01012345678' } });
  fireEvent.change(screen.getByLabelText('العنوان بالتفصيل'), { target: { value: 'شارع عباس العقاد 12' } });
};

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  Element.prototype.scrollIntoView = vi.fn();
  settings = { ...demoSettings, id: 1, delivery_fee: 30, minimum_order: 50, status: openStatus, has_delivery_zones: false };
  couponResponse = (body) => body.code.toUpperCase() === 'HAWY10'
    ? json({ code: 'HAWY10', description: '', kind: 'percent', value: '10.00', max_discount: null, min_subtotal: '0.00', discount: '0' })
    : json({ code: ['الكود ده مش صحيح.'] }, 400);
  orderResponse = () => json({ order_number: 'EH-1', code: '123456', status: 'pending', total: 0, items: [] }, 201);
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/orders/') && init?.method === 'POST') return orderResponse();
    if (url.includes('/coupons/check/')) return couponResponse(JSON.parse(String(init?.body)));
    if (url.includes('/settings/')) return json(settings);
    if (url.includes('/categories/')) return json(demoCategories);
    if (url.includes('/branches/')) return json(demoBranches);
    if (url.includes('/delivery-zones/')) return json(settings.has_delivery_zones ? zones : []);
    const detail = /\/products\/([\w-]+)\/$/.exec(new URL(url, 'http://x').pathname);
    if (detail) { const found = [plain, kebab].find((product) => product.slug === detail[1]); return found ? json(found) : json({ detail: 'مش موجود' }, 404); }
    if (url.includes('/products/')) return json([plain, kebab]);
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('product card quantity stepper', () => {
  it('turns the add button into a stepper and bumps the header cart', async () => {
    renderApp('/menu');
    fireEvent.click(await screen.findByRole('button', { name: 'أضف للسلة: كفتة سادة' }));
    const stepper = await screen.findByRole('group', { name: 'الكمية: كفتة سادة' });
    expect(within(stepper).getByText('1')).toBeInTheDocument();
    const cart = screen.getByTestId('header-cart');
    expect(cart).toHaveAccessibleName('السلة (1)');
    expect(cart.className).toMatch(/bump/);
    fireEvent.click(within(stepper).getByRole('button', { name: 'أضف للسلة: كفتة سادة' }));
    await waitFor(() => expect(cart).toHaveAccessibleName('السلة (2)'));
    fireEvent.click(within(screen.getByRole('group', { name: 'الكمية: كفتة سادة' })).getAllByRole('button')[0]);
    await waitFor(() => expect(cart).toHaveAccessibleName('السلة (1)'));
    fireEvent.click(within(screen.getByRole('group', { name: 'الكمية: كفتة سادة' })).getAllByRole('button')[0]);
    await waitFor(() => expect(screen.queryByRole('group', { name: 'الكمية: كفتة سادة' })).not.toBeInTheDocument());
  });
});

describe('product options', () => {
  it('opens the picker for customisable dishes and stores the choice in the cart', async () => {
    renderApp('/menu');
    fireEvent.click(await screen.findByRole('button', { name: 'اختار طلبك: كباب مشوي' }));
    const dialog = await screen.findByRole('dialog');
    // The first size is preselected; switching to the bigger size updates the live total.
    fireEvent.click(within(dialog).getByLabelText(/نص كيلو/));
    fireEvent.click(within(dialog).getByLabelText(/طحينة/));
    const add = within(dialog).getByRole('button', { name: /أضف للسلة/ });
    expect(add).toHaveTextContent('280');
    fireEvent.click(add);
    await waitFor(() => expect(screen.getByTestId('header-cart')).toHaveAccessibleName('السلة (1)'));
    const stored = JSON.parse(localStorage.getItem('elhawy-cart-v2') || '[]');
    expect(stored[0]).toMatchObject({ key: '102:12-21', quantity: 1 });
    expect(stored[0].options.map((o: { name: string }) => o.name)).toEqual(['نص كيلو', 'طحينة']);
  });

  it('shows chosen options and option-inclusive prices in the cart', async () => {
    seedCart([{ key: '102:12', product: kebab, quantity: 2, options: [{ id: 12, group_id: 1, group: 'الحجم', name: 'نص كيلو', price_delta: '120.00' }] }]);
    renderApp('/cart');
    expect(await screen.findByText('نص كيلو')).toBeInTheDocument();
    expect(screen.getAllByText(/540/).length).toBeGreaterThan(0);
  });
});

describe('checkout with delivery zones', () => {
  it('requires an area, then sends the zone, option ids and zone fee', async () => {
    settings = { ...settings, has_delivery_zones: true };
    seedCart([{ key: '102:12', product: kebab, quantity: 1, options: [{ id: 12, group_id: 1, group: 'الحجم', name: 'نص كيلو', price_delta: '120.00' }] }]);
    renderApp('/checkout');
    const zoneSelect = await screen.findByLabelText('منطقة التوصيل');
    await waitFor(() => expect(within(zoneSelect).getAllByRole('option')).toHaveLength(3));
    expect(screen.queryByLabelText('المنطقة')).not.toBeInTheDocument();
    fillContact();
    fireEvent.click(screen.getByRole('button', { name: /تأكيد الطلب/ }));
    expect(await screen.findByText('اختار منطقة التوصيل')).toBeInTheDocument();
    expect(postedOrder()).toBeNull();

    fireEvent.change(zoneSelect, { target: { value: '6' } });
    await waitFor(() => expect(screen.getAllByText(/55/).length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole('button', { name: /تأكيد الطلب/ }));
    await waitFor(() => expect(postedOrder()).not.toBeNull());
    expect(postedOrder()).toMatchObject({ delivery_zone: 6, area: 'التجمع الخامس', items: [{ product_id: 102, quantity: 1, option_ids: [12] }] });
  });
});

describe('opening hours', () => {
  it('shows the live status badge in the header', async () => {
    renderApp('/menu');
    expect(await screen.findByText('مفتوح دلوقتي · بيقفل 2:00 ص')).toBeInTheDocument();
  });

  it('blocks checkout while closed and explains when we open', async () => {
    settings = { ...settings, status: { is_open: false, accepting_orders: false, closes_at: null, next_open_at: '2099-01-01T12:00:00+02:00', message: 'المطعم مقفول دلوقتي.' } };
    seedCart([{ key: '101', product: plain, quantity: 1, options: [] }]);
    renderApp('/checkout');
    const banner = await screen.findByTestId('store-closed');
    expect(banner).toHaveTextContent('مش بنستقبل طلبات دلوقتي');
    expect(banner).toHaveTextContent('بيفتح');
    expect(screen.getByRole('button', { name: /تأكيد الطلب/ })).toBeDisabled();
  });

  it('shows the paused state with the owner message', async () => {
    settings = { ...settings, status: { ...openStatus, accepting_orders: false, message: 'ضغط كبير، دقايق ونرجع' } };
    seedCart([{ key: '101', product: plain, quantity: 1, options: [] }]);
    renderApp('/cart');
    const banner = await screen.findByTestId('store-closed');
    expect(banner).toHaveTextContent('الطلبات متوقفة مؤقتًا');
    expect(banner).toHaveTextContent('ضغط كبير، دقايق ونرجع');
  });

  it('handles the restaurant closing mid-checkout (409) by refreshing the status', async () => {
    seedCart([{ key: '101', product: plain, quantity: 1, options: [] }]);
    orderResponse = () => {
      settings = { ...settings, status: { ...openStatus, is_open: false, accepting_orders: false, closes_at: null, message: 'المطعم مقفول دلوقتي.' } };
      return json({ detail: 'المطعم مقفول دلوقتي.', code: 'restaurant_closed' }, 409);
    };
    renderApp('/checkout');
    await screen.findByLabelText('العنوان بالتفصيل');
    fillContact();
    fireEvent.change(screen.getByLabelText('المنطقة'), { target: { value: 'مدينة نصر' } });
    await waitFor(() => expect(screen.getByRole('button', { name: /تأكيد الطلب/ })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: /تأكيد الطلب/ }));
    expect(await screen.findByTestId('store-closed')).toBeInTheDocument();
    expect(screen.getAllByText(/المطعم مقفول دلوقتي/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /تأكيد الطلب/ })).toBeDisabled();
  });
});

describe('coupons', () => {
  const cartWithKebab = () => seedCart([{ key: '102:12', product: kebab, quantity: 1, options: [{ id: 12, group_id: 1, group: 'الحجم', name: 'نص كيلو', price_delta: '120.00' }] }]);

  it('applies a code in the cart, shows the saving, and sends it with the order', async () => {
    cartWithKebab();
    renderApp('/cart');
    fireEvent.click(await screen.findByRole('button', { name: 'معاك كود خصم؟' }));
    fireEvent.change(screen.getByLabelText('كود الخصم'), { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'تطبيق' }));
    expect(await screen.findByText('الكود ده مش صحيح.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('كود الخصم'), { target: { value: 'hawy10' } });
    fireEvent.click(screen.getByRole('button', { name: 'تطبيق' }));
    const applied = await screen.findByTestId('coupon-applied');
    expect(applied).toHaveTextContent('HAWY10');
    expect(applied).toHaveTextContent('27'); // 10% of 270
    expect(screen.getByText(/− 27/)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('elhawy-coupon-v1')!).code).toBe('HAWY10');
  });

  it('drops a code the server refuses at checkout and explains why', async () => {
    cartWithKebab();
    localStorage.setItem('elhawy-coupon-v1', JSON.stringify({ code: 'HAWY10', description: '', kind: 'percent', value: '10.00', max_discount: null, min_subtotal: '0.00', discount: '27.00' }));
    orderResponse = () => json({ coupon_code: ['استخدمت الكود ده قبل كده.'] }, 400);
    renderApp('/checkout');
    await screen.findByTestId('coupon-applied');
    fillContact();
    fireEvent.change(screen.getByLabelText('المنطقة'), { target: { value: 'مدينة نصر' } });
    await waitFor(() => expect(screen.getByRole('button', { name: /تأكيد الطلب/ })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: /تأكيد الطلب/ }));
    await waitFor(() => expect(postedOrder()).not.toBeNull());
    expect(postedOrder().coupon_code).toBe('HAWY10');
    expect(await screen.findByText(/استخدمت الكود ده قبل كده. شلنا الكود/)).toBeInTheDocument();
    expect(screen.queryByTestId('coupon-applied')).not.toBeInTheDocument();
  });
});

describe('order again', () => {
  it('shows the last order on the home page and refills the cart from today\'s menu', async () => {
    localStorage.setItem('elhawy-recent-orders-v1', JSON.stringify([{ order_number: 'abc', code: '654321', created_at: new Date().toISOString(), total: 370, lines: [
      { product_id: 102, name: 'كباب مشوي', quantity: 1, option_ids: [12], option_names: ['نص كيلو'] },
      { product_id: 999, name: 'طبق اتشال', quantity: 1, option_ids: [], option_names: [] },
    ] }]));
    renderApp('/');
    expect(await screen.findByText(/1× كباب مشوي \(نص كيلو\)/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /تابع طلبك/ })).toHaveAttribute('href', '/order-success/abc');
    await waitFor(() => expect(screen.getByRole('button', { name: /اطلبه تاني/ })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: /اطلبه تاني/ }));
    expect(await screen.findByText(/مش متاح دلوقتي: طبق اتشال/)).toBeInTheDocument();
    await waitFor(() => expect(JSON.parse(localStorage.getItem('elhawy-cart-v2')!)).toHaveLength(1));
    expect(JSON.parse(localStorage.getItem('elhawy-cart-v2')!)[0].key).toBe('102:12');
  });
});

describe('shareable dish links', () => {
  it('opens the dish straight from /menu/<slug> and closes back to the menu', async () => {
    renderApp('/menu/kebab');
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'كباب مشوي' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toMatch(/^كباب مشوي \| /));
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByRole('button', { name: 'أضف للسلة: كفتة سادة' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toMatch(/^المنيو \| /));
  });

  it('falls back to the plain menu for a dish that does not exist', async () => {
    renderApp('/menu/no-such-dish');
    expect(await screen.findByRole('button', { name: 'أضف للسلة: كفتة سادة' })).toBeInTheDocument();
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/products/no-such-dish/'))).toBe(true));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('copies the dish link when the phone has no share sheet', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    renderApp('/menu/kebab');
    fireEvent.click(await screen.findByRole('button', { name: 'شارك كباب مشوي' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/menu/kebab`));
    expect(await screen.findByText('اتنسخ لينك الطبق')).toBeInTheDocument();
  });

  it('uses the native share sheet when there is one', async () => {
    const share = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    renderApp('/menu/kebab');
    fireEvent.click(await screen.findByRole('button', { name: 'شارك كباب مشوي' }));
    await waitFor(() => expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: `${window.location.origin}/menu/kebab`, title: 'كباب مشوي' })));
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });
});
