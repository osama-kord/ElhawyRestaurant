import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { InstallCard } from '../components/InstallCard';
import { NetworkBanner } from '../components/NetworkBanner';
import { LanguageProvider } from '../context/LanguageContext';
import { isIosSafari, listenForInstallPrompt, resetInstallState } from '../lib/pwa';

const wrap = (ui: React.ReactNode) => render(
  <QueryClientProvider client={new QueryClient()}><LanguageProvider><MemoryRouter>{ui}</MemoryRouter></LanguageProvider></QueryClientProvider>,
);

const firePrompt = (outcome: 'accepted' | 'dismissed' = 'accepted') => {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
  const prompt = vi.fn(async () => undefined);
  event.prompt = prompt;
  event.userChoice = Promise.resolve({ outcome });
  act(() => { window.dispatchEvent(event); });
  return { event, prompt };
};

beforeAll(() => listenForInstallPrompt());
beforeEach(() => { localStorage.clear(); resetInstallState(); });
afterEach(() => { vi.restoreAllMocks(); Object.defineProperty(navigator, 'onLine', { value: true, configurable: true }); });

describe('install card', () => {
  it('stays hidden until the browser offers installing', () => {
    wrap(<InstallCard />);
    expect(screen.queryByRole('heading', { name: 'خلّي الحاوي على موبايلك' })).not.toBeInTheDocument();
  });

  it('opens the real install prompt and disappears once installed', async () => {
    wrap(<InstallCard />);
    const { event, prompt } = firePrompt('accepted');
    expect(event.defaultPrevented).toBe(true); // no mini-infobar: we show our own card
    fireEvent.click(await screen.findByRole('button', { name: 'ثبّت التطبيق' }));
    await waitFor(() => expect(prompt).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'ثبّت التطبيق' })).not.toBeInTheDocument());
  });

  it('remembers "not now" for a month but keeps the small drawer button', async () => {
    const { unmount } = wrap(<><InstallCard /><InstallCard compact /></>);
    firePrompt();
    fireEvent.click(await screen.findByRole('button', { name: 'مش دلوقتي' }));
    expect(screen.queryByRole('heading', { name: 'خلّي الحاوي على موبايلك' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'نزّل تطبيق الحاوي' })).toBeInTheDocument();
    expect(Number(localStorage.getItem('elhawy-install-dismissed-v1'))).toBeGreaterThan(0);
    unmount();
    resetInstallState();
    firePrompt();
    wrap(<InstallCard />);
    expect(screen.queryByRole('heading', { name: 'خلّي الحاوي على موبايلك' })).not.toBeInTheDocument();
  });

  it('shows iPhone users the two Share-menu steps', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
    resetInstallState();
    wrap(<InstallCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'إزاي أضيفه؟' }));
    expect(screen.getByText('اختار «إضافة إلى الشاشة الرئيسية»')).toBeInTheDocument();
  });

  it('detects iOS Safari but not other iOS browsers', () => {
    expect(isIosSafari('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Mobile/15E148 Safari/604.1')).toBe(true);
    expect(isIosSafari('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) CriOS/120.0 Mobile/15E148 Safari/604.1')).toBe(false);
    expect(isIosSafari('Mozilla/5.0 (Linux; Android 14) Chrome/120.0 Mobile Safari/537.36')).toBe(false);
  });
});

describe('offline banner', () => {
  it('appears when the connection drops and goes away when it is back', () => {
    wrap(<NetworkBanner />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    act(() => { window.dispatchEvent(new Event('offline')); });
    expect(screen.getByRole('status')).toHaveTextContent('مفيش نت دلوقتي');
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
