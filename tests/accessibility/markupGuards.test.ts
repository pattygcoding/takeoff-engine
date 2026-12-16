import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Structural guards for the accessibility patterns the application relies on. They complement the
 * form-control scanner and the browser axe suites: a dialog rendered without the shared primitive,
 * a table header without `scope`, or a page without an `h1` is caught here before it ships.
 */
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function getSourceFiles(directory: string, extension: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return getSourceFiles(entryPath, extension);
    return entry.name.endsWith(extension) ? [path.relative(projectRoot, entryPath).replaceAll('\\', '/')] : [];
  });
}

const read = (relativePath: string) => readFileSync(path.join(projectRoot, relativePath), 'utf8');

const srcTsx = () => getSourceFiles(path.join(projectRoot, 'src'), '.tsx');

describe('Modal dialogs use a shared accessible primitive', () => {
  it('every fixed full-screen overlay sits in a component that traps focus and restores it', () => {
    const offenders = srcTsx().filter((file) => {
      const source = read(file);
      if (!/fixed inset-0/.test(source)) return false;
      // Either the native <dialog> wrapper (AccessibleDialog) or the ARIA-dialog focus hook.
      return !/AccessibleDialog/.test(source) && !/useModalDialog/.test(source);
    });

    assert.deepEqual(offenders, []);
  });

  it('the native dialog primitive closes on Escape and restores the previously focused control', () => {
    const source = read('src/core/components/shared/AccessibleDialog.tsx');
    assert.match(source, /showModal\(\)/);
    assert.match(source, /onCancel=/);
    assert.match(source, /previousFocus\?\.isConnected/);
    assert.match(source, /previousFocus\.focus/);
  });

  it('the Paddle-compatible hook traps Tab, closes on Escape and restores focus', () => {
    const source = read('src/core/lib/shared/useModalDialog.ts');
    assert.match(source, /event\.key === 'Escape'/);
    assert.match(source, /event\.key !== 'Tab'/);
    assert.match(source, /previousFocus\.focus/);
  });
});

describe('Tables declare header associations', () => {
  it('every <th> in the frontend declares a scope', () => {
    const offenders: string[] = [];
    for (const file of srcTsx()) {
      const source = read(file);
      for (const match of source.matchAll(/<th\b[^>]*>/g)) {
        if (!/\bscope=/.test(match[0])) {
          offenders.push(`${file}:${source.slice(0, match.index).split('\n').length}`);
        }
      }
    }
    assert.deepEqual(offenders, []);
  });
});

describe('Route pages have a top-level heading', () => {
  const ROUTE_COMPONENTS = [
    'src/core/components/admin/AdminPortal.tsx',
    'src/core/components/auth/AccountSettings.tsx',
    'src/core/components/auth/AcceptInvitePage.tsx',
    'src/core/components/auth/LoginPage.tsx',
    'src/core/components/billing/PlanOnboardingPage.tsx',
    'src/core/components/landing/LandingPage.tsx',
    'src/core/components/landing/PricingPage.tsx',
    'src/core/components/legal/AccessibilityPage.tsx',
    'src/core/components/legal/LegalDisclaimerPage.tsx',
    'src/core/components/legal/PrivacyPolicyPage.tsx',
    'src/core/components/legal/RefundPolicyPage.tsx',
    'src/core/components/legal/TermsOfServicePage.tsx',
    'src/core/components/legal/UsagePolicyPage.tsx',
    'src/core/components/shared/NotFoundPage.tsx',
    'src/product/components/ClientGuidePage.tsx',
    'src/product/components/ClientProposalView.tsx',
    'src/product/components/EditStep.tsx',
    'src/product/components/ExportHubPage.tsx',
    'src/product/components/ProjectDashboard.tsx',
    'src/product/components/ResultsStep.tsx',
    'src/product/components/UploadStep.tsx',
  ];

  for (const file of ROUTE_COMPONENTS) {
    it(`${file} renders an h1`, () => {
      assert.match(read(file), /<h1[\s>]/, `${file} is a routed page and needs a level-one heading`);
    });
  }
});

describe('Drag-only interactions have a keyboard equivalent', () => {
  it('the takeoff grid column resize handle is focusable and responds to arrow keys', () => {
    const source = read('src/product/components/TakeoffGrid.tsx');
    assert.match(source, /role="separator"/);
    assert.match(source, /tabIndex=\{0\}/);
    assert.match(source, /aria-valuenow=/);
    assert.match(source, /resizeColumnByKey/);
    assert.match(source, /event\.key === 'ArrowLeft'/);
    assert.match(source, /event\.key === 'ArrowRight'/);
  });
});

describe('Global focus styling stays visible', () => {
  it('index.css keeps a visible :focus-visible ring and a reduced-motion reset', () => {
    const source = read('src/index.css');
    assert.match(source, /:focus-visible\s*\{[^}]*outline:\s*3px solid/);
    assert.match(source, /@media \(prefers-reduced-motion: reduce\)/);
    assert.match(source, /\.accessible-dialog--drawer\[open\]/);
  });
});
