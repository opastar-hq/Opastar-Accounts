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
  AlertTriangle,
  Globe,
  RefreshCw,
} from 'lucide-react';
import { DeveloperLayout } from '../../layouts/DeveloperLayout';
import { Card } from '../../design/components/Card';
import { Button } from '../../design/components/Button';
import { Badge } from '../../design/components/Badge';
import { Alert } from '../../design/components/Alert';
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
      title="Ecosystem Applications & OIDC Management"
      subtitle="Centralized registry for first-party Opastar client applications, PKCE enforcement, and versioned credentials."
      actions={
        <div className="flex items-center gap-2">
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
              Register Application
            </Button>
          </Link>
        </div>
      }
    >
      {error && (
        <div className="mb-6">
          <Alert variant="error" title="Access Error">
            {error}
          </Alert>
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 rounded-[16px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)]"
            />
          ))}
        </div>
      ) : data ? (
        <div className="space-y-8">
          {/* Key Metric Counters */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[var(--color-text-secondary)]">
                  Total Applications
                </span>
                <Layers className="h-4.5 w-4.5 text-[var(--color-link)]" />
              </div>
              <div className="mt-4">
                <div className="text-[28px] font-bold tracking-tight text-[var(--color-text)]">
                  {data.stats.totalApps}
                </div>
                <div className="mt-1 flex items-center gap-2 text-[12px] text-[var(--color-text-secondary)]">
                  <span className="text-[var(--color-success)] font-medium">
                    {data.stats.activeApps} Active
                  </span>
                  <span>•</span>
                  <span>{data.stats.comingSoonApps} Planned</span>
                </div>
              </div>
            </Card>

            <Card className="p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[var(--color-text-secondary)]">
                  Confidential Clients
                </span>
                <Lock className="h-4.5 w-4.5 text-[var(--color-warning)]" />
              </div>
              <div className="mt-4">
                <div className="text-[28px] font-bold tracking-tight text-[var(--color-text)]">
                  {data.stats.confidentialApps}
                </div>
                <div className="mt-1 text-[12px] text-[var(--color-text-secondary)]">
                  BFF & server-side authentication
                </div>
              </div>
            </Card>

            <Card className="p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[var(--color-text-secondary)]">
                  Public Clients
                </span>
                <Globe className="h-4.5 w-4.5 text-[var(--color-link)]" />
              </div>
              <div className="mt-4">
                <div className="text-[28px] font-bold tracking-tight text-[var(--color-text)]">
                  {data.stats.publicApps}
                </div>
                <div className="mt-1 text-[12px] text-[var(--color-text-secondary)]">
                  SPA & Native apps (PKCE enforced)
                </div>
              </div>
            </Card>

            <Card className="p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[var(--color-text-secondary)]">
                  Active Secrets
                </span>
                <KeyRound className="h-4.5 w-4.5 text-[var(--color-success)]" />
              </div>
              <div className="mt-4">
                <div className="text-[28px] font-bold tracking-tight text-[var(--color-text)]">
                  {data.stats.activeCredentialsCount}
                </div>
                <div className="mt-1 text-[12px] text-[var(--color-text-secondary)]">
                  Argon2id versioned credentials
                </div>
              </div>
            </Card>
          </div>

          {/* Security Posture & Architecture Guarantee */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="p-6 lg:col-span-1 flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-[var(--color-success)]" />
                  <h3 className="text-[16px] font-bold text-[var(--color-text)]">
                    Security Baseline
                  </h3>
                </div>
                <p className="mt-2 text-[13px] text-[var(--color-text-secondary)]">
                  Production security guarantees strictly enforced for all ecosystem clients.
                </p>

                <div className="mt-4 space-y-3">
                  <div className="flex items-start gap-2.5 text-[13px]">
                    <CheckCircle2 className="h-4 w-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-[var(--color-text)]">
                        PKCE S256 Mandatory
                      </span>
                      <p className="text-[12px] text-[var(--color-text-secondary)]">
                        All authorization codes require SHA-256 verifiers.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 text-[13px]">
                    <CheckCircle2 className="h-4 w-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-[var(--color-text)]">
                        Argon2id Secret Hashing
                      </span>
                      <p className="text-[12px] text-[var(--color-text-secondary)]">
                        Raw credentials never written to disk or logs.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 text-[13px]">
                    <CheckCircle2 className="h-4 w-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-[var(--color-text)]">
                        Strict Exact URIs
                      </span>
                      <p className="text-[12px] text-[var(--color-text-secondary)]">
                        Wildcards and URL fragments are rejected.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 text-[13px]">
                    <CheckCircle2 className="h-4 w-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-[var(--color-text)]">
                        Owner TOTP Protection
                      </span>
                      <p className="text-[12px] text-[var(--color-text-secondary)]">
                        Console requires active session MFA and verified email.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-[var(--color-border-subtle)]">
                <Link to="/developer/apps">
                  <Button variant="secondary" className="w-full text-[13px]">
                    View Registered Clients
                  </Button>
                </Link>
              </div>
            </Card>

            {/* Recent Audit Stream */}
            <Card className="p-6 lg:col-span-2 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <FileText className="h-5 w-5 text-[var(--color-link)]" />
                    <h3 className="text-[16px] font-bold text-[var(--color-text)]">
                      Recent Developer Activity
                    </h3>
                  </div>
                  <Link
                    to="/developer/audit"
                    className="text-[13px] font-semibold text-[var(--color-link)] hover:underline flex items-center gap-1"
                  >
                    View all <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {data.recentAuditLogs.length === 0 ? (
                  <div className="py-8 text-center text-[13px] text-[var(--color-text-secondary)]">
                    No developer audit records logged yet.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--color-border-subtle)]">
                    {data.recentAuditLogs.slice(0, 5).map((log) => (
                      <div key={log.id} className="py-3 flex items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[12px] font-semibold text-[var(--color-text)]">
                              {log.action}
                            </span>
                            {log.targetClientId && (
                              <Badge variant="neutral" className="font-mono text-[11px]">
                                {log.targetClientId}
                              </Badge>
                            )}
                          </div>
                          <div className="text-[12px] text-[var(--color-text-secondary)]">
                            By {log.actorName} ({log.actorEmail})
                            {log.ipAddress ? ` from ${log.ipAddress}` : ''}
                          </div>
                        </div>
                        <div className="text-[12px] text-[var(--color-text-secondary)] whitespace-nowrap shrink-0">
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

              <div className="pt-4 border-t border-[var(--color-border-subtle)] text-[12px] text-[var(--color-text-secondary)] flex items-center justify-between">
                <span>Append-only immutable audit trail</span>
                <span className="font-mono text-[11px]">Audit Table: developer_audit_logs</span>
              </div>
            </Card>
          </div>
        </div>
      ) : null}
    </DeveloperLayout>
  );
}
