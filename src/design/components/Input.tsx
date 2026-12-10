import React, { useEffect, useId, useRef, useState } from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  rightAdornment?: React.ReactNode;
  suffix?: string;
  appearance?: 'default' | 'outlined';
  /**
   * Visually focuses the outlined field with a blinking cursor on mount
   * without triggering native focus (so mobile keyboards stay closed until clicked).
   */
  initialVisualFocus?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      helperText,
      error,
      rightAdornment,
      suffix,
      appearance = 'default',
      initialVisualFocus = false,
      id,
      className = '',
      value,
      defaultValue,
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
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const errorId = `${inputId}-error`;
    const helperId = `${inputId}-helper`;

    const internalRef = useRef<HTMLInputElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const savedCaretRef = useRef<number | null>(null);
    const wasBlurredRef = useRef(false);

    const [nativeFocused, setNativeFocused] = useState(false);
    const [preFocused, setPreFocused] = useState(initialVisualFocus);

    const mergeRefs = (el: HTMLInputElement | null) => {
      internalRef.current = el;
      if (typeof ref === 'function') {
        ref(el);
      } else if (ref) {
        (ref as React.MutableRefObject<HTMLInputElement | null>).current = el;
      }
    };

    const currentText =
      value !== undefined
        ? String(value)
        : internalRef.current?.value ?? (defaultValue !== undefined ? String(defaultValue) : '');

    const hasValue = currentText.length > 0;
    const isVisuallyFocused = nativeFocused || preFocused;
    const isLabelFloating = isVisuallyFocused || hasValue;

    // Clicking anywhere outside cancels the simulated pre-focus state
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

    const describedByParts: string[] = [];
    if (error) describedByParts.push(errorId);
    else if (helperText) describedByParts.push(helperId);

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
          // Ignore selection errors on unsupported input types
        }
      });
    };

    const handleNativeFocus = (e: React.FocusEvent<HTMLInputElement>) => {
      setPreFocused(false);
      setNativeFocused(true);
      if (wasBlurredRef.current) {
        restoreSavedCaret();
      }
      onFocus?.(e);
    };

    const handleNativeBlur = (e: React.FocusEvent<HTMLInputElement>) => {
      saveCaretPosition();
      wasBlurredRef.current = true;
      setNativeFocused(false);
      setPreFocused(false);
      onBlur?.(e);
    };

    const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
      const el = internalRef.current;
      if (!el) return;
      if (e.target !== el) {
        el.focus();
        restoreSavedCaret();
      }
    };

    const handleInputClick = (e: React.MouseEvent<HTMLInputElement>) => {
      if (wasBlurredRef.current) {
        restoreSavedCaret();
        wasBlurredRef.current = false;
      } else {
        saveCaretPosition();
      }
      onClick?.(e);
    };

    if (appearance === 'outlined') {
      return (
        <div className="flex flex-col gap-1.5">
          <div
            ref={containerRef}
            onClick={handleContainerClick}
            style={{
              backgroundColor: 'transparent',
              borderColor: error
                ? 'var(--color-error)'
                : isVisuallyFocused
                ? 'var(--color-accent)'
                : 'var(--color-input-border)',
            }}
            className={[
              'opastar-transition relative flex items-center min-h-[54px] rounded-[10px] border-[1.5px] cursor-text',
              rest.disabled ? 'opacity-60 cursor-not-allowed' : '',
            ].join(' ')}
          >
            <input
              ref={mergeRefs}
              id={inputId}
              value={value}
              defaultValue={defaultValue}
              autoFocus={initialVisualFocus ? false : autoFocus}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedByParts.length > 0 ? describedByParts.join(' ') : undefined}
              onFocus={handleNativeFocus}
              onBlur={handleNativeBlur}
              onClick={handleInputClick}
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
                backgroundColor: 'transparent',
                color: 'var(--color-text)',
                paddingLeft: '16px',
              }}
              className={[
                'min-w-0 flex-1 bg-transparent py-3 text-[16px] leading-[1.4]',
                suffix ? 'pr-1' : rightAdornment ? 'pr-12' : 'pr-4',
                'placeholder:text-transparent',
                'focus:outline-none',
                'disabled:cursor-not-allowed',
                className,
              ].join(' ')}
              {...rest}
            />

            {/* Simulated blinking caret when visually focused without opening native keyboard */}
            {preFocused && !nativeFocused && !hasValue && (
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

            {label && (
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

            {suffix && (
              <span
                style={{ color: 'var(--color-text-secondary)' }}
                className="pointer-events-none select-none shrink-0 pr-4 text-[15px] font-medium"
              >
                {suffix}
              </span>
            )}

            {!suffix && rightAdornment && (
              <div className="pr-2 flex shrink-0 items-center">{rightAdornment}</div>
            )}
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
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label
            htmlFor={inputId}
            style={{ color: 'var(--color-text)' }}
            className="text-[14px] leading-[1.4] font-semibold"
          >
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          <input
            ref={mergeRefs}
            id={inputId}
            value={value}
            defaultValue={defaultValue}
            autoFocus={autoFocus}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedByParts.length > 0 ? describedByParts.join(' ') : undefined}
            onFocus={onFocus}
            onBlur={onBlur}
            onClick={onClick}
            onSelect={onSelect}
            onKeyUp={onKeyUp}
            onChange={onChange}
            style={{
              backgroundColor: 'var(--color-surface-2)',
              color: 'var(--color-text)',
              borderColor: error ? 'var(--color-error)' : undefined,
            }}
            className={[
              'opastar-transition w-full min-h-[44px] rounded-[12px] border border-[var(--color-input-border)] px-3.5 py-2.5 text-[16px] leading-[1.4]',
              'placeholder:text-[var(--color-text-secondary)]/70',
              'focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]',
              'disabled:opacity-60 disabled:cursor-not-allowed',
              rightAdornment ? 'pr-12' : '',
              className,
            ].join(' ')}
            {...rest}
          />
          {rightAdornment && (
            <div className="absolute right-2 flex items-center">{rightAdornment}</div>
          )}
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
      </div>
    );
  }
);

Input.displayName = 'Input';
