import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronRight,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { DeveloperLayout } from '../../layouts/DeveloperLayout';
import { Card } from '../../design/components/Card';
import { Button } from '../../design/components/Button';
import { Badge } from '../../design/components/Badge';
import { Alert } from '../../design/components/Alert';
import { Skeleton } from '../../design/components/Skeleton';
import { ProductIcon } from '../../design/components/ProductIcon';
import { DeleteAppModal } from './DeleteAppModal';
import {
  developerClient,
  type DeveloperAppSummary,
} from '../../services/developerClient';

export function DeveloperAppsPage() {
  const [apps, setApps] = useState<DeveloperAppSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [clientTypeFilter, setClientTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [deleteTarget, setDeleteTarget] = useState<DeveloperAppSummary | null>(null);

  const loadApps = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await developerClient.listApps({
        search: search.trim() || undefined,
        clientType: clientTypeFilter !== 'all' ? clientTypeFilter : undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
      });
      setApps(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch registered applications.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadApps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientTypeFilter, statusFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadApps();
  };

  return (
    <DeveloperLayout
      title="Applications"
      subtitle="Registered OAuth 2.0 and OpenID Connect client applications."
      actions={
        <Link to="/developer/apps/new">
          <Button variant="primary" size="sm" leftIcon={<Plus className="h-4 w-4" />}>
            Register app
          </Button>
        </Link>
      }
    >
      {error && (
        <Alert variant="error" title="Error">
          {error}
        </Alert>
      )}

      {/* Search & Filters */}
      <Card variant="surface" padding="md">
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <form onSubmit={handleSearchSubmit} className="relative flex-1">
            <Search
              style={{ color: 'var(--color-text-secondary)' }}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4"
            />
            <input
              type="text"
              placeholder="Search by client ID, name, or domain..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                backgroundColor: 'var(--color-surface-2)',
                color: 'var(--color-text)',
              }}
              className="opastar-transition w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-[12px] text-[15px] border border-[var(--color-input-border)] placeholder:text-[var(--color-text-secondary)]/70 focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
            />
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={clientTypeFilter}
              onChange={(e) => setClientTypeFilter(e.target.value)}
              aria-label="Filter by client type"
              style={{
                backgroundColor: 'var(--color-surface-2)',
                color: 'var(--color-text)',
              }}
              className="opastar-transition flex-1 sm:flex-initial min-h-[44px] px-3.5 py-2.5 rounded-[12px] text-[14px] border border-[var(--color-input-border)] focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
            >
              <option value="all">All types</option>
              <option value="confidential">Confidential</option>
              <option value="public">Public</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              style={{
                backgroundColor: 'var(--color-surface-2)',
                color: 'var(--color-text)',
              }}
              className="opastar-transition flex-1 sm:flex-initial min-h-[44px] px-3.5 py-2.5 rounded-[12px] text-[14px] border border-[var(--color-input-border)] focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Apps List — matches ProductsPage card anatomy */}
      {loading ? (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-32 w-full" rounded="lg" />
          <Skeleton className="h-32 w-full" rounded="lg" />
        </div>
      ) : apps.length === 0 ? (
        <Card variant="surface" padding="lg">
          <div className="flex flex-col items-start gap-2">
            <Layers
              style={{ color: 'var(--color-text-secondary)' }}
              className="h-7 w-7 opacity-70 mb-1"
            />
            <p className="text-[16px] font-semibold">No applications found</p>
            <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px]">
              {search || clientTypeFilter !== 'all' || statusFilter !== 'all'
                ? 'No registered applications match your current filters.'
                : 'Register your first Opastar application to issue client credentials and enable OAuth login.'}
            </p>
            <div className="pt-2">
              <Link to="/developer/apps/new">
                <Button variant="primary" size="sm" leftIcon={<Plus className="h-4 w-4" />}>
                  Register app
                </Button>
              </Link>
            </div>
          </div>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {apps.map((app) => (
            <Card key={app.clientId} variant="surface" padding="lg">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <ProductIcon productId={app.clientId} domain={app.domain} />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[17px] sm:text-[18px] font-semibold break-words">
                        {app.name}
                      </h2>
                      {app.status === 'active' && <Badge variant="success">Active</Badge>}
                      {app.status === 'disabled' && <Badge variant="error">Disabled</Badge>}
                      {app.clientType === 'confidential' ? (
                        <Badge variant="accent">
                          <Lock className="h-3 w-3 mr-1" />
                          Confidential
                        </Badge>
                      ) : (
                        <Badge variant="neutral">
                          <Globe className="h-3 w-3 mr-1" />
                          Public
                        </Badge>
                      )}
                      {app.domainVerified ? (
                        <Badge variant="success">
                          <ShieldCheck className="h-3 w-3 mr-1" />
                          Verified domain
                        </Badge>
                      ) : (
                        <Badge variant="neutral">Unverified domain</Badge>
                      )}
                    </div>

                    <p
                      style={{ color: 'var(--color-text-secondary)' }}
                      className="text-[13px] mt-0.5 tabular-nums break-words"
                    >
                      <span className="font-mono">{app.clientId}</span> · {app.domain}
                    </p>

                    {app.description && (
                      <p
                        style={{ color: 'var(--color-text-secondary)' }}
                        className="text-[14px] leading-[1.5] mt-2 break-words"
                      >
                        {app.description}
                      </p>
                    )}

                    <div
                      style={{ color: 'var(--color-text-secondary)' }}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] mt-2.5 tabular-nums"
                    >
                      <span className="inline-flex items-center gap-1">
                        <Shield style={{ color: 'var(--color-success)' }} className="h-3.5 w-3.5" />
                        PKCE S256
                      </span>
                      <span>·</span>
                      <span>
                        {app.redirectUris.length} redirect URI{app.redirectUris.length === 1 ? '' : 's'}
                      </span>
                      {app.clientType === 'confidential' && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 font-medium">
                            <KeyRound style={{ color: 'var(--color-link)' }} className="h-3.5 w-3.5" />
                            {app.activeCredentialsCount} active secret
                            {app.activeCredentialsCount === 1 ? '' : 's'}
                            {app.hasLegacySecret && (
                              <span style={{ color: 'var(--color-warning)' }} className="text-[11px]">
                                (+1 legacy)
                              </span>
                            )}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:pt-0.5">
                  <Link to={`/developer/apps/${app.clientId}`}>
                    <Button
                      variant="secondary"
                      size="sm"
                      rightIcon={<ChevronRight className="h-3.5 w-3.5" />}
                    >
                      Manage
                    </Button>
                  </Link>
                  <Button
                    variant="danger"
                    size="sm"
                    leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                    onClick={() => setDeleteTarget(app)}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <DeleteAppModal
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={(deletedId) => {
          setApps((prev) => prev.filter((item) => item.clientId !== deletedId));
        }}
      />
    </DeveloperLayout>
  );
}
