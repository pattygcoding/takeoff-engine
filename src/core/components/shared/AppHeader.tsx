import { Link, useNavigate } from 'react-router-dom';
import { Globe } from 'lucide-react';
import UserMenu from '@/core/components/auth/UserMenu';
import LanguageSelector from '@/core/components/shared/LanguageSelector';
import InteractiveHoverButton from '@/core/components/shared/InteractiveHoverButton';
import ThemeToggle from '@/core/components/shared/ThemeToggle';
import { useAuth } from '@/core/components/context/AuthContext';
import { useTranslation } from '@/core/components/context/I18nContext';
import { useAccountCreationDisabled } from '@/core/components/context/PricingContext';

/** The brand mark: an ink square with the accent square tucked into its bottom-right corner. */
function LogoMark() {
  return (
    <span aria-hidden="true" className="relative h-[26px] w-[26px] shrink-0 bg-[var(--lp-ink)]">
      <span className="absolute bottom-0 right-0 h-[11px] w-[11px] bg-[var(--lp-accent)]" />
    </span>
  );
}

/**
 * Signed-in app shell header.
 *
 * It deliberately borrows the landing page's editorial chrome instead of the product's rounded
 * cards — a 2px ink rule, 36px square controls and the shared --lp-* palette — so moving between
 * the marketing site and the app never looks like two different products. The container mirrors
 * the app footer and page width (`max-w-6xl` + `px-4`) so the brand and every control line up with
 * the content underneath.
 */
export default function AppHeader() {
  const { user, isAuthenticated } = useAuth();
  const { t } = useTranslation();
  const accountCreationDisabled = useAccountCreationDisabled();
  const navigate = useNavigate();
  const brandPath = isAuthenticated && user?.username ? `/${user.username}` : '/home';
  const publicSiteLabel = t('core.appHeader.publicSite', 'Open the public site & free calculator');

  return (
    <header className="no-print border-b-2 border-[var(--lp-ink)] bg-[var(--lp-paper)] text-[var(--lp-ink)] transition-colors duration-200">
      <div className="mx-auto flex h-[60px] max-w-6xl items-center gap-2 px-4 sm:h-[68px] sm:gap-4">
        {/* Brand block: wordmark, the product descriptor and the language switch share the left side. */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Link to={brandPath} className="flex min-w-0 items-center gap-2 font-extrabold tracking-[-0.02em] sm:gap-2.5">
            <LogoMark />
            <span className="truncate text-[14px] sm:text-[17px]">
              {t('core.footer.brandName', 'Takeoff Engine')}
            </span>
          </Link>

          <span aria-hidden="true" className="hidden h-4 w-px shrink-0 bg-[var(--lp-rule)] sm:block" />

          {/* Product descriptor, kept on wide screens only so the controls always have room. */}
          <p className="hidden shrink-0 text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--lp-muted)] xl:block">
            {t('core.appHeader.tagline', 'Construction Estimating')}
          </p>

          <div className="hidden sm:block">
            <LanguageSelector variant="landing" />
          </div>
        </div>

        <div className="ml-auto flex min-w-0 items-center gap-2 sm:gap-2.5">
          {/* Hidden on the narrowest phones, where the Sign Up label needs the width. */}
          <div className="hidden min-[380px]:block">
            <ThemeToggle variant="landing" />
          </div>

          <button
            type="button"
            onClick={() => navigate('/home')}
            aria-label={publicSiteLabel}
            title={publicSiteLabel}
            className="hidden h-9 w-9 cursor-pointer items-center justify-center border border-[var(--lp-ink)] bg-transparent text-[var(--lp-ink)] transition-colors hover:bg-[var(--lp-ink)] hover:text-[var(--lp-paper)] sm:inline-flex"
          >
            <Globe aria-hidden="true" className="h-4 w-4" />
          </button>

          <span aria-hidden="true" className="hidden h-6 w-px shrink-0 bg-[var(--lp-rule)] sm:block" />

          {isAuthenticated ? (
            <UserMenu />
          ) : (
            <div className="flex items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="h-9 cursor-pointer px-1.5 text-[13px] font-semibold transition-colors hover:text-[var(--lp-accent-text)] sm:px-2 sm:text-sm"
              >
                {t('core.appHeader.logIn', 'Log In')}
              </button>
              <InteractiveHoverButton
                onClick={() => navigate('/register')}
                disabled={accountCreationDisabled}
                title={accountCreationDisabled ? t('core.catalogPricing.accountCreationDisabled') : undefined}
              >
                {t('core.appHeader.signUp', 'Sign Up')}
              </InteractiveHoverButton>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
