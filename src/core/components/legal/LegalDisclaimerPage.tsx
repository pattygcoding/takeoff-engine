import React from 'react';
import { PAGE_CONTAINER_CLASS } from '@/core/constants/layout.constants';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/core/components/context/AuthContext';
import { useTranslation } from '@/core/components/context/I18nContext';
import SeoHead from '@/core/components/shared/SeoHead';

export default function LegalDisclaimerPage() {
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
        title={t('core.seo.disclaimer.title', 'Legal Disclaimer & Estimating Liability — Takeoff Engine')}
        description={t('core.seo.disclaimer.description', 'Review the legal disclaimer regarding construction estimating calculations, field verification responsibilities, and limitation of liability.')}
        canonicalUrl="https://takeoffengine.com/disclaimer"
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
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                {t('core.legalDisclaimer.badge')}
              </span>
              <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-tight">
                {t('core.legalDisclaimer.title')}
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
              {t('core.legalDisclaimer.headerTitle')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t('core.legalDisclaimer.effectiveDate', { date: 'December 18, 2026' })} • {t('core.legalDisclaimer.subtitle')}
            </p>
            <p className="mt-4 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {t('core.legalDisclaimer.incorporation')}
            </p>
          </div>

          {/* Section 1: Estimation Nature & No Professional Engineering Guarantee (Highlighted) */}
          <section className="space-y-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/90 dark:border-amber-800/60 p-5">
            <h3 className="text-lg font-bold text-amber-950 dark:text-amber-200 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-amber-200/80 dark:bg-amber-900/60 text-amber-900 dark:text-amber-300 flex items-center justify-center text-xs font-black">1.</span>{' '}
              {t('core.legalDisclaimer.s1Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium">
              {t('core.legalDisclaimer.s1Body')}
            </p>
          </section>

          {/* Section 2: Contractor Responsibility & Mandatory Field Verification */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">2.</span>{' '}
              {t('core.legalDisclaimer.s2Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.legalDisclaimer.s2Body')}
            </p>
            <ul className="list-disc list-outside ml-6 space-y-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              <li>{t('core.legalDisclaimer.s2Item1')}</li>
              <li>{t('core.legalDisclaimer.s2Item2')}</li>
              <li>{t('core.legalDisclaimer.s2Item3')}</li>
              <li>{t('core.legalDisclaimer.s2Item4')}</li>
            </ul>
          </section>

          {/* Section 3: As-Is Platform & Warranty Disclaimer (ALL CAPS conspicuous — Fla. Stat. § 672.316) */}
          <section className="space-y-4 rounded-xl bg-red-50/60 dark:bg-red-950/30 border border-red-200/80 dark:border-red-900/60 p-5">
            <h3 className="text-lg font-bold text-red-950 dark:text-red-200 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-red-200/80 dark:bg-red-900/60 text-red-900 dark:text-red-300 flex items-center justify-center text-xs font-black">3.</span>{' '}
              {t('core.legalDisclaimer.s3Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium uppercase">
              {t('core.legalDisclaimer.s3Body')}
            </p>
          </section>

          {/* Section 4: Limitation of Liability & Consequential Damages (ALL CAPS conspicuous) */}
          <section className="space-y-4 rounded-xl bg-red-50/60 dark:bg-red-950/30 border border-red-200/80 dark:border-red-900/60 p-5">
            <h3 className="text-lg font-bold text-red-950 dark:text-red-200 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-red-200/80 dark:bg-red-900/60 text-red-900 dark:text-red-300 flex items-center justify-center text-xs font-black">4.</span>{' '}
              {t('core.legalDisclaimer.s4Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium uppercase">
              {t('core.legalDisclaimer.s4Body')}
            </p>
            <ul className="list-disc list-outside ml-6 space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed uppercase">
              <li>{t('core.legalDisclaimer.s4Item1')}</li>
              <li>{t('core.legalDisclaimer.s4Item2')}</li>
              <li>{t('core.legalDisclaimer.s4Item3')}</li>
              <li>{t('core.legalDisclaimer.s4Item4')}</li>
            </ul>
          </section>

          {/* Section 5: Third-Party Data, Software Integrations & CSV/Excel Inputs */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">5.</span>{' '}
              {t('core.legalDisclaimer.s5Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.legalDisclaimer.s5Body')}
            </p>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.legalDisclaimer.s5Warranty')}
            </p>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.legalDisclaimer.s5Trademarks')}
            </p>
          </section>

          {/* Section 6: Client Proposals, Electronic Signatures & Binding Contracts */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">6.</span>{' '}
              {t('core.legalDisclaimer.s6Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.legalDisclaimer.s6Body')}
            </p>
          </section>

          {/* Section 7: Assumption of Risk (Highlighted) */}
          <section className="space-y-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/90 dark:border-amber-800/60 p-5">
            <h3 className="text-lg font-bold text-amber-950 dark:text-amber-200 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-amber-200/80 dark:bg-amber-900/60 text-amber-900 dark:text-amber-300 flex items-center justify-center text-xs font-black">7.</span>{' '}
              {t('core.legalDisclaimer.s7Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium">
              {t('core.legalDisclaimer.s7Body')}
            </p>
          </section>

          {/* Section 8: Indemnification (Highlighted) */}
          <section className="space-y-4 rounded-xl bg-red-50/60 dark:bg-red-950/30 border border-red-200/80 dark:border-red-900/60 p-5">
            <h3 className="text-lg font-bold text-red-950 dark:text-red-200 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-red-200/80 dark:bg-red-900/60 text-red-900 dark:text-red-300 flex items-center justify-center text-xs font-black">8.</span>{' '}
              {t('core.legalDisclaimer.s8Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium">
              {t('core.legalDisclaimer.s8Body')}
            </p>
          </section>

          {/* Section 9: Regulatory Compliance & Building Codes */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">9.</span>{' '}
              {t('core.legalDisclaimer.s9Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.legalDisclaimer.s9Body')}
            </p>
          </section>

          {/* Section 10: No Professional Relationship */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">10.</span>{' '}
              {t('core.legalDisclaimer.s10Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.legalDisclaimer.s10Body')}
            </p>
          </section>

          {/* Section 11: Force Majeure */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">11.</span>{' '}
              {t('core.legalDisclaimer.s11Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.legalDisclaimer.s11Body')}
            </p>
          </section>

          {/* Section 12: Statute of Limitations
              FLAG (2026-12-18): the one-year cut-off is worded to run "regardless of when you discover
              the claim". Confirm enforceability and wording with counsel before the next legal pass,
              and keep it in step with the one-year filing limit in Terms of Service section 9. */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">12.</span>{' '}
              {t('core.legalDisclaimer.s12Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.legalDisclaimer.s12Body')}
            </p>
          </section>

          {/* Section 13: Changes to This Disclaimer */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">13.</span>{' '}
              {t('core.legalDisclaimer.s13Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.legalDisclaimer.s13Body')}
            </p>
          </section>

          {/* Section 14: Severability & Governing Law */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-black">14.</span>{' '}
              {t('core.legalDisclaimer.s14Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('core.legalDisclaimer.s14Body')}
            </p>
          </section>

          {/* Section 15: AI-Assisted Column Mapping Disclaimer (highlighted) */}
          <section className="space-y-4 rounded-xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/90 dark:border-violet-800/60 p-5">
            <h3 className="text-lg font-bold text-violet-950 dark:text-violet-200 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-violet-200/80 dark:bg-violet-900/60 text-violet-900 dark:text-violet-300 flex items-center justify-center text-xs font-black">15.</span>{' '}
              {t('core.legalDisclaimer.s15Title')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium">
              {t('core.legalDisclaimer.s15Intro')}
            </p>
            <ul className="list-disc list-outside ml-6 space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              <li>{t('core.legalDisclaimer.s15Item1')}</li>
              <li>{t('core.legalDisclaimer.s15Item2')}</li>
              <li>{t('core.legalDisclaimer.s15Item3')}</li>
              <li>{t('core.legalDisclaimer.s15Item4')}</li>
              <li>{t('core.legalDisclaimer.s15Item5')}</li>
              <li>{t('core.legalDisclaimer.s15Item6')}</li>
              <li>{t('core.legalDisclaimer.s15Item7')}</li>
              <li>{t('core.legalDisclaimer.s15Item8')}</li>
              <li>{t('core.legalDisclaimer.s15Item9')}</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
