import { translate } from '../i18n/translations';
import type {
  ApiList,
  AuthUser,
  Branch,
  Category,
  AppliedCoupon,
  DeliveryZone,
  ManageCoupon,
  ManageCouponInput,
  ManageBranch,
  ManageDeliveryZone,
  ManageDeliveryZoneInput,
  ManageBranchPatch,
  ManageOrder,
  ManageProduct,
  ManageProductPatch,
  ManageProductInput,
  ManageCategory,
  ManageCategoryInput,
  StaffMember,
  ActivityEntry,
  ActivityFilters,
  KitchenAction,
  KitchenBoard,
  KitchenTicket,
  ManageTable,
  StaffTableCall,
  TableCallKind,
  TableCallPayment,
  TableCallState,
  TableInfo,
  DailySummary,
  StaffInput,
  ManageSettingsPatch,
  OrderPayload,
  OrderResponse,
  OrderStatus,
  OwnerStats,
  PaymentCheckoutResponse,
  Product,
  Settings,
} from '../types';

/**
 * The customer's site language. Public requests send it so the server answers errors in
 * English; dashboard and kitchen requests never do, so staff screens stay Arabic.
 */
let siteLanguage: 'ar' | 'en' = 'ar';
export const setSiteLanguage = (language: 'ar' | 'en') => { siteLanguage = language; };
const isStaffScreen = () => typeof window !== 'undefined' && window.location.pathname.startsWith('/dashboard');
const englishSite = () => siteLanguage === 'en' && !isStaffScreen();
/** The language for messages built outside React: Arabic on staff screens. */
export const currentLanguage = (): 'ar' | 'en' => (englishSite() ? 'en' : 'ar');
const connectionError = () => translate(currentLanguage(), 'connectionError');

const configuredBase = import.meta.env.VITE_API_URL as string | undefined;
export const API_BASE = (configuredBase || '/api').replace(/\/$/, '');

/** First human message inside DRF field errors, e.g. {items: {"0": {option_ids: ["…"]}}}. */
export const firstFieldMessage = (details: unknown): string => {
  if (typeof details === 'string') return details;
  if (Array.isArray(details)) {
    for (const entry of details) { const found = firstFieldMessage(entry); if (found) return found; }
    return '';
  }
  if (details && typeof details === 'object') {
    for (const entry of Object.values(details as Record<string, unknown>)) { const found = firstFieldMessage(entry); if (found) return found; }
  }
  return '';
};

/** Error messages per field, e.g. fieldErrors(error).coupon_code. */
export const fieldErrors = (error: unknown): Record<string, string> => {
  if (!(error instanceof ApiError) || !error.details || typeof error.details !== 'object' || Array.isArray(error.details)) return {};
  return Object.fromEntries(Object.entries(error.details as Record<string, unknown>).map(([key, value]) => [key, firstFieldMessage(value)]).filter(([, value]) => value));
};

export class ApiError extends Error {
  status: number;
  details: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

const resolveUrl = (path: string) => {
  if (/^https?:\/\//.test(path)) return path;
  if (API_BASE.startsWith('http')) {
    const base = new URL(API_BASE);
    const basePath = base.pathname.replace(/\/$/, '');
    if (path === basePath || path.startsWith(`${basePath}/`)) return `${base.origin}${path}`;
    return `${base.origin}${basePath}/${path.replace(/^\/+/, '')}`;
  }
  if (path === API_BASE || path.startsWith(`${API_BASE}/`)) return path;
  return `${API_BASE}/${path.replace(/^\/+/, '')}`;
};

const readCookie = (name: string): string | null => {
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
};

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  let response: Response;
  try {
    const headers = new Headers(init?.headers);
    headers.set('Accept', 'application/json');
    // FormData sets its own multipart boundary.
    if (init?.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    const method = (init?.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      const csrfToken = readCookie('csrftoken');
      if (csrfToken) headers.set('X-CSRFToken', csrfToken);
    }
    if (englishSite()) headers.set('X-Site-Language', 'en');
    response = await fetch(resolveUrl(path), { ...init, headers, credentials: 'include' });
  } catch {
    throw new ApiError(connectionError(), 0);
  }

  if (!response.ok) {
    let details: unknown;
    try {
      details = await response.json();
    } catch {
      details = null;
    }
    const data = details && typeof details === 'object'
      ? details as Record<string, unknown>
      : {};
    const message = data.detail
      ? String(data.detail)
      : data.message
        ? String(data.message)
        : firstFieldMessage(details) || translate(currentLanguage(), 'requestFailed', { status: response.status });
    throw new ApiError(message, response.status, details);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
};

/** Fetch a file (e.g. an Excel report) with the session cookie and hand it to the browser. */
export const downloadFile = async (path: string, fallbackName: string) => {
  let response: Response;
  try {
    response = await fetch(resolveUrl(path), { credentials: 'include' });
  } catch {
    throw new ApiError(connectionError(), 0);
  }
  if (!response.ok) {
    let details: unknown = null;
    try { details = await response.json(); } catch { /* not JSON */ }
    const data = (details && typeof details === 'object' ? details : {}) as Record<string, unknown>;
    throw new ApiError(data.detail ? String(data.detail) : firstFieldMessage(details) || translate(currentLanguage(), 'downloadFailed', { status: response.status }), response.status, details);
  }
  const name = response.headers.get('Content-Disposition')?.match(/filename="?([^";]+)"?/)?.[1] || fallbackName;
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return name;
};

const imageForm = (file: File) => {
  const form = new FormData();
  form.append('image', file);
  return form;
};

const collectPages = async <T>(path: string): Promise<T[]> => {
  const all: T[] = [];
  let next: string | null = path;
  let pageCount = 0;
  while (next && pageCount < 30) {
    const page: ApiList<T> | T[] = await request<ApiList<T> | T[]>(next);
    if (Array.isArray(page)) return [...all, ...page];
    all.push(...(page.results || []));
    next = page.next || null;
    pageCount += 1;
  }
  return all;
};

export const api = {
  settings: () => request<Settings>('/settings/'),
  categories: () => collectPages<Category>('/categories/').then((items) => items.filter((item) => item.is_active !== false).sort((a, b) => a.order - b.order)),
  products: (filters?: { category?: string; search?: string; featured?: boolean; popular?: boolean }) => {
    const params = new URLSearchParams();
    if (filters?.category) params.set('category', filters.category);
    if (filters?.search?.trim()) params.set('search', filters.search.trim());
    if (filters?.featured) params.set('featured', 'true');
    if (filters?.popular) params.set('popular', 'true');
    const query = params.toString();
    return collectPages<Product>(`/products/${query ? `?${query}` : ''}`).then((items) =>
      items.sort((a, b) => a.order - b.order),
    );
  },
  product: (slug: string) => request<Product>(`/products/${encodeURIComponent(slug)}/`),
  branches: () => collectPages<Branch>('/branches/').then((items) => items.filter((item) => item.is_active !== false).sort((a, b) => a.order - b.order)),
  // The idempotency key makes a retried submit (double tap, flaky network) return the same order.
  createOrder: (payload: OrderPayload, idempotencyKey?: string) =>
    request<OrderResponse>('/orders/', {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    }),
  deliveryZones: () => request<DeliveryZone[] | ApiList<DeliveryZone>>('/delivery-zones/').then((data) => (Array.isArray(data) ? data : data.results)),
  checkCoupon: (code: string, subtotal: number, phone = '') =>
    request<AppliedCoupon>('/coupons/check/', { method: 'POST', body: JSON.stringify({ code, subtotal: subtotal.toFixed(2), phone }) }),
  manageCoupons: () => request<ManageCoupon[]>('/manage/coupons/'),
  manageCreateCoupon: (coupon: ManageCouponInput) =>
    request<ManageCoupon>('/manage/coupons/', { method: 'POST', body: JSON.stringify(coupon) }),
  manageUpdateCoupon: (id: number, patch: ManageCouponInput) =>
    request<ManageCoupon>(`/manage/coupons/${id}/`, { method: 'PATCH', body: JSON.stringify(patch) }),
  manageDeleteCoupon: (id: number) => request<void>(`/manage/coupons/${id}/`, { method: 'DELETE' }),
  manageZones: () => request<ManageDeliveryZone[]>('/manage/delivery-zones/'),
  manageCreateZone: (zone: ManageDeliveryZoneInput) =>
    request<ManageDeliveryZone>('/manage/delivery-zones/', { method: 'POST', body: JSON.stringify(zone) }),
  manageUpdateZone: (id: number, patch: Partial<ManageDeliveryZoneInput>) =>
    request<ManageDeliveryZone>(`/manage/delivery-zones/${id}/`, { method: 'PATCH', body: JSON.stringify(patch) }),
  manageDeleteZone: (id: number) => request<void>(`/manage/delivery-zones/${id}/`, { method: 'DELETE' }),
  createPaymobCheckout: (orderNumber: string) =>
    request<PaymentCheckoutResponse>(`/orders/${encodeURIComponent(orderNumber)}/payments/paymob/`, { method: 'POST' }),
  trackOrder: (orderNumber: string) =>
    request<OrderResponse>(`/orders/${encodeURIComponent(orderNumber)}/track/`),
  pushKey: () => request<{ enabled: boolean; public_key: string }>('/push/key/'),
  subscribeOrderPush: (orderNumber: string, subscription: PushSubscriptionJSON) =>
    request<{ subscribed: boolean }>(`/orders/${encodeURIComponent(orderNumber)}/push/`, { method: 'POST', body: JSON.stringify(subscription) }),
  unsubscribeOrderPush: (orderNumber: string, endpoint: string) =>
    request<void>(`/orders/${encodeURIComponent(orderNumber)}/push/`, { method: 'DELETE', body: JSON.stringify({ endpoint }) }),
  subscribeStaffPush: (subscription: PushSubscriptionJSON) =>
    request<{ subscribed: boolean; devices: number }>('/manage/push/', { method: 'POST', body: JSON.stringify(subscription) }),
  unsubscribeStaffPush: (endpoint: string) =>
    request<void>('/manage/push/', { method: 'DELETE', body: JSON.stringify({ endpoint }) }),
  authCsrf: () => request<{ ok: boolean }>('/auth/csrf/'),
  authLogin: (username: string, password: string) =>
    request<AuthUser>('/auth/login/', { method: 'POST', body: JSON.stringify({ username, password }) }),
  authLogout: () => request<{ ok: boolean }>('/auth/logout/', { method: 'POST' }),
  authMe: () => request<AuthUser>('/auth/me/'),
  manageOrders: (filters?: { status?: OrderStatus; search?: string; page?: number }) => {
    const params = new URLSearchParams();
    if (filters?.status) params.set('status', filters.status);
    if (filters?.search?.trim()) params.set('search', filters.search.trim());
    if (filters?.page && filters.page > 1) params.set('page', String(filters.page));
    const query = params.toString();
    return request<ApiList<ManageOrder>>(`/manage/orders/${query ? `?${query}` : ''}`);
  },
  manageOrder: (orderNumber: string) =>
    request<ManageOrder>(`/manage/orders/${encodeURIComponent(orderNumber)}/`),
  manageOrderStatus: (orderNumber: string, status: OrderStatus) =>
    request<ManageOrder>(`/manage/orders/${encodeURIComponent(orderNumber)}/status/`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),
  manageProducts: () => request<ManageProduct[]>('/manage/products/'),
  manageProductPatch: (id: number, patch: ManageProductPatch) =>
    request<ManageProduct>(`/manage/products/${id}/`, { method: 'PATCH', body: JSON.stringify(patch) }),
  manageCreateProduct: (input: ManageProductInput) =>
    request<ManageProduct>('/manage/products/', { method: 'POST', body: JSON.stringify(input) }),
  manageUpdateProduct: (id: number, input: ManageProductInput) =>
    request<ManageProduct>(`/manage/products/${id}/`, { method: 'PATCH', body: JSON.stringify(input) }),
  manageDeleteProduct: (id: number) => request<void>(`/manage/products/${id}/`, { method: 'DELETE' }),
  manageProductImage: (id: number, file: File) => request<ManageProduct>(`/manage/products/${id}/image/`, { method: 'POST', body: imageForm(file) }),
  manageDeleteProductImage: (id: number) => request<ManageProduct>(`/manage/products/${id}/image/`, { method: 'DELETE' }),
  manageCategories: () => request<ManageCategory[]>('/manage/categories/'),
  manageCreateCategory: (input: ManageCategoryInput) =>
    request<ManageCategory>('/manage/categories/', { method: 'POST', body: JSON.stringify(input) }),
  manageUpdateCategory: (id: number, input: ManageCategoryInput) =>
    request<ManageCategory>(`/manage/categories/${id}/`, { method: 'PATCH', body: JSON.stringify(input) }),
  manageDeleteCategory: (id: number) => request<void>(`/manage/categories/${id}/`, { method: 'DELETE' }),
  manageCategoryImage: (id: number, file: File) => request<ManageCategory>(`/manage/categories/${id}/image/`, { method: 'POST', body: imageForm(file) }),
  manageStaff: () => request<StaffMember[]>('/manage/staff/'),
  manageCreateStaff: (input: StaffInput) =>
    request<StaffMember>('/manage/staff/', { method: 'POST', body: JSON.stringify(input) }),
  manageUpdateStaff: (id: number, input: StaffInput) =>
    request<StaffMember>(`/manage/staff/${id}/`, { method: 'PATCH', body: JSON.stringify(input) }),
  table: (token: string) => request<TableInfo>(`/tables/${encodeURIComponent(token)}/`),
  tableCalls: (token: string) => request<TableCallState>(`/tables/${encodeURIComponent(token)}/calls/`),
  tableCall: (token: string, kind: TableCallKind, payment: TableCallPayment = '') =>
    request<TableCallState>(`/tables/${encodeURIComponent(token)}/calls/`, { method: 'POST', body: JSON.stringify({ kind, payment }) }),
  cancelTableCall: (token: string, id: number) =>
    request<void>(`/tables/${encodeURIComponent(token)}/calls/${id}/`, { method: 'DELETE' }),
  manageTableCalls: () => request<StaffTableCall[]>('/manage/table-calls/'),
  manageTableCallAction: (id: number, action: 'seen' | 'done') =>
    request<StaffTableCall>(`/manage/table-calls/${id}/`, { method: 'POST', body: JSON.stringify({ action }) }),
  manageTables: (branch?: number) => request<ManageTable[]>(`/manage/tables/${branch ? `?branch=${branch}` : ''}`),
  manageCreateTable: (table: { branch: number; label: string }) =>
    request<ManageTable>('/manage/tables/', { method: 'POST', body: JSON.stringify(table) }),
  manageBulkTables: (input: { branch: number; start: number; end: number; prefix?: string }) =>
    request<{ created: number; skipped: number }>('/manage/tables/bulk/', { method: 'POST', body: JSON.stringify(input) }),
  manageUpdateTable: (id: number, patch: Partial<Pick<ManageTable, 'label' | 'is_active'>>) =>
    request<ManageTable>(`/manage/tables/${id}/`, { method: 'PATCH', body: JSON.stringify(patch) }),
  manageDeleteTable: (id: number) => request<void>(`/manage/tables/${id}/`, { method: 'DELETE' }),
  manageRotateTable: (id: number) => request<ManageTable>(`/manage/tables/${id}/rotate/`, { method: 'POST' }),
  kitchenBoard: () => request<KitchenBoard>('/kitchen/orders/'),
  kitchenAction: (orderNumber: string, action: KitchenAction) =>
    request<KitchenTicket>(`/kitchen/orders/${encodeURIComponent(orderNumber)}/${action}/`, { method: 'POST' }),
  manageActivity: (filters: ActivityFilters = {}) => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => { if (value !== undefined && value !== '' && !(key === 'page' && value === 1)) params.set(key, String(value)); });
    const query = params.toString();
    return request<ApiList<ActivityEntry>>(`/manage/activity/${query ? `?${query}` : ''}`);
  },
  manageDailySummary: (date?: string) => request<DailySummary>(`/manage/reports/daily/${date ? `?date=${date}` : ''}`),
  manageSendDailySummary: (date: string) =>
    request<{ sent: number; devices: number }>('/manage/reports/daily/', { method: 'POST', body: JSON.stringify({ date }) }),
  downloadOrdersExcel: (from: string, to: string) =>
    downloadFile(`/manage/reports/orders.xlsx?from=${from}&to=${to}`, `elhawy-orders-${from}_${to}.xlsx`),
  manageSettings: () => request<Settings>('/manage/settings/'),
  manageStats: () => request<OwnerStats>('/manage/stats/'),
  manageSettingsPatch: (patch: ManageSettingsPatch) =>
    request<Settings>('/manage/settings/', { method: 'PATCH', body: JSON.stringify(patch) }),
  manageBranches: () => request<ManageBranch[]>('/manage/branches/'),
  manageBranchPatch: (id: number, patch: ManageBranchPatch) =>
    request<ManageBranch>(`/manage/branches/${id}/`, { method: 'PATCH', body: JSON.stringify(patch) }),
};
