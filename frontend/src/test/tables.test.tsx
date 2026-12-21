import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { CartProvider } from '../context/CartContext';
import { LanguageProvider } from '../context/LanguageContext';
import { ToastProvider } from '../context/ToastContext';
import { AuthProvider } from '../context/AuthContext';
import { demoBranches, demoCategories, demoProducts, demoSettings } from '../lib/demo';
import { calculateCartTotals } from '../lib/utils';
import { TABLE_SESSION_HOURS, readTableSession } from '../lib/table';
import { isTemporaryOrigin, qrPath, tableUrl } from '../pages/dashboard/QrCode';
import { DashboardTablesPage } from '../pages/dashboard/TablesPage';
import type { ManageTable, Product, Settings, StaffTableCall, TableCallState } from '../types';
import { TableCallsPanel, callAge } from '../pages/dashboard/TableCallsPanel';

const json = (data: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const dish: Product = { ...demoProducts[0], id: 101, slug: 'kofta', name: 'كفتة', price: '100.00', category: demoCategories[0].id, is_available: true, option_groups: [] };
const table = { token: 'tok-5', label: '5', branch: 7, branch_name: 'فرع مدينة نصر' };

let settings: Settings;
let fetchMock: ReturnType<typeof vi.fn>;
let tables: ManageTable[];
let callState: TableCallState;
let staffCalls: StaffTableCall[];
const calls = (method: string, part: string) => fetchMock.mock.calls
  .filter(([url, init]) => (init?.method || 'GET') === method && String(url).includes(part))
  .map(([url, init]) => ({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null }));

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
const renderApp = (route: string) => render(
  <QueryClientProvider client={client()}>
    <LanguageProvider><ToastProvider><CartProvider>
      <MemoryRouter initialEntries={[route]}><App /></MemoryRouter>
    </CartProvider></ToastProvider></LanguageProvider>
  </QueryClientProvider>,
);

beforeEach(() => {
  localStorage.clear();
  document.cookie = 'csrftoken=test';
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  Element.prototype.scrollIntoView = vi.fn();
  settings = { ...demoSettings, id: 1, delivery_fee: 30, minimum_order: 500, has_delivery_zones: false,
    status: { is_open: true, accepting_orders: true, closes_at: null, next_open_at: null, message: '' } };
  tables = [
    { id: 1, token: 'tok-1', label: '1', branch: 7, branch_name: 'فرع مدينة نصر', is_active: true, order_count: 4, created_at: '' },
    { id: 2, token: 'tok-2', label: '2', branch: 7, branch_name: 'فرع مدينة نصر', is_active: false, order_count: 0, created_at: '' },
    { id: 3, token: 'tok-3', label: 'تراس 1', branch: 8, branch_name: 'فرع سموحة', is_active: true, order_count: 0, created_at: '' },
  ];
  callState = { calls: [], bill: { total: 240, orders: 2 } };
  staffCalls = [
    { id: 9, kind: 'bill', payment: 'card', status: 'open', bill_total: '345.00', bill_orders: 3, created_at: new Date(Date.now() - 4 * 60_000).toISOString(), seen_at: null, done_at: null, table_label: '5', branch: 7, branch_name: 'فرع مدينة نصر', handled_by_name: '' },
    { id: 10, kind: 'waiter', payment: '', status: 'seen', bill_total: null, bill_orders: 0, created_at: new Date().toISOString(), seen_at: null, done_at: null, table_label: '2', branch: 7, branch_name: 'فرع مدينة نصر', handled_by_name: 'سعيد' },
  ];
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || 'GET';
    if (url.includes('/api/tables/tok-5/calls/')) {
      if (method === 'POST') {
        const body = JSON.parse(String(init!.body));
        callState = { ...callState, calls: [...callState.calls, { id: callState.calls.length + 1, kind: body.kind, payment: body.payment, status: 'open', bill_total: body.kind === 'bill' ? '240.00' : null, bill_orders: body.kind === 'bill' ? 2 : 0, created_at: new Date().toISOString(), seen_at: null, done_at: null }] };
        return json(callState, 201);
      }
      if (method === 'DELETE') return json(null, 204);
      return json(callState);
    }
    if (url.includes('/manage/table-calls/')) {
      if (method === 'POST') return json({ ...staffCalls[0], status: JSON.parse(String(init!.body)).action });
      return json(staffCalls);
    }
    if (url.includes('/api/tables/tok-5/')) return json(table);
    if (url.includes('/api/tables/')) return json({ detail: 'الكود ده مش شغال.' }, 404);
    if (url.includes('/orders/') && method === 'POST') return json({ order_number: 'EH-9', code: '654321', status: 'pending', total: 100, items: [], fulfillment_type: 'dine_in', table_label: '5' }, 201);
    if (url.includes('/manage/tables/bulk/')) return json({ created: 9, skipped: 1 }, 201);
    if (url.includes('/rotate/')) return json({ ...tables[0], token: 'tok-new' });
    if (url.includes('/manage/tables/')) {
      if (method === 'PATCH') return json({ ...tables[0], ...JSON.parse(String(init!.body)) });
      if (method === 'DELETE') return json(null, 204);
      return json(tables);
    }
    if (url.includes('/manage/branches/')) return json([{ ...demoBranches[0], id: 7, name: 'فرع مدينة نصر' }, { ...demoBranches[0], id: 8, name: 'فرع سموحة' }]);
    if (url.includes('/settings/')) return json(settings);
    if (url.includes('/categories/')) return json(demoCategories);
    if (url.includes('/branches/')) return json(demoBranches);
    if (url.includes('/delivery-zones/')) return json([]);
    if (url.includes('/products/')) return json([dish]);
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('table helpers', () => {
  it('builds QR codes for the site address and spots temporary addresses', () => {
    const { d, size } = qrPath('https://elhawy.pythonanywhere.com/t/abc');
    expect(size).toBeGreaterThan(20);
    expect(d.startsWith('M')).toBe(true);
    expect(tableUrl('abc', 'https://elhawy.pythonanywhere.com')).toBe('https://elhawy.pythonanywhere.com/t/abc');
    expect(isTemporaryOrigin('localhost')).toBe(true);
    expect(isTemporaryOrigin('quiet-fox.trycloudflare.com')).toBe(true);
    expect(isTemporaryOrigin('elhawy.pythonanywhere.com')).toBe(false);
  });

  it('has no delivery fee or minimum at a table, and forgets the table after a few hours', () => {
    const items = [{ key: '101', product: dish, quantity: 1, options: [] }];
    const totals = calculateCartTotals(items, { delivery_fee: 30, minimum_order: 500 }, 'dine_in');
    expect([totals.deliveryFee, totals.minimumOrder, totals.meetsMinimum, totals.total]).toEqual([0, 0, true, 100]);
    localStorage.setItem('elhawy-table-v1', JSON.stringify({ ...table, at: 1_000 }));
    expect(readTableSession(1_000 + 60_000)?.label).toBe('5');
    expect(readTableSession(1_000 + TABLE_SESSION_HOURS * 3_600_000 + 1)).toBeNull();
  });
});

describe('ordering from a table', () => {
  it('welcomes the customer to the scanned table and remembers it', async () => {
    renderApp('/t/tok-5');
    expect(await screen.findByRole('heading', { name: 'ترابيزة 5' })).toBeInTheDocument();
    expect(screen.getByText('فرع مدينة نصر')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /افتح المنيو واطلب/ })).toHaveAttribute('href', '/menu');
    await waitFor(() => expect(JSON.parse(localStorage.getItem('elhawy-table-v1')!).token).toBe('tok-5'));
  });

  it('explains a dead code', async () => {
    renderApp('/t/old-code');
    expect(await screen.findByRole('heading', { name: 'الكود ده مش شغال' })).toBeInTheDocument();
    expect(localStorage.getItem('elhawy-table-v1')).toBeNull();
  });

  it('checks out to the table with no address, optional phone and no minimum', async () => {
    localStorage.setItem('elhawy-table-v1', JSON.stringify({ ...table, at: Date.now() }));
    localStorage.setItem('elhawy-cart-v2', JSON.stringify([{ key: '101', product: dish, quantity: 1, options: [] }]));
    renderApp('/checkout');
    expect(await screen.findByRole('heading', { name: 'الطلب على ترابيزة 5' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: '' })).toHaveTextContent('بتطلب لـ ترابيزة 5');
    expect(screen.queryByLabelText('العنوان بالتفصيل')).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /توصيل/ })).not.toBeInTheDocument();
    expect(screen.getByText(/رقم الموبايل/).textContent).toContain('اختياري');
    fireEvent.change(screen.getByLabelText('الاسم بالكامل'), { target: { value: 'سارة أحمد' } });
    await waitFor(() => expect(screen.getByRole('button', { name: /تأكيد الطلب/ })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: /تأكيد الطلب/ }));
    await waitFor(() => expect(calls('POST', '/orders/')).toHaveLength(1));
    const body = calls('POST', '/orders/')[0].body;
    expect(body).toMatchObject({ fulfillment_type: 'dine_in', table_token: 'tok-5', branch: 7, phone: '', address: '', delivery_zone: null });
  });

  it('lets a customer who is not in the restaurant go back to delivery', async () => {
    localStorage.setItem('elhawy-table-v1', JSON.stringify({ ...table, at: Date.now() }));
    localStorage.setItem('elhawy-cart-v2', JSON.stringify([{ key: '101', product: dish, quantity: 1, options: [] }]));
    renderApp('/cart');
    expect(await screen.findByText('على ترابيزة 5')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /مش في المطعم؟/ }));
    expect(await screen.findByRole('radio', { name: /توصيل/ })).toBeInTheDocument();
    expect(localStorage.getItem('elhawy-table-v1')).toBeNull();
  });
});

describe('dashboard tables page', () => {
  const renderPage = () => render(
    <QueryClientProvider client={client()}><LanguageProvider><ToastProvider><AuthProvider>
      <MemoryRouter><DashboardTablesPage /></MemoryRouter>
    </AuthProvider></ToastProvider></LanguageProvider></QueryClientProvider>,
  );

  it('lists each branch’s tables with their QR codes', async () => {
    renderPage();
    const first = await screen.findByRole('article', { name: 'ترابيزة 1' });
    expect(within(first).getByRole('img', { name: 'كود ترابيزة 1' })).toHaveAttribute('data-qr-value', `${window.location.origin}/t/tok-1`);
    expect(within(first).getByText('4 طلب لحد دلوقتي')).toBeInTheDocument();
    expect(within(screen.getByRole('article', { name: 'ترابيزة 2' })).getByText(/مقفولة/)).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'ترابيزة تراس 1' })).not.toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('عنوان مؤقت'); // tests run on localhost
    fireEvent.click(screen.getByRole('tab', { name: /فرع سموحة/ }));
    expect(await screen.findByRole('article', { name: 'ترابيزة تراس 1' })).toBeInTheDocument();
  });

  it('adds a range of tables to the chosen branch', async () => {
    renderPage();
    await screen.findByRole('article', { name: 'ترابيزة 1' });
    fireEvent.change(screen.getByLabelText('لـ رقم'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: /ضيف الترابيزات/ }));
    expect(await screen.findByText('اتضاف 9 ترابيزة، و1 كانوا موجودين قبل كده.')).toBeInTheDocument();
    expect(calls('POST', '/manage/tables/bulk/')[0].body).toEqual({ branch: 7, start: 1, end: 10, prefix: '' });
  });

  it('switches a table off, gives it a new code and prints the active ones', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    renderPage();
    const first = await screen.findByRole('article', { name: 'ترابيزة 1' });
    fireEvent.click(within(first).getByRole('switch'));
    await waitFor(() => expect(calls('PATCH', '/manage/tables/1/')[0].body).toEqual({ is_active: false }));
    fireEvent.click(within(first).getByRole('button', { name: 'كود جديد لترابيزة 1' }));
    expect(await screen.findByText(/ترابيزة 1 ليها كود جديد/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /اطبع كل الأكواد \(1\)/ }));
    const sheet = await screen.findByTestId('qr-sheet');
    expect(within(sheet).getAllByRole('img', { hidden: true })).toHaveLength(1);
    expect(sheet).toHaveTextContent('ترابيزة 1');
    await waitFor(() => expect(print).toHaveBeenCalled());
  });
});

describe('calling the waiter and asking for the bill', () => {
  it('lets a customer at a table call the waiter and take it back', async () => {
    localStorage.setItem('elhawy-table-v1', JSON.stringify({ ...table, at: Date.now() }));
    renderApp('/menu');
    expect(screen.queryByRole('link', { name: /واتساب/ })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'خدمة ترابيزة 5' }));
    const sheet = screen.getByRole('dialog', { name: 'خدمة ترابيزة 5' });
    fireEvent.click(within(sheet).getByRole('button', { name: /نادي الجرسون/ }));
    await waitFor(() => expect(calls('POST', '/tables/tok-5/calls/')[0].body).toEqual({ kind: 'waiter', payment: '' }));
    expect(await within(sheet).findByText('بننادي الجرسون…')).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: /نادي الجرسون/ })).toBeDisabled();
    fireEvent.click(within(sheet).getByRole('button', { name: 'إلغاء' }));
    await waitFor(() => expect(calls('DELETE', '/tables/tok-5/calls/1/')).toHaveLength(1));
  });

  it('asks how the customer will pay and shows the bill so far', async () => {
    localStorage.setItem('elhawy-table-v1', JSON.stringify({ ...table, at: Date.now() }));
    renderApp('/menu');
    fireEvent.click(await screen.findByRole('button', { name: 'خدمة ترابيزة 5' }));
    const sheet = screen.getByRole('dialog');
    expect(await within(sheet).findByText(/حسابك لحد دلوقتي 240/)).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: /هات الحساب/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: /كارت/ }));
    await waitFor(() => expect(calls('POST', '/tables/tok-5/calls/')[0].body).toEqual({ kind: 'bill', payment: 'card' }));
    expect(await within(sheet).findByText('طلبنا الحساب…')).toBeInTheDocument();
  });

  it('shows the cashier which tables are waiting, with the bill and payment', async () => {
    expect(callAge(new Date(Date.now() - 20_000).toISOString())).toBe('دلوقتي');
    expect(callAge(new Date(Date.now() - 7 * 60_000).toISOString())).toBe('من 7 د');
    render(<QueryClientProvider client={client()}><LanguageProvider><ToastProvider><TableCallsPanel /></ToastProvider></LanguageProvider></QueryClientProvider>);
    const bill = await screen.findByRole('listitem', { name: 'ترابيزة 5 عاوزة الحساب' });
    expect(bill).toHaveTextContent('من 4 د');
    expect(bill).toHaveTextContent('345');
    expect(bill).toHaveTextContent('كارت');
    const waiter = screen.getByRole('listitem', { name: 'ترابيزة 2 بتنادي' });
    expect(waiter).toHaveTextContent('رايحله سعيد');
    expect(within(waiter).queryByRole('button', { name: /جاي/ })).not.toBeInTheDocument();
    fireEvent.click(within(bill).getByRole('button', { name: /جاي/ }));
    await waitFor(() => expect(calls('POST', '/manage/table-calls/9/')[0].body).toEqual({ action: 'seen' }));
    fireEvent.click(within(bill).getByRole('button', { name: /اتقفل/ }));
    await waitFor(() => expect(calls('POST', '/manage/table-calls/9/')[1].body).toEqual({ action: 'done' }));
  });
});
