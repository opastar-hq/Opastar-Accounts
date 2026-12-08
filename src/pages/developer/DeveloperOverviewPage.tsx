import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Layers,
  ShieldCheck,
  KeyRound,
  FileText,
  Plus,
  ArrowRight,
  Lock,
  CheckCircle2,
  Globe,
  RefreshCw,
} from 'lucide-react';
import { DeveloperLayout } from '../../layouts/DeveloperLayout';
import { Card } from '../../design/components/Card';
import { Button } from '../../design/components/Button';
import { Badge } from '../../design/components/Badge';
import { Alert } from '../../design/components/Alert';
import { Skeleton } from '../../design/components/Skeleton';
import {
  developerClient,
  type DeveloperOverviewData,
} from '../../services/developerClient';

export function DeveloperOverviewPage() {
  const [data, setData] = useState<DeveloperOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await developerClient.getOverview();
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load developer metrics. Ensure Owner access is authorized.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  return (
    <DeveloperLayout
      title="Ecosystem Applications & OIDC"
      subtitle="Centralized registry for Opastar client applications, PKCE enforcement, and versioned credentials."
      actions={
        <>
          <Button
            variant="secondary"
            size="sm"
            onClick={loadData}
            disabled={loading}
            leftIcon={<RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />}
          >
            Refresh
          </Button>
          <Link to="/developer/apps/new">
            <Button variant="primary" size="sm" leftIcon={<Plus className="h-4 w-4" />}>
              Register application
            </Button>
          </Link>
        </>
      }
    >
      {error && (
        <div className="mb-6">
          <Alert variant="error" title="Access error">
            {error}
          </Alert>
        </div>
      )}

      {loading && !data ? (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-28 w-full" rounded="lg" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Skeleton className="h-72 w-full" rounded="lg" />
            <Skeleton className="h-72 w-full lg:col-span-2" rounded="lg" />
          </div>
        </div>
      ) : data ? (
        <div className="flex flex-col gap-6">
          {/* Key Metric Counters */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card variant="surface" padding="md" className="flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="text-[13px] font-semibold"
                >
                  Total applications
                </span>
                <Layers style={{ color: 'var(--color-link)' }} className="h-4.5 w-4.5 shrink-0" />
              </div>
              <div className="mt-4">
                <div className="text-[28px] font-bold tracking-tight tabular-nums">
                  {data.stats.totalApps}
                </div>
                <div
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="mt-1 flex flex-wrap items-center gap-2 text-[12px] tabular-nums"
                >
                  <span style={{ color: 'var(--color-success)' }} className="font-semibold">
                    {data.stats.activeApps} Active
                  </span>
                  {data.stats.disabledApps > 0 && (
                    <>
                      <span>·</span>
                      <span>{data.stats.disabledApps} Disabled</span>
                    </>
                  )}
                </div>
              </div>
            </Card>

            <Card variant="surface" padding="md" className="flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="text-[13px] font-semibold"
                >
                  Confidential clients
                </span>
                <Lock style={{ color: 'var(--color-warning)' }} className="h-4.5 w-4.5 shrink-0" />
              </div>
              <div className="mt-4">
                <div className="text-[28px] font-bold tracking-tight tabular-nums">
                  {data.stats.confidentialApps}
                </div>
                <div
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="mt-1 text-[12px]"
                >
                  Server-side authenticated apps
                </div>
              </div>
            </Card>

            <Card variant="surface" padding="md" className="flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="text-[13px] font-semibold"
                >
                  Public clients
                </span>
                <Globe style={{ color: 'var(--color-link)' }} className="h-4.5 w-4.5 shrink-0" />
              </div>
              <div className="mt-4">
                <div className="text-[28px] font-bold tracking-tight tabular-nums">
                  {data.stats.publicApps}
                </div>
                <div
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="mt-1 text-[12px]"
                >
                  SPA & native apps with PKCE
                </div>
              </div>
            </Card>

            <Card variant="surface" padding="md" className="flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="text-[13px] font-semibold"
                >
                  Active secrets
                </span>
                <KeyRound style={{ color: 'var(--color-success)' }} className="h-4.5 w-4.5 shrink-0" />
              </div>
              <div className="mt-4">
                <div className="text-[28px] font-bold tracking-tight tabular-nums">
                  {data.stats.activeCredentialsCount}
                </div>
                <div
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="mt-1 text-[12px]"
                >
                  Argon2id versioned credentials
                </div>
              </div>
            </Card>
          </div>

          {/* Security Posture & Recent Audit Stream */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card variant="surface" padding="lg" className="lg:col-span-1 flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck style={{ color: 'var(--color-success)' }} className="h-5 w-5 shrink-0" />
                  <h2 className="type-h3 text-[18px]">Security baseline</h2>
                </div>
                <p
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="mt-1.5 text-[13px] leading-[1.5]"
                >
                  Production security guarantees enforced for all registered ecosystem clients.
                </p>

                <div className="mt-4 flex flex-col gap-3">
                  {[
                    {
                      title: 'PKCE S256 mandatory',
                      desc: 'All authorization codes require SHA-256 verifiers.',
                    },
                    {
                      title: 'Argon2id secret hashing',
                      desc: 'Plaintext client secrets are never persisted or logged.',
                    },
                    {
                      title: 'Strict exact URIs',
                      desc: 'Wildcards and URL fragments are rejected.',
                    },
                    {
                      title: 'Owner two-step protection',
                      desc: 'Console requires verified email and active authenticator MFA.',
                    },
                  ].map((rule) => (
                    <div key={rule.title} className="flex items-start gap-2.5 text-[13px]">
                      <CheckCircle2
                        style={{ color: 'var(--color-success)' }}
                        className="h-4 w-4 shrink-0 mt-0.5"
                      />
                      <div>
                        <span className="font-semibold">{rule.title}</span>
                        <p style={{ color: 'var(--color-text-secondary)' }} className="text-[12px]">
                          {rule.desc}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div
                style={{ borderColor: 'var(--color-border-subtle)' }}
                className="border-t pt-4"
              >
                <Link to="/developer/apps">
                  <Button variant="secondary" size="sm" fullWidth>
                    View registered clients
                  </Button>
                </Link>
              </div>
            </Card>

            {/* Recent Audit Stream */}
            <Card variant="surface" padding="lg" className="lg:col-span-2 flex flex-col justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div className="flex items-center gap-2">
                    <FileText style={{ color: 'var(--color-link)' }} className="h-5 w-5 shrink-0" />
                    <h2 className="type-h3 text-[18px]">Recent developer activity</h2>
                  </div>
                  <Link
                    to="/developer/audit"
                    style={{ color: 'var(--color-link)' }}
                    className="inline-flex items-center gap-1 text-[13px] font-semibold hover:underline"
                  >
                    View all <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {data.recentAuditLogs.length === 0 ? (
                  <div
                    style={{ color: 'var(--color-text-secondary)' }}
                    className="py-8 text-center text-[14px]"
                  >
                    No developer audit records logged yet.
                  </div>
                ) : (
                  <div style={{ borderColor: 'var(--color-border-subtle)' }} className="divide-y">
                    {data.recentAuditLogs.slice(0, 5).map((log) => (
                      <div
                        key={log.id}
                        className="py-3 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[12px] font-semibold break-all">
                              {log.action}
                            </span>
                            {log.targetClientId && (
                              <Badge variant="neutral" className="font-mono text-[11px]">
                                {log.targetClientId}
                              </Badge>
                            )}
                          </div>
                          <div
                            style={{ color: 'var(--color-text-secondary)' }}
                            className="text-[12px] break-words"
                          >
                            By {log.actorName} ({log.actorEmail})
                            {log.ipAddress ? ` · ${log.ipAddress}` : ''}
                          </div>
                        </div>
                        <div
                          style={{ color: 'var(--color-text-secondary)' }}
                          className="text-[12px] tabular-nums whitespace-nowrap shrink-0"
                        >
                          {new Date(log.createdAt).toLocaleString(undefined, {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div
                style={{
                  borderColor: 'var(--color-border-subtle)',
                  color: 'var(--color-text-secondary)',
                }}
                className="border-t pt-4 text-[12px]"
              >
                Append-only immutable security audit trail
              </div>
            </Card>
          </div>
        </div>
      ) : null}
    </DeveloperLayout>
  );
}
