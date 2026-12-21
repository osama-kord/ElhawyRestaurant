import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../context/ToastContext';
import { LanguageProvider } from '../context/LanguageContext';
import { ReportsPanel, presetRange, shiftDay } from '../pages/dashboard/ReportsPanel';
import { DashboardActivityPage, dayHeading } from '../pages/dashboard/ActivityPage';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const wrap = (ui: ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><LanguageProvider><ToastProvider>{ui}</ToastProvider></LanguageProvider></QueryClientProvider>);
};

const summary = {
  date: '2026-12-20', label: 'الحد 20 ديسمبر', current_day: '2026-12-21', orders: 42, cancelled: 2, revenue: '12450.00',
  avg_order: '296.43', delivery: 30, pickup: 12, discounts: '120.00', top: [{ name: 'كباب', quantity: 35, revenue: '6650.00' }],
  last_week_revenue: '11100.00', change_vs_last_week: 12, busiest_hour: 21, message: { title: '', body: '' },
};
const entry = (id: number, extra: Record<string, unknown> = {}) => ({
  id, created_at: new Date().toISOString(), actor: 2, actor_name: 'منى', action: 'product.update', target_type: 'product',
  target_type_label: 'صنف', target_id: '1', target_label: 'كباب', summary: 'تعديل صنف «كباب»: السعر 190 ← 200', changes: [], ...extra,
});

let fetchMock: ReturnType<typeof vi.fn>;
let excelResponse: () => Response;
beforeEach(() => {
  document.cookie = 'csrftoken=test';
  excelResponse = () => new Response(new Blob(['xlsx']), { status: 200, headers: { 'Content-Disposition': 'attachment; filename="elhawy-orders-2026-12-15_2026-12-21.xlsx"' } });
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/manage/reports/daily/')) {
      if (init?.method === 'POST') return json({ sent: 1, devices: 1 });
      return json(url.includes('date=') ? { ...summary, date: '2026-12-19', label: 'السبت 19 ديسمبر', change_vs_last_week: -5 } : summary);
    }
    if (url.includes('/manage/reports/orders.xlsx')) return excelResponse();
    if (url.includes('/manage/staff/')) return json([{ id: 2, username: 'mona', name: 'منى', role: 'cashier', is_active: true, is_superuser: false, last_login: null, date_joined: '', is_me: false }]);
    if (url.includes('/manage/activity/')) {
      if (url.includes('page=2')) return json({ count: 3, next: null, previous: null, results: [entry(3, { created_at: '2026-01-05T10:00:00Z', summary: 'حركة قديمة' })] });
      if (decodeURIComponent(url).includes('type=staff,auth')) return json({ count: 1, next: null, previous: null, results: [entry(9, { action: 'auth.failed', actor: null, actor_name: '—', target_type: 'auth', target_type_label: 'دخول', summary: 'محاولة دخول بكلمة سر غلط على حساب «mona»' })] });
      return json({ count: 3, next: 'next', previous: null, results: [
        entry(1),
        entry(2, { summary: 'تعديل الإعدادات: رسوم التوصيل 35 ← 40، و2 حاجات تانية', target_type: 'settings', target_type_label: 'الإعدادات', changes: [
          { field: 'delivery_fee', label: 'رسوم التوصيل', old: '35', new: '40' }, { field: 'minimum_order', label: 'أقل طلب', old: '100', new: '150' }] }),
      ] });
    }
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('report date ranges', () => {
  it('counts from the restaurant day, across month and year edges', () => {
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
    expect(presetRange('today', '2026-12-21')).toEqual(['2026-12-21', '2026-12-21']);
    expect(presetRange('yesterday', '2026-12-01')).toEqual(['2026-11-30', '2026-11-30']);
    expect(presetRange('week', '2026-12-03')).toEqual(['2026-11-27', '2026-12-03']);
    expect(presetRange('month', '2026-12-21')).toEqual(['2026-12-01', '2026-12-21']);
    expect(presetRange('last-month', '2026-01-10')).toEqual(['2025-12-01', '2025-12-31']);
  });
});

describe('stats page reports', () => {
  it('shows the last finished day and sends it to my phone', async () => {
    wrap(<ReportsPanel />);
    expect(await screen.findByText('الحد 20 ديسمبر')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText(/أعلى بـ 12% من نفس اليوم/)).toBeInTheDocument();
    expect(screen.getByText('أكتر ساعة فيها طلبات: 9 بالليل')).toBeInTheDocument();
    expect(screen.getByText('الأكثر طلبًا: كباب (35)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /ابعته لموبايلي/ }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true));
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(JSON.parse(String(post[1].body))).toEqual({ date: '2026-12-20' });
    expect(await screen.findByText(/الملخص اتبعت لموبايلك/)).toBeInTheDocument();
  });

  it('switches to another day', async () => {
    wrap(<ReportsPanel />);
    fireEvent.change(await screen.findByLabelText('اختار اليوم'), { target: { value: '2026-12-19' } });
    expect(await screen.findByText('السبت 19 ديسمبر')).toBeInTheDocument();
    expect(screen.getByText(/أقل بـ 5%/)).toBeInTheDocument();
  });

  it('downloads Excel for the chosen period', async () => {
    const created = vi.fn(() => 'blob:report');
    Object.assign(URL, { createObjectURL: created, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    wrap(<ReportsPanel />);
    await screen.findByText('الحد 20 ديسمبر');
    fireEvent.click(screen.getByRole('radio', { name: 'آخر 7 أيام' }));
    expect(await screen.findByText('2026-12-15 ← 2026-12-21')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /نزّل الملف/ }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    const url = fetchMock.mock.calls.map(([u]) => String(u)).find((u) => u.includes('orders.xlsx'));
    expect(url).toContain('from=2026-12-15&to=2026-12-21');
    expect((click.mock.instances[0] as unknown as HTMLAnchorElement).download).toBe('elhawy-orders-2026-12-15_2026-12-21.xlsx');
    expect(await screen.findByText(/نزل الملف elhawy-orders/)).toBeInTheDocument();
  });

  it('explains a refused download and blocks a reversed custom range', async () => {
    excelResponse = () => json({ detail: 'أقصى مدة للتقرير سنة واحدة.' }, 400);
    wrap(<ReportsPanel />);
    await screen.findByText('الحد 20 ديسمبر');
    fireEvent.click(screen.getByRole('radio', { name: 'فترة تانية' }));
    const button = screen.getByRole('button', { name: /نزّل الملف/ });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText('من'), { target: { value: '2026-12-10' } });
    fireEvent.change(screen.getByLabelText('لحد'), { target: { value: '2026-12-01' } });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText('لحد'), { target: { value: '2026-12-12' } });
    fireEvent.click(button);
    expect(await screen.findByText('أقصى مدة للتقرير سنة واحدة.')).toBeInTheDocument();
  });
});

describe('activity log page', () => {
  it('groups entries by day, expands details and loads older ones', async () => {
    wrap(<DashboardActivityPage />);
    const today = await screen.findByRole('region', { name: 'النهارده' });
    expect(within(today).getAllByTestId('activity-row')).toHaveLength(2);
    fireEvent.click(screen.getByText('التفاصيل'));
    expect(screen.getByText('150')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'اعرض أقدم' }));
    expect(await screen.findByText('حركة قديمة')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'اعرض أقدم' })).not.toBeInTheDocument();
  });

  it('filters by kind and person, and flags wrong passwords', async () => {
    wrap(<DashboardActivityPage />);
    await screen.findAllByTestId('activity-row');
    fireEvent.change(await screen.findByLabelText('الموظف'), { target: { value: '2' } });
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).includes('actor=2'))).toBe(true));
    fireEvent.click(screen.getByRole('tab', { name: 'الموظفين والدخول' }));
    expect(await screen.findByText(/محاولة دخول بكلمة سر غلط/)).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([u]) => decodeURIComponent(String(u))).some((u) => u.includes('type=staff,auth') && u.includes('actor=2'))).toBe(true);
    expect(screen.getByText('مجهول')).toBeInTheDocument();
  });

  it('names today and yesterday', () => {
    const now = new Date(2026, 11, 21, 15);
    expect(dayHeading('2026-12-21', now)).toBe('النهارده');
    expect(dayHeading('2026-12-20', now)).toBe('امبارح');
    expect(dayHeading('2026-12-01', now)).toContain('ديسمبر');
  });
});
