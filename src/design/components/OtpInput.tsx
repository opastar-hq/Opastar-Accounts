import React, { useId, useRef } from 'react';

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  onComplete?: (code: string) => void;
  length?: number;
  label?: string;
  error?: string;
  autoFocus?: boolean;
  disabled?: boolean;
}

export function OtpInput({
  value,
  onChange,
  onComplete,
  length = 6,
  label,
  error,
  autoFocus = false,
  disabled = false,
}: OtpInputProps) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const generatedId = useId();
  const errorId = `${generatedId}-error`;

  const digits = Array.from({ length }, (_, idx) => value[idx] ?? '');

  const focusBox = (index: number) => {
    const target = inputRefs.current[Math.max(0, Math.min(length - 1, index))];
    target?.focus();
    target?.select();
  };

  const handleChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = digits.map((d, i) => (i === index ? '' : d)).join('');
      onChange(next);
      return;
    }

    if (cleaned.length > 1) {
      const nextArr = [...digits];
      for (let i = 0; i < cleaned.length && index + i < length; i++) {
        nextArr[index + i] = cleaned[i];
      }
      const nextCode = nextArr.join('');
      onChange(nextCode);
      focusBox(Math.min(length - 1, index + cleaned.length));
      if (nextCode.length === length && /^\d+$/.test(nextCode)) {
        onComplete?.(nextCode);
      }
      return;
    }

    const nextArr = [...digits];
    nextArr[index] = cleaned;
    const nextCode = nextArr.join('');
    onChange(nextCode);
    if (index < length - 1) {
      focusBox(index + 1);
    }
    if (nextCode.length === length && /^\d+$/.test(nextCode)) {
      onComplete?.(nextCode);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (!digits[index] && index > 0) {
        e.preventDefault();
        const nextArr = [...digits];
        nextArr[index - 1] = '';
        onChange(nextArr.join(''));
        focusBox(index - 1);
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      focusBox(index - 1);
    } else if (e.key === 'ArrowRight' && index < length - 1) {
      e.preventDefault();
      focusBox(index + 1);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    if (!pasted) return;
    onChange(pasted);
    focusBox(Math.min(length - 1, pasted.length));
    if (pasted.length === length && /^\d+$/.test(pasted)) {
      onComplete?.(pasted);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {label && (
        <label
          htmlFor={`${generatedId}-0`}
          style={{ color: 'var(--color-text)' }}
          className="text-[14px] leading-[1.4] font-semibold"
        >
          {label}
        </label>
      )}
      <div
        role="group"
        aria-label={label || 'Verification code'}
        aria-describedby={error ? errorId : undefined}
        className="grid grid-cols-6 gap-2 sm:gap-2.5"
      >
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              inputRefs.current[index] = el;
            }}
            id={`${generatedId}-${index}`}
            type="text"
            inputMode="numeric"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            maxLength={length}
            value={digit}
            autoFocus={autoFocus && index === 0}
            disabled={disabled}
            aria-label={`Digit ${index + 1} of ${length}`}
            aria-invalid={error ? true : undefined}
            onChange={(e) => handleChange(index, e.target.value)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            onPaste={handlePaste}
            style={{
              backgroundColor: 'var(--color-surface-2)',
              color: 'var(--color-text)',
              borderColor: error ? 'var(--color-error)' : 'var(--color-border)',
            }}
            className="opastar-transition tabular-nums h-12 sm:h-13 w-full rounded-[12px] border text-center text-[20px] font-semibold focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)] disabled:opacity-60"
          />
        ))}
      </div>
      {error && (
        <p
          id={errorId}
          role="alert"
          style={{ color: 'var(--color-error)' }}
          className="text-[13px] leading-[1.4]"
        >
          {error}
        </p>
      )}
    </div>
  );
}
