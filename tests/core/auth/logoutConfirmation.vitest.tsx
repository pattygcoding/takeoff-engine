import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { getTranslation } from '@/core/lib/shared/i18n';

// The header and user menu read the session, theme, pricing gate and translations from context;
// stub those providers so the real confirmation modal (ModalProvider) can be exercised.
const authState = vi.hoisted(() => ({
  authenticated: true,
  logout: vi.fn(async () => {}),
}));

const signedInUser = {
  id: 'user-1',
  username: 'pat',
  first_name: 'Pat',
  last_name: 'Estimator',
  email: 'pat@example.com',
  role: 'user',
  subscription_tier: 'free',
  trial_uses_remaining: 3,
};

vi.mock('@/core/components/context/AuthContext', () => ({
  useAuth: () => ({
    user: authState.authenticated ? signedInUser : null,
    isAuthenticated: authState.authenticated,
    isAdmin: false,
    isPaymentExempt: false,
    loading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: authState.logout,
    setUser: vi.fn(),
    refreshProfile: vi.fn(),
  }),
}));

vi.mock('@/core/components/context/I18nContext', () => ({
  useTranslation: () => ({
    t: (key: string, params: Record<string, string | number> = {}) => getTranslation(key, params, 'en'),
    language: 'en',
    setLanguage: vi.fn(),
  }),
}));

vi.mock('@/core/components/context/ThemeContext', () => ({
  useTheme: () => ({ isDark: false, toggleTheme: vi.fn() }),
}));

vi.mock('@/core/components/context/PricingContext', () => ({
  useAccountCreationDisabled: () => false,
}));

vi.mock('@/core/components/shared/LanguageSelector', () => ({ default: () => null }));
vi.mock('@/core/components/shared/ThemeToggle', () => ({ default: () => null }));
vi.mock('@/core/components/billing/UpgradeModal', () => ({ default: () => null }));

import { ModalProvider } from '@/core/components/context/ModalContext';
import AppHeader from '@/core/components/shared/AppHeader';
import UserMenu from '@/core/components/auth/UserMenu';

function renderWithProviders(ui: React.ReactNode) {
  const router = createMemoryRouter([{ path: '*', element: ui }], { initialEntries: ['/pat'] });
  render(
    <ModalProvider>
      <RouterProvider router={router} />
    </ModalProvider>,
  );
  return router;
}

const openUserMenu = () => fireEvent.click(screen.getByRole('button', { name: /Pat/ }));

beforeEach(() => {
  authState.authenticated = true;
  authState.logout.mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('public site entry points are removed from the header', () => {
  it('does not render a public-site button in the header or the user menu when signed in', () => {
    renderWithProviders(<AppHeader />);

    expect(screen.queryByRole('button', { name: 'Open the public site & free calculator' })).toBeNull();

    openUserMenu();
    expect(screen.queryByRole('button', { name: 'Public Site & Calculator' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Account Settings' })).toBeTruthy();
  });

  it('does not render a public-site button in the header for anonymous visitors', () => {
    authState.authenticated = false;
    renderWithProviders(<AppHeader />);

    expect(screen.queryByRole('button', { name: 'Open the public site & free calculator' })).toBeNull();
  });
});

describe('logging out from the user menu', () => {
  it('asks for confirmation before the Log Out item ends the session', async () => {
    renderWithProviders(<UserMenu />);

    openUserMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Log Out' }));

    expect(await screen.findByText('Are you sure?')).toBeTruthy();
    expect(authState.logout).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Log Out' }));

    await waitFor(() => expect(authState.logout).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Are you sure?')).toBeNull();
  });

  it('does not log out when the Log Out confirmation is cancelled', async () => {
    const router = renderWithProviders(<UserMenu />);

    openUserMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Log Out' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByText('Are you sure?')).toBeNull());
    expect(authState.logout).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe('/pat');
  });
});
