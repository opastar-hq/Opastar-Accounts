import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  Plus,
  Lock,
  Globe,
  KeyRound,
  ExternalLink,
  Shield,
  Layers,
  ChevronRight,
  Filter,
} from 'lucide-react';
import { DeveloperLayout } from '../../layouts/DeveloperLayout';
import { Card } from '../../design/components/Card';
import { Button } from '../../design/components/Button';
import { Badge } from '../../design/components/Badge';
import { Alert } from '../../design/components/Alert';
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
  }, [clientTypeFilter, statusFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadApps();
  };

  return (
    <DeveloperLayout
      title="Registered Applications"
      subtitle="First-party and ecosystem OAuth 2.0 / OpenID Connect applications."
      actions={
        <Link to="/developer/apps/new">
          <Button variant="primary" size="sm" leftIcon={<Plus className="h-4 w-4" />}>
            Register Application
          </Button>
        </Link>
      }
    >
      {error && (
        <div className="mb-6">
          <Alert variant="error" title="Error">
            {error}
          </Alert>
        </div>
      )}

      {/* Filter and Search Bar */}
      <Card className="p-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <form onSubmit={handleSearchSubmit} className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-text-secondary)]" />
            <input
              type="text"
              placeholder="Search by client ID, name, or domain..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-[10px] text-[14px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] focus:outline-none focus:border-[var(--color-link)] transition-colors text-[var(--color-text)] placeholder-[var(--color-text-secondary)]"
            />
          </form>

          <div className="flex items-center gap-2">
            <select
              value={clientTypeFilter}
              onChange={(e) => setClientTypeFilter(e.target.value)}
              className="px-3 py-2 rounded-[10px] text-[13px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] text-[var(--color-text)] focus:outline-none focus:border-[var(--color-link)]"
            >
              <option value="all">All Types</option>
              <option value="confidential">Confidential (BFF / Server)</option>
              <option value="public">Public (SPA / Native)</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-[10px] text-[13px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] text-[var(--color-text)] focus:outline-none focus:border-[var(--color-link)]"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="coming_soon">Coming Soon</option>
              <option value="disabled">Disabled</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Apps List */}
      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 rounded-[16px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)]"
            />
          ))}
        </div>
      ) : apps.length === 0 ? (
        <Card className="p-12 text-center">
          <Layers className="h-10 w-10 text-[var(--color-text-secondary)] mx-auto mb-3 opacity-60" />
          <h3 className="text-[16px] font-bold text-[var(--color-text)]">
            No applications found
          </h3>
          <p className="mt-1 text-[14px] text-[var(--color-text-secondary)] max-w-sm mx-auto">
            {search || clientTypeFilter !== 'all' || statusFilter !== 'all'
              ? 'No registered applications match your search filters.'
              : 'Register your first Opastar application to issue client credentials and enable OAuth/OIDC login.'}
          </p>
          <div className="mt-5">
            <Link to="/developer/apps/new">
              <Button variant="primary" size="sm" leftIcon={<Plus className="h-4 w-4" />}>
                Register Application
              </Button>
            </Link>
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {apps.map((app) => (
            <Card
              key={app.clientId}
              className="p-5 hover:border-[var(--color-link)]/40 transition-colors"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[16px] font-bold text-[var(--color-text)]">
                      {app.name}
                    </h3>
                    <code className="px-2 py-0.5 rounded-[6px] bg-[var(--color-border-subtle)] text-[12px] font-mono text-[var(--color-text-secondary)]">
                      {app.clientId}
                    </code>
                    {app.clientType === 'confidential' ? (
                      <Badge variant="accent" className="flex items-center gap-1">
                        <Lock className="h-3 w-3" />
                        Confidential
                      </Badge>
                    ) : (
                      <Badge variant="neutral" className="flex items-center gap-1">
                        <Globe className="h-3 w-3" />
                        Public
                      </Badge>
                    )}
                    {app.status === 'active' && <Badge variant="success">Active</Badge>}
                    {app.status === 'coming_soon' && <Badge variant="warning">Coming Soon</Badge>}
                    {app.status === 'disabled' && <Badge variant="error">Disabled</Badge>}
                  </div>

                  <p className="text-[13px] text-[var(--color-text-secondary)] line-clamp-1">
                    {app.description || `${app.domain} • ${app.href}`}
                  </p>

                  <div className="flex flex-wrap items-center gap-4 text-[12px] text-[var(--color-text-secondary)] pt-1">
                    <span className="flex items-center gap-1">
                      <Shield className="h-3.5 w-3.5 text-[var(--color-success)]" />
                      PKCE S256 Enforced
                    </span>
                    <span>•</span>
                    <span>{app.redirectUris.length} Redirect URIs</span>
                    <span>•</span>
                    {app.clientType === 'confidential' && (
                      <span className="flex items-center gap-1 font-medium">
                        <KeyRound className="h-3.5 w-3.5 text-[var(--color-link)]" />
                        {app.activeCredentialsCount} Active Secret
                        {app.activeCredentialsCount === 1 ? '' : 's'}
                        {app.hasLegacySecret && (
                          <span className="ml-1 text-[11px] text-[var(--color-warning)]">
                            (+1 Legacy)
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                  <Link to={`/developer/apps/${app.clientId}`}>
                    <Button variant="secondary" size="sm" rightIcon={<ChevronRight className="h-4 w-4" />}>
                      Manage
                    </Button>
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </DeveloperLayout>
  );
}
