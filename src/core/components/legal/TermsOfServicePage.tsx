import React from 'react';
import { PAGE_CONTAINER_CLASS } from '@/core/constants/layout.constants';
import { Mail } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/core/components/context/AuthContext';
import { useTranslation } from '@/core/components/context/I18nContext';
import SeoHead from '@/core/components/shared/SeoHead';

export default function TermsOfServicePage() {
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
        title={t('core.termsOfService.title', 'Terms of Service') + ' — Takeoff Engine'}
        description={t('core.termsOfService.subtitle', 'General terms governing your use of Takeoff Engine')}
        canonicalUrl="https://takeoffengine.com/terms-of-service"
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
                {t('core.termsOfService.badge')}
              </span>
              <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-tight">
                {t('core.termsOfService.title')}
              </h1>
            </div>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <div className={`${PAGE_CONTAINER_CLASS} pt-8 flex-1`}>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-6 sm:p-10 space-y-8">
          {/* Header Banner */}
          <div className="border-b border-slate-200 dark:border-slate-800 pb-6">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight mb-2">
              {t('core.termsOfService.headerTitle')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t('core.termsOfService.effectiveDate', { date: 'December 18, 2026' })} • {t('core.termsOfService.subtitle')}
            </p>
          </div>

          {/* Section 1 */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">1.</span>{' '}
              {t('core.termsOfService.s1Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.termsOfService.s1Body')}
            </p>
          </section>

          {/* Section 2 */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">2.</span>{' '}
              {t('core.termsOfService.s2Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.termsOfService.s2Body')}
            </p>
          </section>

          {/* Section 3 */}
          <section className="space-y-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 p-5">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center text-xs font-black">3.</span>{' '}
              {t('core.termsOfService.s3Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed font-medium">
              {t('core.termsOfService.s3Body')}
            </p>
          </section>

          {/* Section 4 */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">4.</span>{' '}
              {t('core.termsOfService.s4Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.termsOfService.s4Body')}
            </p>
          </section>

          {/* Section 5 - Estimating Disclaimer (highlighted) */}
          <section className="space-y-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 p-5">
            <h3 className="text-lg font-bold text-amber-950 dark:text-amber-200 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-amber-200/80 dark:bg-amber-900/60 text-amber-900 dark:text-amber-300 flex items-center justify-center text-xs font-black">5.</span>{' '}
              {t('core.termsOfService.s5Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium">
              {t('core.termsOfService.s5Body')}
            </p>
          </section>

          {/* Section 6 */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">6.</span>{' '}
              {t('core.termsOfService.s6Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.termsOfService.s6Body')}
            </p>
          </section>

          {/* Section 7 */}
          <section className="space-y-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 p-5">
            <h3 className="text-lg font-bold text-amber-950 dark:text-amber-200 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-amber-200/80 dark:bg-amber-900/60 text-amber-900 dark:text-amber-300 flex items-center justify-center text-xs font-black">7.</span>{' '}
              {t('core.termsOfService.s7Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium">
              {t('core.termsOfService.s7Body')}
            </p>
          </section>

          {/* Section 8 */}
          <section className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">8.</span>{' '}
              {t('core.termsOfService.s8Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.termsOfService.s8Body')}
            </p>
            <div className="pt-2">
              <a
                href="mailto:contact@takeoffengine.com"
                className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition"
              >
                <Mail className="w-4 h-4" /> contact@takeoffengine.com
              </a>
            </div>
          </section>

          {/* Section 9 — governed by Florida law, exclusive venue in Orange County, Florida; mirrors
              section 14 of the Construction Estimating Legal Disclaimer. No arbitration clause. */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">9.</span>{' '}
              {t('core.termsOfService.s9Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.termsOfService.s9Body')}
            </p>
          </section>

          {/* Section 10 - Disclaimer of Warranties (ALL CAPS conspicuous) */}
          <section className="space-y-3 rounded-xl border-2 border-red-300 bg-red-50 p-5 dark:border-red-800/60 dark:bg-red-950/30">
            <h3 className="text-lg font-bold text-red-950 dark:text-red-200 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-red-600 text-white flex items-center justify-center text-xs font-black">10.</span>{' '}
              {t('core.termsOfService.s10Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium uppercase">
              {t('core.termsOfService.s10Body')}
            </p>
          </section>

          {/* Section 11 - Limitation of Liability (ALL CAPS conspicuous) */}
          <section className="space-y-3 rounded-xl border-2 border-red-300 bg-red-50 p-5 dark:border-red-800/60 dark:bg-red-950/30">
            <h3 className="text-lg font-bold text-red-950 dark:text-red-200 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-red-600 text-white flex items-center justify-center text-xs font-black">11.</span>{' '}
              {t('core.termsOfService.s11Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium uppercase">
              {t('core.termsOfService.s11Body')}
            </p>
          </section>

          {/* Section 12 */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">12.</span>{' '}
              {t('core.termsOfService.s12Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.termsOfService.s12Body')}
            </p>
          </section>

          {/* Section 13 */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">13.</span>{' '}
              {t('core.termsOfService.s13Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.termsOfService.s13Body')}
            </p>
          </section>

          {/* Section 14 - General Provisions */}
          <section className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">14.</span>{' '}
              {t('core.termsOfService.s14Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.termsOfService.s14Body')}
            </p>
          </section>

          {/* Section 15 - AI-Powered Services (highlighted) */}
          <section className="space-y-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/90 dark:border-amber-800/60 p-5">
            <h3 className="text-lg font-bold text-amber-950 dark:text-amber-200 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-amber-200/80 dark:bg-amber-900/60 text-amber-900 dark:text-amber-300 flex items-center justify-center text-xs font-black">15.</span>{' '}
              {t('core.termsOfService.s15Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium">
              {t('core.termsOfService.s15Body')}
            </p>
          </section>

          {/* Section 16 — Accessibility notice-and-cure, warranties and liability, moved here from the
              standalone Accessibility Statement so the binding terms live in the contract of record. */}
          <section className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">16.</span>{' '}
              {t('core.termsOfService.s16Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.termsOfService.s16Body')}
            </p>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-medium uppercase">
              {t('core.termsOfService.s16Warranty')}
            </p>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-medium uppercase">
              {t('core.termsOfService.s16Liability')}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
