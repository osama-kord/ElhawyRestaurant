import { useSyncExternalStore } from 'react';

/** Chrome/Android "Add to Home screen" event (not in the DOM typings yet). */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'elhawy-install-dismissed-v1';
const DISMISS_FOR_MS = 30 * 24 * 60 * 60 * 1000;

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
let dismissedAt = readDismissed();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

function readDismissed() {
  try {
    return Number(localStorage.getItem(DISMISS_KEY)) || 0;
  } catch {
    return 0;
  }
}

export const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

/** iPhone/iPad Safari has no install prompt: people add it from the Share menu. */
export const isIosSafari = (userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent) =>
  /iphone|ipad|ipod/i.test(userAgent) && /safari/i.test(userAgent) && !/crios|fxios|edgios|opios/i.test(userAgent);

/** Start listening as early as possible; Chrome fires the event once, soon after load. */
export function listenForInstallPrompt() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferred = null;
    emit();
  });
}

export type InstallMode = 'prompt' | 'ios' | null;

interface InstallState {
  mode: InstallMode;
  dismissed: boolean;
}

let snapshot: InstallState = { mode: null, dismissed: false };
const getSnapshot = () => {
  const mode: InstallMode = installed || isStandalone() ? null : deferred ? 'prompt' : isIosSafari() ? 'ios' : null;
  const dismissed = Date.now() - dismissedAt < DISMISS_FOR_MS;
  if (snapshot.mode !== mode || snapshot.dismissed !== dismissed) snapshot = { mode, dismissed };
  return snapshot;
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const event = deferred;
  deferred = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === 'accepted') installed = true;
  emit();
  return outcome === 'accepted';
}

export function dismissInstall() {
  dismissedAt = Date.now();
  try {
    localStorage.setItem(DISMISS_KEY, String(dismissedAt));
  } catch {
    // Private mode: the card simply comes back next visit.
  }
  emit();
}

/** For tests. */
export function resetInstallState() {
  deferred = null;
  installed = false;
  dismissedAt = readDismissed();
  emit();
}

export const useInstallState = () => useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

export function useOnline() {
  return useSyncExternalStore(
    (listener) => {
      window.addEventListener('online', listener);
      window.addEventListener('offline', listener);
      return () => {
        window.removeEventListener('online', listener);
        window.removeEventListener('offline', listener);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}
