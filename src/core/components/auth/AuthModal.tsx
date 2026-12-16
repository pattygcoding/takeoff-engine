import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { useAuth } from '@/core/components/context/AuthContext';
import { authApi } from '@/core/lib/auth/auth';
import { useTranslation } from '@/core/components/context/I18nContext';
import { AccountCreationDisabledNotice, useAccountCreationDisabled } from '@/core/components/context/PricingContext';
import { isValidPassword, isValidPhoneNumber, PASSWORD_MIN_LENGTH } from '@/core/lib/shared/validators';
import { CURRENT_TERMS_VERSION } from '@/core/constants';
import { useSingleFlight } from '@/core/lib/shared/useSingleFlight';
import AccessibleDialog from '@/core/components/shared/AccessibleDialog';

export default function AuthModal({
  isOpen,
  onClose,
  initialView = 'login',
}: Readonly<{
  isOpen: boolean;
  onClose: () => void;
  initialView?: string;
}>) {
  const { login, register } = useAuth();
  const { t } = useTranslation();
  const accountCreationDisabled = useAccountCreationDisabled();
  const [view, setView] = useState(initialView); // 'login' | 'register' | 'forgot' | 'reset'

  // Form states
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  const [registerUsername, setRegisterUsername] = useState('');
  const [registerPassword, setRegisterPassword] = useState('');
  const [registerFirstName, setRegisterFirstName] = useState('');
  const [registerLastName, setRegisterLastName] = useState('');
  const [registerEmail, setRegisterEmail] = useState('');
  const [registerPhone, setRegisterPhone] = useState('');
  const [registerAcceptedTerms, setRegisterAcceptedTerms] = useState(false);
  const [registerConfirmedAge, setRegisterConfirmedAge] = useState(false);
  const [honeypot, setHoneypot] = useState('');

  const [forgotEmail, setForgotEmail] = useState('');

  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const guard = useSingleFlight();
  if (!isOpen) return null;

  const resetForm = () => {
    setError('');
    setMessage('');
    setLoginPassword('');
    setRegisterPassword('');
  };

  const switchView = (newView: string) => {
    resetForm();
    setView(newView);
  };

  const handleLogin = guard('login', async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login({ usernameOrEmail: loginIdentifier, password: loginPassword });
      onClose();
    } catch (err) {
      setError((err as Error).message || t('core.authModal.errLoginFailed'));
    } finally {
      setLoading(false);
    }
  });

  const handleRegister = guard('register', async (e: React.FormEvent) => {
    e.preventDefault();
    if (accountCreationDisabled) return;
    setError('');

    if (!isValidPhoneNumber(registerPhone)) {
      setError(t('core.authModal.errValidPhone'));
      return;
    }

    if (!isValidPassword(registerPassword)) {
      setError(t('core.authModal.errPasswordRequirements'));
      return;
    }

    if (!registerAcceptedTerms) {
      setError(t('core.authModal.errMustAcceptTerms'));
      return;
    }

    if (!registerConfirmedAge) {
      setError(t('core.authModal.errMustConfirmAge'));
      return;
    }

    setLoading(true);
    try {
      await register({
        username: registerUsername,
        password: registerPassword,
        firstName: registerFirstName,
        lastName: registerLastName,
        email: registerEmail,
        phoneNumber: registerPhone,
        acceptedTerms: registerAcceptedTerms,
        confirmedAge: registerConfirmedAge,
        termsVersion: CURRENT_TERMS_VERSION,
        _gotcha: honeypot,
      });
      onClose();
    } catch (err) {
      setError((err as Error).message || t('core.authModal.errRegisterFailed'));
    } finally {
      setLoading(false);
    }
  });

  const handleForgotPassword = guard('forgot-password', async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const res = await authApi.forgotPassword(forgotEmail);
      setMessage(res.message || t('core.authModal.resetLinkSent'));
    } catch (err) {
      setError((err as Error).message || t('core.authModal.errResetFailed'));
    } finally {
      setLoading(false);
    }
  });

  return (
    <AccessibleDialog
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto"
      aria-labelledby={`auth-modal-title-${view}`}
      onClose={onClose}
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-md w-full p-6 sm:p-8 relative my-8 border border-slate-100 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-500 hover:text-slate-600 dark:hover:text-slate-200 p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          aria-label={t('core.common.close', 'Close')}
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>

        {error && (
          <div role="alert" id="auth-modal-error" className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {message && (
          <div role="status" className="mb-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-sm text-emerald-700 dark:text-emerald-300">
            {message}
          </div>
        )}

        {/* LOGIN VIEW */}
        {view === 'login' && (
          <div>
            <div className="text-center mb-6">
              <h2 id="auth-modal-title-login" className="text-2xl font-bold text-slate-800 dark:text-white">{t('core.authModal.welcomeBack')}</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t('core.authModal.loginSubtitle')}</p>
            </div>

            <form
              onSubmit={handleLogin}
              aria-describedby={error ? 'auth-modal-error' : undefined}
              aria-busy={loading}
              className="space-y-4"
            >
              <div>
                <label htmlFor="auth-login-identifier" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                  {t('core.authModal.usernameOrEmail')}
                </label>
                <input
                  id="auth-login-identifier"
                  type="text"
                  required
                  autoComplete="username"
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  placeholder={t('core.authModal.usernameOrEmailPlaceholder')}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-900 dark:text-slate-100 text-sm placeholder:text-slate-500 dark:placeholder:text-slate-500"
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label htmlFor="auth-login-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    {t('core.authModal.password')}
                  </label>
                  <button
                    type="button"
                    onClick={() => switchView('forgot')}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {t('core.authModal.forgotPassword')}
                  </button>
                </div>
                <input
                  id="auth-login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder={t('core.authModal.passwordPlaceholder')}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-900 dark:text-slate-100 text-sm placeholder:text-slate-500 dark:placeholder:text-slate-500"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-medium rounded-lg shadow-sm transition mt-2 text-sm cursor-pointer"
              >
                {loading ? t('core.authModal.loggingIn') : t('core.authModal.logIn')}
              </button>
            </form>

            <div className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
              {t('core.authModal.dontHaveAccount')}{' '}
              <button
                type="button"
                onClick={() => switchView('register')}
                disabled={accountCreationDisabled}
                title={accountCreationDisabled ? t('core.catalogPricing.accountCreationDisabled') : undefined}
                className="text-blue-600 dark:text-blue-400 font-semibold hover:underline cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:no-underline"
              >
                {t('core.authModal.createAccount')}
              </button>
            </div>
          </div>
        )}

        {/* REGISTER VIEW */}
        {view === 'register' && (
          <div>
            <div className="text-center mb-6">
              <h2 id="auth-modal-title-register" className="text-2xl font-bold text-slate-800 dark:text-white">{t('core.authModal.createAccount')}</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t('core.authModal.getStartedSubtitle')}</p>
            </div>

            <AccountCreationDisabledNotice className="mb-4 text-red-700 dark:text-red-300" />
            <form
              onSubmit={handleRegister}
              aria-describedby={error ? 'auth-modal-error' : undefined}
              aria-busy={loading}
              className="space-y-3.5"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="auth-register-first-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    {t('core.authModal.firstName')}
                  </label>
                  <input
                    id="auth-register-first-name"
                    type="text"
                    required
                    autoComplete="given-name"
                    value={registerFirstName}
                    onChange={(e) => setRegisterFirstName(e.target.value)}
                    placeholder={t('core.authModal.firstNamePlaceholder')}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-900 dark:text-slate-100 text-sm placeholder:text-slate-500 dark:placeholder:text-slate-500"
                  />
                </div>
                <div>
                  <label htmlFor="auth-register-last-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    {t('core.authModal.lastName')}
                  </label>
                  <input
                    id="auth-register-last-name"
                    type="text"
                    required
                    autoComplete="family-name"
                    value={registerLastName}
                    onChange={(e) => setRegisterLastName(e.target.value)}
                    placeholder={t('core.authModal.lastNamePlaceholder')}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-900 dark:text-slate-100 text-sm placeholder:text-slate-500 dark:placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="auth-register-username" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                  {t('core.authModal.username')}
                </label>
                <input
                  id="auth-register-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={registerUsername}
                  onChange={(e) => setRegisterUsername(e.target.value)}
                  placeholder={t('core.authModal.usernamePlaceholder')}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-900 dark:text-slate-100 text-sm placeholder:text-slate-500 dark:placeholder:text-slate-500"
                />
              </div>

              {/* Anti-bot Honeypot field (hidden from real users) */}
              <div style={{ display: 'none', position: 'absolute', left: '-9999px' }} aria-hidden="true">
                <input
                  type="text"
                  name="_gotcha"
                  aria-label="Leave this field empty"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="auth-register-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                  {t('core.authModal.email')}
                </label>
                <input
                  id="auth-register-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={registerEmail}
                  onChange={(e) => setRegisterEmail(e.target.value)}
                  placeholder={t('core.authModal.emailPlaceholder')}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-900 dark:text-slate-100 text-sm placeholder:text-slate-500 dark:placeholder:text-slate-500"
                />
              </div>

              <div>
                <label htmlFor="auth-register-phone" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                  {t('core.authModal.phoneOptional')}
                </label>
                <input
                  id="auth-register-phone"
                  type="tel"
                  autoComplete="tel"
                  value={registerPhone}
                  onChange={(e) => setRegisterPhone(e.target.value)}
                  placeholder={t('core.authModal.phonePlaceholder')}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-900 dark:text-slate-100 text-sm placeholder:text-slate-500 dark:placeholder:text-slate-500"
                />
              </div>

              <div>
                <label htmlFor="auth-register-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                  {t('core.authModal.passwordMinChars')}
                </label>
                <input
                  id="auth-register-password"
                  type="password"
                  required
                  autoComplete="new-password"
                  minLength={PASSWORD_MIN_LENGTH}
                  value={registerPassword}
                  onChange={(e) => setRegisterPassword(e.target.value)}
                  placeholder={t('core.authModal.passwordPlaceholder')}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-900 dark:text-slate-100 text-sm placeholder:text-slate-500 dark:placeholder:text-slate-500"
                />
              </div>

              <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={registerConfirmedAge}
                  onChange={(e) => setRegisterConfirmedAge(e.target.checked)}
                  className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500 cursor-pointer"
                />
                <span className="min-w-0 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {t('core.authModal.ageConfirmation')}
                </span>
              </label>

              <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={registerAcceptedTerms}
                  onChange={(e) => setRegisterAcceptedTerms(e.target.checked)}
                  className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500 cursor-pointer"
                />
                <span className="min-w-0 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {t('core.authModal.agreeToTermsPrefix')}{' '}
                  <Link to="/terms-of-service" target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 font-semibold hover:underline">
                    {t('core.authModal.termsOfServiceLink')}
                  </Link>{' '}
                  {t('core.authModal.agreeToTermsAnd')}{' '}
                  <Link to="/privacy-policy" target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 font-semibold hover:underline">
                    {t('core.authModal.privacyPolicyLink')}
                  </Link>
                  .
                </span>
              </label>

              <button
                type="submit"
                disabled={loading || accountCreationDisabled}
                className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium rounded-lg shadow-sm transition mt-2 text-sm cursor-pointer"
              >
                {loading ? t('core.authModal.creatingAccount') : t('core.authModal.createAccount')}
              </button>
            </form>

            <div className="mt-5 text-center text-sm text-slate-500 dark:text-slate-400">
              {t('core.authModal.alreadyHaveAccount')}{' '}
              <button
                type="button"
                onClick={() => switchView('login')}
                className="text-blue-600 dark:text-blue-400 font-semibold hover:underline cursor-pointer"
              >
                {t('core.authModal.logIn')}
              </button>
            </div>
          </div>
        )}

        {/* FORGOT PASSWORD VIEW */}
        {view === 'forgot' && (
          <div>
            <div className="text-center mb-6">
              <h2 id="auth-modal-title-forgot" className="text-2xl font-bold text-slate-800 dark:text-white">{t('core.authModal.forgotPasswordTitle')}</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                {t('core.authModal.forgotPasswordSubtitle')}
              </p>
            </div>

            <form
              onSubmit={handleForgotPassword}
              aria-describedby={error ? 'auth-modal-error' : undefined}
              aria-busy={loading}
              className="space-y-4"
            >
              <div>
                <label htmlFor="auth-forgot-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                  {t('core.authModal.emailAddress')}
                </label>
                <input
                  id="auth-forgot-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder={t('core.authModal.yourEmailPlaceholder')}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-900 dark:text-slate-100 text-sm placeholder:text-slate-500 dark:placeholder:text-slate-500"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-medium rounded-lg shadow-sm transition mt-2 text-sm cursor-pointer"
              >
                {loading ? t('core.authModal.submitting') : t('core.authModal.sendResetInstructions')}
              </button>

              <div className="flex justify-between items-center text-xs text-slate-500 dark:text-slate-400 pt-2">
                <button
                  type="button"
                  onClick={() => switchView('login')}
                  className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {t('core.authModal.backToLogIn')}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AccessibleDialog>
  );
}
