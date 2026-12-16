import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/core/components/context/AuthContext';
import { useTranslation } from '@/core/components/context/I18nContext';
import { authApi } from '@/core/lib/auth/auth';
import UpgradeModal from '@/core/components/billing/UpgradeModal';
import AccessibleDialog from '@/core/components/shared/AccessibleDialog';
import { Zap, ChevronDown, X, Settings, Home, KeyRound, LogOut } from 'lucide-react';
import { useSingleFlight } from '@/core/lib/shared/useSingleFlight';
import { hasFullAccess, remainingTrialCredits } from '@/core/lib/billing/entitlements';
import type { UserProfile } from '@/types/models';

/** The plan badge label for the header; exempt roles win over subscription tiers. */
function planLabel(user: UserProfile | null): string {
  if (user?.role === 'admin') return 'Super-Admin';
  if (user?.role === 'payment_exempt') return 'VIP Member / All Features Unlocked';
  if (user?.subscription_tier === 'starter') return 'Starter Plan';
  if (user?.subscription_tier === 'enterprise') return 'Enterprise Plan';
  return user?.subscription_tier === 'pro' ? 'Pro Plan' : 'Free Plan';
}

/**
 * Short form of {@link planLabel} for the header chip. The long label would wrap the control rail,
 * and the full wording still shows in the chip's tooltip.
 */
function planChipLabel(user: UserProfile | null): string {
  if (user?.role === 'admin') return 'Super-Admin';
  if (user?.role === 'payment_exempt') return 'VIP Member';
  if (user?.subscription_tier === 'starter') return 'Starter';
  if (user?.subscription_tier === 'enterprise') return 'Enterprise';
  return user?.subscription_tier === 'pro' ? 'Pro' : 'Free Plan';
}

export default function UserMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  const guard = useSingleFlight();
  const isExempt = hasFullAccess(user);

  const isAdmin = user?.role === 'admin';

  const credits = remainingTrialCredits(user);

  // Dismiss the account menu on an outside click or Escape, like the language selector does.
  useEffect(() => {
    if (!isOpen) return undefined;
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleUpdatePassword = guard('update-password', async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPassword) {
      setErr(t('core.accountSettings.currentPasswordRequired', 'Current password is required'));
      return;
    }
    setErr('');
    setMsg('');
    setLoading(true);
    try {
      const res = await authApi.updatePassword({ oldPassword, newPassword });
      setMsg(res.message || 'Password updated successfully.');
      setOldPassword('');
      setNewPassword('');
      setTimeout(() => setShowPasswordModal(false), 1500);
    } catch (error) {
      setErr((error as Error).message || 'Failed to update password');
    } finally {
      setLoading(false);
    }
  });

  if (!user) return null;

  return (
    <div ref={menuRef} className="flex min-w-0 items-center gap-2">
      {/* Usage meter: plan chip for exempt roles, remaining-export chip for everyone else. */}
      {isExempt ? (
        <span
          title={planLabel(user)}
          className="hidden h-7 items-center gap-1.5 border border-emerald-600/50 px-2 text-[10px] font-bold uppercase tracking-[0.1em] text-emerald-700 md:inline-flex dark:border-emerald-500/50 dark:text-emerald-300"
        >
          <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 bg-emerald-500" />
          <span className="whitespace-nowrap">{planChipLabel(user)}</span>
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setShowUpgradeModal(true)}
          title="Click to view upgrade plans"
          className={`hidden h-7 cursor-pointer items-center gap-1.5 border px-2 text-[10px] font-bold uppercase tracking-[0.1em] transition-colors md:inline-flex ${
            credits > 0
              ? 'border-amber-600/50 text-amber-700 hover:bg-amber-500/10 dark:border-amber-500/50 dark:text-amber-300'
              : 'animate-pulse border-red-600/50 text-red-700 hover:bg-red-500/10 dark:border-red-500/50 dark:text-red-300'
          }`}
        >
          <Zap aria-hidden="true" className="h-3 w-3 shrink-0" />
          <span className="whitespace-nowrap">{credits} {credits === 1 ? 'credit' : 'credits'}</span>
          <span className="whitespace-nowrap underline decoration-dotted underline-offset-2">Upgrade</span>
        </button>
      )}

      <div className="relative">
        <button
          type="button"
          onClick={() => setIsOpen((open) => !open)}
          aria-expanded={isOpen}
          aria-haspopup="true"
          aria-controls="user-menu-panel"
          className="flex h-9 cursor-pointer items-center gap-2 border border-[var(--lp-ink)] bg-transparent pl-1 pr-2 text-[var(--lp-ink)] transition-colors hover:bg-[var(--lp-tint)] sm:pr-2.5"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center bg-[var(--lp-ink)] text-[11px] font-extrabold text-[var(--lp-paper)]">
            {(user.first_name || user.username || '?')[0].toUpperCase()}
          </span>
          <span className="sr-only max-w-[7rem] truncate text-[13px] font-semibold sm:not-sr-only">
            {user.first_name || user.username}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
          />
        </button>

        {isOpen && (
          <div id="user-menu-panel" className="absolute right-0 top-full z-50 mt-2 w-64 border-2 border-[var(--lp-ink)] bg-[var(--lp-card)] py-1 text-[var(--lp-ink)] shadow-[var(--lp-shadow-lift)]">
            <div className="border-b border-[var(--lp-rule)] px-4 py-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-extrabold">
                    {user.first_name} {user.last_name}
                  </p>
                  <p className="truncate text-[11px] font-medium text-[var(--lp-muted)]">@{user.username}</p>
                  {user.email && <p className="truncate text-[11px] text-[var(--lp-muted)]">{user.email}</p>}
                </div>
                <span
                  title={planLabel(user)}
                  className="shrink-0 border border-[var(--lp-ink)] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em]"
                >
                  {planChipLabel(user)}
                </span>
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--lp-rule)] pt-2">
                <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--lp-muted)]">
                  {t('core.userMenu.signInName')}
                </span>
                <span className="text-right text-[11px] font-semibold">
                  {isExempt ? t('core.userMenu.unlimitedExports') : t('core.userMenu.freeTrialExports', { credits })}
                </span>
              </div>
            </div>

            {!isExempt && (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  setShowUpgradeModal(true);
                }}
                className="flex w-full cursor-pointer items-center justify-between px-4 py-2 text-left text-[13px] font-semibold text-[var(--lp-accent-text)] transition-colors hover:bg-[var(--lp-tint)]"
              >
                <span>{t('core.userMenu.upgradePlan')}</span>
                <span className="border border-current px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em]">Pro</span>
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  navigate('/admin');
                }}
                className="flex w-full cursor-pointer items-center gap-2 px-4 py-2 text-left text-[13px] font-semibold text-[var(--lp-accent-text)] transition-colors hover:bg-[var(--lp-tint)]"
              >
                <Zap aria-hidden="true" className="h-4 w-4" />
                <span>{t('core.userMenu.superAdminPortal')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                navigate(`/${user.username}/settings`);
              }}
              className="flex w-full cursor-pointer items-center gap-2 px-4 py-2 text-left text-[13px] font-medium text-[var(--lp-ink)] transition-colors hover:bg-[var(--lp-tint)]"
            >
              <Settings aria-hidden="true" className="h-4 w-4 text-[var(--lp-muted)]" />
              <span>{t('core.userMenu.accountSettings')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                navigate('/home');
              }}
              className="flex w-full cursor-pointer items-center gap-2 px-4 py-2 text-left text-[13px] font-medium text-[var(--lp-ink)] transition-colors hover:bg-[var(--lp-tint)]"
            >
              <Home aria-hidden="true" className="h-4 w-4 text-[var(--lp-muted)]" />
              <span>{t('core.userMenu.publicSite')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                setShowPasswordModal(true);
              }}
              className="flex w-full cursor-pointer items-center gap-2 px-4 py-2 text-left text-[13px] font-medium text-[var(--lp-ink)] transition-colors hover:bg-[var(--lp-tint)]"
            >
              <KeyRound aria-hidden="true" className="h-4 w-4 text-[var(--lp-muted)]" />
              <span>{t('core.userMenu.changePassword')}</span>
            </button>

            <div aria-hidden="true" className="my-1 border-t border-[var(--lp-rule)]" />

            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                void logout();
              }}
              className="flex w-full cursor-pointer items-center gap-2 px-4 py-2 text-left text-[13px] font-semibold text-[var(--lp-danger)] transition-colors hover:bg-[var(--lp-danger)]/10"
            >
              <LogOut aria-hidden="true" className="h-4 w-4" />
              <span>{t('core.userMenu.logOut')}</span>
            </button>
          </div>
        )}
      </div>

      <UpgradeModal
        isOpen={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
      />

      {/* Change Password Modal */}
      {showPasswordModal && (
        <AccessibleDialog
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          aria-labelledby="update-password-title"
          onClose={() => setShowPasswordModal(false)}
        >
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 relative">
            <button
              type="button"
              onClick={() => setShowPasswordModal(false)}
              aria-label={t('core.common.close', 'Close')}
              className="absolute top-4 right-4 inline-flex h-9 w-9 items-center justify-center text-slate-500 hover:text-slate-600 rounded-lg hover:bg-slate-100"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
            <h2 id="update-password-title" className="text-lg font-bold text-slate-800 mb-4">{t('core.userMenu.updatePasswordTitle')}</h2>

            {err && (
              <div role="alert" id="update-password-error" className="mb-3 p-2 text-xs rounded bg-red-50 text-red-700 border border-red-200">
                {err}
              </div>
            )}
            {msg && (
              <div role="status" className="mb-3 p-2 text-xs rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                {msg}
              </div>
            )}

            <form
              onSubmit={handleUpdatePassword}
              aria-describedby={err ? 'update-password-error' : undefined}
              aria-busy={loading}
              className="space-y-3"
            >
              <div>
                <label htmlFor="user-menu-old-password" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  {t('core.accountSettings.currentPasswordLabel', 'Current Password')}
                </label>
                <div className="relative">
                  <input
                    id="user-menu-old-password"
                    type={showOldPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={oldPassword}
                    onChange={(e) => setOldPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 pr-10 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowOldPassword(!showOldPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-600 p-1 text-sm focus:outline-none"
                    aria-label={showOldPassword ? t('core.loginPage.hidePassword', 'Hide password') : t('core.loginPage.showPassword', 'Show password')}
                  >
                    {showOldPassword ? (
                      <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
                      </svg>
                    ) : (
                      <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="user-menu-new-password" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  {t('core.userMenu.newPassword')}
                </label>
                <div className="relative">
                  <input
                    id="user-menu-new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 pr-10 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-600 p-1 text-sm focus:outline-none"
                    aria-label={showNewPassword ? t('core.loginPage.hidePassword', 'Hide password') : t('core.loginPage.showPassword', 'Show password')}
                  >
                    {showNewPassword ? (
                      <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
                      </svg>
                    ) : (
                      <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={loading || !oldPassword || !newPassword}
                className="w-full py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition mt-2"
              >
                {loading ? t('core.userMenu.saving') : t('core.userMenu.updatePassword')}
              </button>
            </form>
          </div>
        </AccessibleDialog>
      )}
    </div>
  );
}
