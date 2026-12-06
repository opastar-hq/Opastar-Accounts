import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, Fingerprint, User } from 'lucide-react';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { Input } from '../../design/components/Input';
import { PasswordInput } from '../../design/components/PasswordInput';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { contentEn } from '../../content/content.en';
import { useAuthDraft } from '../../context/AuthDraftContext';
import { useAuth } from '../../context/AuthContext';
import { useBackend } from '../../lib/useBackend';
import { ensureResendCooldown, RESEND_COOLDOWN_SECONDS } from '../../lib/resendCooldown';
import {
  extractRawReturnPath,
  extractSafeReturnPath,
  isServerOAuthNavigationPath,
} from '../../lib/navigationPolicy';
import { validateRecoveryEmail } from '../../services/registrationValidation';
import { ServiceError } from '../../services/types';

export function SignInPage() {
  const backend = useBackend();
  const navigate = useNavigate();
  const location = useLocation();
  const copy = contentEn.auth.signIn;
  const { signInIdentifier: identifier, setSignInIdentifier: setIdentifier } = useAuthDraft();

  const { setSignedInUser } = useAuth();
  const [step, setStep] = useState<1 | 2>(() => {
    const historyStep = (location.state as { opastarSignInStep?: 1 | 2 } | null)?.opastarSignInStep;
    return historyStep === 2 && identifier.trim().length >= 3 ? 2 : 1;
  });
  const [password, setPassword] = useState('');
  const [rememberDevice, setRememberDevice] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [serviceNotice, setServiceNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const emailRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);

  const isValidOpastarUsername = (value: string): boolean =>
    value.length >= 3 && value.length <= 48 && /^[a-z0-9]+(\.[a-z0-9]+)*$/.test(value);

  const handleContinueEmail = (e: React.FormEvent) => {
    e.preventDefault();
    setServiceNotice('');
    setEmailError('');

    const trimmed = identifier.trim();
    if (!trimmed) {
      setEmailError('Enter your email or username.');
      return;
    }
    if (trimmed.length < 3) {
      setEmailError('Enter a valid email or username.');
      return;
    }

    const lower = trimmed.toLowerCase();
    const isUsernameOnly = !lower.includes('@');
    const isOpastarAddress = lower.endsWith('@opastar.com');

    if (isUsernameOnly || isOpastarAddress) {
      const usernamePart = isOpastarAddress
        ? lower.slice(0, -'@opastar.com'.length)
        : lower;

      if (!isValidOpastarUsername(usernamePart)) {
        setEmailError(
          isOpastarAddress
            ? 'Enter a valid Opastar email address.'
            : 'Enter a valid email or username.'
        );
        return;
      }

      const formattedOpastarEmail = `${usernamePart}@opastar.com`;
      setIdentifier(formattedOpastarEmail);
      setStep(2);
      navigate(`${location.pathname}${location.search}`, {
        state: {
          ...(location.state as Record<string, unknown> | null),
          opastarSignInStep: 2,
        },
      });
      return;
    }

    const emailCheck = validateRecoveryEmail(trimmed);
    if (!emailCheck.valid) {
      setEmailError('Enter a valid email address.');
      return;
    }

    setIdentifier(emailCheck.normalized ?? trimmed);
    setStep(2);
    navigate(`${location.pathname}${location.search}`, {
      state: {
        ...(location.state as Record<string, unknown> | null),
        opastarSignInStep: 2,
      },
    });
  };

  useEffect(() => {
    const historyStep =
      (location.state as { opastarSignInStep?: 1 | 2 } | null)?.opastarSignInStep ?? 1;

    if (historyStep === step) return;

    if (historyStep === 1) {
      setStep(1);
      setPassword('');
      setPasswordError('');
      setServiceNotice('');
      return;
    }

    if (historyStep === 2) {
      if (identifier.trim().length >= 3) {
        setStep(2);
      } else {
        const rawFrom = extractRawReturnPath(location);
        navigate(`${location.pathname}${location.search}`, {
          replace: true,
          state: rawFrom ? { from: rawFrom } : null,
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setServiceNotice('');
    setPasswordError('');

    if (!password) {
      setPasswordError('Enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await backend.auth.signInWithPassword(identifier, password, rememberDevice);
      const rawFrom = extractRawReturnPath(location);
      if (result.requiresMfa) {
        navigate('/mfa', { state: rawFrom ? { from: rawFrom } : undefined });
        return;
      }
      if (result.requiresEmailVerification) {
        const pendingEmail = identifier.trim().toLowerCase();
        ensureResendCooldown('verify-email', pendingEmail, RESEND_COOLDOWN_SECONDS);
        navigate('/verify-email', {
          state: { email: pendingEmail, ...(rawFrom ? { from: rawFrom } : {}) },
        });
        return;
      }
      if (result.user) {
        setSignedInUser(result.user);
        const returnTo = extractSafeReturnPath(location, '/account');
        if (isServerOAuthNavigationPath(returnTo)) {
          window.location.assign(returnTo);
        } else {
          navigate(returnTo, { replace: true });
        }
      }
    } catch (err) {
      if (err instanceof ServiceError) {
        if (err.code === 'ACCOUNT_LOCKED') {
          navigate('/locked');
          return;
        }
        if (err.code === 'INVALID_CREDENTIALS') {
          setPasswordError(err.message);
          return;
        }
        setServiceNotice(err.message);
      } else {
        setServiceNotice(copy.genericError);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const emailSwitcherChip =
    step === 2 ? (
      <button
        type="button"
        onClick={() => {
          setPassword('');
          setPasswordError('');
          setServiceNotice('');
          const historyStep = (location.state as { opastarSignInStep?: number } | null)
            ?.opastarSignInStep;
          if (historyStep === 2) {
            navigate(-1);
          } else {
            setStep(1);
          }
        }}
        aria-label={`Change email or username from ${identifier}`}
        style={{
          backgroundColor: 'var(--color-surface-2)',
          borderColor: 'var(--color-card-border)',
          color: 'var(--color-text)',
        }}
        className="opastar-transition inline-flex max-w-full items-center gap-2 rounded-full border px-3 py-1.5 text-[14px] font-medium hover:border-[var(--color-accent)] cursor-pointer"
      >
        <span
          style={{
            backgroundColor: 'var(--color-accent-tint)',
            color: 'var(--color-link)',
          }}
          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
        >
          <User className="h-3 w-3" />
        </span>
        <span className="truncate">{identifier}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
      </button>
    ) : null;

  return (
    <PublicAuthLayout
      title={step === 1 ? copy.title : 'Welcome'}
      subtitle={step === 1 ? copy.subtitleStep1 : copy.subtitleStep2}
      leftExtra={emailSwitcherChip}
    >
      <div className="flex flex-col gap-5">
        {serviceNotice && (
          <Alert variant="info" title="Sign-in unavailable">
            {serviceNotice}
          </Alert>
        )}

        {step === 1 ? (
          <form onSubmit={handleContinueEmail} noValidate className="flex flex-col gap-4">
            <Input
              ref={emailRef}
              appearance="outlined"
              initialVisualFocus
              type="text"
              name="email"
              autoComplete="username"
              label={copy.emailLabel}
              value={identifier}
              onChange={(e) => {
                setIdentifier(e.target.value);
                if (emailError) setEmailError('');
              }}
              error={emailError}
            />

            <div>
              <Link
                to="/recover-username"
                state={{
                  fromSignIn: true,
                  ...(identifier.trim() ? { identifier: identifier.trim() } : {}),
                }}
                style={{ color: 'var(--color-link)' }}
                className="inline-block text-[14px] font-semibold hover:underline"
              >
                {copy.recoverEmailOrUsername}
              </Link>
            </div>

            <div className="flex items-center justify-between gap-3 pt-4">
              <Link
                to="/register"
                state={
                  extractRawReturnPath(location)
                    ? { from: extractRawReturnPath(location) }
                    : undefined
                }
                style={{ color: 'var(--color-link)' }}
                className="text-[14px] font-semibold hover:underline py-2"
              >
                {copy.createAccountLink}
              </Link>

              <Button type="submit" variant="primary" size="md">
                {copy.continueButton}
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSignIn} noValidate className="flex flex-col gap-4">
            <PasswordInput
              ref={passwordRef}
              appearance="outlined"
              initialVisualFocus
              name="password"
              autoComplete="current-password"
              label={copy.passwordLabel}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (passwordError) setPasswordError('');
                if (serviceNotice) setServiceNotice('');
              }}
              error={passwordError}
            />

            <div className="flex items-center justify-between gap-2 text-[14px]">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberDevice}
                  onChange={(e) => setRememberDevice(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--color-accent)] cursor-pointer"
                />
                <span style={{ color: 'var(--color-text-secondary)' }}>
                  {copy.rememberDevice}
                </span>
              </label>

              <Link
                to="/forgot-password"
                state={{
                  fromSignIn: true,
                  ...(identifier.trim() ? { identifier: identifier.trim() } : {}),
                }}
                style={{ color: 'var(--color-link)' }}
                className="font-semibold hover:underline whitespace-nowrap shrink-0"
              >
                {copy.forgotPassword}
              </Link>
            </div>

            <div className="flex items-center justify-between gap-3 pt-4">
              <Link
                to="/register"
                state={
                  extractRawReturnPath(location)
                    ? { from: extractRawReturnPath(location) }
                    : undefined
                }
                style={{ color: 'var(--color-link)' }}
                className="text-[14px] font-semibold hover:underline py-2"
              >
                {copy.createAccountLink}
              </Link>

              <Button type="submit" variant="primary" size="md" loading={submitting}>
                {copy.signInButton}
              </Button>
            </div>
          </form>
        )}

        <div className="flex items-center gap-3 pt-1">
          <span
            style={{ backgroundColor: 'var(--color-border-subtle)' }}
            className="h-px flex-1"
          />
          <span
            style={{ color: 'var(--color-text-secondary)' }}
            className="text-[13px]"
          >
            or
          </span>
          <span
            style={{ backgroundColor: 'var(--color-border-subtle)' }}
            className="h-px flex-1"
          />
        </div>

        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => {
              const rawFrom = extractRawReturnPath(location);
              navigate('/passkey', { state: rawFrom ? { from: rawFrom } : undefined });
            }}
            style={{
              backgroundColor: 'transparent',
              borderColor: 'var(--color-border)',
              color: 'var(--color-text)',
            }}
            className="opastar-transition inline-flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-full border px-5 py-2.5 text-[15px] font-medium hover:border-[var(--color-accent)] hover:bg-[var(--color-border-subtle)] cursor-pointer"
          >
            <Fingerprint className="h-4.5 w-4.5 shrink-0" />
            <span>{copy.passkeyButton}</span>
          </button>
        </div>
      </div>
    </PublicAuthLayout>
  );
}
