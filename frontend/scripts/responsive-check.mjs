/**
 * Responsive guard: opens every public and dashboard screen at common phone,
 * tablet and desktop widths and fails if anything overflows horizontally.
 *
 * Usage (frontend + backend running):  node scripts/responsive-check.mjs [baseUrl]
 * Env: SCREENSHOTS=dir to also save a screenshot per page/width.
 *      ADMIN_USER / ADMIN_PASS to include dashboard screens.
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://localhost:5173';
const WIDTHS = [320, 360, 390, 414, 768, 1024, 1440];
const PUBLIC = ['/', '/menu', '/offers', '/branches', '/about', '/contact', '/cart', '/checkout', '/missing-page'];
const DASHBOARD = ['/dashboard', '/dashboard/stats', '/dashboard/menu', '/dashboard/settings', '/dashboard/branches', '/dashboard/zones', '/dashboard/coupons', '/dashboard/staff', '/dashboard/activity', '/dashboard/kitchen', '/dashboard/tables'];

const findOverflow = () => {
  const width = document.documentElement.clientWidth;
  const offenders = [];
  for (const element of document.body.querySelectorAll('*')) {
    const style = getComputedStyle(element);
    if (style.position === 'fixed' || style.visibility === 'hidden' || style.display === 'none') continue;
    // Elements inside a horizontal scroller (category chips, tabs) may extend past the edge.
    let parent = element.parentElement; let scrolls = false;
    while (parent && parent !== document.body) {
      const overflowX = getComputedStyle(parent).overflowX;
      if (overflowX === 'auto' || overflowX === 'scroll' || overflowX === 'hidden' || overflowX === 'clip') { scrolls = true; break; }
      parent = parent.parentElement;
    }
    if (scrolls) continue;
    const rect = element.getBoundingClientRect();
    if (rect.width && (rect.right > width + 1 || rect.left < -1)) {
      offenders.push(`${element.tagName.toLowerCase()}.${String(element.className).split(' ')[0]} [${Math.round(rect.left)}→${Math.round(rect.right)}]`);
    }
  }
  return { scroll: document.documentElement.scrollWidth > width + 1, offenders: offenders.slice(0, 5) };
};

const run = async () => {
  const browser = await chromium.launch();
  const products = await (await fetch(`${BASE}/api/products/`)).json().catch(() => []);
  const cart = Array.isArray(products) ? products.slice(0, 3).map((product) => ({ product, quantity: 2, key: String(product.id) })) : [];
  let failures = 0;
  for (const width of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, hasTouch: width < 768, isMobile: width < 768 });
    await context.addInitScript((items) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('elhawy-cart-v2', JSON.stringify(items)); sessionStorage.setItem('seeded', '1'); } }, cart);
    const page = await context.newPage();
    const routes = [...PUBLIC];
    if (process.env.ADMIN_USER) {
      await page.goto(`${BASE}/dashboard/login`);
      await page.locator('input').first().fill(process.env.ADMIN_USER);
      await page.locator('input[type=password]').fill(process.env.ADMIN_PASS || '');
      await page.keyboard.press('Enter');
      await page.waitForURL(/\/dashboard(\/)?$/, { timeout: 10000 }).catch(() => {});
      routes.push(...DASHBOARD);
    }
    for (const route of routes) {
      await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(250);
      const result = await page.evaluate(findOverflow);
      const ok = !result.scroll && result.offenders.length === 0;
      if (!ok) failures += 1;
      console.log(`${ok ? 'PASS' : 'FAIL'} ${String(width).padStart(4)}px ${route}${ok ? '' : `  ${result.offenders.join(' | ')}`}`);
      if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/${width}${route.replace(/\//g, '_')}.png`, fullPage: false });
    }
    await context.close();
  }
  await browser.close();
  console.log(failures ? `\n${failures} layout problem(s) found.` : '\nNo horizontal overflow at any width.');
  process.exit(failures ? 1 : 0);
};

run().catch((error) => { console.error(error); process.exit(2); });
