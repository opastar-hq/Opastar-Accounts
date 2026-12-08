import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { DeveloperLayout } from '../../layouts/DeveloperLayout';
import { Card } from '../../design/components/Card';
import { Button } from '../../design/components/Button';
import { Badge } from '../../design/components/Badge';
import { Alert } from '../../design/components/Alert';
import { ListRow } from '../../design/components/ListRow';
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

  const securityRules = [
    {
      id: 'pkce',
      label: 'PKCE S256 required for authorization codes',
    },
    {
      id: 'argon2',
      label: 'Client secrets hashed with Argon2id (never stored in plaintext)',
    },
    {
      id: 'uri',
      label: 'Exact HTTPS redirect URIs enforced without wildcards',
    },
    {
      id: 'mfa',
      label: 'Owner two-step verification & session protection active',
    },
  ];

  return (
    <DeveloperLayout
      title="Developer Console"
      subtitle="Manage OAuth 2.0 / OpenID Connect client applications, secrets, and audit activity."
      showHeaderBadge
      actions={
        <>
          <Button
            variant="secondary"
            size="sm"
            onClick={loadData}
            disabled={loading}
            leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />}
          >
            Refresh
          </Button>
          <Link to="/developer/apps/new">
            <Button variant="primary" size="sm" leftIcon={<Plus className="h-4 w-4" />}>
              Register app
            </Button>
          </Link>
        </>
      }
    >
      {error && (
        <Alert variant="error" title="Access error">
          {error}
        </Alert>
      )}

      {/* Registry Summary Shortcuts — matches OverviewPage Quick actions */}
      {loading && !data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-20 w-full" rounded="lg" />
            ))}
          </div>
          <Skeleton className="h-64 w-full" rounded="lg" />
          <Skeleton className="h-56 w-full" rounded="lg" />
        </>
      ) : data ? (
        <>
          <section>
            <h2 className="type-h3 text-[18px] mb-3">Registry overview</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                {
                  to: '/developer/apps',
                  title: 'Registered apps',
                  desc: `${data.stats.totalApps} total · ${data.stats.activeApps} active`,
                  Icon: Layers,
                },
                {
                  to: '/developer/apps',
                  title: 'Confidential clients',
                  desc: `${data.stats.confidentialApps} server-side app${data.stats.confidentialApps === 1 ? '' : 's'}`,
                  Icon: Lock,
                },
                {
                  to: '/developer/apps',
                  title: 'Public clients',
                  desc: `${data.stats.publicApps} SPA & native app${data.stats.publicApps === 1 ? '' : 's'}`,
                  Icon: Globe,
                },
                {
                  to: '/developer/apps',
                  title: 'Active secrets',
                  desc: `${data.stats.activeCredentialsCount} Argon2id credential${data.stats.activeCredentialsCount === 1 ? '' : 's'}`,
                  Icon: KeyRound,
                },
              ].map(({ to, title, desc, Icon }) => (
                <Link key={title} to={to} className="block group">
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

          {/* Security Baseline Card — matches OverviewPage Security Checkup */}
          <Card variant="surface" padding="lg">
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    style={{
                      backgroundColor: 'var(--color-success-tint)',
                      color: 'var(--color-success)',
                    }}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-[12px]"
                  >
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="type-h3 text-[19px]">Security baseline</h2>
                    <p style={{ color: 'var(--color-text-secondary)' }} className="text-[13px]">
                      Enforced for all registered OAuth 2.0 / OIDC clients
                    </p>
                  </div>
                </div>
                <Badge variant="success">Enforced</Badge>
              </div>

              <div
                style={{ borderColor: 'var(--color-border-subtle)' }}
                className="divide-y border-t pt-1"
              >
                {securityRules.map((rule) => (
                  <div
                    key={rule.id}
                    style={{ borderColor: 'var(--color-border-subtle)' }}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CheckCircle2
                        style={{ color: 'var(--color-success)' }}
                        className="h-4.5 w-4.5 shrink-0"
                      />
                      <span
                        style={{ color: 'var(--color-text-secondary)' }}
                        className="text-[14px] break-words"
                      >
                        {rule.label}
                      </span>
                    </div>
                    <span
                      style={{ color: 'var(--color-success)' }}
                      className="text-[12px] font-semibold shrink-0"
                    >
                      Active
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          {/* Recent Developer Activity Card — matches OverviewPage list card */}
          <Card variant="surface" padding="lg">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="type-h3 text-[19px]">Recent developer activity</h2>
                <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px]">
                  Append-only security trail for client and credential updates.
                </p>
              </div>
              <Link
                to="/developer/audit"
                style={{ color: 'var(--color-link)' }}
                className="text-[14px] font-semibold hover:underline"
              >
                View audit logs
              </Link>
            </div>

            {data.recentAuditLogs.length === 0 ? (
              <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] py-2">
                No developer audit records logged yet.
              </p>
            ) : (
              <div style={{ borderColor: 'var(--color-border-subtle)' }} className="divide-y">
                {data.recentAuditLogs.slice(0, 5).map((log) => (
                  <ListRow
                    key={log.id}
                    icon={<FileText className="h-4 w-4" />}
                    title={<span className="font-mono text-[14px]">{log.action}</span>}
                    meta={
                      log.targetClientId ? (
                        <Badge variant="neutral" className="font-mono text-[11px]">
                          {log.targetClientId}
                        </Badge>
                      ) : undefined
                    }
                    subtitle={`By ${log.actorName} (${log.actorEmail})${
                      log.ipAddress ? ` · ${log.ipAddress}` : ''
                    }`}
                    trailing={
                      <span
                        style={{ color: 'var(--color-text-secondary)' }}
                        className="text-[12px] tabular-nums whitespace-nowrap"
                      >
                        {new Date(log.createdAt).toLocaleString(undefined, {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </span>
                    }
                  />
                ))}
              </div>
            )}
          </Card>
        </>
      ) : null}
    </DeveloperLayout>
  );
}
