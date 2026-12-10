import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { Input } from '../../design/components/Input';
import { PasswordInput } from '../../design/components/PasswordInput';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { contentEn } from '../../content/content.en';
import { useBackend } from '../../lib/useBackend';
import { RESEND_COOLDOWN_SECONDS, setResendCooldown } from '../../lib/resendCooldown';
import { extractRawReturnPath } from '../../lib/navigationPolicy';
import { ServiceError } from '../../services/types';
import {
  evaluateRegistrationPassword,
  GENDER_OPTIONS,
  MONTH_OPTIONS,
  validateDateOfBirth,
  validateFirstName,
  validateGender,
  validateLastName,
  validateRecoveryEmail,
  validateUsername,
} from '../../services/registrationValidation';

type RegistrationStep = 1 | 2 | 3 | 4 | 5 | 6;

const GENDER_STORAGE_MAP: Record<string, 'female' | 'male' | 'rather_not_say' | 'custom'> = {
  Female: 'female',
  Male: 'male',
  'Rather not say': 'rather_not_say',
  Custom: 'custom',
};

export function RegisterPage() {
  const backend = useBackend();
  const copy = contentEn.auth.register;
  const location = useLocation();
  const navigate = useNavigate();

  const [step, setStep] = useState<RegistrationStep>(1);

  // In-memory active session form state only — all empty by default, never defaulted or persisted
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [birthMonth, setBirthMonth] = useState('');
  const [birthDay, setBirthDay] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [gender, setGender] = useState('');
  const [customGender, setCustomGender] = useState('');
  const [username, setUsername] = useState('');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  // Per-field inline validation errors
  const [firstNameError, setFirstNameError] = useState('');
  const [lastNameError, setLastNameError] = useState('');
  const [dobError, setDobError] = useState('');
  const [genderError, setGenderError] = useState('');
  const [customGenderError, setCustomGenderError] = useState('');
  const [usernameError, setUsernameError] = useState('');
  const [recoveryEmailError, setRecoveryEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [confirmPasswordError, setConfirmPasswordError] = useState('');
  const [termsError, setTermsError] = useState('');
  const [serviceNotice, setServiceNotice] = useState('');
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [attemptedSteps, setAttemptedSteps] = useState<Record<RegistrationStep, boolean>>({
    1: false,
    2: false,
    3: false,
    4: false,
    5: false,
    6: false,
  });

  const markAttempted = (targetStep: RegistrationStep) => {
    setAttemptedSteps((prev) => (prev[targetStep] ? prev : { ...prev, [targetStep]: true }));
  };

  // Step 1 — Name
  const handleFirstNameChange = (val: string) => {
    setFirstName(val);
    if (attemptedSteps[1] || firstNameError) {
      setFirstNameError(validateFirstName(val).error);
    }
  };

  const handleLastNameChange = (val: string) => {
    setLastName(val);
    if (attemptedSteps[1] || lastNameError) {
      setLastNameError(validateLastName(val).error);
    }
  };

  const handleNextStep1 = (e: React.FormEvent) => {
    e.preventDefault();
    markAttempted(1);
    const fnResult = validateFirstName(firstName);
    const lnResult = validateLastName(lastName);
    setFirstNameError(fnResult.error);
    setLastNameError(lnResult.error);

    if (!fnResult.valid || !lnResult.valid) {
      return;
    }

    setFirstName(fnResult.normalized ?? '');
    setLastName(lnResult.normalized ?? '');
    advanceToStep(2);
  };

  // Step 2 — Date of Birth & Gender (both strictly required; no default gender)
  const revalidateDob = (m: string, d: string, y: string) => {
    if (attemptedSteps[2] || dobError) {
      setDobError(validateDateOfBirth(m, d, y).error);
    }
  };

  const handleBirthMonthChange = (val: string) => {
    setBirthMonth(val);
    revalidateDob(val, birthDay, birthYear);
  };

  const handleBirthDayChange = (val: string) => {
    setBirthDay(val);
    revalidateDob(birthMonth, val, birthYear);
  };

  const handleBirthYearChange = (val: string) => {
    setBirthYear(val);
    revalidateDob(birthMonth, birthDay, val);
  };

  const handleGenderChange = (val: string) => {
    setGender(val);
    if (val !== 'Custom') {
      setCustomGender('');
      setCustomGenderError('');
    }
    if (attemptedSteps[2] || genderError || customGenderError) {
      const res = validateGender(val, val === 'Custom' ? customGender : '');
      setGenderError(res.genderError);
      if (val !== 'Custom') {
        setCustomGenderError('');
      }
    }
  };

  const handleCustomGenderChange = (val: string) => {
    setCustomGender(val);
    if (attemptedSteps[2] || customGenderError) {
      const res = validateGender(gender, val);
      setCustomGenderError(res.customGenderError);
    }
  };

  const handleNextStep2 = (e: React.FormEvent) => {
    e.preventDefault();
    markAttempted(2);
    const dobResult = validateDateOfBirth(birthMonth, birthDay, birthYear);
    const genderResult = validateGender(gender, customGender);

    setDobError(dobResult.error);
    setGenderError(genderResult.genderError);
    setCustomGenderError(genderResult.customGenderError);

    if (!dobResult.valid || !genderResult.valid) {
      return;
    }

    if (gender === 'Custom') {
      setCustomGender(customGender.trim());
    }
    advanceToStep(3);
  };

  // Step 3 — Username
  const handleUsernameChange = (val: string) => {
    setUsername(val);
    if (attemptedSteps[3] || usernameError) {
      setUsernameError(validateUsername(val).error);
    }
  };

  const handleNextStep3 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (checkingUsername || submitting) return;
    markAttempted(3);
    const res = validateUsername(username);
    setUsernameError(res.error);
    if (!res.valid) {
      return;
    }

    const normalized = res.normalized ?? username.trim().toLowerCase();
    setCheckingUsername(true);
    setServiceNotice('');
    try {
      const availability = await backend.auth.checkUsernameAvailability(normalized);
      if (!availability.available) {
        setUsernameError('That username is taken. Try another.');
        return;
      }
      setUsername(normalized);
      advanceToStep(4);
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'SERVICE_UNAVAILABLE') {
        setServiceNotice(err.message);
        return;
      }
      setUsername(normalized);
      advanceToStep(4);
    } finally {
      setCheckingUsername(false);
    }
  };

  // Step 4 — Recovery Email
  const handleRecoveryEmailChange = (val: string) => {
    setRecoveryEmail(val);
    if (attemptedSteps[4] || recoveryEmailError) {
      setRecoveryEmailError(validateRecoveryEmail(val).error);
    }
  };

  const handleNextStep4 = (e: React.FormEvent) => {
    e.preventDefault();
    markAttempted(4);
    const res = validateRecoveryEmail(recoveryEmail);
    setRecoveryEmailError(res.error);
    if (!res.valid) {
      return;
    }
    setRecoveryEmail(res.normalized ?? recoveryEmail.trim());
    advanceToStep(5);
  };

  // Step 5 — Password & Confirm Password (never trim or alter password input)
  const validateConfirmMatch = (pw: string, confirmPw: string): string => {
    if (!confirmPw) {
      return 'Confirm your password.';
    }
    if (pw !== confirmPw) {
      return 'Passwords do not match.';
    }
    return '';
  };

  const handlePasswordChange = (val: string) => {
    setPassword(val);
    if (attemptedSteps[5] || passwordError) {
      setPasswordError(evaluateRegistrationPassword(val).error);
    }
    if (attemptedSteps[5] || confirmPasswordError) {
      if (!confirmPassword && !attemptedSteps[5]) {
        setConfirmPasswordError('');
      } else {
        setConfirmPasswordError(validateConfirmMatch(val, confirmPassword));
      }
    }
  };

  const handleConfirmPasswordChange = (val: string) => {
    setConfirmPassword(val);
    if (attemptedSteps[5] || confirmPasswordError) {
      setConfirmPasswordError(validateConfirmMatch(password, val));
    }
  };

  const handleNextStep5 = (e: React.FormEvent) => {
    e.preventDefault();
    markAttempted(5);
    const res = evaluateRegistrationPassword(password);
    const nextConfirmError = validateConfirmMatch(password, confirmPassword);
    setPasswordError(res.error);
    setConfirmPasswordError(nextConfirmError);
    if (res.error || nextConfirmError) {
      return;
    }
    advanceToStep(6);
  };

  // Step 6 — Terms & Privacy Agreement
  const handleTermsChange = (checked: boolean) => {
    setAcceptedTerms(checked);
    setServiceNotice('');
    if (attemptedSteps[6] || termsError) {
      setTermsError(checked ? '' : copy.termsRequiredError);
    }
  };

  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    markAttempted(6);
    setServiceNotice('');

    if (!acceptedTerms) {
      setTermsError(copy.termsRequiredError);
      return;
    }
    setTermsError('');

    const fnOk = validateFirstName(firstName).valid;
    const lnOk = validateLastName(lastName).valid;
    const dobResult = validateDateOfBirth(birthMonth, birthDay, birthYear);
    const genderResult = validateGender(gender, customGender);
    const mappedGender = GENDER_STORAGE_MAP[gender];
    const userOk = validateUsername(username).valid;
    const emailOk = validateRecoveryEmail(recoveryEmail).valid;
    const pwOk =
      !evaluateRegistrationPassword(password).error &&
      Boolean(confirmPassword) &&
      password === confirmPassword;

    if (!fnOk || !lnOk) {
      setStep(1);
      return;
    }
    if (!dobResult.valid || !dobResult.normalized || !genderResult.valid || !mappedGender) {
      setDobError(dobResult.error);
      setGenderError(genderResult.genderError);
      setCustomGenderError(genderResult.customGenderError);
      setStep(2);
      return;
    }
    if (!userOk) {
      setStep(3);
      return;
    }
    if (!emailOk) {
      setStep(4);
      return;
    }
    if (!pwOk) {
      setStep(5);
      return;
    }

    setSubmitting(true);
    try {
      const result = await backend.auth.registerAccount({
        firstName: firstName.trim(),
        lastName: lastName.trim() || undefined,
        birthDate: dobResult.normalized,
        gender: mappedGender,
        customGender: mappedGender === 'custom' ? customGender.trim() : undefined,
        username: username.trim().toLowerCase(),
        recoveryEmail: recoveryEmail.trim().toLowerCase(),
        password,
        locale: 'en',
      });
      setPassword('');
      setConfirmPassword('');
      if (result.emailSent !== false) {
        setResendCooldown('verify-email', result.email, RESEND_COOLDOWN_SECONDS);
      }
      const rawFrom = extractRawReturnPath(location);
      navigate('/verify-email', {
        replace: true,
        state: {
          email: result.email,
          opastarEmail: result.opastarEmail,
          emailSent: result.emailSent,
          ...(rawFrom ? { from: rawFrom } : {}),
        },
      });
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'SERVICE_UNAVAILABLE') {
        setServiceNotice(err.message);
      } else {
        setServiceNotice(
          err instanceof Error ? err.message : 'Unable to create account right now.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const advanceToStep = (nextStep: RegistrationStep) => {
    setServiceNotice('');
    setStep(nextStep);
    const rawFrom = extractRawReturnPath(location);
    navigate(`${location.pathname}${location.search}`, {
      state: {
        ...(rawFrom ? { from: rawFrom } : {}),
        opastarRegStep: nextStep,
      },
    });
  };

  const goBackTo = (targetStep: RegistrationStep) => {
    setServiceNotice('');
    const historyStep = (location.state as { opastarRegStep?: number } | null)?.opastarRegStep;
    if (historyStep === step && step > 1) {
      navigate(-1);
    } else {
      setStep(targetStep);
    }
  };

  const canReachStep = (target: RegistrationStep): boolean => {
    if (target <= 1) return true;
    if (!validateFirstName(firstName).valid || !validateLastName(lastName).valid) return false;
    if (target <= 2) return true;
    if (
      !validateDateOfBirth(birthMonth, birthDay, birthYear).valid ||
      !validateGender(gender, customGender).valid
    ) {
      return false;
    }
    if (target <= 3) return true;
    if (!validateUsername(username).valid) return false;
    if (target <= 4) return true;
    if (!validateRecoveryEmail(recoveryEmail).valid) return false;
    if (target <= 5) return true;
    return (
      !evaluateRegistrationPassword(password).error &&
      Boolean(confirmPassword) &&
      password === confirmPassword
    );
  };

  useEffect(() => {
    const historyStep = (location.state as { opastarRegStep?: RegistrationStep } | null)
      ?.opastarRegStep ?? 1;

    if (historyStep === step) return;

    if (historyStep < step) {
      setServiceNotice('');
      setStep(historyStep);
      return;
    }

    if (canReachStep(historyStep)) {
      setServiceNotice('');
      setStep(historyStep);
    } else {
      navigate(location.pathname, {
        replace: true,
        state: step > 1 ? { opastarRegStep: step } : null,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  const titles: Record<RegistrationStep, { title: string; subtitle: string }> = {
    1: {
      title: 'Create an Opastar Account',
      subtitle: 'Enter your name',
    },
    2: {
      title: 'Basic information',
      subtitle: 'Enter your birthday and gender',
    },
    3: {
      title: 'Create your username',
      subtitle: 'Create a username that represents you across Opastar.',
    },
    4: {
      title: 'Add a recovery email',
      subtitle: 'Enter a recovery email address where you can be reached',
    },
    5: {
      title: 'Create a strong password',
      subtitle: 'Use at least 12 characters or a memorable passphrase',
    },
    6: {
      title: 'Privacy and Terms',
      subtitle: 'To continue, review and agree to the Terms and Conditions and Privacy Policy below',
    },
  };

  return (
    <PublicAuthLayout title={titles[step].title} subtitle={titles[step].subtitle}>
      <div className="flex flex-col gap-5">
        {/* Step Progress Indicator */}
        <div
          aria-label={`Registration step ${step} of 6`}
          className="flex items-center justify-between gap-3"
        >
          <span
            style={{ color: 'var(--color-text-secondary)' }}
            className="text-[12px] font-semibold tabular-nums whitespace-nowrap shrink-0"
          >
            Step {step} of 6
          </span>
          <div className="flex flex-1 items-center gap-1.5" aria-hidden="true">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <span
                key={idx}
                style={{
                  backgroundColor:
                    idx <= step ? 'var(--color-accent-strong)' : 'var(--color-border-subtle)',
                }}
                className="opastar-transition h-1 flex-1 rounded-full"
              />
            ))}
          </div>
        </div>

        {step === 1 && (
          <form onSubmit={handleNextStep1} noValidate className="flex flex-col gap-4">
            <Input
              appearance="outlined"
              initialVisualFocus
              type="text"
              name="firstName"
              autoComplete="given-name"
              enterKeyHint="next"
              label="First name"
              value={firstName}
              onChange={(e) => handleFirstNameChange(e.target.value)}
              error={firstNameError}
            />

            <Input
              appearance="outlined"
              type="text"
              name="lastName"
              autoComplete="family-name"
              enterKeyHint="next"
              label="Last name (optional)"
              value={lastName}
              onChange={(e) => handleLastNameChange(e.target.value)}
              error={lastNameError}
            />

            <div className="flex items-center justify-between gap-3 pt-2">
              <Link
                to="/signin"
                style={{ color: 'var(--color-link)' }}
                className="inline-flex min-h-[44px] items-center text-[14px] font-semibold hover:underline"
              >
                Sign in instead
              </Link>
              <Button type="submit" variant="primary" size="md">
                Next
              </Button>
            </div>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleNextStep2} noValidate className="flex flex-col gap-5">
            <div className="flex flex-col gap-1.5">
              <div className="grid grid-cols-3 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="reg-birth-month"
                    className="text-[13px] font-medium"
                    style={{ color: dobError ? 'var(--color-error)' : 'var(--color-text-secondary)' }}
                  >
                    Month
                  </label>
                  <select
                    id="reg-birth-month"
                    value={birthMonth}
                    onChange={(e) => handleBirthMonthChange(e.target.value)}
                    aria-invalid={dobError ? true : undefined}
                    aria-describedby={dobError ? 'reg-dob-error' : undefined}
                    style={{
                      backgroundColor: 'var(--color-surface-2)',
                      color: birthMonth ? 'var(--color-text)' : 'var(--color-text-secondary)',
                      borderColor: dobError ? 'var(--color-error)' : 'var(--color-input-border)',
                    }}
                    className="opastar-transition w-full min-h-[48px] rounded-[10px] border-[1.5px] px-3 text-[16px] focus:outline-none focus:border-[var(--color-accent)]"
                  >
                    <option value="">Month</option>
                    {MONTH_OPTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="reg-birth-day"
                    className="text-[13px] font-medium"
                    style={{ color: dobError ? 'var(--color-error)' : 'var(--color-text-secondary)' }}
                  >
                    Day
                  </label>
                  <input
                    id="reg-birth-day"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={2}
                    placeholder="DD"
                    value={birthDay}
                    onChange={(e) => handleBirthDayChange(e.target.value)}
                    aria-invalid={dobError ? true : undefined}
                    aria-describedby={dobError ? 'reg-dob-error' : undefined}
                    style={{
                      backgroundColor: 'var(--color-surface-2)',
                      color: 'var(--color-text)',
                      borderColor: dobError ? 'var(--color-error)' : 'var(--color-input-border)',
                    }}
                    className="opastar-transition tabular-nums w-full min-h-[48px] rounded-[10px] border-[1.5px] px-3 text-[16px] text-center placeholder:text-[var(--color-text-secondary)]/65 focus:outline-none focus:border-[var(--color-accent)]"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="reg-birth-year"
                    className="text-[13px] font-medium"
                    style={{ color: dobError ? 'var(--color-error)' : 'var(--color-text-secondary)' }}
                  >
                    Year
                  </label>
                  <input
                    id="reg-birth-year"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={4}
                    placeholder="YYYY"
                    value={birthYear}
                    onChange={(e) => handleBirthYearChange(e.target.value)}
                    aria-invalid={dobError ? true : undefined}
                    aria-describedby={dobError ? 'reg-dob-error' : undefined}
                    style={{
                      backgroundColor: 'var(--color-surface-2)',
                      color: 'var(--color-text)',
                      borderColor: dobError ? 'var(--color-error)' : 'var(--color-input-border)',
                    }}
                    className="opastar-transition tabular-nums w-full min-h-[48px] rounded-[10px] border-[1.5px] px-3 text-[16px] text-center placeholder:text-[var(--color-text-secondary)]/65 focus:outline-none focus:border-[var(--color-accent)]"
                  />
                </div>
              </div>

              {dobError && (
                <p
                  id="reg-dob-error"
                  role="alert"
                  style={{ color: 'var(--color-error)' }}
                  className="text-[13px] leading-[1.4]"
                >
                  {dobError}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="reg-gender"
                className="text-[13px] font-medium"
                style={{ color: genderError ? 'var(--color-error)' : 'var(--color-text-secondary)' }}
              >
                Gender
              </label>
              <select
                id="reg-gender"
                value={gender}
                onChange={(e) => handleGenderChange(e.target.value)}
                aria-invalid={genderError ? true : undefined}
                aria-describedby={genderError ? 'reg-gender-error' : undefined}
                style={{
                  backgroundColor: 'var(--color-surface-2)',
                  color: gender ? 'var(--color-text)' : 'var(--color-text-secondary)',
                  borderColor: genderError ? 'var(--color-error)' : 'var(--color-input-border)',
                }}
                className="opastar-transition w-full min-h-[48px] rounded-[10px] border-[1.5px] px-3 text-[16px] focus:outline-none focus:border-[var(--color-accent)]"
              >
                <option value="">Select gender</option>
                {GENDER_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>

              {genderError && (
                <p
                  id="reg-gender-error"
                  role="alert"
                  style={{ color: 'var(--color-error)' }}
                  className="text-[13px] leading-[1.4]"
                >
                  {genderError}
                </p>
              )}
            </div>

            {gender === 'Custom' && (
              <Input
                appearance="outlined"
                type="text"
                name="customGender"
                label="Enter your gender"
                value={customGender}
                onChange={(e) => handleCustomGenderChange(e.target.value)}
                error={customGenderError}
                helperText={!customGenderError ? 'Up to 50 characters.' : undefined}
              />
            )}

            <div className="flex items-center justify-between gap-3 pt-2">
              <Button type="button" variant="secondary" size="md" onClick={() => goBackTo(1)}>
                Back
              </Button>
              <Button type="submit" variant="primary" size="md">
                Next
              </Button>
            </div>
          </form>
        )}

        {step === 3 && (
          <form onSubmit={handleNextStep3} noValidate className="flex flex-col gap-4">
            <Input
              appearance="outlined"
              initialVisualFocus
              type="text"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              label="Username"
              value={username}
              onChange={(e) => handleUsernameChange(e.target.value)}
              error={usernameError}
              helperText={
                !usernameError
                  ? 'Use letters, numbers, or periods (3–48 characters).'
                  : undefined
              }
              suffix="@opastar.com"
            />

            {serviceNotice && (
              <Alert variant="info" title="Account service unavailable">
                {serviceNotice}
              </Alert>
            )}

            <div className="flex items-center justify-between gap-3 pt-4">
              <Button type="button" variant="secondary" size="md" onClick={() => goBackTo(2)}>
                Back
              </Button>
              <Button type="submit" variant="primary" size="md" loading={checkingUsername}>
                Next
              </Button>
            </div>
          </form>
        )}

        {step === 4 && (
          <form onSubmit={handleNextStep4} noValidate className="flex flex-col gap-4">
            <Input
              appearance="outlined"
              initialVisualFocus
              type="email"
              name="recoveryEmail"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              label="Recovery email address"
              value={recoveryEmail}
              onChange={(e) => handleRecoveryEmailChange(e.target.value)}
              error={recoveryEmailError}
            />

            <p style={{ color: 'var(--color-text-secondary)' }} className="text-[13px] leading-[1.45]">
              You’ll use this private address to verify your account, reset your password, and receive security alerts. It is never shared automatically with Opastar products.
            </p>

            <div className="flex items-center justify-between gap-3 pt-4">
              <Button type="button" variant="secondary" size="md" onClick={() => goBackTo(3)}>
                Back
              </Button>
              <Button type="submit" variant="primary" size="md">
                Next
              </Button>
            </div>
          </form>
        )}

        {step === 5 && (
          <form onSubmit={handleNextStep5} noValidate className="flex flex-col gap-4">
            <PasswordInput
              appearance="outlined"
              initialVisualFocus
              name="new-password"
              autoComplete="new-password"
              enterKeyHint="next"
              label="Password"
              value={password}
              onChange={(e) => handlePasswordChange(e.target.value)}
              error={passwordError}
              showStrengthMeter
            />

            <PasswordInput
              appearance="outlined"
              name="confirm-password"
              autoComplete="new-password"
              enterKeyHint="next"
              label="Confirm password"
              value={confirmPassword}
              onChange={(e) => handleConfirmPasswordChange(e.target.value)}
              error={confirmPasswordError}
            />

            <div className="flex items-center justify-between gap-3 pt-4">
              <Button type="button" variant="secondary" size="md" onClick={() => goBackTo(4)}>
                Back
              </Button>
              <Button type="submit" variant="primary" size="md">
                Next
              </Button>
            </div>
          </form>
        )}

        {step === 6 && (
          <form onSubmit={handleFinalSubmit} noValidate className="flex flex-col gap-5">
            <div
              style={{
                backgroundColor: 'var(--color-surface-2)',
                borderColor: 'var(--color-card-border)',
              }}
              className="max-h-[220px] overflow-y-auto rounded-[14px] border p-4 text-[13px] leading-[1.6]"
            >
              <p className="font-semibold mb-2">Opastar Terms and Conditions &amp; Privacy Notice</p>
              <p style={{ color: 'var(--color-text-secondary)' }} className="mb-2">
                When you create an Opastar Account, you agree to our{' '}
                <Link
                  to="/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--color-link)' }}
                  className="font-medium hover:underline"
                >
                  Terms and Conditions
                </Link>
                . Our collection and handling of information are described in our{' '}
                <Link
                  to="/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--color-link)' }}
                  className="font-medium hover:underline"
                >
                  Privacy Policy
                </Link>
                .
              </p>
              <p style={{ color: 'var(--color-text-secondary)' }}>
                Use of Opastar services is also governed by our{' '}
                <Link
                  to="/acceptable-use"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--color-link)' }}
                  className="font-medium hover:underline"
                >
                  Acceptable Use Policy
                </Link>
                .
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="flex items-start gap-2.5 text-[14px] leading-[1.45] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => handleTermsChange(e.target.checked)}
                  aria-invalid={termsError ? true : undefined}
                  aria-describedby={termsError ? 'reg-terms-error' : undefined}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--color-accent)] cursor-pointer shrink-0"
                />
                <span style={{ color: 'var(--color-text)' }}>
                  {copy.termsPrefix}{' '}
                  <Link
                    to="/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    style={{ color: 'var(--color-link)' }}
                    className="font-medium hover:underline"
                  >
                    {copy.termsLink}
                  </Link>{' '}
                  {copy.andWord}{' '}
                  <Link
                    to="/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    style={{ color: 'var(--color-link)' }}
                    className="font-medium hover:underline"
                  >
                    {copy.privacyLink}
                  </Link>
                  .
                </span>
              </label>

              {termsError && (
                <p
                  id="reg-terms-error"
                  role="alert"
                  style={{ color: 'var(--color-error)' }}
                  className="text-[13px] leading-[1.4]"
                >
                  {termsError}
                </p>
              )}
            </div>

            {serviceNotice && (
              <Alert variant="info" title="Unable to create account">
                {serviceNotice}
              </Alert>
            )}

            <div className="flex items-center justify-between gap-3 pt-2">
              <Button
                type="button"
                variant="secondary"
                size="md"
                disabled={submitting}
                onClick={() => goBackTo(5)}
              >
                Back
              </Button>
              <Button type="submit" variant="primary" size="md" loading={submitting}>
                {copy.submitButton}
              </Button>
            </div>
          </form>
        )}
      </div>
    </PublicAuthLayout>
  );
}
