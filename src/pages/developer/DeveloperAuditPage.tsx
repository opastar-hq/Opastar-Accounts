import React, { useEffect, useState } from 'react';
import {
  FileText,
  RefreshCw,
  Search,
  Filter,
  ChevronLeft,
  ChevronRight,
  Shield,
  Layers,
} from 'lucide-react';
import { DeveloperLayout } from '../../layouts/DeveloperLayout';
import { Card } from '../../design/components/Card';
import { Button } from '../../design/components/Button';
import { Badge } from '../../design/components/Badge';
import { Alert } from '../../design/components/Alert';
import {
  developerClient,
  type DeveloperAuditItem,
} from '../../services/developerClient';

export function DeveloperAuditPage() {
  const [logs, setLogs] = useState<DeveloperAuditItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [clientFilter, setClientFilter] = useState('');
  const [offset, setOffset] = useState(0);
  const limit = 25;

  const loadAuditLogs = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await developerClient.listAuditLogs({
        limit,
        offset,
        clientId: clientFilter.trim() || undefined,
      });
      setLogs(res.logs);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load developer audit logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAuditLogs();
  }, [offset]);

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setOffset(0);
    loadAuditLogs();
  };

  const totalPages = Math.ceil(total / limit);
  const currentPage = Math.floor(offset / limit) + 1;

  return (
    <DeveloperLayout
      title="Developer Audit Logs"
      subtitle="Append-only, immutable security audit trail for all application registrations and credential events."
      actions={
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />}
          onClick={loadAuditLogs}
          disabled={loading}
        >
          Refresh
        </Button>
      }
    >
      {error && (
        <div className="mb-6">
          <Alert variant="error" title="Error">
            {error}
          </Alert>
        </div>
      )}

      {/* Filter Bar */}
      <Card className="p-4 mb-6">
        <form onSubmit={handleFilterSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-text-secondary)]" />
            <input
              type="text"
              placeholder="Filter by Client ID (e.g. opastar-web, kespend)..."
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-[10px] text-[14px] font-mono bg-[var(--color-surface)] border border-[var(--color-border-subtle)] focus:outline-none focus:border-[var(--color-link)] text-[var(--color-text)] placeholder-[var(--color-text-secondary)]"
            />
          </div>
          <Button variant="secondary" size="sm" type="submit">
            Apply Filter
          </Button>
        </form>
      </Card>

      {/* Logs Table */}
      <Card className="p-6">
        {loading && logs.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-[var(--color-text-secondary)] animate-pulse">
            Loading developer audit trail...
          </div>
        ) : logs.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-[var(--color-text-secondary)]">
            No audit records found matching criteria.
          </div>
        ) : (
          <div className="divide-y divide-[var(--color-border-subtle)]">
            {logs.map((log) => (
              <div key={log.id} className="py-4 flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[13px] font-bold text-[var(--color-text)]">
                      {log.action}
                    </span>
                    {log.targetClientId && (
                      <Badge variant="neutral" className="font-mono text-[11px]">
                        {log.targetClientId}
                      </Badge>
                    )}
                  </div>

                  <div className="text-[12px] text-[var(--color-text-secondary)]">
                    Actor: <span className="font-semibold text-[var(--color-text)]">{log.actorName}</span> ({log.actorEmail})
                    {log.ipAddress ? ` • IP: ${log.ipAddress}` : ''}
                  </div>

                  {log.userAgent && (
                    <div className="text-[11px] text-[var(--color-text-secondary)] truncate max-w-xl font-mono">
                      UA: {log.userAgent}
                    </div>
                  )}

                  {Boolean(log.details && typeof log.details === 'object' && Object.keys(log.details).length > 0) && (
                    <pre className="mt-1.5 p-2.5 rounded-[8px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] font-mono text-[11px] text-[var(--color-text-secondary)] overflow-x-auto max-h-48">
                      {String(JSON.stringify(log.details, null, 2))}
                    </pre>
                  )}
                </div>

                <div className="text-[12px] text-[var(--color-text-secondary)] whitespace-nowrap shrink-0 self-end md:self-start">
                  {new Date(log.createdAt).toLocaleString(undefined, {
                    dateStyle: 'short',
                    timeStyle: 'medium',
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {total > limit && (
          <div className="mt-6 pt-4 border-t border-[var(--color-border-subtle)] flex items-center justify-between">
            <span className="text-[12px] text-[var(--color-text-secondary)]">
              Showing {offset + 1}–{Math.min(offset + limit, total)} of {total} audit records
            </span>

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<ChevronLeft className="h-4 w-4" />}
                disabled={offset === 0 || loading}
                onClick={() => setOffset((prev) => Math.max(0, prev - limit))}
              >
                Previous
              </Button>
              <span className="text-[12px] font-medium text-[var(--color-text)] px-2">
                Page {currentPage} of {totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                rightIcon={<ChevronRight className="h-4 w-4" />}
                disabled={offset + limit >= total || loading}
                onClick={() => setOffset((prev) => prev + limit)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>
    </DeveloperLayout>
  );
}
