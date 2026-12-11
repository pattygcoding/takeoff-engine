import { lazy, Suspense, useState, useEffect, useRef } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';

// Core Shared Components
import UpgradeModal from '@/core/components/billing/UpgradeModal';
import AppFooter from '@/core/components/shared/AppFooter';
import AppHeader from '@/core/components/shared/AppHeader';
import ErrorBoundary from '@/core/components/shared/ErrorBoundary';
import NotFoundPage from '@/core/components/shared/NotFoundPage';

// Core Context & Providers
import { AuthProvider, useAuth } from '@/core/components/context/AuthContext';
import { ModalProvider } from '@/core/components/context/ModalContext';
import { I18nProvider, useTranslation } from '@/core/components/context/I18nContext';
import { ThemeProvider } from '@/core/components/context/ThemeContext';
import { PricingProvider } from '@/core/components/context/PricingContext';

// Product Routes (Decoupled Domain Layer)
import { renderProductRoutes } from '@/product/routes/ProductRoutes';
import { PENDING_INVITE_KEY } from '@/core/lib/auth/organizations';
import { isClientProposalPath, isPublicLandingPath } from '@/core/lib/shared/publicRoutes';
import { hasFullAccess, remainingTrialCredits } from '@/core/lib/billing/entitlements';

/** Where a freshly signed-in user lands: a pending team invitation wins over their workspace. */
function postLoginPath(username: string) {
  const pendingInvite = sessionStorage.getItem(PENDING_INVITE_KEY);
  return pendingInvite ? `/accept-invite?token=${encodeURIComponent(pendingInvite)}` : `/${username}`;
}

// Route-level pages are code-split so each route only downloads what it renders.
const AccountSettings = lazy(() => import('@/core/components/auth/AccountSettings'));
const LoginPage = lazy(() => import('@/core/components/auth/LoginPage'));
const PlanOnboardingPage = lazy(() => import('@/core/components/billing/PlanOnboardingPage'));
const AcceptInvitePage = lazy(() => import('@/core/components/auth/AcceptInvitePage'));
const LandingPage = lazy(() => import('@/core/components/landing/LandingPage'));
const PricingPage = lazy(() => import('@/core/components/landing/PricingPage'));
const AdminPortal = lazy(() => import('@/core/components/admin/AdminPortal'));
const UsagePolicyPage = lazy(() => import('@/core/components/legal/UsagePolicyPage'));
const LegalDisclaimerPage = lazy(() => import('@/core/components/legal/LegalDisclaimerPage'));
const PrivacyPolicyPage = lazy(() => import('@/core/components/legal/PrivacyPolicyPage'));
const RefundPolicyPage = lazy(() => import('@/core/components/legal/RefundPolicyPage'));
const TermsOfServicePage = lazy(() => import('@/core/components/legal/TermsOfServicePage'));
const AccessibilityPage = lazy(() => import('@/core/components/legal/AccessibilityPage'));

/** Every application route; auth gates are applied per route. */
function AppRoutes() {
  const { user, isAuthenticated } = useAuth();
  // Where a signed-in visitor belongs: their workspace, or the invitation they still have pending.
  const signedInPath = user?.username ? postLoginPath(user.username) : null;

  return (
    <Routes>
      {/* Core Auth & Onboarding Routes */}
      <Route
        path="/login"
        element={
          signedInPath ? (
            <Navigate to={signedInPath} replace />
          ) : (
            <LoginPage initialView="login" />
          )
        }
      />
      <Route path="/register" element={<LoginPage initialView="register" />} />
      <Route
        path="/onboarding"
        element={
          isAuthenticated ? (
            <PlanOnboardingPage />
          ) : (
            <Navigate to="/register" replace />
          )
        }
      />
      <Route
        path="/forgot-password"
        element={
          signedInPath ? (
            <Navigate to={signedInPath} replace />
          ) : (
            <LoginPage initialView="forgot" />
          )
        }
      />
      <Route path="/accept-invite" element={<AcceptInvitePage />} />

      {/* Core Landing Page */}
      <Route path="/home" element={<LandingPage />} />

      {/* Standalone public pricing page (the landing page keeps its own #pricing section) */}
      <Route path="/pricing" element={<PricingPage />} />

      {/* Core Super-Admin Portal */}
      <Route
        path="/admin"
        element={
          isAuthenticated && user?.role === 'admin' ? (
            <AdminPortal />
          ) : (
            <Navigate to="/" replace />
          )
        }
      />

      {/* Core Terms, Privacy, Refund, Legal & Policy Pages */}
      <Route path="/terms" element={<TermsOfServicePage />} />
      <Route path="/accessibility" element={<AccessibilityPage />} />
      <Route path="/terms-of-service" element={<TermsOfServicePage />} />
      <Route path="/privacy" element={<PrivacyPolicyPage />} />
      <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
      <Route path="/refund" element={<RefundPolicyPage />} />
      <Route path="/refund-policy" element={<RefundPolicyPage />} />
      <Route path="/policy" element={<UsagePolicyPage />} />
      <Route path="/acceptable-use" element={<UsagePolicyPage />} />
      <Route path="/disclaimer" element={<LegalDisclaimerPage />} />
      <Route path="/legal-disclaimer" element={<LegalDisclaimerPage />} />

      {/* User Scoped Core Settings & Legal Wrappers */}
      <Route path="/:username/terms" element={<TermsOfServicePage />} />
      <Route path="/:username/privacy" element={<PrivacyPolicyPage />} />
      <Route path="/:username/refund" element={<RefundPolicyPage />} />
      <Route path="/:username/acceptable-use" element={<UsagePolicyPage />} />
      <Route path="/:username/disclaimer" element={<LegalDisclaimerPage />} />
      <Route
        path="/:username/settings"
        element={
          isAuthenticated ? (
            <AccountSettings />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />

      {/* Product-Specific Routes (Decoupled Domain Layer) */}
      {renderProductRoutes(isAuthenticated)}

      {/* Core Root Route & Fallback */}
      <Route
        path="/"
        element={
          signedInPath ? (
            <Navigate to={signedInPath} replace />
          ) : (
            <LandingPage />
          )
        }
      />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

/** Moves focus to the page heading so keyboard users are not left behind after a route change. */
function focusMainHeading(content: HTMLElement): () => void {
  const focusTarget = (target: HTMLElement) => {
    target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  };

  const heading = content.querySelector('h1');
  if (heading) {
    focusTarget(heading);
    return () => {};
  }

  // Lazy routes show the Suspense fallback first; move focus to the heading once the page mounts.
  focusTarget(content);
  const observer = new MutationObserver(() => {
    const mountedHeading = content.querySelector('h1');
    if (!mountedHeading) return;
    observer.disconnect();
    if (document.activeElement !== content && document.activeElement !== document.body) return;
    focusTarget(mountedHeading);
  });
  observer.observe(content, { childList: true, subtree: true });
  const timeout = setTimeout(() => observer.disconnect(), 10000);
  return () => {
    observer.disconnect();
    clearTimeout(timeout);
  };
}

function AppContent() {
  const { user, isAuthenticated, loading } = useAuth();
  const { t } = useTranslation();
  const [showAutoUpgradeModal, setShowAutoUpgradeModal] = useState(false);
  const location = useLocation();
  const previousPath = useRef(location.pathname);

  useEffect(() => {
    if (loading || previousPath.current === location.pathname) return;
    previousPath.current = location.pathname;
    window.scrollTo({ top: 0, behavior: 'instant' });
    const content = document.getElementById('main-content');
    return content ? focusMainHeading(content) : undefined;
  }, [location.pathname, loading]);

  const isExempt = hasFullAccess(user);

  // Automatically prompt free users with 0 credits to upgrade when they log in / view the app
  useEffect(() => {
    if (!loading && isAuthenticated && !isExempt && remainingTrialCredits(user) <= 0) {
      setShowAutoUpgradeModal(true);
    }
  }, [loading, isAuthenticated, user?.id, user?.trial_uses_remaining, isExempt]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--lp-paper)] flex items-center justify-center">
        <output className="text-[var(--lp-muted)] font-medium animate-pulse">{t('core.accessibility.loading')}</output>
      </div>
    );
  }

  // The landing page and client proposals render their own top banner and footer; the app shell must
  // not add a second one (see publicRoutes for the trailing-slash caveat of the prerendered /home).
  const isPublicLandingOrProposal =
    isPublicLandingPath(location.pathname, isAuthenticated) || isClientProposalPath(location.pathname);

  return (
    <div className="min-h-screen bg-[var(--lp-paper)] text-[var(--lp-ink)] transition-colors duration-200">
      <a
        href="#main-content"
        className="skip-link no-print"
        onClick={(event) => {
          event.preventDefault();
          const content = document.getElementById('main-content');
          const target = content?.querySelector('h1') || content;
          target?.setAttribute('tabindex', '-1');
          target?.focus();
        }}
      >
        {t('core.accessibility.skipToContent')}
      </a>
      {!isPublicLandingOrProposal && <AppHeader />}

      <main id="main-content" tabIndex={-1}>
      <Suspense
        fallback={
          <div className="min-h-[50vh] flex items-center justify-center">
            <output className="text-[var(--lp-muted)] font-medium animate-pulse">{t('core.accessibility.loading')}</output>
          </div>
        }
      >
        <AppRoutes />
      </Suspense>
      </main>

      {/* Persistent Global Application Footer */}
      <AppFooter />

      {/* Global Out of Credits Upgrade Modal Prompt */}
      <UpgradeModal
        isOpen={showAutoUpgradeModal}
        onClose={() => setShowAutoUpgradeModal(false)}
      />
    </div>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <I18nProvider>
          <PricingProvider>
          <AuthProvider>
            <ModalProvider>
              <AppContent />
            </ModalProvider>
          </AuthProvider>
          </PricingProvider>
        </I18nProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
