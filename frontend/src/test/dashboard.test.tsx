import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
const MemoryRouterWrapper = ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>;
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../context/ToastContext';
import { LanguageProvider } from '../context/LanguageContext';
import { DashboardSettingsPage } from '../pages/dashboard/SettingsPage';
import { DashboardZonesPage } from '../pages/dashboard/ZonesPage';
import { DashboardCouponsPage, couponRule } from '../pages/dashboard/CouponsPage';
import { DashboardOrdersPage } from '../pages/dashboard/OrdersPage';
import { demoSettings } from '../lib/demo';

const json = (data: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const wrap = (ui: ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><LanguageProvider><ToastProvider>{ui}</ToastProvider></LanguageProvider></QueryClientProvider>);
};
let fetchMock: ReturnType<typeof vi.fn>;
const calls = (method: string) => fetchMock.mock.calls.filter(([, init]) => (init?.method || 'GET') === method).map(([url, init]) => ({ url: String(url), body: init?.body ? JSON.parse(init.body) : null }));

let zones: Array<Record<string, unknown>>;
beforeEach(() => {
  document.cookie = 'csrftoken=test';
  zones = [{ id: 1, name: 'مدينة نصر', fee: '25.00', minimum_order: null, extra_minutes: 0, is_active: true, order: 0, order_count: 3 }];
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || 'GET';
    if (url.includes('/manage/delivery-zones/')) {
      if (method === 'POST') { const zone = { id: 2, order: 1, order_count: 0, ...JSON.parse(String(init!.body)) }; zones.push(zone); return json(zone, 201); }
      if (method === 'PATCH') return json({ ...zones[0], ...JSON.parse(String(init!.body)) });
      if (method === 'DELETE') return json(null, 204);
      return json(zones);
    }
    if (url.includes('/manage/coupons/')) {
      if (method === 'POST') { const body = JSON.parse(String(init!.body)); return body.code === 'DUP' ? json({ code: ['فيه كوبون بنفس الكود.'] }, 400) : json({ id: 9, created_at: '', uses_count: 0, discount_total: '0.00', ...body, code: body.code.toUpperCase() }, 201); }
      return json([{ id: 1, code: 'HAWY10', description: 'أول طلب', kind: 'percent', value: '10.00', max_discount: '50.00', min_subtotal: '200.00', starts_at: null, ends_at: null, max_uses: 100, max_uses_per_phone: 1, is_active: true, created_at: '', uses_count: 12, discount_total: '340.00' }]);
    }
    if (url.includes('/manage/orders/')) {
      return json({ count: 1, next: null, previous: null, results: [{ order_number: 'u-1', code: '482913', eta_minutes: 40, timeline: [], customer_name: 'منى علي', phone: '01011112222', email: '', address: 'شارع 9 عمارة 4', area: 'مدينة نصر', notes: 'من غير بصل', branch: null, branch_name: null, delivery_zone_name: 'مدينة نصر', fulfillment_type: 'delivery', fulfillment_display: 'توصيل', payment_method: 'cash', payment_display: 'كاش', payment_status: 'not_required', subtotal: '270.00', delivery_fee: '25.00', discount: '27.00', coupon_code: 'HAWY10', total: '268.00', currency: 'EGP', status: 'pending', status_display: 'جديد', created_at: new Date().toISOString(), items: [{ id: 1, product: 1, product_name: 'كباب', options: [{ group: 'الحجم', name: 'نص كيلو', price_delta: '120.00' }], unit_price: '270.00', quantity: 1, line_total: '270.00' }] }] });
    }
    if (url.includes('/settings/') && !url.includes('/manage/')) return json(demoSettings);
    if (url.includes('/manage/settings/')) {
      if (method === 'PATCH') return json({ ...demoSettings, ...JSON.parse(String(init!.body)) });
      return json({ ...demoSettings, phone: '01000000000', whatsapp: '01000000000', opens_at: '12:00:00', closes_at: '02:00:00', closed_days: [4], is_accepting_orders: true, pause_message: '', status: { is_open: true, accepting_orders: true, closes_at: null, next_open_at: null, message: '' } });
    }
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('dashboard delivery zones', () => {
  it('lists, creates, edits and deletes zones', async () => {
    wrap(<DashboardZonesPage />);
    expect(await screen.findByDisplayValue('مدينة نصر')).toBeInTheDocument();
    expect(screen.getByText('3 طلب')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('اسم المنطقة', { selector: '#zone-name' }), { target: { value: 'المعادي' } });
    fireEvent.change(screen.getByLabelText('رسوم التوصيل'), { target: { value: '40' } });
    fireEvent.change(screen.getByLabelText('حد أدنى'), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));
    await waitFor(() => expect(calls('POST')).toHaveLength(1));
    expect(calls('POST')[0].body).toEqual({ name: 'المعادي', name_en: '', fee: '40', minimum_order: '200', extra_minutes: 0, is_active: true });
    expect(await screen.findByDisplayValue('المعادي')).toBeInTheDocument();

    const fee = screen.getByLabelText('رسوم توصيل مدينة نصر');
    fireEvent.change(fee, { target: { value: '30' } });
    fireEvent.blur(fee);
    await waitFor(() => expect(calls('PATCH')).toHaveLength(1));
    expect(calls('PATCH')[0]).toMatchObject({ url: expect.stringContaining('/manage/delivery-zones/1/'), body: { fee: '30' } });

    // Blur without a change must not send anything.
    fireEvent.blur(screen.getByLabelText('دقايق زيادة مدينة نصر'));
    expect(calls('PATCH')).toHaveLength(1);

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'حذف مدينة نصر' }));
    await waitFor(() => expect(calls('DELETE')).toHaveLength(1));
  });
});

describe('dashboard opening hours', () => {
  it('saves hours, closed days and the pause switch', async () => {
    wrap(<DashboardSettingsPage />);
    const opens = await screen.findByLabelText('بيفتح الساعة');
    await waitFor(() => expect(opens).toHaveValue('12:00'));
    expect(screen.getByLabelText('الجمعة')).toBeChecked();
    fireEvent.change(opens, { target: { value: '13:00' } });
    fireEvent.click(screen.getByLabelText('الجمعة'));
    fireEvent.click(screen.getByLabelText('الأحد'));
    fireEvent.click(screen.getByRole('switch', { name: 'إيقاف الطلبات مؤقتًا' }));
    fireEvent.change(await screen.findByLabelText(/رسالة للعملاء/), { target: { value: 'زحمة' } });
    fireEvent.click(screen.getByRole('button', { name: /حفظ التغييرات/ }));
    await waitFor(() => expect(calls('PATCH')).toHaveLength(1));
    expect(calls('PATCH')[0].body).toMatchObject({ opens_at: '13:00', closes_at: '02:00', closed_days: [6], is_accepting_orders: false, pause_message: 'زحمة' });
  });
});

describe('dashboard coupons', () => {
  it('describes rules in plain Arabic', () => {
    expect(couponRule({ kind: 'percent', value: '15.00', max_discount: '50.00', min_subtotal: '200.00' })).toBe('خصم 15% بحد أقصى 50 ج.م · لطلب من 200 ج.م');
    expect(couponRule({ kind: 'fixed', value: '30.00', max_discount: null, min_subtotal: '0.00' })).toBe('خصم 30 ج.م');
  });

  it('lists usage and creates a code that ends at the end of the chosen day', async () => {
    wrap(<DashboardCouponsPage />);
    expect(await screen.findByText('HAWY10')).toBeInTheDocument();
    expect(screen.getByText('خصم 10% بحد أقصى 50 ج.م · لطلب من 200 ج.م')).toBeInTheDocument();
    expect(screen.getByTestId('coupon-row')).toHaveTextContent('12 / 100 استخدام');

    fireEvent.change(screen.getByLabelText('الكود'), { target: { value: 'eid25' } });
    fireEvent.change(screen.getByLabelText('النسبة %'), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText('أقصى خصم'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('شغال لحد يوم'), { target: { value: '2027-01-10' } });
    fireEvent.click(screen.getByRole('button', { name: /إنشاء الكوبون/ }));
    await waitFor(() => expect(calls('POST')).toHaveLength(1));
    expect(calls('POST')[0].body).toMatchObject({ code: 'EID25', kind: 'percent', value: '25', max_discount: '60', min_subtotal: '0', ends_at: '2027-01-10T23:59:59+02:00', max_uses: null, max_uses_per_phone: 1, is_active: true });
  });

  it('shows the server reason next to the field', async () => {
    wrap(<DashboardCouponsPage />);
    await screen.findByText('HAWY10');
    fireEvent.change(screen.getByLabelText('الكود'), { target: { value: 'dup' } });
    fireEvent.change(screen.getByLabelText('النسبة %'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: /إنشاء الكوبون/ }));
    expect((await screen.findAllByText('فيه كوبون بنفس الكود.')).length).toBeGreaterThan(0);
  });
});

describe('kitchen ticket', () => {
  it('prints an 80mm ticket with options, notes, coupon and total', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    wrap(<MemoryRouterWrapper><DashboardOrdersPage /></MemoryRouterWrapper>);
    fireEvent.click(await screen.findByRole('button', { name: 'اطبع بون الطلب #482913' }));
    const ticket = await screen.findByTestId('kitchen-ticket');
    expect(ticket).toHaveTextContent('#482913');
    expect(ticket).toHaveTextContent('نص كيلو');
    expect(ticket).toHaveTextContent('ملاحظات: من غير بصل');
    expect(ticket).toHaveTextContent('خصم HAWY10');
    expect(ticket).toHaveTextContent('268');
    expect(document.body).toHaveClass('printing-ticket');
    await waitFor(() => expect(print).toHaveBeenCalled());
    window.dispatchEvent(new Event('afterprint'));
    await waitFor(() => expect(screen.queryByTestId('kitchen-ticket')).not.toBeInTheDocument());
    expect(document.body).not.toHaveClass('printing-ticket');
  });
});
