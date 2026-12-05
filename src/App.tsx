import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ThemeProvider } from './design/ThemeContext';
import { ToastProvider } from './design/components/Toast';
import { LogoFilterDefs } from './design/components/Logo';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthDraftProvider } from './context/AuthDraftContext';
import { ErrorBoundary } from './design/components/ErrorBoundary';
import { resolveSafeReturnPath } from './lib/navigationPolicy';

import { SignInPage } from './pages/public/SignInPage';
import { RegisterPage } from './pages/public/RegisterPage';
import { VerifyEmailPage } from './pages/public/VerifyEmailPage';
import { ForgotPasswordPage } from './pages/public/ForgotPasswordPage';
import { RecoverUsernamePage } from './pages/public/RecoverUsernamePage';
import { ResetPasswordPage } from './pages/public/ResetPasswordPage';
import { MfaPage } from './pages/public/MfaPage';
import { PasskeyPage } from './pages/public/PasskeyPage';
import { SignedOutPage } from './pages/public/SignedOutPage';
import { AuthorizePage } from './pages/public/AuthorizePage';
import { ErrorPage } from './pages/public/ErrorPage';

import { OverviewPage } from './pages/account/OverviewPage';
import { ProfilePage } from './pages/account/ProfilePage';
import { SecurityPage } from './pages/account/SecurityPage';
import { DevicesPage } from './pages/account/DevicesPage';
import { ProductsPage } from './pages/account/ProductsPage';
import { PrivacyPage } from './pages/account/PrivacyPage';
import { PreferencesPage } from './pages/account/PreferencesPage';

import { TermsPage } from './pages/legal/TermsPage';
import { PrivacyPolicyPage } from './pages/legal/PrivacyPolicyPage';
import { AcceptableUsePage } from './pages/legal/AcceptableUsePage';

function PublicAuthRoute({ children }: { children: React.ReactElement }) {
  const { loading, signedIn } = useAuth();
  const location = useLocation();

  if (!loading && signedIn) {
    const rawFrom = (location.state as { from?: unknown } | null)?.from;
    return <Navigate to={resolveSafeReturnPath(rawFrom, '/account')} replace />;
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
                <Routes>
                  {/* Default root redirects cleanly to Sign In (or /account via PublicAuthRoute when signed in) */}
                  <Route path="/" element={<Navigate to="/signin" replace />} />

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
                  <Route
                    path="/passkey"
                    element={
                      <PublicAuthRoute>
                        <PasskeyPage />
                      </PublicAuthRoute>
                    }
                  />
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

                  {/* 404 Catch-all */}
                  <Route path="*" element={<ErrorPage kind="not-found" />} />
                </Routes>
              </AuthProvider>
            </AuthDraftProvider>
          </BrowserRouter>
        </ToastProvider>
      </ErrorBoundary>
    </ThemeProvider>
  );
}
