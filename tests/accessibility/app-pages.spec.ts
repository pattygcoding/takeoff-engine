import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { createCatalogFixture } from '../helpers/paddleCatalogFixture';

/**
 * Browser accessibility coverage for the signed-in application (project dashboard, takeoff steps,
 * account settings, admin portal and client proposals). No backend runs: every `/api/**` request is
 * fulfilled by a local mock so the pages render their real UI without accounts or billing calls.
 */
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const DIALOG_AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

const USERNAME = 'accessuser';
const ADMIN_USERNAME = 'adminuser';
const MOCK_USER = {
  id: 'u-a11y',
  username: USERNAME,
  email: 'accessibility@example.com',
  first_name: 'Access',
  last_name: 'Tester',
  role: 'user',
  subscription_tier: 'pro',
  subscription_status: 'active',
  trial_uses_remaining: 10,
  has_unlimited_bypass: true,
};

const MOCK_ITEMS = [
  { id: 'item-1', system: 'Sanitary Sewer', description: 'PVC Sewer Pipe', sizeSpec: '8"', quantity: 120, unit: 'LF', materialCostPerUnit: 12.5, laborHoursPerUnit: 0.1, laborCostPerUnit: 10 },
  { id: 'item-2', system: 'Storm Drain', description: 'RCP Storm Drain', sizeSpec: '15"', quantity: 80, unit: 'LF', materialCostPerUnit: 22, laborHoursPerUnit: 0.15, laborCostPerUnit: 14 },
];

const MOCK_PROJECT = {
  id: 'p-a11y',
  name: 'Accessibility Project',
  client_name: 'City Works',
  location: 'Main Street',
  status: 'draft',
  created_at: '2026-11-01T12:00:00.000Z',
  updated_at: '2026-11-02T12:00:00.000Z',
  latestEstimate: {
    summary_json: { finalBidAmount: 1950 },
    items_json: MOCK_ITEMS,
    rates_json: {},
    columns_json: [],
  },
};

const MOCK_TOTALS = {
  totalMaterialCost: 1000,
  totalLaborCost: 500,
  totalLaborHours: 10,
  totalEquipmentLineItemCost: 0,
  equipmentLumpSum: 0,
  miscCost: 0,
  scopeAddonsCost: 0,
  totalDirectCost: 1500,
  overheadAmount: 150,
  overheadPct: 10,
  contingencyAmount: 75,
  contingencyPct: 5,
  profitAmount: 225,
  profitPct: 15,
  finalBidAmount: 1950,
};

/** Installs the API mocks for the signed-in app (specific routes registered after the catch-all). */
async function mockApi(page: Page, user: Record<string, unknown> = MOCK_USER) {
  // Every pattern is scoped to `/api/` so Vite's own module requests (e.g. `lib/rates.ts`) are
  // never intercepted.
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/auth/csrf-token', (route) => route.fulfill({ json: { csrfToken: 'test-csrf-token' } }));
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: { user } }));
  await page.route('**/api/billing/pricing', (route) => route.fulfill({ json: createCatalogFixture().catalog }));
  await page.route('**/api/billing/**', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/projects', (route) => route.fulfill({ json: { projects: [MOCK_PROJECT], project: MOCK_PROJECT } }));
  await page.route('**/api/projects/**', (route) => route.fulfill({ json: { project: MOCK_PROJECT } }));
  await page.route('**/api/calculations/estimate', (route) =>
    route.fulfill({ json: { totals: MOCK_TOTALS, bySystem: [{ system: 'Sanitary Sewer', items: MOCK_ITEMS, directCost: 1500 }], items: MOCK_ITEMS } }),
  );
  await page.route('**/api/calculations/**', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/takeoffs/ai-assist/usage', (route) => route.fulfill({ json: { enabled: false, model: null, usage: null } }));
  await page.route('**/api/column-presets**', (route) => route.fulfill({ json: { presets: [] } }));
  await page.route('**/api/rates**', (route) => route.fulfill({ json: { systemDefaults: [], userLibraries: [] } }));
  await page.route('**/api/admin/stats', (route) =>
    route.fulfill({
      json: {
        stats: {
          totalUsers: 1,
          newSignupsWeek: 0,
          estimatedMRR: 0,
          activeSubscriptionsCount: 0,
          totalProjects: 0,
          totalEstimates: 0,
          totalProposals: 0,
          signedProposals: 0,
        },
      },
    }),
  );
  await page.route('**/api/admin/users', (route) => route.fulfill({ json: { users: [] } }));
  await page.route('**/api/admin/promo-codes', (route) => route.fulfill({ json: { promoCodes: [] } }));
  await page.route('**/api/admin/audit-logs**', (route) => route.fulfill({ json: { logs: [], auditLogs: [] } }));
  await page.route('**/api/proposals/public/**', (route) =>
    route.fulfill({
      json: {
        proposal: {
          client_status: 'sent',
          created_at: '2026-11-03T12:00:00.000Z',
          proposal_data_json: {
            projectName: 'Accessibility Project',
            clientName: 'City Works',
            location: 'Main Street',
            summary: { finalBidAmount: 1950 },
            items: MOCK_ITEMS,
            rates: {},
          },
        },
        contractor: { company_name: 'Accessible Contractors', email: 'bids@example.com' },
      },
    }),
  );
}

/** Signs in through mocked `/auth/*` and seeds a workspace draft for the step pages. */
async function seedWorkspace(page: Page, user: Record<string, unknown> = MOCK_USER) {
  await mockApi(page, user);
  await page.addInitScript(
    ({ seededUser, items }) => {
      localStorage.setItem('takeoff_user', JSON.stringify(seededUser));
      localStorage.setItem('takeoff-engine.items', JSON.stringify(items));
      localStorage.setItem('takeoff-engine.currentProject', 'null');
      localStorage.setItem('takeoff-engine.columns', '[]');
    },
    { seededUser: user, items: MOCK_ITEMS },
  );
}

async function expectNoAxeViolations(page: Page, include?: string) {
  const builder = new AxeBuilder({ page }).withTags(AXE_TAGS);
  if (include) builder.include(include);
  const results = await builder.analyze();
  expect(
    results.violations.map(({ id, nodes }) => ({
      id,
      nodes: nodes.map((node) => ({ target: node.target, failureSummary: node.failureSummary })),
    })),
  ).toEqual([]);
}

async function expectReflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}

async function expectDialogFocusManagement(page: Page, trigger: ReturnType<Page['getByRole']>) {
  const dialog = page.locator('dialog[open]');
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest('dialog[open]')))).toBe(true);
  const results = await new AxeBuilder({ page }).include('dialog[open]').withTags(AXE_TAGS).analyze();
  expect(results.violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
}

test.describe('signed-in application', () => {
  test.beforeEach(async ({ page }) => {
    await seedWorkspace(page);
  });

  test('project dashboard has no detected WCAG A/AA violations and reflows', async ({ page }) => {
    await page.goto(`/${USERNAME}?lang=en`);
    await expect(page.locator('#main-content h1')).toBeVisible();
    await expect(page.getByText('Accessibility Project')).toBeVisible();
    await expectNoAxeViolations(page);
    await expectReflow(page);
  });

  test('project action menu exposes its expanded state and closes with Escape', async ({ page }) => {
    await page.goto(`/${USERNAME}?lang=en`);
    const trigger = page.getByRole('button', { name: 'Project actions: Accessibility Project' });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#project-actions-menu-p-a11y')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  test('rename project dialog traps focus, passes axe and restores focus on Escape', async ({ page }) => {
    await page.goto(`/${USERNAME}?lang=en`);
    await page.getByRole('button', { name: 'Project actions: Accessibility Project' }).click();
    const rename = page.getByRole('button', { name: 'Rename', exact: true });
    await rename.click();
    await expect(page.locator('dialog[open]')).toHaveAttribute('aria-labelledby', 'rename-project-title');
    await expectDialogFocusManagement(page, rename);
  });

  test('account settings has no detected violations and the delete dialog is a focus-trapped modal', async ({ page }) => {
    await page.goto(`/${USERNAME}/settings?lang=en`);
    await expect(page.locator('#main-content h1')).toBeVisible();
    await expectNoAxeViolations(page);
    await expectReflow(page);

    const trigger = page.getByRole('button', { name: 'Delete Account', exact: true });
    await trigger.click();
    await expect(page.locator('dialog[open]')).toHaveAttribute('aria-labelledby', 'delete-account-title');
    await expectDialogFocusManagement(page, trigger);
  });

  test('upload step has no detected violations and exposes its import-method group', async ({ page }) => {
    await page.goto(`/${USERNAME}/upload?lang=en`);
    await expect(page.locator('#main-content h1')).toBeVisible();
    await expect(page.getByRole('group', { name: 'How would you like to start?' })).toBeVisible();
    await expectNoAxeViolations(page);
    await expectReflow(page);
  });

  test('edit step has no detected violations, the rates drawer is a modal dialog, and resize is keyboard operable', async ({ page }) => {
    await page.goto(`/${USERNAME}/edit?lang=en`);
    await expect(page.locator('#main-content h1')).toBeVisible();
    await expect(page.getByRole('table', { name: 'Takeoff line items' })).toBeVisible();
    await expectNoAxeViolations(page);
    await expectReflow(page);

    const pricing = page.getByRole('button', { name: /Pricing & Markup/i }).first();
    await pricing.click();
    const drawer = page.locator('dialog[open]');
    await expect(drawer).toHaveAttribute('aria-labelledby', 'rates-drawer-title');
    await expect(drawer.getByRole('heading', { name: 'Pricing & Markup Settings' })).toBeVisible();
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest('dialog[open]')))).toBe(true);
    const drawerAxe = await new AxeBuilder({ page }).include('dialog[open]').withTags(DIALOG_AXE_TAGS).analyze();
    expect(drawerAxe.violations).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await expect(pricing).toBeFocused();

    const handle = page.getByRole('separator', { name: /Resize column/ }).first();
    await handle.focus();
    const before = Number(await handle.getAttribute('aria-valuenow'));
    await page.keyboard.press('ArrowRight');
    await expect(handle).toHaveAttribute('aria-valuenow', String(before + 16));
    await page.keyboard.press('ArrowLeft');
    await expect(handle).toHaveAttribute('aria-valuenow', String(before));
  });

  test('results step has no detected WCAG A/AA violations and reflows', async ({ page }) => {
    await page.goto(`/${USERNAME}/results?lang=en`);
    await expect(page.locator('#main-content h1')).toBeVisible();
    await expectNoAxeViolations(page);
    await expectReflow(page);
  });

  test('export hub has no detected WCAG A/AA violations and reflows', async ({ page }) => {
    await page.goto(`/${USERNAME}/export?lang=en`);
    await expect(page.locator('#main-content h1').first()).toBeVisible();
    await expectNoAxeViolations(page);
    await expectReflow(page);
  });

  test('client proposal view has no detected violations and its decline dialog is modal', async ({ page }) => {
    await page.goto('/p/accessibility-token?lang=en');
    await expect(page.locator('h1')).toBeVisible();
    await expectNoAxeViolations(page);
    await expectReflow(page);

    const trigger = page.getByRole('button', { name: /Decline/i }).first();
    await trigger.click();
    await expect(page.locator('dialog[open]')).toHaveAttribute('aria-labelledby', 'decline-proposal-title');
    await expectDialogFocusManagement(page, trigger);
  });
});

test.describe('admin portal', () => {
  test.beforeEach(async ({ page }) => {
    await seedWorkspace(page, { ...MOCK_USER, id: 'u-admin', role: 'admin', username: ADMIN_USERNAME });
  });

  test('admin portal has no detected violations and its create-user dialog is focus trapped', async ({ page }) => {
    await page.goto('/admin?lang=en');
    await expect(page.locator('#main-content h1')).toBeVisible();
    await expectNoAxeViolations(page);
    await expectReflow(page);

    const trigger = page.getByRole('button', { name: /Create User Account/ });
    await trigger.click();
    await expect(page.locator('dialog[open]')).toHaveAttribute('aria-labelledby', 'admin-create-user-title');
    await expectDialogFocusManagement(page, trigger);
  });
});
