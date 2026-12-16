import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { createCatalogFixture } from '../helpers/paddleCatalogFixture';

const routes = ['/home', '/pricing', '/login', '/register', '/forgot-password', '/terms', '/privacy', '/refund', '/acceptable-use', '/disclaimer', '/guide', '/accessibility', '/someone/not-a-real-page'];

// No backend runs during this suite; serve a generated catalog so pricing-gated controls stay enabled.
test.beforeEach(async ({ page }) => {
  await page.route('**/api/billing/pricing', (route) => route.fulfill({ json: createCatalogFixture().catalog }));
});

for (const route of routes) {
  test(`${route} has no detected WCAG A/AA violations and reflows`, async ({ page }) => {
    await page.goto(`${route}?lang=en`);
    await expect(page.locator('#main-content')).toBeVisible();
    // Routes are lazy-loaded; scan the rendered page rather than the Suspense fallback.
    await expect(page.locator('#main-content h1').first()).toBeVisible();
    if (route === '/home') {
      await expect(page.getByRole('dialog')).toBeVisible();
      const dialogResults = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      expect(dialogResults.violations).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze();
    expect(results.violations.map(({ id, nodes }) => ({
      id,
      nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
    }))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });
}

test('skip link is first and moves keyboard focus into content', async ({ page }) => {
  await page.goto('/login?lang=en');
  await expect(page.locator('#main-content')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => Boolean(document.getElementById('main-content')?.contains(document.activeElement)))).toBe(true);
});

test('account inputs have visible associated labels and autofill purposes', async ({ page }) => {
  await page.goto('/register?lang=en');
  for (const [id, purpose] of Object.entries({
    'register-first-name': 'given-name',
    'register-last-name': 'family-name',
    'register-username': 'username',
    'register-email': 'email',
    'register-phone': 'tel',
    'register-password': 'new-password',
  })) {
    const input = page.locator(`#${id}`);
    await expect(input).toHaveAttribute('autocomplete', purpose);
    await page.locator(`label[for="${id}"]`).click();
    await expect(input).toBeFocused();
  }
});

test('client navigation focuses the new heading', async ({ page }) => {
  await page.goto('/login?lang=en');
  await page.getByRole('button', { name: 'Create Account', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

// The heading moved to after a route change is not interactive, so painting the keyboard ring on it
// showed up as a stray white border around the title on load and after redirects (see index.css).
test('the programmatically focused heading paints no focus ring', async ({ page }) => {
  await page.goto('/login?lang=en');
  await page.getByRole('button', { name: 'Create Account', exact: true }).click();
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toBeFocused();
  const ring = await heading.evaluate((element) => {
    const computed = getComputedStyle(element);
    return { outlineStyle: computed.outlineStyle, boxShadow: computed.boxShadow };
  });
  expect(ring).toEqual({ outlineStyle: 'none', boxShadow: 'none' });
});

test('document language follows the selected locale and preserves fragment links', async ({ page }) => {
  await page.goto('/home?lang=es#calculator');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page).toHaveURL(/#calculator$/);
});

test('mobile navigation exposes its expanded state', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.use.isMobile, 'Mobile navigation only'); // NOSONAR: intentional viewport-conditional skip
  await page.goto('/home?lang=en');
  await expect(page.getByRole('dialog')).toHaveAttribute('open', '');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const toggle = page.getByRole('button', { name: 'Toggle navigation menu' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#landing-mobile-menu')).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(results.violations).toEqual([]);
});

test('accessibility statement is reachable and offers an existing support contact', async ({ page }) => {
  await page.goto('/login?lang=en');
  await page.getByRole('link', { name: 'Accessibility', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Accessibility' })).toBeFocused();
  await expect(page.locator('article a[href="mailto:contact@takeoffengine.com"]')).toBeVisible();
});

test('unknown pages show a not-found page while workspace links still ask visitors to log in', async ({ page }) => {
  await page.goto('/someone/not-a-real-page?lang=en');
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  await expect(page).toHaveTitle('Page not found - Takeoff Engine');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  await page.getByRole('link', { name: 'Go to Home Page' }).click();
  await expect(page).toHaveURL(/\/home(\?|#|$)/);

  await page.goto('/someone/projects?lang=en');
  await expect(page).toHaveURL(/\/login(\?|$)/);
});

const LANDING_AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

async function dismissLandingNotice(page: Page, lang = 'en') {
  await page.goto(`/home?lang=${lang}`);
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('landing theme toggle is labelled and both themes pass axe', async ({ page }) => {
  await dismissLandingNotice(page);
  const toggle = page.getByRole('button', { name: /Switch to (light|dark) mode/ }).filter({ visible: true });
  await expect(toggle).toHaveCount(1);
  for (let i = 0; i < 2; i += 1) {
    await toggle.click();
    const results = await new AxeBuilder({ page }).withTags(LANDING_AXE_TAGS).analyze();
    expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((n) => n.target) }))).toEqual([]);
  }
});

test('landing language picker exposes its state and passes axe when open', async ({ page }) => {
  await dismissLandingNotice(page);
  const picker = page.getByRole('button', { name: /language/i }).filter({ visible: true });
  await expect(picker).toHaveAttribute('aria-expanded', 'false');
  await picker.click();
  await expect(picker).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: 'Español' })).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(LANDING_AXE_TAGS).analyze();
  expect(results.violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(picker).toHaveAttribute('aria-expanded', 'false');
  await expect(picker).toBeFocused();
});

test('landing calculator inputs are labelled and results are announced', async ({ page }) => {
  await dismissLandingNotice(page);
  const length = page.getByLabel('Pipe Run Length (LF)');
  await length.fill('1000');
  await expect(page.locator('#calculator [aria-live="polite"]')).toContainText('555.6');
});

test('landing 3D trench visualizer mounts on scroll, exposes accessible controls, and passes axe', async ({ page }) => {
  await dismissLandingNotice(page);
  const calculator = page.locator('#calculator');
  await calculator.scrollIntoViewIfNeeded();

  const visualizer = page.getByTestId('trench-visualizer-3d');
  await expect(visualizer).toBeVisible();

  // Verify live sync between calculator inputs and CAD dimension callouts
  await page.getByLabel('Average Cut Depth (FT)').fill('8');
  await page.getByLabel('Pipe Diameter (Inches)').fill('12');
  await expect(visualizer).toContainText('8 FT');
  await expect(visualizer).toContainText('12"');

  // If WebGL mounted (not 2D fallback), verify native toggle button, target size >= 44px, and non-focus-trapping canvas
  const explodeBtn = visualizer.getByRole('button', { name: 'Explode Layers' });
  if ((await explodeBtn.count()) > 0) {
    await expect(explodeBtn).toHaveAttribute('aria-pressed', 'false');
    const box = await explodeBtn.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

    await explodeBtn.click();
    await expect(explodeBtn).toHaveAttribute('aria-pressed', 'true');

    const resetBtn = visualizer.getByRole('button', { name: 'Reset View' });
    const resetBox = await resetBtn.boundingBox();
    expect(resetBox?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(resetBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await resetBtn.click();

    const canvas = visualizer.locator('canvas');
    await expect(canvas).toHaveAttribute('tabindex', '-1');
    await expect(canvas).toHaveAttribute('aria-hidden', 'true');
  }

  const results = await new AxeBuilder({ page }).include('#calculator').withTags(LANDING_AXE_TAGS).analyze();
  expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((n) => n.target) }))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test('failed login exposes an announced error associated with the form', async ({ page }) => {
  await page.route('**/auth/login', (route) => route.fulfill({
    status: 401,
    contentType: 'application/json',
    body: JSON.stringify({ error: 'Invalid login credentials.' }),
  }));
  await page.goto('/login?lang=en');
  await page.locator('#login-identifier').fill('accessibility-test');
  await page.locator('#login-password').fill('invalid-test-password');
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByRole('alert')).toContainText('Invalid login credentials.');
  await expect(page.locator('form')).toHaveAttribute('aria-describedby', 'auth-error');
  await expect(page.locator('form')).toHaveAttribute('aria-busy', 'false');
});

test('password reset success is announced without moving focus', async ({ page }) => {
  await page.route('**/auth/forgot-password', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ message: 'Reset instructions sent.' }),
  }));
  await page.goto('/forgot-password?lang=en');
  await page.locator('#forgot-email').fill('accessibility@example.com');
  const submit = page.locator('form button[type="submit"]');
  await submit.click();
  await expect(page.getByRole('status')).toHaveText('Reset instructions sent.');
  await expect(submit).toBeFocused();
});

test('reduced motion removes long transitions and focus has a visible outline', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/login?lang=en');
  await expect(page.locator('#main-content')).toBeVisible();
  await page.keyboard.press('Tab');
  const style = await page.getByRole('link', { name: 'Skip to main content' }).evaluate((element) => {
    const computed = getComputedStyle(element);
    return { outlineWidth: computed.outlineWidth, outlineStyle: computed.outlineStyle, transitionDuration: computed.transitionDuration };
  });
  expect(style.outlineWidth).toBe('3px');
  expect(style.outlineStyle).toBe('solid');
  expect(parseFloat(style.transitionDuration)).toBeLessThanOrEqual(0.00001);
});

// The landing product-preview widget swaps whole screens, so the route scan above only ever saw its
// first panel (the others are not in the DOM until their tab is active). Scan every panel, and once
// in a non-English locale, whose longer strings are the horizontal-overflow risk. This is what
// caught the "Deliverables" heading-order regression, which was invisible to the route scan.
const PREVIEW_LOCALES = ['en', 'fr'];

for (const locale of PREVIEW_LOCALES) {
  test(`landing product preview passes axe on every screen (${locale})`, async ({ page }, testInfo) => {
    test.skip(locale !== 'en' && testInfo.project.name !== 'desktop-light', 'The non-English scan runs once'); // NOSONAR: intentional single-project skip
    await dismissLandingNotice(page, locale);

    const tabs = page.locator('[role="tab"]');
    const panelCount = await tabs.count();
    expect(panelCount).toBeGreaterThan(0);

    for (let index = 0; index < panelCount; index += 1) {
      await tabs.nth(index).click();
      await expect(page.getByRole('tabpanel')).toBeVisible();
      const results = await new AxeBuilder({ page }).withTags(LANDING_AXE_TAGS).analyze();
      expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    }
  });
}