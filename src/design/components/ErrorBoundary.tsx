import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from './Button';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  retryAttempted: boolean;
}

function sanitizeDiagnosticMessage(rawMessage: string): string {
  return rawMessage
    .replace(/"authInfo"\s*:\s*\{[\s\S]*?\}\s*,?/g, '"authInfo":"[redacted]",')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[redacted-email]')
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[redacted-key]')
    .slice(0, 240);
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      retryAttempted: false,
    };
  }

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    const firstStackLine =
      errorInfo.componentStack
        ?.split('\n')
        .map((line) => line.trim())
        .find(Boolean) ?? 'unknown';

    console.error('Opastar UI ErrorBoundary caught an error:', {
      name: error.name || 'Error',
      message: sanitizeDiagnosticMessage(error.message || 'Unexpected UI error'),
      component: firstStackLine.slice(0, 120),
    });
  }

  private handleRetry = (): void => {
    if (this.state.retryAttempted) {
      window.location.reload();
      return;
    }
    this.setState({ hasError: false, retryAttempted: true });
  };

  private handleBackToSignIn = (): void => {
    window.location.assign('/signin');
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        style={{ backgroundColor: 'var(--color-background)', color: 'var(--color-text)' }}
        className="min-h-screen flex flex-col relative overflow-x-clip"
      >
        <div
          aria-hidden="true"
          style={{ background: 'var(--color-hero-glow)' }}
          className="pointer-events-none absolute inset-x-0 top-0 h-[480px]"
        />

        <header className="relative z-20 flex items-center justify-between px-6 py-4 sm:px-8 sm:py-5 max-w-[1200px] w-full mx-auto">
          <a
            href="/signin"
            aria-label="Opastar Home"
            className="inline-flex items-center rounded-[10px] focus-visible:outline-2"
          >
            <Logo size={48} />
          </a>
          <ThemeToggle />
        </header>

        <main className="relative z-10 flex-1 flex items-start md:items-center justify-center px-5 pt-2 pb-12 sm:px-8 md:py-8">
          <div className="w-full max-w-[440px] md:max-w-[900px]">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-7 md:gap-12 items-start">
              <div className="md:col-span-5 flex flex-col gap-4">
                <div className="shrink-0">
                  <span
                    style={{
                      backgroundColor: 'var(--color-error-tint)',
                      color: 'var(--color-error)',
                    }}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full"
                  >
                    <AlertTriangle className="h-4.5 w-4.5" />
                  </span>
                </div>

                <div className="flex flex-col gap-1.5">
                  <h1 className="type-h1 text-[30px] sm:text-[34px] leading-[1.15] font-normal sm:font-semibold">
                    Something went wrong
                  </h1>
                  <p
                    style={{ color: 'var(--color-text-secondary)' }}
                    className="text-[15px] sm:text-[16px] leading-[1.5]"
                  >
                    We ran into an unexpected display error. Your account data is safe.
                  </p>
                </div>
              </div>

              <div className="md:col-span-7 flex flex-col justify-center md:pt-4">
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="secondary" size="lg" onClick={this.handleBackToSignIn}>
                    Back to sign in
                  </Button>
                  <Button variant="primary" size="lg" onClick={this.handleRetry}>
                    Try again
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }
}
