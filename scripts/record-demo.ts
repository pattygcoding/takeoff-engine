/**
 * Records the landing-page product demo end to end.
 *
 * Run from takeoff-engine/ with both dev servers up and the seeded account's
 * password available from Infisical (see
 * takeoff-engine-backend/docs/DEMO_RECORDING_PROMPT.txt):
 *
 *   npm run demo:record
 *
 * That script wraps `infisical run --env=dev -- node scripts/record-demo.ts`.
 * The sign-in password is read from TEST_USER_PASSWORD and is never stored here.
 *
 * Node executes this TypeScript file directly (type stripping; same mechanism
 * `npm test` relies on). The script writes one raw .webm into
 * test-results/demo-raw/ (gitignored); ffmpeg then trims/encodes it into
 * public/product/demo/ as documented in the prompt file.
 */
import { chromium } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.DEMO_BASE_URL ?? 'http://localhost:5173';
const DEMO_EMAIL = 'enterprise_user@test.local';
const DEMO_PROJECT_NAME = 'Riverside Utility Relocation - Phase 2';
// Resolved from takeoff-engine/ (the required working directory).
const SAMPLE_FILE = path.resolve('public/product/samples/sample_takeoff.csv');
const RAW_DIR = path.resolve('test-results/demo-raw');

/**
 * The seeded enterprise account's password lives in Infisical as
 * TEST_USER_PASSWORD. Never hard-code test credentials; fail fast (before any
 * browser work) with an actionable message when the secret is missing.
 */
function requireDemoPassword(): string {
  const password = process.env.TEST_USER_PASSWORD;
  if (!password) {
    throw new Error(
      'TEST_USER_PASSWORD is not set. Run the recorder through Infisical: ' +
        '`npm run demo:record` from takeoff-engine/. Never hard-code test credentials.',
    );
  }
  return password;
}

/**
 * Injected before any app JavaScript runs on every navigation:
 * - a visible cursor dot (Playwright videos never capture the OS cursor),
 * - a click ripple,
 * - clean-UI CSS (no scrollbars, toasts or Infisical environment badge).
 * The dot uses pointer-events: none so it can never steal a click, and the
 * ripple is disabled under prefers-reduced-motion.
 */
const CURSOR_SCRIPT = `(() => {
  if (window.__demoCursor) return;
  window.__demoCursor = true;
  // Force the light theme before React mounts: the app defaults to dark, and the
  // landing page's --lp-paper palette is the look the recording must match.
  try {
    localStorage.setItem('takeoff_engine_theme', 'light');
    document.documentElement.classList.remove('dark');
    document.documentElement.classList.add('light');
  } catch (error) {
    // Storage can be unavailable; the ThemeProvider default decides in that case.
  }
  const style = document.createElement('style');
  style.textContent = [
    '#__demo-dot { position: fixed; left: 0; top: 0; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%; background: rgba(15, 23, 42, 0.9); box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.85); pointer-events: none; z-index: 2147483647; }',
    '#__demo-ripple { position: fixed; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%; border: 2px solid rgba(15, 23, 42, 0.55); pointer-events: none; z-index: 2147483646; animation: __demo-ping 450ms ease-out forwards; }',
    '@keyframes __demo-ping { from { transform: scale(1); opacity: 0.8; } to { transform: scale(3.2); opacity: 0; } }',
    '@media (prefers-reduced-motion: reduce) { #__demo-ripple { animation: none; opacity: 0; } }',
    'html { scrollbar-width: none; }',
    '*::-webkit-scrollbar { width: 0; height: 0; }',
    '[role="status"] .toast, .toast, [data-toast] { display: none !important; }',
    'footer span[title*="Infisical" i], footer span[aria-label*="Infisical" i] { display: none !important; }'
  ].join('\\n');
  document.documentElement.appendChild(style);
  const dot = document.createElement('div');
  dot.id = '__demo-dot';
  // Park the cursor mid-screen until the first mousemove so it never flashes at 0,0.
  dot.style.transform = 'translate(640px, 360px)';
  document.documentElement.appendChild(dot);
  window.addEventListener('mousemove', (event) => {
    dot.style.transform = 'translate(' + event.clientX + 'px, ' + event.clientY + 'px)';
  }, { passive: true });
  window.addEventListener('mousedown', (event) => {
    const ripple = document.createElement('div');
    ripple.id = '__demo-ripple';
    ripple.style.left = event.clientX + 'px';
    ripple.style.top = event.clientY + 'px';
    ripple.addEventListener('animationend', () => ripple.remove());
    document.documentElement.appendChild(ripple);
  }, { passive: true });
})();`;

const pause = (page: Page, ms: number) => page.waitForTimeout(ms);

/** Glides the mouse to a locator's centre (never teleports) and settles briefly. */
async function glide(page: Page, locator: Locator): Promise<void> {
  const target = locator.first();
  await target.scrollIntoViewIfNeeded().catch(() => {});
  const box = await target.boundingBox();
  if (!box) throw new Error('Missing bounding box for a demo step');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 15 });
  await pause(page, 150);
}

async function humanClick(page: Page, locator: Locator): Promise<void> {
  await glide(page, locator);
  await locator.first().click();
}

async function humanType(page: Page, locator: Locator, text: string): Promise<void> {
  await humanClick(page, locator);
  await locator.first().fill('');
  await locator.first().pressSequentially(text, { delay: 50 });
}

/** First target that becomes visible wins (used for optional modals). */
async function waitForAny(
  page: Page,
  targets: ReadonlyArray<{ label: string; locator: Locator }>,
  timeoutMs = 30000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const target of targets) {
      if (await target.locator.first().isVisible().catch(() => false)) return target.label;
    }
    await pause(page, 200);
  }
  throw new Error(`Timed out waiting for: ${targets.map((target) => target.label).join(' or ')}`);
}

/** Belt-and-braces cleanup for chrome the injected CSS cannot catch. */
async function cleanUi(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.querySelectorAll('footer span[title], footer span[aria-label]').forEach((element) => {
      const label = element.getAttribute('title') || element.getAttribute('aria-label') || '';
      if (/infisical/i.test(label)) (element as HTMLElement).style.display = 'none';
    });
  });
}

async function recordDemo(): Promise<{ videoPath: string; marks: Record<string, number> }> {
  // Resolve the Infisical-managed credential before launching anything.
  const demoPassword = requireDemoPassword();
  fs.mkdirSync(RAW_DIR, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 2,
    recordVideo: { dir: RAW_DIR, size: { width: 1280, height: 720 } },
    colorScheme: 'light',
    locale: 'en-US',
  });
  await context.addInitScript({ content: CURSOR_SCRIPT });
  const page = await context.newPage();
  const video = page.video();

  const startedAt = Date.now();
  const marks: Record<string, number> = {};
  const mark = (name: string) => {
    marks[name] = Number(((Date.now() - startedAt) / 1000).toFixed(2));
    console.log(`[demo] ${marks[name].toFixed(2)}s  ${name}`);
  };
  mark('recording-start');

  let failure: unknown = null;
  try {
    // 0. Login: type the credentials like a person, then submit.
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Welcome Back', exact: true }).waitFor({ timeout: 30000 });
    mark('login-ready');
    await pause(page, 900);

    await humanType(page, page.getByLabel('Username or Email', { exact: true }), DEMO_EMAIL);
    await pause(page, 350);
    await humanType(page, page.getByLabel('Password', { exact: true }), demoPassword);
    await pause(page, 350);
    // Scoped to the page body: the header also renders a "Log In" control.
    await humanClick(
      page,
      page.locator('#main-content').getByRole('button', { name: 'Log In', exact: true }),
    );

    // 1. Dashboard: read the saved cards, glide the filters, start a new takeoff.
    await page
      .getByRole('heading', { name: 'Estimates & Projects', exact: true })
      .waitFor({ timeout: 30000 });
    mark('dashboard-ready');
    await cleanUi(page);
    await pause(page, 1400);
    await page.screenshot({ path: path.join(RAW_DIR, 'preflight-dashboard.png') });

    await glide(page, page.getByPlaceholder('Search projects, clients, or locations...'));
    await pause(page, 450);
    await glide(page, page.getByRole('button', { name: 'draft', exact: true }));
    await pause(page, 550);
    await humanClick(page, page.getByRole('button', { name: 'New Takeoff', exact: true }));

    // 2. Upload: hover the drop zone, hand the sample CSV to the parser.
    await page
      .getByRole('heading', { name: 'Import Your Takeoff', exact: true })
      .waitFor({ timeout: 30000 });
    mark('upload-ready');
    await pause(page, 1400);

    // Pick the deterministic parser route so the take never depends on the AI service.
    await humanClick(page, page.getByRole('button', { name: /Upload spreadsheet/ }).first());
    await pause(page, 900);
    mark('parser-selected');

    await glide(page, page.getByText('Drag & drop your CSV or Excel file here', { exact: false }));
    await pause(page, 500);
    await page.locator('input[type="file"]').first().setInputFiles(SAMPLE_FILE);
    mark('file-selected');

    // 3. Column mapping opens only when the parser asks; confirm it when it does.
    const nextStep = await waitForAny(page, [
      {
        label: 'mapping',
        locator: page.getByRole('heading', { name: 'Match Spreadsheet Columns', exact: true }),
      },
      {
        label: 'edit',
        locator: page.getByRole('heading', { name: 'Edit & Review Takeoff', exact: true }),
      },
    ]);
    if (nextStep === 'mapping') {
      await pause(page, 1600);
      await humanClick(page, page.getByRole('button', { name: 'Confirm & Import Takeoff', exact: true }));
      await page
        .getByRole('heading', { name: 'Edit & Review Takeoff', exact: true })
        .waitFor({ timeout: 30000 });
    }
    mark('edit-ready');
    await pause(page, 1200);

    // 4. Edit: rename the project, scroll the grid, change one unit price.
    await page.waitForURL(/\/takeoff\/[^/]+\/edit/, { timeout: 12000 }).catch(() => {});
    await humanClick(page, page.getByTitle('Click to rename project'));
    const nameInput = page.getByLabel('Project name', { exact: true });
    await nameInput.waitFor({ timeout: 10000 });
    await nameInput.fill('');
    await nameInput.pressSequentially(DEMO_PROJECT_NAME, { delay: 45 });
    await pause(page, 400);
    await humanClick(page, page.getByRole('button', { name: 'Save project name', exact: true }));
    await pause(page, 1200);
    mark('project-renamed');

    await glide(page, page.locator('table').first());
    await page.mouse.wheel(0, 320);
    await pause(page, 900);
    const priceInput = page.getByLabel(/^Material \$\/Unit:/).first();
    await humanClick(page, priceInput);
    await priceInput.fill('');
    await priceInput.pressSequentially('27.50', { delay: 55 });
    await priceInput.press('Enter');
    await pause(page, 1500);
    mark('price-edited');

    // 5. Pricing & Markup drawer: raise overhead, close, let the totals settle.
    await humanClick(page, page.getByRole('button', { name: 'Pricing & Markup', exact: true }));
    const drawer = page.locator('aside').filter({
      has: page.getByRole('heading', { name: 'Pricing & Markup Settings', exact: true }),
    });
    await drawer
      .getByRole('heading', { name: 'Pricing & Markup Settings', exact: true })
      .waitFor({ timeout: 10000 });
    await pause(page, 1100);
    const overhead = drawer.getByLabel('Overhead', { exact: true });
    await humanClick(page, overhead);
    await overhead.fill('');
    await overhead.pressSequentially('12', { delay: 60 });
    await pause(page, 700);
    await humanClick(page, drawer.getByRole('button', { name: 'Close', exact: true }));
    await pause(page, 1500);
    mark('rates-updated');

    // 6. Results: read the cost summary, flip internal vs client proposal.
    await humanClick(page, page.getByRole('button', { name: 'Calculate & Generate Proposal', exact: true }));
    await page
      .getByRole('heading', { name: 'Internal Cost Breakdown', exact: true })
      .waitFor({ timeout: 30000 });
    mark('results-ready');
    await pause(page, 1500);
    await glide(page, page.getByText('Final Bid Amount', { exact: true }));
    await pause(page, 2200);
    await humanClick(page, page.getByRole('button', { name: 'Client Proposal', exact: true }));
    await page.getByRole('heading', { name: 'Client Proposal', exact: true }).waitFor({ timeout: 15000 });
    await pause(page, 1700);
    await humanClick(page, page.getByRole('button', { name: 'Internal Cost Breakdown', exact: true }));
    await pause(page, 1000);
    mark('results-toggled');

    // 7. Export hub: hover the PDF / Word / Executive format cards.
    await humanClick(page, page.getByRole('button', { name: 'Print & Export Formats', exact: true }));
    await page.getByRole('heading', { name: /Export & Print Center/ }).waitFor({ timeout: 30000 });
    mark('export-ready');
    await pause(page, 1300);
    await glide(page, page.getByRole('button', { name: /Internal Cost Estimate/ }).first());
    await pause(page, 800);
    await glide(page, page.getByRole('button', { name: /Standard Client Proposal/ }).first());
    await pause(page, 800);
    // Selecting the Executive Proposal swaps the live document preview (no download).
    await humanClick(page, page.getByRole('button', { name: /Executive Proposal/ }).first());
    await pause(page, 1800);
    mark('export-hovered');

    // 8. Back to the dashboard for the closing frame on the saved project card.
    await humanClick(page, page.getByRole('link', { name: 'Back to Projects Dashboard', exact: true }));
    await page
      .getByRole('heading', { name: 'Estimates & Projects', exact: true })
      .waitFor({ timeout: 30000 });
    await page.getByText(DEMO_PROJECT_NAME, { exact: true }).first().waitFor({ timeout: 15000 }).catch(() => {});
    mark('dashboard-returned');
    await pause(page, 2000);
    await glide(page, page.getByText('Total Bid Amount', { exact: true }).first());
    await pause(page, 700);
    mark('done');
  } catch (error) {
    failure = error;
    await page.screenshot({ path: path.join(RAW_DIR, 'failure.png') }).catch(() => {});
  } finally {
    await context.close();
  }

  const videoPath = video ? await video.path() : '';
  await browser.close();
  if (failure) throw failure;
  return { videoPath, marks };
}

async function main(): Promise<void> {
  const { videoPath, marks } = await recordDemo();
  console.log('');
  console.log(`[demo] raw video: ${videoPath}`);
  console.log(`[demo] duration marks (seconds from recording start): ${JSON.stringify(marks)}`);
  if (!videoPath) throw new Error('Playwright did not produce a video file.');
}

main().catch((error) => {
  console.error('[demo] recording failed:', error);
  process.exitCode = 1;
});

