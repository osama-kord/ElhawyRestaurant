import { api } from './api';
import { isIosSafari, isStandalone } from './pwa';

/** What a browser can do about notifications. */
export type PushSupport = 'supported' | 'ios-install' | 'unsupported';

export function pushSupport(): PushSupport {
  if (typeof window === 'undefined') return 'unsupported';
  const capable = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  // iPhone Safari only allows notifications inside the installed app (iOS 16.4+).
  if (isIosSafari() && !isStandalone()) return 'ios-install';
  return capable ? 'supported' : 'unsupported';
}

let keyPromise: Promise<string> | null = null;
/** The server's public key, or '' when notifications are switched off there. */
export function serverKey(): Promise<string> {
  keyPromise ??= api.pushKey().then((data) => (data.enabled ? data.public_key : '')).catch(() => {
    keyPromise = null;
    return '';
  });
  return keyPromise;
}

/** For tests. */
export const resetPushKeyCache = () => { keyPromise = null; };

const toBytes = (base64url: string) => {
  const padded = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
};

const registration = async (): Promise<ServiceWorkerRegistration> => {
  const ready = navigator.serviceWorker.ready;
  const timeout = new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('no-worker')), 8000));
  return Promise.race([ready, timeout]);
};

export class PushDenied extends Error {}

/** Ask permission (must follow a tap) and return this browser's subscription. */
export async function subscribeBrowser(): Promise<PushSubscriptionJSON> {
  const key = await serverKey();
  if (!key) throw new Error('disabled');
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') throw new PushDenied('denied');
  const reg = await registration();
  const existing = await reg.pushManager.getSubscription();
  const subscription = existing ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) });
  return subscription.toJSON();
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== 'supported') return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    return (await reg?.pushManager.getSubscription()) ?? null;
  } catch {
    return null;
  }
}

const ORDERS_KEY = 'elhawy-push-orders-v1';
export const followedOrders = (): string[] => {
  try {
    const value = JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]');
    return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
};
export const setFollowed = (orderNumber: string, on: boolean) => {
  const rest = followedOrders().filter((item) => item !== orderNumber);
  try {
    localStorage.setItem(ORDERS_KEY, JSON.stringify(on ? [orderNumber, ...rest].slice(0, 10) : rest));
  } catch {
    // Private mode: the button just shows "off" next visit.
  }
};
