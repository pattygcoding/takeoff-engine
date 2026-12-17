import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function closeNotice(page: Page) {
  await page.locator('dialog button').last().click();
}

test('landing sections run top to bottom toward signup with no dead anchors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/home?lang=en');
  await closeNotice(page);

  // Sticky header → hero → calculator → capabilities → comparison → pricing → footer.
  const sectionIds = await page.evaluate(() =>
    Array.from(document.querySelectorAll('main section')).map((section) => section.id || 'hero'),
  );
  expect(sectionIds).toEqual(['hero', 'calculator', 'features', 'comparison', 'pricing']);
  await expect(page.locator('#demo, #preview')).toHaveCount(0);
  await expect(page.getByText('Civil & Utility Estimating Platform')).toHaveCount(0);

  // Every in-page link resolves to a real section id.
  const brokenAnchors = await page.evaluate(() =>
    Array.from(document.querySelectorAll('a[href^="#"]'))
      .map((link) => link.getAttribute('href') ?? '')
      .filter((href) => href.length > 1 && !document.getElementById(href.slice(1))),
  );
  expect(brokenAnchors).toEqual([]);

  // Bento tiles only move forward: to the live calculator or the plans.
  const bentoAnchors = await page.locator('#features a[href^="#"]').evaluateAll((links) =>
    links.map((link) => link.getAttribute('href')),
  );
  expect(new Set(bentoAnchors)).toEqual(new Set(['#calculator', '#pricing']));

  // Documentation moved from the removed top bar into the sticky header nav.
  await expect(page.locator('nav').getByRole('link', { name: 'Documentation' })).toBeVisible();

  // The hero shows the browser-framed demo directly above the four-step strip, with no URL bar.
  await expect(page.locator('#product-demo-video')).toBeVisible();
  await expect(page.getByText('app.takeoffengine.com/takeoff')).toHaveCount(0);
  // The centered takeoffengine.com/demo URL above the video is display only, not a link.
  await expect(page.getByText('takeoffengine.com/demo')).toBeVisible();
  await expect(page.getByRole('link', { name: 'takeoffengine.com/demo' })).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Four-step workflow' }).getByRole('listitem')).toHaveCount(4);
  expect(errors).toEqual([]);
});

test('landing hero and header reflow at 375px with documentation in the mobile menu', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/home?lang=en');
  await closeNotice(page);

  await page.getByRole('button', { name: 'Toggle navigation menu' }).click();
  const menu = page.locator('#landing-mobile-menu');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Documentation' })).toBeVisible();
  await page.getByRole('button', { name: 'Toggle navigation menu' }).click();

  await expect(page.locator('#product-demo-video')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Four-step workflow' }).getByRole('listitem')).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
