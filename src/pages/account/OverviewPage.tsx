import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Database,
  Laptop,
  ShieldAlert,
  ShieldCheck,
  User,
} from 'lucide-react';
import { AccountLayout } from '../../layouts/AccountLayout';
import { Card } from '../../design/components/Card';
import { Avatar } from '../../design/components/Avatar';
import { Badge } from '../../design/components/Badge';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { ListRow } from '../../design/components/ListRow';
import { ProductIcon } from '../../design/components/ProductIcon';
import { Skeleton } from '../../design/components/Skeleton';
import { useAuth } from '../../context/AuthContext';
import { useBackend } from '../../lib/useBackend';
import {
  getCachedAccountSummary,
  setCachedAccountSummary,
} from '../../lib/accountSummaryCache';
import { contentEn } from '../../content/content.en';
import { ConnectedProduct, SecurityState, SessionDevice } from '../../services/types';

export function OverviewPage() {
  const { user } = useAuth();
  const backend = useBackend();
  const copy = contentEn.account.overview;

  const initialCache = getCachedAccountSummary(user?.id);

  const [loading, setLoading] = useState(() => !initialCache);
  const [loadError, setLoadError] = useState('');
  const [security, setSecurity] = useState<SecurityState | null>(() => initialCache?.security ?? null);
  const [devices, setDevices] = useState<SessionDevice[]>(() => initialCache?.devices ?? []);
  const [products, setProducts] = useState<ConnectedProduct[]>(() => initialCache?.products ?? []);

  const loadOverview = useCallback(async () => {
    const hasWarmCache = Boolean(getCachedAccountSummary(user?.id));
    if (!hasWarmCache) {
      setLoading(true);
    }
    setLoadError('');
    try {
      const [sec, devs, prods] = await Promise.all([
        backend.security.getSecurityState(),
        backend.sessions.listDevices(),
        backend.preferences.listConnectedProducts(),
      ]);
      setSecurity(sec);
      setDevices(devs);
      setProducts(prods);
      if (user?.id) {
        setCachedAccountSummary({
          userId: user.id,
          security: sec,
          devices: devs,
          products: prods,
        });
      }
    } catch (err) {
      if (!hasWarmCache) {
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load account summary right now.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [backend, user?.id]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const checkupItems = [
    {
      id: 'email',
      label: 'Primary email verified',
      done: Boolean(user?.emailVerified),
      to: '/account/profile',
      cta: 'Verify',
    },
    {
      id: 'mfa',
      label: 'Two-step verification enabled',
      done: Boolean(security?.mfaEnabled),
      to: '/account/security',
      cta: 'Set up',
    },
  ];

  const completedCount = checkupItems.filter((i) => i.done).length;
  const checkupBadge =
    completedCount === checkupItems.length
      ? { variant: 'success' as const, label: 'All checks complete' }
      : { variant: 'warning' as const, label: 'Attention recommended' };

  return (
    <AccountLayout>
      <div className="flex flex-col gap-6">
        {/* Greeting Header */}
        <section className="flex items-start sm:items-center gap-4">
          <Avatar name={user?.name ?? 'Opastar'} src={user?.avatarUrl} size="xl" />
          <div className="min-w-0 flex-1">
            <h1 className="type-h2 text-[26px] sm:text-[32px] break-words">
              {copy.greetingPrefix} {user?.name?.split(' ')[0] || 'there'}
            </h1>
            {(user?.opastarEmail || user?.username || user?.email) && (
              <div className="flex flex-col gap-0.5 mt-1 text-[13px] sm:text-[14px]">
                {(user?.opastarEmail || user?.username) && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    {user?.opastarEmail && (
                      <span style={{ color: 'var(--color-text)' }} className="font-semibold break-words">
                        {user.opastarEmail}
                      </span>
                    )}
                    {user?.username && (
                      <span style={{ color: 'var(--color-text-secondary)' }}>
                        @{user.username}
                      </span>
                    )}
                    {user?.emailVerified && (!user?.email || user.email === user.opastarEmail) && (
                      <Badge variant="success">Verified</Badge>
                    )}
                  </div>
                )}
                {user?.email && user.email !== user.opastarEmail && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span style={{ color: 'var(--color-text-secondary)' }} className="break-words">
                      Primary email: {user.email}
                    </span>
                    {user?.emailVerified && <Badge variant="success">Verified</Badge>}
                  </div>
                )}
              </div>
            )}
            <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] sm:text-[15px] mt-1.5">
              {copy.subtitle}
            </p>
          </div>
        </section>

        {loadError && (
          <Alert variant="error" title="Could not refresh account overview">
            <div className="flex flex-wrap items-center justify-between gap-3 mt-1">
              <span>{loadError}</span>
              <Button variant="secondary" size="sm" onClick={() => void loadOverview()}>
                Retry
              </Button>
            </div>
          </Alert>
        )}

        {/* Security Checkup Card */}
        <Card variant="surface" padding="lg">
          {loading ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-72 max-w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    style={{
                      backgroundColor:
                        checkupBadge.variant === 'success'
                          ? 'var(--color-success-tint)'
                          : 'var(--color-warning-tint)',
                      color:
                        checkupBadge.variant === 'success'
                          ? 'var(--color-success)'
                          : 'var(--color-warning)',
                    }}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-[12px]"
                  >
                    {checkupBadge.variant === 'success' ? (
                      <ShieldCheck className="h-5 w-5" />
                    ) : (
                      <ShieldAlert className="h-5 w-5" />
                    )}
                  </span>
                  <div>
                    <h2 className="type-h3 text-[19px]">{copy.securityCheckupTitle}</h2>
                    <p style={{ color: 'var(--color-text-secondary)' }} className="text-[13px]">
                      <span className="tabular-nums font-semibold">
                        {completedCount} of {checkupItems.length}
                      </span>{' '}
                      safeguards active
                    </p>
                  </div>
                </div>
                <Badge variant={checkupBadge.variant}>{checkupBadge.label}</Badge>
              </div>

              <div
                style={{ borderColor: 'var(--color-border-subtle)' }}
                className="divide-y border-t pt-1"
              >
                {checkupItems.map((item) => (
                  <div
                    key={item.id}
                    style={{ borderColor: 'var(--color-border-subtle)' }}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 py-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CheckCircle2
                        style={{
                          color: item.done ? 'var(--color-success)' : 'var(--color-text-secondary)',
                        }}
                        className={`h-4.5 w-4.5 shrink-0 ${item.done ? 'opacity-100' : 'opacity-40'}`}
                      />
                      <span
                        style={{
                          color: item.done ? 'var(--color-text-secondary)' : 'var(--color-text)',
                        }}
                        className={`text-[14px] ${item.done ? '' : 'font-semibold'}`}
                      >
                        {item.label}
                      </span>
                    </div>
                    {item.done ? (
                      <span className="sr-only">Done</span>
                    ) : (
                      <Link to={item.to} className="shrink-0 self-start sm:self-center">
                        <Button variant="secondary" size="sm">
                          {item.cta}
                        </Button>
                      </Link>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* Quick-jump Shortcut Cards */}
        <section>
          <h2 className="type-h3 text-[18px] mb-3">{copy.shortcutsTitle}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              {
                to: '/account/profile',
                title: 'Personal info',
                desc:
                  user?.opastarEmail && user?.email && user.email !== user.opastarEmail
                    ? `${user.opastarEmail}\n${user.email}`
                    : user?.opastarEmail || user?.email || 'Name and primary email',
                isLoadingDesc: false,
                Icon: User,
              },
              {
                to: '/account/security',
                title: 'Password & 2-step',
                desc: security
                  ? security.mfaEnabled
                    ? `2-step active · ${security.backupCodesRemaining} backup codes`
                    : `2-step off · Password updated ${security.passwordLastUpdated}`
                  : 'Password and authenticator settings',
                isLoadingDesc: loading,
                Icon: ShieldCheck,
              },
              {
                to: '/account/devices',
                title: 'Signed-in devices',
                desc: `${devices.length} active session${devices.length === 1 ? '' : 's'}`,
                isLoadingDesc: loading,
                Icon: Laptop,
              },
              {
                to: '/account/privacy',
                title: 'Privacy & data export',
                desc: 'Download archive or manage account',
                isLoadingDesc: false,
                Icon: Database,
              },
            ].map(({ to, title, desc, isLoadingDesc, Icon }) => (
              <Link key={to} to={to} className="block group">
                <Card variant="surface-2" padding="md" hoverable className="h-full">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span
                        style={{
                          backgroundColor: 'var(--color-accent-tint)',
                          color: 'var(--color-link)',
                        }}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px]"
                      >
                        <Icon className="h-4.5 w-4.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-semibold truncate">{title}</p>
                        {isLoadingDesc ? (
                          <Skeleton className="h-4 w-36 mt-1" />
                        ) : desc.includes('\n') ? (
                          <div
                            style={{ color: 'var(--color-text-secondary)' }}
                            className="text-[13px] leading-[1.35] tabular-nums"
                          >
                            {desc.split('\n').map((line) => (
                              <p key={line} className="truncate">
                                {line}
                              </p>
                            ))}
                          </div>
                        ) : (
                          <p
                            style={{ color: 'var(--color-text-secondary)' }}
                            className="text-[13px] truncate tabular-nums"
                          >
                            {desc}
                          </p>
                        )}
                      </div>
                    </div>
                    <ArrowRight
                      style={{ color: 'var(--color-text-secondary)' }}
                      className="h-4 w-4 shrink-0 opastar-transition group-hover:translate-x-0.5"
                    />
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </section>

        {/* Connected Opastar Products */}
        <Card variant="surface" padding="lg">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="type-h3 text-[19px]">{copy.productsTitle}</h2>
              <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px]">
                {copy.productsSubtitle}
              </p>
            </div>
            <Link
              to="/account/products"
              style={{ color: 'var(--color-link)' }}
              className="inline-flex min-h-[44px] items-center text-[14px] font-semibold hover:underline"
            >
              {copy.viewAllProducts}
            </Link>
          </div>

          {loading ? (
            <div className="flex flex-col gap-3 pt-2">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : products.length === 0 ? (
            <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] py-2">
              No connected products yet.
            </p>
          ) : (
            <div style={{ borderColor: 'var(--color-border-subtle)' }} className="divide-y">
              {products.map((product) => (
                <ListRow
                  key={product.id}
                  icon={<ProductIcon productId={product.id} domain={product.domain} size="sm" />}
                  title={product.name}
                  meta={
                    <Badge variant={product.status === 'Active' ? 'success' : 'warning'}>
                      {product.status}
                    </Badge>
                  }
                  subtitle={
                    product.description
                      ? `${product.domain} · ${product.description}`
                      : product.domain
                  }
                  trailing={
                    product.status === 'Active' ? (
                      <a href={product.href} target="_blank" rel="noopener noreferrer">
                        <Button
                          variant="secondary"
                          size="sm"
                          rightIcon={<ArrowUpRight className="h-3.5 w-3.5" />}
                        >
                          Open
                        </Button>
                      </a>
                    ) : null
                  }
                />
              ))}
            </div>
          )}
        </Card>
      </div>
    </AccountLayout>
  );
}
