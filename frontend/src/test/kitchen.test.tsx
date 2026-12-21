import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../context/ToastContext';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider } from '../context/AuthContext';
import { DashboardKitchenPage, applyAction, formatElapsed, timerTone } from '../pages/dashboard/KitchenScreenPage';
import { DashboardLayout } from '../pages/dashboard/DashboardLayout';
import type { KitchenBoard, KitchenTicket } from '../types';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const ticket = (code: string, extra: Partial<KitchenTicket> = {}): KitchenTicket => ({
  order_number: `uuid-${code}`, code, status: 'confirmed', fulfillment_type: 'delivery', branch_name: null, customer_first_name: '',
  notes: '', created_at: minutesAgo(5), confirmed_at: minutesAgo(4), started_at: null, ready_at: null, cancelled_at: null,
  target_minutes: 20, items: [{ id: Number(code), name: 'كباب', quantity: 2, options: ['نص كيلو', 'طحينة'] }], ...extra,
});

let role: 'manager' | 'cashier' | 'kitchen';
let board: KitchenBoard;
let fetchMock: ReturnType<typeof vi.fn>;

const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST').map(([url]) => String(url));

const renderAt = (path: string) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}><LanguageProvider><ToastProvider><AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/dashboard/kitchen" element={<DashboardKitchenPage />} />
          <Route path="/dashboard" element={<DashboardLayout />}><Route index element={<p>لوحة الطلبات</p>} /></Route>
          <Route path="/dashboard/login" element={<p>صفحة الدخول</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider></ToastProvider></LanguageProvider></QueryClientProvider>,
  );
};

beforeEach(() => {
  document.cookie = 'csrftoken=test';
  localStorage.clear();
  role = 'kitchen';
  board = {
    server_time: new Date().toISOString(),
    pending_count: 2,
    orders: [
      ticket('111111', { notes: 'من غير بصل' }),
      ticket('222222', { status: 'preparing', started_at: minutesAgo(3), confirmed_at: minutesAgo(25), fulfillment_type: 'pickup', customer_first_name: 'أحمد' }),
    ],
    ready: [ticket('333333', { status: 'preparing', ready_at: minutesAgo(2) })],
    cancelled: [ticket('444444', { status: 'cancelled', cancelled_at: minutesAgo(1) })],
  };
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/auth/me/')) return json({ username: role, name: 'عم سيد', is_staff: true, is_superuser: false, role });
    if (url.includes('/auth/logout/')) return json({});
    if (init?.method === 'POST' && url.includes('/kitchen/orders/')) {
      const [, id, action] = url.match(/orders\/([^/]+)\/([^/]+)\/$/)!;
      const current = [...board.orders, ...board.ready].find((item) => item.order_number === id)!;
      if (action === 'start') return json({ ...current, status: 'preparing', started_at: new Date().toISOString() });
      if (action === 'ready') return json({ ...current, status: 'preparing', ready_at: new Date().toISOString() });
      return json({ ...current, ready_at: null });
    }
    if (url.includes('/kitchen/orders/')) return json(board);
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('kitchen helpers', () => {
  it('formats timers and colours them against the prep time', () => {
    expect(formatElapsed(65_000)).toBe('01:05');
    expect(formatElapsed(3_725_000)).toBe('1:02:05');
    expect(formatElapsed(-5)).toBe('00:00');
    expect(timerTone(10 * 60_000, 20)).toBe('ok');
    expect(timerTone(16 * 60_000, 20)).toBe('warn');
    expect(timerTone(20 * 60_000, 20)).toBe('late');
  });

  it('moves tickets between the lanes and the ready strip', () => {
    const ready = applyAction(board, { ...board.orders[0], ready_at: 'now' }, 'ready');
    expect(ready.orders.map((item) => item.code)).toEqual(['222222']);
    expect(ready.ready.map((item) => item.code)).toEqual(['111111', '333333']);
    const back = applyAction(ready, { ...board.ready[0], ready_at: null, confirmed_at: minutesAgo(30) }, 'undo-ready');
    expect(back.orders.map((item) => item.code)).toEqual(['333333', '222222']);
    expect(back.ready.map((item) => item.code)).toEqual(['111111']);
  });
});

describe('kitchen screen', () => {
  it('shows both lanes with dishes, notes and who is picking up, but no prices', async () => {
    renderAt('/dashboard/kitchen');
    const fresh = await screen.findByRole('region', { name: 'جديد' });
    const first = within(fresh).getByRole('article', { name: 'طلب رقم 111111' });
    expect(within(first).getByText('كباب')).toBeInTheDocument();
    expect(within(first).getByText('نص كيلو · طحينة')).toBeInTheDocument();
    expect(within(first).getByText(/من غير بصل/)).toBeInTheDocument();
    expect(within(first).getByText('دليفري')).toBeInTheDocument();
    const cooking = screen.getByRole('region', { name: 'على النار' });
    const second = within(cooking).getByRole('article', { name: 'طلب رقم 222222' });
    expect(within(second).getByText(/استلام من الفرع · أحمد/)).toBeInTheDocument();
    expect(second.className).toMatch(/tone_late/);
    expect(screen.getByText('مستني تأكيد الكاشير')).toBeInTheDocument();
    expect(screen.queryByText(/ج\.م|EGP/)).not.toBeInTheDocument();
    // A kitchen account has nowhere else to go but out.
    expect(screen.getByRole('button', { name: /خروج/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /اللوحة/ })).not.toBeInTheDocument();
  });

  it('starts, finishes and brings back an order', async () => {
    renderAt('/dashboard/kitchen');
    const first = await screen.findByRole('article', { name: 'طلب رقم 111111' });
    fireEvent.click(within(first).getByRole('button', { name: /ابدأ التحضير/ }));
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'على النار' })).getByRole('article', { name: 'طلب رقم 111111' })).toBeInTheDocument());
    expect(posts()).toEqual(['/api/kitchen/orders/uuid-111111/start/']);

    fireEvent.click(within(screen.getByRole('article', { name: 'طلب رقم 111111' })).getByRole('button', { name: /جاهز/ }));
    await waitFor(() => expect(screen.queryByRole('article', { name: 'طلب رقم 111111' })).not.toBeInTheDocument());
    const strip = screen.getByRole('region', { name: 'جاهز في آخر ربع ساعة' });
    expect(within(strip).getByText('#111111')).toBeInTheDocument();
    expect(await screen.findByText('الطلب #111111 جاهز ✓')).toBeInTheDocument();

    fireEvent.click(within(strip).getByRole('button', { name: 'رجّع الطلب 333333 للمطبخ' }));
    await waitFor(() => expect(screen.getByRole('article', { name: 'طلب رقم 333333' })).toBeInTheDocument());
    expect(posts().at(-1)).toBe('/api/kitchen/orders/uuid-333333/undo-ready/');
  });

  it('crosses off dishes and remembers them after a reload', async () => {
    const view = renderAt('/dashboard/kitchen');
    const second = await screen.findByRole('article', { name: 'طلب رقم 222222' });
    const dish = within(second).getByRole('button', { name: /كباب/ });
    fireEvent.click(dish);
    expect(dish).toHaveAttribute('aria-pressed', 'true');
    expect(within(second).getByRole('button', { name: /جاهز/ }).className).toMatch(/btnPulse/);
    view.unmount();
    renderAt('/dashboard/kitchen');
    const again = await screen.findByRole('article', { name: 'طلب رقم 222222' });
    expect(within(again).getByRole('button', { name: /كباب/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('warns about cancelled orders until dismissed', async () => {
    renderAt('/dashboard/kitchen');
    expect(await screen.findByText('اتلغى الطلب #444444 — وقّف تحضيره')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'تمام، شيل تنبيه الطلب 444444' }));
    expect(screen.queryByText(/اتلغى الطلب #444444/)).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('elhawy-kitchen-dismissed')!)).toEqual(['uuid-444444']);
  });

  it('highlights orders that arrive while the screen is open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAt('/dashboard/kitchen');
    await screen.findByRole('article', { name: 'طلب رقم 111111' });
    board = { ...board, orders: [...board.orders, ticket('555555', { confirmed_at: new Date().toISOString() })] };
    await act(async () => { await vi.advanceTimersByTimeAsync(5500); });
    const arrived = await screen.findByRole('article', { name: 'طلب رقم 555555' });
    expect(arrived.className).toMatch(/fresh/);
    expect(screen.getByRole('article', { name: 'طلب رقم 111111' }).className).not.toMatch(/fresh/);
  });

  it('gives managers a way back to the dashboard, and sends kitchen accounts to their screen', async () => {
    role = 'manager';
    const view = renderAt('/dashboard/kitchen');
    expect(await screen.findByRole('link', { name: /اللوحة/ })).toHaveAttribute('href', '/dashboard');
    view.unmount();
    role = 'kitchen';
    renderAt('/dashboard');
    expect(await screen.findByRole('region', { name: 'جديد' })).toBeInTheDocument();
    expect(screen.queryByText('لوحة الطلبات')).not.toBeInTheDocument();
  });

  it('lists the kitchen screen in the cashier navigation', async () => {
    role = 'cashier';
    renderAt('/dashboard');
    expect(await screen.findByRole('link', { name: /شاشة المطبخ/ })).toHaveAttribute('href', '/dashboard/kitchen');
  });
});
