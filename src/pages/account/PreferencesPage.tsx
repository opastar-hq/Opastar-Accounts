import React, { useEffect, useState } from 'react';
import { Bell, Lock, Palette } from 'lucide-react';
import { AccountLayout } from '../../layouts/AccountLayout';
import { Card } from '../../design/components/Card';
import { Badge } from '../../design/components/Badge';
import { ThemeToggle } from '../../design/components/ThemeToggle';
import { Skeleton } from '../../design/components/Skeleton';
import { useTheme } from '../../design/ThemeContext';
import { useToast } from '../../design/components/Toast';
import { contentEn } from '../../content/content.en';
import { useBackend } from '../../lib/useBackend';
import { NotificationPreferences } from '../../services/types';

export function PreferencesPage() {
  const backend = useBackend();
  const { theme, resolvedTheme } = useTheme();
  const { showToast } = useToast();
  const copy = contentEn.account.preferences;

  const [loading, setLoading] = useState(true);
  const [savingPref, setSavingPref] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferences>({
    securityAlerts: true,
    productUpdates: false,
  });

  useEffect(() => {
    let active = true;
    backend.preferences
      .getPreferences()
      .then((res) => {
        if (active) setPrefs(res);
      })
      .catch(() => {
        if (active) showToast('Unable to load notification preferences.', 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [backend, showToast]);

  const handleToggleUpdates = async () => {
    if (savingPref) return;
    const previous = prefs.productUpdates;
    const next = !previous;
    setSavingPref(true);
    setPrefs((prev) => ({ ...prev, productUpdates: next }));
    try {
      await backend.preferences.updatePreferences({ productUpdates: next });
      showToast(
        next ? 'Product update emails enabled.' : 'Product update emails paused.',
        'info'
      );
    } catch (err) {
      setPrefs((prev) => ({ ...prev, productUpdates: previous }));
      showToast(
        err instanceof Error ? err.message : 'Unable to save preference.',
        'error'
      );
    } finally {
      setSavingPref(false);
    }
  };

  return (
    <AccountLayout>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="type-h2 text-[28px] sm:text-[32px]">{copy.title}</h1>
          <p style={{ color: 'var(--color-text-secondary)' }} className="text-[15px] mt-1">
            {copy.subtitle}
          </p>
        </div>

        {/* Appearance Card */}
        <Card variant="surface" padding="lg">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0 flex-1">
              <span
                style={{
                  backgroundColor: 'var(--color-accent-tint)',
                  color: 'var(--color-link)',
                }}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px]"
              >
                <Palette className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="type-h3 text-[19px]">{copy.themeTitle}</h2>
                  <Badge variant="neutral">
                    {theme === 'auto'
                      ? `System (${resolvedTheme === 'dark' ? 'Midnight Ocean' : 'Light'})`
                      : theme === 'dark'
                      ? 'Midnight Ocean'
                      : 'Light'}
                  </Badge>
                </div>
                <p
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="text-[14px] leading-[1.5] mt-1 break-words"
                >
                  {copy.themeBody}
                </p>
              </div>
            </div>

            <div className="shrink-0">
              <ThemeToggle showLabels />
            </div>
          </div>
        </Card>

        {/* Notifications Card */}
        <Card variant="surface" padding="lg">
          <h2 className="type-h3 text-[19px] mb-3">{copy.notificationsTitle}</h2>

          {loading ? (
            <div className="flex flex-col gap-4">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : (
            <div style={{ borderColor: 'var(--color-border-subtle)' }} className="divide-y">
              {/* Security alerts (locked on) */}
              <div className="flex items-center justify-between gap-4 py-4 first:pt-0">
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    style={{
                      backgroundColor: 'var(--color-success-tint)',
                      color: 'var(--color-success)',
                    }}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px]"
                  >
                    <Lock className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[15px] font-semibold">{copy.securityAlertsTitle}</p>
                      <Badge variant="success">{copy.securityAlertsLocked}</Badge>
                    </div>
                    <p
                      style={{ color: 'var(--color-text-secondary)' }}
                      className="text-[14px] mt-0.5"
                    >
                      {copy.securityAlertsBody}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked="true"
                  disabled
                  aria-label="Security alerts (always enabled)"
                  style={{ backgroundColor: 'var(--color-accent)' }}
                  className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full opacity-75 cursor-not-allowed"
                >
                  <span className="inline-block h-4.5 w-4.5 translate-x-[22px] rounded-full bg-white" />
                </button>
              </div>

              {/* Product updates (optional) */}
              <div className="flex items-center justify-between gap-4 py-4 last:pb-0">
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    style={{
                      backgroundColor: 'var(--color-accent-tint)',
                      color: 'var(--color-link)',
                    }}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px]"
                  >
                    <Bell className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <p className="text-[15px] font-semibold">{copy.productUpdatesTitle}</p>
                    <p
                      style={{ color: 'var(--color-text-secondary)' }}
                      className="text-[14px] mt-0.5"
                    >
                      {copy.productUpdatesBody}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.productUpdates}
                  aria-label={copy.productUpdatesTitle}
                  onClick={handleToggleUpdates}
                  style={{
                    backgroundColor: prefs.productUpdates
                      ? 'var(--color-accent)'
                      : 'var(--color-border)',
                  }}
                  className="opastar-transition relative inline-flex h-6 w-11 shrink-0 items-center rounded-full cursor-pointer"
                >
                  <span
                    className={`opastar-transition inline-block h-4.5 w-4.5 rounded-full bg-white ${
                      prefs.productUpdates ? 'translate-x-[22px]' : 'translate-x-[3px]'
                    }`}
                  />
                </button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </AccountLayout>
  );
}
