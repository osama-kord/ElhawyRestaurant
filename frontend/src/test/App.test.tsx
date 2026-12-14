import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { CartProvider } from '../context/CartContext';
import { LanguageProvider } from '../context/LanguageContext';
import { ToastProvider } from '../context/ToastContext';
import { demoBranches, demoCategories, demoProducts, demoSettings } from '../lib/demo';

const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });

const renderApp = (route = '/') => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <ToastProvider>
          <CartProvider>
            <MemoryRouter initialEntries={[route]}><App /></MemoryRouter>
          </CartProvider>
        </ToastProvider>
      </LanguageProvider>
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = 'ar';
  document.documentElement.dir = 'rtl';
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/settings/')) return json(demoSettings);
    if (url.includes('/categories/')) return json(demoCategories);
    if (url.includes('/branches/')) return json(demoBranches);
    if (url.includes('/products/')) return json(demoProducts);
    return json({});
  }));
});

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('storefront core rendering', () => {
  it('renders the Arabic homepage and closes search with Escape', async () => {
    renderApp();
    expect(await screen.findByRole('heading', { level: 1, name: /نكهة الحاوي/ })).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('rtl');
    fireEvent.click(screen.getByRole('button', { name: 'فتح البحث' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('switches core chrome and document direction to English', async () => {
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Switch to English' }));
    await waitFor(() => expect(document.documentElement.dir).toBe('ltr'));
    expect(screen.getAllByRole('link', { name: 'Menu' }).length).toBeGreaterThan(0);
  });

  it('renders the 404 route inside the shared layout', async () => {
    renderApp('/missing-page');
    expect(await screen.findByRole('heading', { name: 'الصفحة دي مش موجودة' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ارجع للرئيسية' })).toHaveAttribute('href', '/');
  });
});
