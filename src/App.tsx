import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './design/ThemeContext';
import { ToastProvider } from './design/components/Toast';
import { LogoFilterDefs } from './design/components/Logo';
import { AuthProvider } from './context/AuthContext';
import { AuthDraftProvider } from './context/AuthDraftContext';
import { ErrorBoundary } from './design/components/ErrorBoundary';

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

export default function App() {
  return (
    <ThemeProvider>
      <LogoFilterDefs />
      <ErrorBoundary>
        <ToastProvider>
          <AuthProvider>
            <AuthDraftProvider>
              <BrowserRouter>
                <Routes>
              {/* Default root redirects cleanly to Sign In */}
              <Route path="/" element={<Navigate to="/signin" replace />} />

              {/* Public Auth Routes */}
              <Route path="/signin" element={<SignInPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/verify-email" element={<VerifyEmailPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/recover-username" element={<RecoverUsernamePage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/mfa" element={<MfaPage />} />
              <Route path="/passkey" element={<PasskeyPage />} />
              <Route path="/signed-out" element={<SignedOutPage />} />
              <Route path="/authorize" element={<AuthorizePage />} />

              {/* Public Legal & Policy Routes */}
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/privacy" element={<PrivacyPolicyPage />} />
              <Route path="/acceptable-use" element={<AcceptableUsePage />} />

              {/* Error & Status Routes */}
              <Route path="/locked" element={<ErrorPage kind="locked" />} />
              <Route path="/session-expired" element={<ErrorPage kind="session-expired" />} />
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
              </BrowserRouter>
            </AuthDraftProvider>
          </AuthProvider>
        </ToastProvider>
      </ErrorBoundary>
    </ThemeProvider>
  );
}
