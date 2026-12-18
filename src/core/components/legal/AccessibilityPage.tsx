import React from 'react';
import { PAGE_CONTAINER_CLASS } from '@/core/constants/layout.constants';
import { Mail } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/core/components/context/AuthContext';
import { useTranslation } from '@/core/components/context/I18nContext';
import SeoHead from '@/core/components/shared/SeoHead';

export default function AccessibilityPage() {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { t } = useTranslation();

  const handleBack = () => {
    if (isAuthenticated && user?.username) {
      navigate(`/${user.username}`);
    } else {
      navigate(-1);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20 flex flex-col transition-colors duration-200">
      <SeoHead
        title={`${t('core.accessibility.statement.title')} - Takeoff Engine`}
        description={t('core.accessibility.statement.intro')}
        canonicalUrl="https://takeoffengine.com/accessibility"
      />
      {/* Header Bar */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30 shadow-2xs">
        <div className={`${PAGE_CONTAINER_CLASS} py-3.5 flex items-center justify-between`}>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleBack}
              className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 rounded-xl transition cursor-pointer"
              title={t('core.common.goBack')}
            >
              <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
            </button>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                {t('core.accessibility.statement.badge')}
              </span>
              <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-tight">
                {t('core.accessibility.statement.title')}
              </h1>
            </div>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <div className={`${PAGE_CONTAINER_CLASS} pt-8 flex-1`}>
        <article className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-6 sm:p-10 space-y-8">
          {/* Header Banner */}
          <div className="border-b border-slate-200 dark:border-slate-800 pb-6">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight mb-2">
              {t('core.accessibility.statement.headerTitle')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t('core.accessibility.statement.updated')}
            </p>
          </div>

          <p className="text-sm sm:text-base leading-relaxed text-slate-700 dark:text-slate-300">
            {t('core.accessibility.statement.intro')}
          </p>
          {/* Section 1: Accessibility Approach */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">1</span>
              {t('core.accessibility.statement.statusTitle')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.accessibility.statement.status')}
            </p>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.accessibility.statement.limitations')}
            </p>
            <a
              href="https://www.w3.org/TR/WCAG22/"
              className="inline-block py-1 text-xs sm:text-sm underline text-blue-700 dark:text-blue-300"
            >
              {t('core.accessibility.statement.standard')}
            </a>
          </section>

          {/* Section 2: Ongoing Efforts */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">2</span>
              {t('core.accessibility.statement.ongoingTitle')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.accessibility.statement.ongoing')}
            </p>
          </section>

          {/* Section 3: Scope and Known Limitations */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">3</span>
              {t('core.accessibility.statement.scopeTitle')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.accessibility.statement.scope')}
            </p>
          </section>

          {/* Section 4: Third-Party Content */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">4</span>
              {t('core.accessibility.statement.thirdPartyTitle')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.accessibility.statement.thirdParty')}
            </p>
          </section>

          {/* Section 5: Browser and Assistive Technology Compatibility */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">5</span>
              {t('core.accessibility.statement.compatibilityTitle')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.accessibility.statement.compatibility')}
            </p>
          </section>
          {/* Section 6: Good-Faith Notice and Opportunity to Respond (highlighted) */}
          <section className="space-y-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/90 dark:border-amber-800/60 p-5">
            <h3 className="text-lg font-bold text-amber-950 dark:text-amber-200 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-amber-200/80 dark:bg-amber-900/60 text-amber-900 dark:text-amber-300 flex items-center justify-center text-xs font-black">6</span>
              {t('core.accessibility.statement.noticeTitle')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium">
              {t('core.accessibility.statement.notice')}
            </p>
          </section>

          {/* Section 7: Limitation of Liability (ALL CAPS conspicuous) */}
          <section className="space-y-3 rounded-xl border-2 border-red-300 bg-red-50 p-5 dark:border-red-800/60 dark:bg-red-950/30">
            <h3 className="text-lg font-bold text-red-950 dark:text-red-200 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-red-600 text-white flex items-center justify-center text-xs font-black">7</span>
              {t('core.accessibility.statement.liabilityTitle')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium uppercase">
              {t('core.accessibility.statement.noWarranty')}
            </p>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium uppercase">
              {t('core.accessibility.statement.liability')}
            </p>
          </section>

          {/* Section 8: Accessibility Feedback and Assistance */}
          <section className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">8</span>
              {t('core.accessibility.statement.contactTitle')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.accessibility.statement.contact')}
            </p>
            <div className="pt-2">
              <a
                href="mailto:contact@takeoffengine.com"
                className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition"
              >
                <Mail className="w-4 h-4" /> contact@takeoffengine.com
              </a>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.accessibility.statement.details')}
            </p>
          </section>
        </article>
      </div>
    </div>
  );
}