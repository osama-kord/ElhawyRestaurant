import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../context/ToastContext';
import { LanguageProvider } from '../context/LanguageContext';
import { AuthProvider } from '../context/AuthContext';
import { DashboardMenuPage } from '../pages/dashboard/MenuPage';
import { DashboardStaffPage } from '../pages/dashboard/StaffPage';
import { DashboardLayout } from '../pages/dashboard/DashboardLayout';
import { RequireManager } from '../pages/dashboard/RequireManager';

const json = (data: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

let role: 'manager' | 'cashier';
let fetchMock: ReturnType<typeof vi.fn>;
const sent = (method: string, part: string) => fetchMock.mock.calls
  .filter(([url, init]) => (init?.method || 'GET') === method && String(url).includes(part))
  .map(([url, init]) => ({ url: String(url), body: init?.body }));

const kebab = {
  id: 1, category: 10, category_name: 'المشويات', name: 'كباب', slug: 'kebab', description: 'على الفحم', long_description: '',
  price: '200.00', old_price: null, image: null, is_active: true, is_available: true, is_featured: true, is_popular: false,
  preparation_minutes: 25, calories: null, tags: ['مشويات'], order: 0,
  option_groups: [{ id: 5, name: 'الحجم', min_select: 1, max_select: 1, options: [
    { id: 51, name: 'ربع كيلو', price_delta: '0.00', is_available: true },
    { id: 52, name: 'نص كيلو', price_delta: '180.00', is_available: true }] }],
};
const categories = [
  { id: 10, name: 'المشويات', slug: 'grills', description: '', image: null, icon: null, order: 0, is_active: true, product_count: 1 },
  { id: 11, name: 'الحلويات', slug: 'desserts', description: '', image: null, icon: null, order: 1, is_active: true, product_count: 0 },
];
const staff = [
  { id: 1, username: 'owner', name: 'الحاوي', role: 'manager', is_active: true, is_superuser: true, last_login: null, date_joined: '', is_me: true },
  { id: 2, username: 'mona', name: 'منى', role: 'cashier', is_active: true, is_superuser: false, last_login: '2026-12-20T18:00:00Z', date_joined: '', is_me: false },
];

beforeEach(() => {
  document.cookie = 'csrftoken=test';
  role = 'manager';
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
    if (url.includes('/auth/me/')) return json({ username: role, name: role === 'manager' ? 'المدير' : 'منى', is_staff: true, is_superuser: false, role });
    if (url.includes('/manage/products/')) {
      if (url.includes('/image/')) return json({ ...kebab, id: 7, image: '/media/products/dish-1.webp' });
      if (method === 'POST') return json({ ...kebab, ...body, id: 7, slug: 'dish-abc123' }, 201);
      if (method === 'PATCH') return json({ ...kebab, ...body });
      return json([kebab, { ...kebab, id: 2, name: 'كنافة', category: 11, category_name: 'الحلويات', option_groups: [], is_available: false, is_featured: false }]);
    }
    if (url.includes('/manage/categories/')) {
      if (method === 'POST') return json({ ...categories[1], id: 12, ...body, product_count: 0 }, 201);
      return json(categories);
    }
    if (url.includes('/manage/staff/')) {
      if (method === 'POST') return body.username === 'taken' ? json({ username: ['اسم الدخول ده مستخدم.'] }, 400) : json({ ...staff[1], id: 3, ...body, last_login: null, password: undefined }, 201);
      if (method === 'PATCH') return json({ ...staff[1], ...body });
      return json(staff);
    }
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const wrap = (ui: ReactNode, path = '/dashboard/menu') => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}><LanguageProvider><ToastProvider>
      <MemoryRouter initialEntries={[path]}><AuthProvider>{ui}</AuthProvider></MemoryRouter>
    </ToastProvider></LanguageProvider></QueryClientProvider>,
  );
};

describe('dashboard roles', () => {
  it('shows cashiers only orders, the menu and the kitchen screen', async () => {
    role = 'cashier';
    wrap(<Routes><Route path="/dashboard" element={<DashboardLayout />}><Route path="menu" element={<p>menu</p>} /></Route></Routes>);
    expect(await screen.findByText('كاشير')).toBeInTheDocument();
    const nav = screen.getByRole('navigation');
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual(['الطلبات', 'المنيو', 'شاشة المطبخ']);
  });

  it('gives managers every page including staff', async () => {
    wrap(<Routes><Route path="/dashboard" element={<DashboardLayout />}><Route path="menu" element={<p>menu</p>} /></Route></Routes>);
    expect(await screen.findByText('مدير')).toBeInTheDocument();
    expect(within(screen.getByRole('navigation')).getByText('الموظفين')).toBeInTheDocument();
  });

  it('sends cashiers who open a manager page back to the orders board', async () => {
    role = 'cashier';
    wrap(
      <Routes>
        <Route path="/dashboard" element={<p>لوحة الطلبات</p>} />
        <Route element={<RequireManager />}><Route path="/dashboard/stats" element={<p>الإحصائيات</p>} /></Route>
      </Routes>, '/dashboard/stats',
    );
    expect(await screen.findByText('لوحة الطلبات')).toBeInTheDocument();
  });
});

describe('dashboard menu editor', () => {
  it('lets a cashier mark a dish sold out but not edit it', async () => {
    role = 'cashier';
    wrap(<DashboardMenuPage />);
    expect(await screen.findByText('كباب')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('صنف جديد')).not.toBeInTheDocument());
    expect(screen.queryByRole('tab', { name: /الأقسام/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /كباب/, hidden: false }).closest('button')).toBeDisabled();
    fireEvent.click(screen.getByRole('switch', { name: 'كباب متاح' }));
    await waitFor(() => expect(sent('PATCH', '/manage/products/1/')).toHaveLength(1));
    expect(JSON.parse(String(sent('PATCH', '/manage/products/1/')[0].body))).toEqual({ is_available: false });
  });

  it('groups dishes by category and filters by name', async () => {
    wrap(<DashboardMenuPage />);
    expect(await screen.findAllByTestId('dish-row')).toHaveLength(2);
    expect(screen.getByRole('region', { name: 'الحلويات' })).toHaveTextContent('كنافة');
    fireEvent.change(screen.getByLabelText('بحث في الأصناف'), { target: { value: 'كناف' } });
    expect(screen.getAllByTestId('dish-row')).toHaveLength(1);
  });

  it('adds a new dish with a size choice and a photo', async () => {
    wrap(<DashboardMenuPage />);
    fireEvent.click(await screen.findByRole('button', { name: /صنف جديد/ }));
    const dialog = await screen.findByRole('dialog', { name: 'صنف جديد' });
    fireEvent.change(within(dialog).getByLabelText('اسم الصنف *'), { target: { value: 'شيش طاووق' } });
    fireEvent.change(within(dialog).getByLabelText('السعر (ج.م) *'), { target: { value: '150' } });
    fireEvent.change(within(dialog).getByLabelText(/كلمات للبحث/), { target: { value: 'دجاج، مشوي' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /مجموعة جديدة/ }));
    fireEvent.change(within(dialog).getByLabelText('اسم المجموعة 1'), { target: { value: 'الحجم' } });
    fireEvent.change(within(dialog).getByLabelText('اسم الاختيار 1'), { target: { value: 'عادي' } });
    fireEvent.change(within(dialog).getByLabelText('اسم الاختيار 2'), { target: { value: 'كبير' } });
    fireEvent.change(within(dialog).getByLabelText('زيادة السعر لـ كبير'), { target: { value: '40' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /اختيار كمان/ })); // stays blank: dropped
    const photo = new File(['x'], 'dish.jpg', { type: 'image/jpeg' });
    fireEvent.change(within(dialog).getByLabelText('صورة الصنف'), { target: { files: [photo] } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'إضافة للمنيو' }));

    await waitFor(() => expect(sent('POST', '/manage/products/7/image/')).toHaveLength(1));
    const body = JSON.parse(String(sent('POST', '/manage/products/')[0].body));
    expect(body).toMatchObject({ category: 10, name: 'شيش طاووق', price: '150', tags: ['دجاج', 'مشوي'], old_price: null });
    expect(body.option_groups).toEqual([{ name: 'الحجم', name_en: '', min_select: 1, max_select: 1, options: [
      { name: 'عادي', name_en: '', price_delta: '0', is_available: true }, { name: 'كبير', name_en: '', price_delta: '40', is_available: true }] }]);
    const upload = sent('POST', '/manage/products/7/image/')[0].body as FormData;
    expect(upload).toBeInstanceOf(FormData);
    expect((upload.get('image') as File).name).toBe('dish.jpg');
    const headers = fetchMock.mock.calls.find(([url]) => String(url).includes('/image/'))![1].headers as Headers;
    expect(headers.has('Content-Type')).toBe(false);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('checks the form before saving', async () => {
    wrap(<DashboardMenuPage />);
    fireEvent.click(await screen.findByRole('button', { name: /صنف جديد/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /مجموعة جديدة/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'إضافة للمنيو' }));
    expect(await within(dialog).findByText('اكتب اسم الصنف.')).toBeInTheDocument();
    expect(within(dialog).getByText('السعر لازم يكون أكبر من صفر.')).toBeInTheDocument();
    expect(within(dialog).getByText(/كل مجموعة اختيارات محتاجة اسم/)).toBeInTheDocument();
    expect(sent('POST', '/manage/products/')).toHaveLength(0);
  });

  it('edits an existing dish and keeps the ids of its choices', async () => {
    wrap(<DashboardMenuPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'تعديل كباب' }));
    const dialog = await screen.findByRole('dialog', { name: 'تعديل «كباب»' });
    expect(within(dialog).getByLabelText('اسم الصنف *')).toHaveValue('كباب');
    expect(within(dialog).getByLabelText('نوع الاختيار في المجموعة 1')).toHaveValue('one');
    fireEvent.change(within(dialog).getByLabelText('اسم الاختيار 2'), { target: { value: 'نص كيلو ضاني' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'حذف ربع كيلو' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ التعديلات' }));
    await waitFor(() => expect(sent('PATCH', '/manage/products/1/')).toHaveLength(1));
    const body = JSON.parse(String(sent('PATCH', '/manage/products/1/')[0].body));
    expect(body.option_groups).toEqual([{ id: 5, name: 'الحجم', name_en: '', min_select: 1, max_select: 1, options: [{ id: 52, name: 'نص كيلو ضاني', name_en: '', price_delta: '180', is_available: true }] }]);
  });

  it('adds a category', async () => {
    wrap(<DashboardMenuPage />);
    fireEvent.click(await screen.findByRole('tab', { name: /الأقسام/ }));
    expect(await screen.findAllByTestId('category-row')).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('اسم القسم الجديد'), { target: { value: 'المشروبات' } });
    fireEvent.click(screen.getByRole('button', { name: /إضافة قسم/ }));
    await waitFor(() => expect(sent('POST', '/manage/categories/')).toHaveLength(1));
    expect(JSON.parse(String(sent('POST', '/manage/categories/')[0].body))).toEqual({ name: 'المشروبات' });
  });
});

describe('dashboard staff', () => {
  it('adds a cashier and shows server errors next to the field', async () => {
    wrap(<DashboardStaffPage />, '/dashboard/staff');
    expect(await screen.findAllByTestId('staff-row')).toHaveLength(2);
    expect(screen.getByText('صاحب الحساب')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('الاسم'), { target: { value: 'أحمد' } });
    fireEvent.change(screen.getByLabelText('اسم الدخول'), { target: { value: 'taken' } });
    fireEvent.change(screen.getByLabelText('كلمة السر'), { target: { value: 'Kitchen-2026' } });
    fireEvent.click(screen.getByRole('button', { name: /إضافة الموظف/ }));
    expect(await within(screen.getByRole('form', { name: 'موظف جديد' })).findByText('اسم الدخول ده مستخدم.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('اسم الدخول'), { target: { value: 'ahmed' } });
    fireEvent.click(screen.getByRole('button', { name: /إضافة الموظف/ }));
    await waitFor(() => expect(sent('POST', '/manage/staff/')).toHaveLength(2));
    expect(JSON.parse(String(sent('POST', '/manage/staff/')[1].body))).toEqual({ name: 'أحمد', username: 'ahmed', password: 'Kitchen-2026', role: 'cashier' });
  });

  it('promotes, switches off and resets a password', async () => {
    wrap(<DashboardStaffPage />, '/dashboard/staff');
    fireEvent.change(await screen.findByLabelText('صلاحية mona'), { target: { value: 'manager' } });
    await waitFor(() => expect(screen.getByLabelText('صلاحية mona')).toBeEnabled());
    fireEvent.click(screen.getByRole('switch', { name: 'حساب mona شغال' }));
    await waitFor(() => expect(sent('PATCH', '/manage/staff/2/')).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'حساب mona شغال' })).toBeEnabled());
    fireEvent.click(screen.getAllByRole('button', { name: /كلمة سر جديدة/ })[0]);
    fireEvent.change(screen.getByLabelText('كلمة السر الجديدة لـ mona'), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));
    expect(await screen.findByText('8 حروف أو أرقام على الأقل.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('كلمة السر الجديدة لـ mona'), { target: { value: 'New-pass-2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));
    await waitFor(() => expect(sent('PATCH', '/manage/staff/2/')).toHaveLength(3));
    expect(sent('PATCH', '/manage/staff/2/').map((call) => JSON.parse(String(call.body)))).toEqual([{ role: 'manager' }, { is_active: false }, { password: 'New-pass-2026' }]);
  });
});
