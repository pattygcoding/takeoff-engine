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
import type { Browser, Locator, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.DEMO_BASE_URL ?? 'http://localhost:5173';
const API_BASE_URL = process.env.DEMO_API_URL ?? 'http://localhost:5000/api';
const DEMO_EMAIL = 'enterprise_user@test.local';
// The sheet's own Project_Name is "Apex Medical Clinic - Plumbing & Med-Gas Upfit"; the demo
// renames it on camera, which proves the rename reached both the UI and the server.
const DEMO_PROJECT_NAME = 'Apex Medical Clinic - Phase 2 Upfit';
const DEMO_CLIENT_NAME = 'Apex Medical Clinic Demo Client';
// Reserved documentation domain: no real customer receives the recorded proposal.
const DEMO_CLIENT_EMAIL = 'demo.client@example.com';
// Demo spreadsheet: the Apex Medical Clinic plumbing & med-gas takeoff (a sectioned CSV), the very
// file Step 1's color-coded sample preview renders. Resolved from takeoff-engine/.
const SAMPLE_FILE = path.resolve('src/product/samples/apex_plumbing_clinic_takeoff.csv');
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
 * - clean-UI CSS (no scrollbars, toasts or Infisical environment badge),
 * - demo-recording mode, so "Or Copy Public Link" shows https://takeoffengine.com/p/<token>
 *   instead of the localhost dev URL (see src/core/lib/shared/publicShareLink.ts).
 * The dot uses pointer-events: none so it can never steal a click, and the
 * ripple is disabled under prefers-reduced-motion.
 */
const CURSOR_SCRIPT = `(() => {
  if (window.__demoCursor) return;
  window.__demoCursor = true;
  // Force the light theme and demo-recording mode before React mounts: the app defaults to dark,
  // and the recorded proposal link must read as the real published URL, not localhost.
  try {
    localStorage.setItem('takeoff_engine_theme', 'light');
    localStorage.setItem('takeoff_engine_demo_recording', '1');
    document.documentElement.classList.remove('dark');
    document.documentElement.classList.add('light');
  } catch (error) {
    // Storage can be unavailable; the ThemeProvider default decides in that case.
  }
  const style = document.createElement('style');
  style.textContent = [
    '#__demo-dot { position: fixed; left: 0; top: 0; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 50%; background: rgba(15, 23, 42, 0.92); border: 2px solid rgba(255, 255, 255, 0.95); box-shadow: 0 1px 5px rgba(15, 23, 42, 0.45); pointer-events: none; z-index: 2147483647; }',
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
let cursorPoint = { x: 640, y: 360 };

/** Moves over 250-750 ms; Playwright's `steps` option alone is effectively a teleport. */
async function glide(page: Page, locator: Locator): Promise<void> {
  const target = locator.first();
  await target.scrollIntoViewIfNeeded().catch(() => {});
  const box = await target.boundingBox();
  if (!box) throw new Error('Missing bounding box for a demo step');
  const destination = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const distance = Math.hypot(destination.x - cursorPoint.x, destination.y - cursorPoint.y);
  const steps = Math.min(36, Math.max(12, Math.ceil(distance / 22)));
  const origin = cursorPoint;
  for (let step = 1; step <= steps; step += 1) {
    const progress = step / steps;
    // easeInOutSine keeps the cursor from looking like a linear automation overlay.
    const eased = -(Math.cos(Math.PI * progress) - 1) / 2;
    await page.mouse.move(
      origin.x + (destination.x - origin.x) * eased,
      origin.y + (destination.y - origin.y) * eased,
    );
    await pause(page, 18);
  }
  cursorPoint = destination;
  await pause(page, 180);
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

/** Scrolling is deliberately incremental so viewers can follow the content. */
async function humanWheel(page: Page, deltaY: number, steps = 5): Promise<void> {
  for (let step = 0; step < steps; step += 1) {
    await page.mouse.wheel(0, deltaY / steps);
    await pause(page, 90);
  }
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

/** First candidate whose element is currently visible (used for label-based input lookups). */
async function firstVisible(candidates: Locator[]): Promise<Locator> {
  for (const candidate of candidates) {
    const target = candidate.first();
    if (await target.isVisible().catch(() => false)) return target;
  }
  throw new Error('None of the expected grid inputs is visible for the price edit step.');
}

/**
 * The mouse wheel only scrolls vertically, so horizontal spreadsheet scrolling is applied to the
 * grid's own scroll container in small steps instead of one jump.
 */
async function scrollSpreadsheetHorizontally(
  page: Page,
  scroller: Locator,
  deltaX: number,
  steps = 8,
): Promise<void> {
  for (let step = 0; step < steps; step += 1) {
    await scroller.evaluate((element, dx) => {
      element.scrollLeft += dx;
    }, deltaX / steps);
    await pause(page, 70);
  }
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

/** Logs in and resets only the dedicated demo account before video capture starts. */
async function prepareDemoSession(browser: Browser, demoPassword: string) {
  const context = await browser.newContext({ locale: 'en-US', colorScheme: 'light' });
  await context.addInitScript({ content: CURSOR_SCRIPT });
  try {
    const page = await context.newPage();
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Welcome Back', exact: true }).waitFor({ timeout: 30000 });
    await page.getByLabel('Username or Email', { exact: true }).fill(DEMO_EMAIL);
    await page.getByLabel('Password', { exact: true }).fill(demoPassword);
    await page.locator('#main-content').getByRole('button', { name: 'Log In', exact: true }).click();
    await page.getByRole('heading', { name: 'Estimates & Projects', exact: true }).waitFor({ timeout: 30000 });

    // Use the app's authenticated fetch wrapper so cookies, bearer token and CSRF stay in sync.
    const removed = await page.evaluate(async (apiBaseUrl) => {
      const listResponse = await fetch(`${apiBaseUrl}/projects`);
      const listBody = await listResponse.json();
      if (!listResponse.ok) throw new Error(listBody.error || 'Could not list demo projects.');
      const projects = (listBody.projects || []) as Array<{ id: string | number; status?: string }>;
      for (const project of projects) {
        const status = (project.status || 'draft').toLowerCase();
        if (!['draft', 'archived', 'declined'].includes(status)) {
          const archiveResponse = await fetch(`${apiBaseUrl}/projects/${project.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'archived' }),
          });
          const archiveBody = await archiveResponse.json();
          if (!archiveResponse.ok) throw new Error(archiveBody.error || 'Could not archive an old demo project.');
        }
        const deleteResponse = await fetch(`${apiBaseUrl}/projects/${project.id}`, { method: 'DELETE' });
        const deleteBody = await deleteResponse.json();
        if (!deleteResponse.ok) throw new Error(deleteBody.error || 'Could not delete an old demo project.');
      }
      return projects.length;
    }, API_BASE_URL);
    console.log(`[demo] preflight cleared ${removed} previous demo-account project(s)`);
    return { storageState: await context.storageState(), dashboardPath: new URL(page.url()).pathname };
  } finally {
    await context.close();
  }
}

/** Shows the rest of the format gallery, then the selected document from top to bottom. */
async function scrollThroughExportPreview(page: Page): Promise<void> {
  const preview = page.locator('#export-preview-section');
  for (let step = 0; step < 20; step += 1) {
    const box = await preview.boundingBox();
    if (!box || box.y <= 90) break;
    await humanWheel(page, Math.min(480, Math.max(140, box.y - 90)), 4);
    await pause(page, 220);
  }
  await pause(page, 900);

  const canvas = page.locator('#export-document-canvas');
  const targetScroll = await canvas.evaluate((element) =>
    Math.max(0, element.getBoundingClientRect().bottom + window.scrollY - window.innerHeight + 70),
  );
  for (let step = 0; step < 30; step += 1) {
    const currentScroll = await page.evaluate(() => window.scrollY);
    if (currentScroll >= targetScroll - 20) break;
    await humanWheel(page, Math.min(460, targetScroll - currentScroll), 4);
    await pause(page, 260);
  }
  await pause(page, 1200);
}

/**
 * Shows off Step 1's color-coded spreadsheet preview of the apex takeoff sample: centers the
 * Excel-style grid, glides to the highlighted P-08 unit-cost cell, sweeps across the tinted
 * columns and scrolls down through the colored section bands (settings, labor roles, line items,
 * misc costs, included/excluded bid boundaries) before the file is uploaded to the AI.
 */
async function showSampleSpreadsheetPreview(page: Page): Promise<void> {
  const preview = page.getByTestId('sample-spreadsheet-preview');
  await preview.getByRole('heading', { name: 'Sample spreadsheet preview', exact: true }).waitFor({
    timeout: 20000,
  });
  // Center the preview so the whole grid and its spreadsheet chrome sit in the frame.
  await preview.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await pause(page, 700);

  const scroller = preview.getByTestId('sample-spreadsheet-scroller');
  const grid = scroller.locator('table');
  // Park the cursor over the grid's visible area so wheel events scroll the sheet, not the page.
  await glide(page, scroller);
  await pause(page, 500);

  const selectedCell = grid.locator('[data-selected-cell]');
  if ((await selectedCell.count()) > 0) {
    // Gliding to the ringed cell pans the sheet to it and reveals the name box / formula bar.
    await glide(page, selectedCell.first());
    await pause(page, 1100);
  }

  // Down through the tinted takeoff rows, then across to the cost, role and hours columns.
  await humanWheel(page, 240, 6);
  await pause(page, 900);
  await humanWheel(page, 240, 6);
  await pause(page, 900);
  await scrollSpreadsheetHorizontally(page, scroller, 520, 8);
  await pause(page, 1100);

  // Back to column A and on to the Included / Excluded bid-boundary chips.
  await scrollSpreadsheetHorizontally(page, scroller, -520, 6);
  for (let step = 0; step < 4; step += 1) {
    await humanWheel(page, 320, 4);
    await pause(page, 320);
  }
  await pause(page, 1200);
  // Return the grid to the top so the review modal opens over a settled sheet.
  for (let step = 0; step < 6; step += 1) {
    await humanWheel(page, -320, 4);
    await pause(page, 220);
  }
  await pause(page, 500);
}

async function recordDemo(): Promise<{ videoPath: string; marks: Record<string, number> }> {
  // Resolve the Infisical-managed credential before launching anything.
  const demoPassword = requireDemoPassword();
  fs.mkdirSync(RAW_DIR, { recursive: true });

  const browser = await chromium.launch();
  const session = await prepareDemoSession(browser, demoPassword).catch(async (error) => {
    await browser.close();
    throw error;
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 2,
    recordVideo: { dir: RAW_DIR, size: { width: 1280, height: 720 } },
    colorScheme: 'light',
    locale: 'en-US',
    storageState: session.storageState,
  });
  await context.addInitScript({ content: CURSOR_SCRIPT });
  const page = await context.newPage();
  const video = page.video();
  cursorPoint = { x: 640, y: 360 };

  const startedAt = Date.now();
  const marks: Record<string, number> = {};
  const mark = (name: string) => {
    marks[name] = Number(((Date.now() - startedAt) / 1000).toFixed(2));
    console.log(`[demo] ${marks[name].toFixed(2)}s  ${name}`);
  };
  mark('recording-start');

  let failure: unknown = null;
  try {
    // 1. Authentication happened off-camera. Open directly on an empty dashboard.
    await page.goto(`${BASE_URL}${session.dashboardPath}`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Estimates & Projects', exact: true }).waitFor({ timeout: 30000 });
    await page.getByRole('heading', { name: 'No takeoff projects yet', exact: true }).waitFor({ timeout: 30000 });
    await cleanUi(page);
    await pause(page, 1200);
    mark('dashboard-ready');
    await page.screenshot({ path: path.join(RAW_DIR, 'preflight-dashboard.png') });
    await pause(page, 900);

    await humanClick(page, page.getByRole('button', { name: 'New Takeoff', exact: true }));

    // 2. Start with the AI import option, never the deterministic parser route, then show off the
    //    color-coded spreadsheet preview of the apex takeoff sample before uploading the file.
    await page.getByRole('heading', { name: 'Import Your Takeoff', exact: true }).waitFor({ timeout: 30000 });
    mark('upload-ready');
    await pause(page, 1000);

    const aiOption = page.getByRole('button', { name: /Import with AI/ }).first();
    await aiOption.waitFor({ timeout: 15000 });
    if (await aiOption.isDisabled()) {
      throw new Error((await aiOption.getAttribute('title')) || 'The AI import option is unavailable.');
    }
    await humanClick(page, aiOption);
    mark('ai-selected');

    await showSampleSpreadsheetPreview(page);
    mark('sample-previewed');

    await glide(page, page.getByText('Drag & drop your CSV or Excel file here', { exact: false }));
    await pause(page, 500);
    await page.locator('input[type="file"]').first().setInputFiles(SAMPLE_FILE);
    mark('file-selected');

    // The AI runs on opening the mapping review. Never fall back to the regular parser.
    await page.getByRole('heading', { name: 'Review AI Parsed Takeoff', exact: true }).waitFor({ timeout: 30000 });
    const aiResult = await waitForAny(page, [
      { label: 'ready', locator: page.getByText('AI configuration ready', { exact: true }) },
      { label: 'failed', locator: page.getByText('The AI could not parse this sheet', { exact: true }) },
    ], 120000);
    if (aiResult !== 'ready') throw new Error('The AI mapping service could not configure the demo takeoff.');
    mark('ai-ready');
    await pause(page, 1400);
    await humanClick(page, page.getByRole('button', { name: 'Confirm & Import Takeoff', exact: true }));
    await page.getByRole('heading', { name: 'Edit & Review Takeoff', exact: true }).waitFor({ timeout: 30000 });
    mark('edit-ready');
    await pause(page, 1200);

    // 4. Wait for the first autosave, then prove the rename reached both UI and server.
    await page.waitForURL(/\/takeoff\/[^/]+\/edit/, { timeout: 30000 });
    await page.getByText(/^Saved /).first().waitFor({ timeout: 30000 });
    await humanClick(page, page.getByTitle('Click to rename project'));
    const nameInput = page.getByLabel('Project name', { exact: true });
    await nameInput.waitFor({ timeout: 10000 });
    await nameInput.fill('');
    await nameInput.pressSequentially(DEMO_PROJECT_NAME, { delay: 50 });
    await pause(page, 400);
    const renameResponsePromise = page.waitForResponse((response) =>
      response.request().method() === 'PUT' &&
      /\/api\/projects\/[^/]+$/.test(new URL(response.url()).pathname) &&
      Boolean(response.request().postData()?.includes(DEMO_PROJECT_NAME)),
    { timeout: 15000 });
    await humanClick(page, page.getByRole('button', { name: 'Save project name', exact: true }));
    const renameResponse = await renameResponsePromise;
    if (!renameResponse.ok()) throw new Error(`Project rename failed with HTTP ${renameResponse.status()}.`);
    const renameBody = await renameResponse.json();
    if (renameBody.project?.name !== DEMO_PROJECT_NAME) throw new Error('The server did not persist the new project name.');
    await page.getByText(DEMO_PROJECT_NAME, { exact: true }).first().waitFor({ timeout: 10000 });
    mark('project-renamed');
    await page.screenshot({ path: path.join(RAW_DIR, 'project-renamed.png') });

    await glide(page, page.locator('table').first());
    await humanWheel(page, 320, 4);
    await pause(page, 700);
    // The apex sheet drives the grid's columns, so the cost column is matched by its header label
    // ("Unit_Mat_Cost" / "Unit Mat Cost") with a generic cost/rate/price fallback. Numeric grid
    // cells are `input[type=number]` (role spinbutton) and each header also carries a "Column
    // options" button whose label repeats the column name, so target editable cells by role only.
    const gridTable = page.getByRole('table', { name: /Takeoff line items/i });
    const priceInput = await firstVisible([
      gridTable.getByRole('spinbutton', { name: /unit[_ ]?mat(?:erial)?[_ ]?cost/i }),
      gridTable.getByRole('textbox', { name: /unit[_ ]?mat(?:erial)?[_ ]?cost/i }),
      gridTable.getByRole('spinbutton', { name: /material/i }),
      gridTable.getByRole('textbox', { name: /material/i }),
      gridTable.getByRole('spinbutton', { name: /cost|rate|price/i }),
      gridTable.getByRole('textbox', { name: /cost|rate|price/i }),
    ]);
    await humanType(page, priceInput, '27.50');
    await priceInput.press('Enter');
    await pause(page, 1300);
    mark('price-edited');

    // 5. Change another estimating option in the Pricing & Markup drawer.
    await humanClick(page, page.getByRole('button', { name: 'Pricing & Markup', exact: true }));
    const drawer = page.locator('aside').filter({
      has: page.getByRole('heading', { name: 'Pricing & Markup Settings', exact: true }),
    });
    await drawer.getByRole('heading', { name: 'Pricing & Markup Settings', exact: true }).waitFor({ timeout: 10000 });
    await pause(page, 900);
    await humanType(page, drawer.getByLabel('Overhead', { exact: true }), '12');
    await pause(page, 700);
    await humanClick(page, drawer.getByRole('button', { name: 'Close', exact: true }));
    await pause(page, 1200);
    mark('rates-updated');

    // Add two scope boundaries, then demonstrate both exclusion and inclusion changes.
    await humanClick(page, page.getByRole('button', { name: 'Manage Scope', exact: true }));
    await page.getByLabel('New scope item title', { exact: true }).waitFor({ timeout: 10000 });
    await pause(page, 700);
    const scopeTitle = page.getByLabel('New scope item title', { exact: true });
    const scopeDescription = page.getByLabel('New scope item description', { exact: true });
    const scopeCategory = page.getByLabel('Category', { exact: true });
    const addScopeItem = async (title: string, description: string) => {
      await humanType(page, scopeTitle, title);
      await humanType(page, scopeDescription, description);
      await humanClick(page, scopeCategory);
      await scopeCategory.selectOption('site');
      await humanClick(page, page.getByRole('button', { name: /Add Item/ }));
      await page.getByText(title, { exact: true }).waitFor({ timeout: 10000 });
      await pause(page, 500);
    };
    const exclusionTitle = 'Owner-supplied traffic control';
    const inclusionTitle = 'Material testing and compaction reports';
    await addScopeItem(exclusionTitle, 'Owner provides and maintains all traffic-control signage and flagging.');
    const exclusionRow = page.getByText(exclusionTitle, { exact: true }).locator('xpath=ancestor::div[3]');
    await humanClick(page, exclusionRow.getByRole('button', { name: 'Exclude', exact: true }));
    await pause(page, 600);
    await addScopeItem(inclusionTitle, 'Contractor includes material testing and final compaction reports.');
    const inclusionRow = page.getByText(inclusionTitle, { exact: true }).locator('xpath=ancestor::div[3]');
    await humanClick(page, inclusionRow.getByRole('button', { name: 'Exclude', exact: true }));
    await pause(page, 450);
    await humanClick(page, inclusionRow.getByRole('button', { name: 'Include', exact: true }));
    await pause(page, 2200);
    await page.getByText(/^Saved /).first().waitFor({ timeout: 20000 });
    mark('scope-updated');
    await page.screenshot({ path: path.join(RAW_DIR, 'scope-updated.png') });

    // 6. Results: read the cost summary and switch between internal and client views.
    await humanClick(page, page.getByRole('button', { name: 'Calculate & Generate Proposal', exact: true }));
    await page.getByRole('heading', { name: 'Internal Cost Breakdown', exact: true }).waitFor({ timeout: 30000 });
    mark('results-ready');
    await pause(page, 1300);
    await glide(page, page.getByText('Final Bid Amount', { exact: true }));
    await pause(page, 1800);
    await humanClick(page, page.getByRole('button', { name: 'Client Proposal', exact: true }));
    await page.getByRole('heading', { name: 'Client Proposal', exact: true }).waitFor({ timeout: 15000 });
    await pause(page, 1400);
    await humanClick(page, page.getByRole('button', { name: 'Internal Cost Breakdown', exact: true }));
    await pause(page, 900);
    mark('results-toggled');

    // 7. Select a layout, scroll through all remaining options and the full live document.
    await humanClick(page, page.getByRole('button', { name: 'Print & Export Formats', exact: true }));
    await page.getByRole('heading', { name: /Export & Print Center/ }).waitFor({ timeout: 30000 });
    mark('export-ready');
    await pause(page, 1000);
    await glide(page, page.getByRole('button', { name: /Internal Cost Estimate/ }).first());
    await pause(page, 500);
    await glide(page, page.getByRole('button', { name: /Standard Client Proposal/ }).first());
    await pause(page, 500);
    await humanClick(page, page.getByRole('button', { name: /Executive Proposal/ }).first());
    mark('layout-selected');
    await pause(page, 800);
    await scrollThroughExportPreview(page);
    await page.screenshot({ path: path.join(RAW_DIR, 'export-preview-bottom.png') });
    mark('export-previewed');
    await humanClick(page, page.getByRole('link', { name: /Back to Results/ }));
    await page.getByRole('heading', { name: 'Internal Cost Breakdown', exact: true }).waitFor({ timeout: 30000 });
    await pause(page, 900);
    mark('results-returned');

    // 8. Open the proposal sender, address it, send it, and wait for real success.
    await humanClick(page, page.getByRole('button', { name: 'Share Client Link & E-Sign', exact: true }));
    await page.getByRole('heading', { name: 'Client Proposal Portal Link', exact: true }).waitFor({ timeout: 30000 });
    mark('proposal-sender-open');
    await pause(page, 900);
    const publicShareInput = page.getByLabel('Public proposal link', { exact: true });
    const publicShareUrl = await publicShareInput.inputValue();
    if (!publicShareUrl) throw new Error('The proposal sender did not generate a public link.');
    await humanType(page, page.getByLabel('Client Name / Attention', { exact: true }), DEMO_CLIENT_NAME);
    await humanType(page, page.getByLabel('Client Email Address *', { exact: true }), DEMO_CLIENT_EMAIL);
    await pause(page, 500);
    const sendResponsePromise = page.waitForResponse((response) =>
      response.request().method() === 'POST' && /\/api\/proposals\/send-email$/.test(new URL(response.url()).pathname),
    { timeout: 45000 });
    await humanClick(page, page.getByRole('button', { name: 'Send Proposal & Lock Project', exact: true }));
    const sendResponse = await sendResponsePromise;
    if (!sendResponse.ok()) throw new Error(`Proposal sending failed with HTTP ${sendResponse.status()}.`);
    await page.getByText(/Proposal invitation successfully sent/).waitFor({ timeout: 15000 });
    mark('proposal-sent');
    await pause(page, 1400);
    await page.screenshot({ path: path.join(RAW_DIR, 'proposal-sent.png') });
    await humanClick(page, page.getByRole('button', { name: 'Done', exact: true }));

    // Show the client-facing proposal page, then go back to the contractor's results.
    const localPublicUrl = `${BASE_URL}${new URL(publicShareUrl).pathname}`;
    await page.goto(localPublicUrl, { waitUntil: 'domcontentloaded' });
    await page.getByText(DEMO_PROJECT_NAME, { exact: true }).first().waitFor({ timeout: 30000 });
    await cleanUi(page);
    mark('client-portal-shown');
    await pause(page, 1300);
    await humanWheel(page, 560, 5);
    await pause(page, 700);
    await humanWheel(page, 560, 5);
    await pause(page, 1000);
    await page.screenshot({ path: path.join(RAW_DIR, 'client-portal.png') });
    await page.goBack({ waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Internal Cost Breakdown', exact: true }).waitFor({ timeout: 30000 });
    mark('client-portal-returned');
    await pause(page, 800);

    // 9. Closing frame: the renamed, submitted project is the only dashboard card.
    await humanClick(page, page.getByRole('link', { name: 'Back to Projects Dashboard', exact: true }));
    await page.getByRole('heading', { name: 'Estimates & Projects', exact: true }).waitFor({ timeout: 30000 });
    await page.getByText(DEMO_PROJECT_NAME, { exact: true }).first().waitFor({ timeout: 15000 });
    await page.getByText('Submitted', { exact: true }).first().waitFor({ timeout: 10000 });
    mark('dashboard-returned');
    await pause(page, 1500);
    await glide(page, page.getByText('Total Bid Amount', { exact: true }).first());
    await pause(page, 1000);
    await page.screenshot({ path: path.join(RAW_DIR, 'dashboard-returned.png') });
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

