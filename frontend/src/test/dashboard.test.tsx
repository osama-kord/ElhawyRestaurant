import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../context/ToastContext';
import { LanguageProvider } from '../context/LanguageContext';
import { DashboardSettingsPage } from '../pages/dashboard/SettingsPage';
import { DashboardZonesPage } from '../pages/dashboard/ZonesPage';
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
    expect(calls('POST')[0].body).toEqual({ name: 'المعادي', fee: '40', minimum_order: '200', extra_minutes: 0, is_active: true });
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
