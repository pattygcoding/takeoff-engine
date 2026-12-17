import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/core/components/context/AuthContext';
import { useModal } from '@/core/components/context/ModalContext';
import { useTranslation } from '@/core/components/context/I18nContext';
import { useSingleFlight } from '@/core/lib/shared/useSingleFlight';

export interface ConfirmLogoutOptions {
  /** Route to open once the session has been cleared (for example the public site). */
  redirectTo?: string;
}

/**
 * Ends the signed-in session behind a confirmation dialog.
 *
 * Leaving the app for the public site / free calculator is a logout, so that path and the
 * "Log Out" menu item share the same guard: the visitor sees the modal "Are you sure? This
 * will log you out of your account." and the session is only cleared when they confirm.
 *
 * Resolves `true` when the session was cleared and `false` when the visitor cancelled.
 * Anonymous visitors are simply sent to `redirectTo` — there is no session to end.
 */
export function useConfirmLogout(): (options?: ConfirmLogoutOptions) => Promise<boolean> {
  const { isAuthenticated, logout } = useAuth();
  const { showConfirm } = useModal();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const guard = useSingleFlight();

  return useCallback(
    (options: ConfirmLogoutOptions = {}) => {
      const { redirectTo } = options;
      return guard('confirm-logout', async () => {
        if (!isAuthenticated) {
          if (redirectTo) navigate(redirectTo);
          return false;
        }
        const confirmed = await showConfirm({
          title: t('core.logoutConfirm.title'),
          message: t('core.logoutConfirm.message'),
          confirmText: t('core.logoutConfirm.confirm'),
          cancelText: t('core.logoutConfirm.cancel'),
          confirmVariant: 'danger',
        });
        if (!confirmed) return false;
        await logout();
        if (redirectTo) navigate(redirectTo);
        return true;
      })().then((result) => result ?? false);
    },
    [guard, isAuthenticated, logout, navigate, showConfirm, t],
  );
}
