import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Database,
  KeyRound,
  Laptop,
  ShieldAlert,
  ShieldCheck,
  User,
  Wallet,
} from 'lucide-react';
import { AccountLayout } from '../../layouts/AccountLayout';
import { Card } from '../../design/components/Card';
import { Avatar } from '../../design/components/Avatar';
import { Badge } from '../../design/components/Badge';
import { Button } from '../../design/components/Button';
import { ListRow } from '../../design/components/ListRow';
import { Skeleton } from '../../design/components/Skeleton';
import { useAuth } from '../../context/AuthContext';
import { contentEn } from '../../content/content.en';
import { securityService } from '../../services/securityService';
import { devicesService } from '../../services/devicesService';
import { ConnectedProduct, SecurityState, SessionDevice } from '../../services/types';

export function OverviewPage() {
  const { user } = useAuth();
  const copy = contentEn.account.overview;

  const [loading, setLoading] = useState(true);
  const [security, setSecurity] = useState<SecurityState | null>(null);
  const [devices, setDevices] = useState<SessionDevice[]>([]);
  const [products, setProducts] = useState<ConnectedProduct[]>([]);

  useEffect(() => {
    let active = true;
    Promise.all([
      securityService.getSecurityState(),
      devicesService.listDevices(),
      devicesService.listConnectedProducts(),
    ])
      .then(([sec, devs, prods]) => {
        if (!active) return;
        setSecurity(sec);
        setDevices(devs);
        setProducts(prods);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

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
      label: 'Add two-step verification',
      done: Boolean(security?.mfaEnabled),
      to: '/account/security',
      cta: 'Set up',
    },
    {
      id: 'passkey',
      label: 'Register at least one passkey',
      done: (security?.passkeys.length ?? 0) > 0,
      to: '/account/security',
      cta: 'Add passkey',
    },
    {
      id: 'phone',
      label: 'Add a recovery phone number',
      done: Boolean(user?.phoneVerified),
      to: '/account/profile',
      cta: 'Add phone',
    },
  ];

  const completedCount = checkupItems.filter((i) => i.done).length;
  const checkupBadge =
    completedCount === checkupItems.length
      ? { variant: 'success' as const, label: 'All checks complete' }
      : completedCount >= 2
      ? { variant: 'warning' as const, label: 'Attention recommended' }
      : { variant: 'error' as const, label: 'Action needed' };

  return (
    <AccountLayout>
      <div className="flex flex-col gap-6">
        {/* Greeting Header */}
        <section className="flex items-center gap-4">
          <Avatar name={user?.name ?? 'Opastar'} src={user?.avatarUrl} size="xl" />
          <div className="min-w-0">
            <h1 className="type-h2 text-[28px] sm:text-[32px] truncate">
              {copy.greetingPrefix} {user?.name?.split(' ')[0] || 'there'}
            </h1>
            <p style={{ color: 'var(--color-text-secondary)' }} className="text-[15px] mt-0.5">
              {copy.subtitle}
            </p>
          </div>
        </section>

        {/* Security Checkup Card */}
        <Card variant="surface" padding="lg">
          {loading ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-72" />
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
                          : checkupBadge.variant === 'warning'
                          ? 'var(--color-warning-tint)'
                          : 'var(--color-error-tint)',
                      color:
                        checkupBadge.variant === 'success'
                          ? 'var(--color-success)'
                          : checkupBadge.variant === 'warning'
                          ? 'var(--color-warning)'
                          : 'var(--color-error)',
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
                    className="flex items-center justify-between gap-3 py-3"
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
                      <span
                        style={{ color: 'var(--color-success)' }}
                        className="text-[12px] font-semibold shrink-0"
                      >
                        Done
                      </span>
                    ) : (
                      <Link to={item.to}>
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
                desc: user?.email || 'Name, email, and phone',
                Icon: User,
              },
              {
                to: '/account/security',
                title: 'Passkeys & 2-step',
                desc: `${security?.passkeys.length ?? 1} passkey · ${
                  security?.mfaEnabled ? '2-step on' : '2-step off'
                }`,
                Icon: KeyRound,
              },
              {
                to: '/account/devices',
                title: 'Signed-in devices',
                desc: `${devices.length || 3} active sessions`,
                Icon: Laptop,
              },
              {
                to: '/account/privacy',
                title: 'Privacy & data export',
                desc: 'Download archive or manage account',
                Icon: Database,
              },
            ].map(({ to, title, desc, Icon }) => (
              <Link key={to} to={to} className="block group">
                <Card variant="surface-2" padding="md" hoverable className="h-full">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        style={{
                          backgroundColor: 'var(--color-accent-tint)',
                          color: 'var(--color-link)',
                        }}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px]"
                      >
                        <Icon className="h-4.5 w-4.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold truncate">{title}</p>
                        <p
                          style={{ color: 'var(--color-text-secondary)' }}
                          className="text-[13px] truncate tabular-nums"
                        >
                          {desc}
                        </p>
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
              className="text-[14px] font-semibold hover:underline"
            >
              {copy.viewAllProducts}
            </Link>
          </div>

          {loading ? (
            <div className="flex flex-col gap-3 pt-2">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : (
            <div style={{ borderColor: 'var(--color-border-subtle)' }} className="divide-y">
              {products.map((product) => (
                <ListRow
                  key={product.id}
                  icon={<Wallet className="h-4.5 w-4.5" />}
                  title={product.name}
                  meta={
                    <Badge
                      variant={
                        product.status === 'Active'
                          ? 'success'
                          : product.status === 'Coming soon'
                          ? 'neutral'
                          : 'warning'
                      }
                    >
                      {product.status}
                    </Badge>
                  }
                  subtitle={`${product.domain} · ${product.description}`}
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
