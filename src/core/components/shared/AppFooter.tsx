import React from 'react';
import { PAGE_CONTAINER_CLASS } from '@/core/constants/layout.constants';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from '@/core/components/context/I18nContext';
import { useAuth } from '@/core/components/context/AuthContext';
import { isClientProposalPath, isPublicLandingPath } from '@/core/lib/shared/publicRoutes';
import { APP_VERSION } from '@/core/constants/appVersion.constants';
import BrandMark from '@/core/components/shared/BrandMark';

export default function AppFooter() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const { isAuthenticated, user } = useAuth();

  // If on client proposal view, skip global footer (proposal has dedicated client-facing footer)
  if (isClientProposalPath(location.pathname)) {
    return null;
  }

  // The public landing page renders its own full-width footer (see publicRoutes for the
  // trailing-slash caveat of the prerendered /home).
  if (isPublicLandingPath(location.pathname, isAuthenticated)) {
    return null;
  }

  return (
    <footer
      className="no-print border-t transition-colors text-xs py-10 bg-slate-900 border-slate-800 text-slate-400 mt-auto"
    >
      <div className={PAGE_CONTAINER_CLASS}>
        {/* Main Multi-Column Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-8 pb-8 border-b border-slate-800">
          {/* Col 1: Brand & Description */}
          <div className="space-y-3 md:col-span-1">
            <div className="flex items-center gap-2">
              <BrandMark variant="on-dark" className="h-6 w-6 text-white" />
              <span className="font-extrabold text-base tracking-tight text-white">
                {t('core.footer.brandName')}
              </span>
            </div>
            <p className="text-[12px] text-slate-400 leading-relaxed">
              {t('core.footer.tagline', 'Automated Construction Estimating, Takeoffs & Bidding Platform for Contractors.')}
            </p>
            <div className="pt-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-800 text-[11px] font-semibold text-slate-300 border border-slate-700">
                Payments by Paddle (PCI-DSS Compliant MoR)
              </span>
            </div>
          </div>

          {/* Col 2: Navigation & Product */}
          <div className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              {t('core.footer.productCol', 'Product')}
            </h2>
            <ul className="space-y-2 text-xs">
              <li>
                <button
                  type="button"
                  onClick={() => {
                    if (isAuthenticated && user?.username) {
                      navigate(`/${user.username}`);
                    } else {
                      navigate('/home');
                    }
                  }}
                  className="hover:text-white transition cursor-pointer"
                >
                  {isAuthenticated ? t('core.footer.dashboard') : t('core.footer.home')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/guide')}
                  className="hover:text-white transition cursor-pointer"
                >
                  {t('core.footer.documentation')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    // Signed-in users get the in-app plan chooser; visitors get the public page.
                    navigate(isAuthenticated ? '/onboarding' : '/pricing');
                  }}
                  className="hover:text-white transition cursor-pointer"
                >
                  {t('core.footer.pricing', 'Pricing & Plans')}
                </button>
              </li>
            </ul>
          </div>

          {/* Col 3: Legal & Compliance (Required by Paddle) */}
          <div className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              {t('core.footer.legalCol', 'Legal & Policies')}
            </h2>
            <ul className="space-y-2 text-xs">
              <li>
                <Link to="/accessibility" className="inline-block py-1 underline hover:text-white transition">
                  {t('core.accessibility.statement.title')}
                </Link>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/terms')}
                  className="hover:text-white transition cursor-pointer"
                >
                  {t('core.footer.termsOfService', 'Terms of Service')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/privacy')}
                  className="hover:text-white transition cursor-pointer"
                >
                  {t('core.footer.privacyPolicy', 'Privacy Policy')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/refund')}
                  className="hover:text-white transition cursor-pointer"
                >
                  {t('core.footer.refundPolicy', 'Refund & Cancellation Policy')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/acceptable-use')}
                  className="hover:text-white transition cursor-pointer"
                >
                  {t('core.footer.acceptableUsePolicy')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/disclaimer')}
                  className="text-amber-400 hover:text-amber-300 hover:underline transition cursor-pointer"
                >
                  {t('core.footer.legalDisclaimer')}
                </button>
              </li>
            </ul>
          </div>

          {/* Col 4: Contact & Merchant of Record Notice */}
          <div className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              {t('core.footer.contactCol', 'Contact & Inquiries')}
            </h2>
            <p className="text-xs text-slate-400">
              {t('core.footer.supportEmailLabel', 'Contact Support:')}
            </p>
            <a
              href="mailto:contact@takeoffengine.com"
              className="inline-block text-xs font-bold text-blue-400 hover:text-blue-300 hover:underline transition"
            >
              contact@takeoffengine.com
            </a>
            <p className="text-[11px] text-slate-400 leading-normal pt-1">
              {t('core.footer.merchantOfRecordNotice', 'Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders.')}
            </p>
          </div>
        </div>

        {/* Bottom Copyright Bar */}
        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left text-[11px] text-slate-400">
          <p>{t('core.footer.copyright', { year: new Date().getFullYear() })}</p>
          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2">
            <span
              className="inline-flex items-center rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-slate-300"
              aria-label={`${t('core.footer.versionLabel', 'Build version')}: ${APP_VERSION}`}
            >
              {APP_VERSION}
            </span>
            <p className="text-slate-400">
              Powered by Takeoff Engine • Merchant of Record: Paddle.com
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}

