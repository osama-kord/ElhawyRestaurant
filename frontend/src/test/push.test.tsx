import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderAlerts } from '../components/OrderAlerts';
import { LanguageProvider } from '../context/LanguageContext';
import { StaffAlertsToggle } from '../pages/dashboard/StaffAlertsToggle';
import { resetPushKeyCache } from '../lib/push';

const json = (data: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/device-1';
const KEY = 'BLdapcA70JTl6KGS7jc5-SkQ4K9Suq3wG6U-PGSz3sSLBs3_7fVuKla_pYmTAcFe0g4smqaokReC4Ffl6dW75cg';

let fetchMock: ReturnType<typeof vi.fn>;
let permission: NotificationPermission;
let subscription: PushSubscription | null;
let subscribe: ReturnType<typeof vi.fn>;
let serverEnabled: boolean;

const wrap = (ui: React.ReactNode) => render(
  <QueryClientProvider client={new QueryClient()}><LanguageProvider><MemoryRouter>{ui}</MemoryRouter></LanguageProvider></QueryClientProvider>,
);
const fakeSubscription = () => ({
  endpoint: ENDPOINT,
  toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } }),
}) as unknown as PushSubscription;

beforeEach(async () => {
  resetPushKeyCache();
  localStorage.clear();
  permission = 'default';
  subscription = null;
  serverEnabled = true;
  subscribe = vi.fn(async () => { subscription = fakeSubscription(); return subscription; });
  const registration = { pushManager: { getSubscription: async () => subscription, subscribe } };
  Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve(registration), getRegistration: async () => registration }, configurable: true });
  vi.stubGlobal('PushManager', function PushManager() {});
  const FakeNotification = function Notification() {} as unknown as typeof Notification;
  Object.defineProperty(FakeNotification, 'permission', { get: () => permission });
  Object.defineProperty(FakeNotification, 'requestPermission', { value: vi.fn(async () => (permission === 'default' ? (permission = 'granted') : permission)) });
  vi.stubGlobal('Notification', FakeNotification);
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/push/key/')) return json({ enabled: serverEnabled, public_key: serverEnabled ? KEY : '' });
    if (url.includes('/push/') && init?.method === 'DELETE') return json(null, 204);
    if (url.includes('/push/')) return json({ subscribed: true, devices: 1 }, 201);
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const pushCalls = (method: string) => fetchMock.mock.calls.filter(([url, init]) => String(url).includes('/push/') && !String(url).includes('/key/') && init?.method === method);

describe('customer order notifications', () => {
  it('asks permission on tap, subscribes and sends the subscription for this order', async () => {
    wrap(<OrderAlerts orderNumber="abc-123" finished={false} />);
    fireEvent.click(await screen.findByRole('button', { name: 'فعّل الإشعارات' }));
    expect(await screen.findByText('هنبلّغك أول بأول 🔔')).toBeInTheDocument();
    expect(Notification.requestPermission).toHaveBeenCalled();
    const [url, init] = pushCalls('POST')[0];
    expect(String(url)).toContain('/orders/abc-123/push/');
    expect(JSON.parse(String(init?.body)).endpoint).toBe(ENDPOINT);
    const key = subscribe.mock.calls[0][0].applicationServerKey as Uint8Array;
    expect(key).toHaveLength(65); // the server key, decoded for the browser
    expect(JSON.parse(localStorage.getItem('elhawy-push-orders-v1')!)).toEqual(['abc-123']);

    fireEvent.click(screen.getByRole('button', { name: 'إيقاف' }));
    expect(await screen.findByRole('button', { name: 'فعّل الإشعارات' })).toBeInTheDocument();
    expect(JSON.parse(String(pushCalls('DELETE')[0][1]?.body))).toEqual({ endpoint: ENDPOINT });
  });

  it('remembers it is already on for this order', async () => {
    permission = 'granted';
    subscription = fakeSubscription();
    localStorage.setItem('elhawy-push-orders-v1', JSON.stringify(['abc-123']));
    wrap(<OrderAlerts orderNumber="abc-123" finished={false} />);
    expect(await screen.findByText('هنبلّغك أول بأول 🔔')).toBeInTheDocument();
  });

  it('explains blocked notifications instead of showing a dead button', async () => {
    vi.mocked(Notification.requestPermission).mockImplementationOnce(async () => (permission = 'denied'));
    wrap(<OrderAlerts orderNumber="abc-123" finished={false} />);
    fireEvent.click(await screen.findByRole('button', { name: 'فعّل الإشعارات' }));
    expect(await screen.findByText('الإشعارات مقفولة')).toBeInTheDocument();
    expect(pushCalls('POST')).toHaveLength(0);
  });

  it('tells iPhone Safari users to install the app first', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Version/17.4 Mobile/15E148 Safari/604.1');
    wrap(<OrderAlerts orderNumber="abc-123" finished={false} />);
    expect(await screen.findByText(/ثبّت التطبيق الأول/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'فعّل الإشعارات' })).not.toBeInTheDocument();
  });

  it('stays hidden when the order is finished or the server has push off', async () => {
    const { unmount } = wrap(<OrderAlerts orderNumber="abc-123" finished />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    unmount();
    serverEnabled = false;
    resetPushKeyCache();
    wrap(<OrderAlerts orderNumber="abc-123" finished={false} />);
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/push/key/'))).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });
});

describe('staff new-order notifications', () => {
  it('turns this device on and off', async () => {
    wrap(<StaffAlertsToggle />);
    fireEvent.click(await screen.findByRole('button', { name: 'فعّل إشعارات الطلبات' }));
    const on = await screen.findByRole('button', { name: 'إشعارات الطلبات شغالة' });
    expect(on).toHaveAttribute('aria-pressed', 'true');
    expect(String(pushCalls('POST')[0][0])).toContain('/manage/push/');
    fireEvent.click(on);
    expect(await screen.findByRole('button', { name: 'فعّل إشعارات الطلبات' })).toBeInTheDocument();
    expect(String(pushCalls('DELETE')[0][0])).toContain('/manage/push/');
  });
});
