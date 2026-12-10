import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ThemeProvider } from './design/ThemeContext';
import { ToastProvider } from './design/components/Toast';
import { LogoFilterDefs } from './design/components/Logo';
import { Spinner } from './design/components/Spinner';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthDraftProvider } from './context/AuthDraftContext';
import { ErrorBoundary } from './design/components/ErrorBoundary';
import { AccountLoadingShell } from './layouts/AccountLoadingShell';
import {
  extractSafeReturnPath,
  isServerOAuthNavigationPath,
  shouldBypassAutoRedirectOnSignIn,
} from './lib/navigationPolicy';

import { SignInPage } from './pages/public/SignInPage';
import { MfaPage } from './pages/public/MfaPage';
import { SignedOutPage } from './pages/public/SignedOutPage';

const RegisterPage = lazy(() =>
  import('./pages/public/RegisterPage').then((m) => ({ default: m.RegisterPage }))
);
const VerifyEmailPage = lazy(() =>
  import('./pages/public/VerifyEmailPage').then((m) => ({ default: m.VerifyEmailPage }))
);
const ForgotPasswordPage = lazy(() =>
  import('./pages/public/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage }))
);
const RecoverUsernamePage = lazy(() =>
  import('./pages/public/RecoverUsernamePage').then((m) => ({ default: m.RecoverUsernamePage }))
);
const ResetPasswordPage = lazy(() =>
  import('./pages/public/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage }))
);
const AuthorizePage = lazy(() =>
  import('./pages/public/AuthorizePage').then((m) => ({ default: m.AuthorizePage }))
);
const ErrorPage = lazy(() =>
  import('./pages/public/ErrorPage').then((m) => ({ default: m.ErrorPage }))
);

const OverviewPage = lazy(() =>
  import('./pages/account/OverviewPage').then((m) => ({ default: m.OverviewPage }))
);
const ProfilePage = lazy(() =>
  import('./pages/account/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const SecurityPage = lazy(() =>
  import('./pages/account/SecurityPage').then((m) => ({ default: m.SecurityPage }))
);
const DevicesPage = lazy(() =>
  import('./pages/account/DevicesPage').then((m) => ({ default: m.DevicesPage }))
);
const ProductsPage = lazy(() =>
  import('./pages/account/ProductsPage').then((m) => ({ default: m.ProductsPage }))
);
const PrivacyPage = lazy(() =>
  import('./pages/account/PrivacyPage').then((m) => ({ default: m.PrivacyPage }))
);
const PreferencesPage = lazy(() =>
  import('./pages/account/PreferencesPage').then((m) => ({ default: m.PreferencesPage }))
);

const TermsPage = lazy(() =>
  import('./pages/legal/TermsPage').then((m) => ({ default: m.TermsPage }))
);
const PrivacyPolicyPage = lazy(() =>
  import('./pages/legal/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage }))
);
const AcceptableUsePage = lazy(() =>
  import('./pages/legal/AcceptableUsePage').then((m) => ({ default: m.AcceptableUsePage }))
);

const DeveloperOverviewPage = lazy(() =>
  import('./pages/developer/DeveloperOverviewPage').then((m) => ({
    default: m.DeveloperOverviewPage,
  }))
);
const DeveloperAppsPage = lazy(() =>
  import('./pages/developer/DeveloperAppsPage').then((m) => ({ default: m.DeveloperAppsPage }))
);
const DeveloperAppCreatePage = lazy(() =>
  import('./pages/developer/DeveloperAppCreatePage').then((m) => ({
    default: m.DeveloperAppCreatePage,
  }))
);
const DeveloperAppDetailPage = lazy(() =>
  import('./pages/developer/DeveloperAppDetailPage').then((m) => ({
    default: m.DeveloperAppDetailPage,
  }))
);
const DeveloperAuditPage = lazy(() =>
  import('./pages/developer/DeveloperAuditPage').then((m) => ({ default: m.DeveloperAuditPage }))
);

function RouteFallback() {
  return <AccountLoadingShell />;
}

function ServerOAuthRedirect({ to }: { to: string }) {
  useEffect(() => {
    window.location.assign(to);
  }, [to]);

  return (
    <div
      style={{ backgroundColor: 'var(--color-background)', color: 'var(--color-text-secondary)' }}
      className="min-h-screen flex flex-col items-center justify-center gap-3 text-[15px]"
      role="status"
      aria-live="polite"
    >
      <Spinner size="md" />
      <span>Continuing to Opastar...</span>
    </div>
  );
}

function RootRedirect() {
  const { loading, signedIn } = useAuth();
  if (loading) {
    return <AccountLoadingShell />;
  }
  return <Navigate to={signedIn ? '/account' : '/signin'} replace />;
}

function PublicAuthRoute({ children }: { children: React.ReactElement }) {
  const { loading, signedIn } = useAuth();
  const location = useLocation();

  if (loading) {
    const searchParams = new URLSearchParams(location.search);
    const fromParam = searchParams.get('from') || '';
    const isServerOAuthSignin =
      location.pathname === '/signin' && isServerOAuthNavigationPath(fromParam);

    if (
      isServerOAuthSignin ||
      shouldBypassAutoRedirectOnSignIn(location) ||
      location.pathname === '/signed-out' ||
      location.pathname === '/session-expired' ||
      location.pathname === '/mfa'
    ) {
      return children;
    }

    return <AccountLoadingShell />;
  }

  if (signedIn && !shouldBypassAutoRedirectOnSignIn(location)) {
    const returnTo = extractSafeReturnPath(location, '/account');
    if (isServerOAuthNavigationPath(returnTo)) {
      return <ServerOAuthRedirect to={returnTo} />;
    }
    return <Navigate to={returnTo} replace />;
  }

  return children;
}

export default function App() {
  return (
    <ThemeProvider>
      <LogoFilterDefs />
      <ErrorBoundary>
        <ToastProvider>
          <BrowserRouter>
            <AuthDraftProvider>
              <AuthProvider>
                <Suspense fallback={<RouteFallback />}>
                  <Routes>
                    {/* Resolve root without flashing /signin while checking active session */}
                    <Route path="/" element={<RootRedirect />} />

                    {/* Public Auth Entry Routes (redirect authenticated users to /account) */}
                    <Route
                      path="/signin"
                      element={
                        <PublicAuthRoute>
                          <SignInPage />
                        </PublicAuthRoute>
                      }
                    />
                    <Route
                      path="/register"
                      element={
                        <PublicAuthRoute>
                          <RegisterPage />
                        </PublicAuthRoute>
                      }
                    />
                    <Route path="/verify-email" element={<VerifyEmailPage />} />
                    <Route
                      path="/forgot-password"
                      element={
                        <PublicAuthRoute>
                          <ForgotPasswordPage />
                        </PublicAuthRoute>
                      }
                    />
                    <Route
                      path="/recover-username"
                      element={
                        <PublicAuthRoute>
                          <RecoverUsernamePage />
                        </PublicAuthRoute>
                      }
                    />
                    <Route path="/reset-password" element={<ResetPasswordPage />} />
                    <Route
                      path="/mfa"
                      element={
                        <PublicAuthRoute>
                          <MfaPage />
                        </PublicAuthRoute>
                      }
                    />
                    <Route path="/passkey" element={<Navigate to="/signin" replace />} />
                    <Route
                      path="/signed-out"
                      element={
                        <PublicAuthRoute>
                          <SignedOutPage />
                        </PublicAuthRoute>
                      }
                    />
                    <Route path="/authorize" element={<AuthorizePage />} />

                    {/* Public Legal & Policy Routes */}
                    <Route path="/terms" element={<TermsPage />} />
                    <Route path="/privacy" element={<PrivacyPolicyPage />} />
                    <Route path="/acceptable-use" element={<AcceptableUsePage />} />

                    {/* Error & Status Routes */}
                    <Route
                      path="/locked"
                      element={
                        <PublicAuthRoute>
                          <ErrorPage kind="locked" />
                        </PublicAuthRoute>
                      }
                    />
                    <Route
                      path="/session-expired"
                      element={
                        <PublicAuthRoute>
                          <ErrorPage kind="session-expired" />
                        </PublicAuthRoute>
                      }
                    />
                    <Route path="/error" element={<ErrorPage kind="unexpected" />} />

                    {/* Signed-In Account Routes */}
                    <Route path="/account" element={<OverviewPage />} />
                    <Route path="/account/profile" element={<ProfilePage />} />
                    <Route path="/account/security" element={<SecurityPage />} />
                    <Route path="/account/devices" element={<DevicesPage />} />
                    <Route path="/account/products" element={<ProductsPage />} />
                    <Route path="/account/privacy" element={<PrivacyPage />} />
                    <Route path="/account/preferences" element={<PreferencesPage />} />

                    {/* Owner-Only Developer Console Routes */}
                    <Route path="/developer" element={<DeveloperOverviewPage />} />
                    <Route path="/developer/apps" element={<DeveloperAppsPage />} />
                    <Route path="/developer/apps/new" element={<DeveloperAppCreatePage />} />
                    <Route path="/developer/apps/:clientId" element={<DeveloperAppDetailPage />} />
                    <Route path="/developer/audit" element={<DeveloperAuditPage />} />

                    {/* 404 Catch-all */}
                    <Route path="*" element={<ErrorPage kind="not-found" />} />
                  </Routes>
                </Suspense>
              </AuthProvider>
            </AuthDraftProvider>
          </BrowserRouter>
        </ToastProvider>
      </ErrorBoundary>
    </ThemeProvider>
  );
}
