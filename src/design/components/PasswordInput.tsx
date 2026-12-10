import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, Eye, EyeOff } from 'lucide-react';
import { contentEn } from '../../content/content.en';
import { evaluateRegistrationPassword } from '../../services/registrationValidation';

interface PasswordInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: string;
  error?: string;
  helperText?: string;
  showStrengthMeter?: boolean;
  appearance?: 'default' | 'outlined';
  initialVisualFocus?: boolean;
}

export const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(
  (
    {
      label,
      error,
      helperText,
      showStrengthMeter = false,
      appearance = 'default',
      initialVisualFocus = false,
      value = '',
      id,
      className = '',
      onFocus,
      onBlur,
      onClick,
      onSelect,
      onKeyUp,
      onChange,
      autoFocus,
      ...rest
    },
    ref
  ) => {
    const [visible, setVisible] = useState(false);
    const [nativeFocused, setNativeFocused] = useState(false);
    const [preFocused, setPreFocused] = useState(initialVisualFocus);

    const internalRef = useRef<HTMLInputElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const savedCaretRef = useRef<number | null>(null);
    const wasBlurredRef = useRef(false);

    const generatedId = useId();
    const inputId = id ?? generatedId;
    const errorId = `${inputId}-error`;
    const helperId = `${inputId}-helper`;

    const mergeRefs = (el: HTMLInputElement | null) => {
      internalRef.current = el;
      if (typeof ref === 'function') {
        ref(el);
      } else if (ref) {
        (ref as React.MutableRefObject<HTMLInputElement | null>).current = el;
      }
    };

    const stringVal = typeof value === 'string' ? value : String(value);
    const hasValue = stringVal.length > 0;
    const isVisuallyFocused = nativeFocused || preFocused;
    const isLabelFloating = isVisuallyFocused || hasValue;

    useEffect(() => {
      if (!preFocused || nativeFocused) return;
      const handlePointerDown = (e: PointerEvent) => {
        if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
          setPreFocused(false);
        }
      };
      document.addEventListener('pointerdown', handlePointerDown);
      return () => document.removeEventListener('pointerdown', handlePointerDown);
    }, [preFocused, nativeFocused]);

    const strength = evaluateRegistrationPassword(stringVal);
    const { passwordRules } = contentEn;

    const barColors: Record<number, string> = {
      0: 'var(--color-border-subtle)',
      1: 'var(--color-error)',
      2: 'var(--color-warning)',
      3: 'var(--color-accent)',
      4: 'var(--color-success)',
    };

    const describedBy: string[] = [];
    if (error) describedBy.push(errorId);
    else if (helperText) describedBy.push(helperId);

    const isOutlined = appearance === 'outlined';

    const saveCaretPosition = () => {
      const el = internalRef.current;
      if (!el) return;
      if (typeof el.selectionStart === 'number') {
        savedCaretRef.current = el.selectionStart;
      }
    };

    const restoreSavedCaret = () => {
      const el = internalRef.current;
      if (!el || savedCaretRef.current === null) return;
      const pos = Math.min(savedCaretRef.current, el.value.length);
      window.requestAnimationFrame(() => {
        try {
          el.setSelectionRange(pos, pos);
        } catch {
          // Ignore
        }
      });
    };

    return (
      <div className="flex flex-col gap-1.5">
        {!isOutlined && label && (
          <label
            htmlFor={inputId}
            style={{ color: 'var(--color-text)' }}
            className="text-[14px] leading-[1.4] font-semibold"
          >
            {label}
          </label>
        )}

        <div
          ref={containerRef}
          onClick={(e) => {
            if (!isOutlined) return;
            const el = internalRef.current;
            if (!el) return;
            if (e.target !== el) {
              el.focus();
              restoreSavedCaret();
            }
          }}
          className="relative flex items-center cursor-text"
        >
          <input
            ref={mergeRefs}
            id={inputId}
            type={visible ? 'text' : 'password'}
            value={value}
            autoFocus={initialVisualFocus ? false : autoFocus}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy.length > 0 ? describedBy.join(' ') : undefined}
            onFocus={(e) => {
              setPreFocused(false);
              setNativeFocused(true);
              if (wasBlurredRef.current) {
                restoreSavedCaret();
              }
              onFocus?.(e);
            }}
            onBlur={(e) => {
              saveCaretPosition();
              wasBlurredRef.current = true;
              setNativeFocused(false);
              setPreFocused(false);
              onBlur?.(e);
            }}
            onClick={(e) => {
              if (wasBlurredRef.current) {
                restoreSavedCaret();
                wasBlurredRef.current = false;
              } else {
                saveCaretPosition();
              }
              onClick?.(e);
            }}
            onSelect={(e) => {
              saveCaretPosition();
              onSelect?.(e);
            }}
            onKeyUp={(e) => {
              saveCaretPosition();
              onKeyUp?.(e);
            }}
            onChange={(e) => {
              savedCaretRef.current = e.target.selectionStart ?? e.target.value.length;
              onChange?.(e);
            }}
            style={{
              backgroundColor: isOutlined ? 'transparent' : 'var(--color-surface-2)',
              color: 'var(--color-text)',
              paddingLeft: isOutlined ? '16px' : undefined,
              borderColor: error
                ? 'var(--color-error)'
                : isVisuallyFocused
                ? 'var(--color-accent)'
                : 'var(--color-input-border)',
            }}
            className={[
              'opastar-transition w-full pr-11 text-[16px] leading-[1.4]',
              isOutlined
                ? 'min-h-[54px] rounded-[10px] border-[1.5px] py-3 placeholder:text-transparent focus:outline-none'
                : 'pl-4 min-h-[44px] rounded-[12px] border py-2.5 placeholder:text-[var(--color-text-secondary)]/65 focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]',
              className,
            ].join(' ')}
            {...rest}
          />

          {isOutlined && preFocused && !nativeFocused && !hasValue && (
            <span
              aria-hidden="true"
              style={{
                backgroundColor: 'var(--color-text)',
                width: '1.2px',
                left: '17.5px',
              }}
              className="opastar-caret-blink pointer-events-none absolute h-[20px]"
            />
          )}

          {isOutlined && label && (
            <label
              htmlFor={inputId}
              style={{
                backgroundColor: isLabelFloating ? 'var(--color-background)' : 'transparent',
                color: error
                  ? 'var(--color-error)'
                  : isVisuallyFocused
                  ? 'var(--color-accent)'
                  : 'var(--color-text-secondary)',
              }}
              className={[
                'opastar-transition pointer-events-none absolute left-3 px-1.5 leading-[1.2]',
                isLabelFloating
                  ? '-top-2.5 text-[12px] font-medium'
                  : 'top-1/2 -translate-y-1/2 text-[16px] font-normal',
              ].join(' ')}
            >
              {label}
            </label>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const inputEl = internalRef.current;
              const wasFocused = inputEl && document.activeElement === inputEl;
              const pos = inputEl?.selectionStart ?? null;
              setVisible((v) => !v);
              if (wasFocused && inputEl) {
                window.requestAnimationFrame(() => {
                  inputEl.focus({ preventScroll: true });
                  if (pos !== null) {
                    try {
                      inputEl.setSelectionRange(pos, pos);
                    } catch {
                      // Ignore
                    }
                  }
                });
              }
            }}
            aria-label={visible ? 'Hide password' : 'Show password'}
            aria-pressed={visible}
            style={{ color: 'var(--color-text-secondary)' }}
            className="opastar-transition absolute right-1 inline-flex h-11 w-11 items-center justify-center rounded-[10px] hover:bg-[var(--color-border-subtle)] hover:text-[var(--color-text)] cursor-pointer"
          >
            {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>

        {error ? (
          <p
            id={errorId}
            role="alert"
            style={{ color: 'var(--color-error)' }}
            className="text-[13px] leading-[1.4]"
          >
            {error}
          </p>
        ) : (
          helperText && (
            <p
              id={helperId}
              style={{ color: 'var(--color-text-secondary)' }}
              className="text-[13px] leading-[1.4]"
            >
              {helperText}
            </p>
          )
        )}

        {showStrengthMeter && (
          <div className="mt-1 flex flex-col gap-2" aria-live="polite">
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4].map((segment) => {
                const active = strength.score >= segment;
                return (
                  <span
                    key={segment}
                    style={{
                      backgroundColor: active
                        ? barColors[strength.score]
                        : 'var(--color-border-subtle)',
                    }}
                    className="opastar-transition h-1.5 flex-1 rounded-full"
                  />
                );
              })}
              <span
                style={{
                  color:
                    strength.tier === 'strong'
                      ? 'var(--color-success)'
                      : 'var(--color-text-secondary)',
                }}
                className="ml-2 text-[12px] font-semibold whitespace-nowrap shrink-0"
              >
                {strength.label}
              </span>
            </div>

            <ul className="flex flex-col gap-1 text-[12px] leading-[1.4]">
              <li
                style={{
                  color: strength.minLength ? 'var(--color-success)' : 'var(--color-text-secondary)',
                }}
                className="flex items-center gap-1.5"
              >
                <Check
                  className={`h-3.5 w-3.5 shrink-0 ${strength.minLength ? 'opacity-100' : 'opacity-35'}`}
                />
                <span>{passwordRules.minLengthLabel}</span>
              </li>
              <li
                style={{
                  color: strength.hasDiversityOrPassphrase
                    ? 'var(--color-success)'
                    : 'var(--color-text-secondary)',
                }}
                className="flex items-center gap-1.5"
              >
                <Check
                  className={`h-3.5 w-3.5 shrink-0 ${
                    strength.hasDiversityOrPassphrase ? 'opacity-100' : 'opacity-35'
                  }`}
                />
                <span>{passwordRules.caseLabel}</span>
              </li>
              <li
                style={{
                  color:
                    stringVal.length > 0 && strength.notCommonOrPredictable
                      ? 'var(--color-success)'
                      : 'var(--color-text-secondary)',
                }}
                className="flex items-center gap-1.5"
              >
                <Check
                  className={`h-3.5 w-3.5 shrink-0 ${
                    stringVal.length > 0 && strength.notCommonOrPredictable
                      ? 'opacity-100'
                      : 'opacity-35'
                  }`}
                />
                <span>{passwordRules.numberOrSymbolLabel}</span>
              </li>
            </ul>
          </div>
        )}
      </div>
    );
  }
);

PasswordInput.displayName = 'PasswordInput';
