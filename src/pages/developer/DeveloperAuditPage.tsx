import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  RefreshCw,
  Search,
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      title="Audit logs"
      subtitle="Append-only security record for client registrations and credential updates."
      actions={
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />}
          onClick={loadAuditLogs}
          disabled={loading}
        >
          Refresh
        </Button>
      }
    >
      {error && (
        <Alert variant="error" title="Error">
          {error}
        </Alert>
      )}

      {/* Filter Bar */}
      <Card variant="surface" padding="md">
        <form onSubmit={handleFilterSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              style={{ color: 'var(--color-text-secondary)' }}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4"
            />
            <input
              type="text"
              placeholder="Filter by client ID (e.g. opastar-web)..."
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              style={{
                backgroundColor: 'var(--color-surface-2)',
                color: 'var(--color-text)',
              }}
              className="opastar-transition w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-[12px] text-[15px] font-mono border border-[var(--color-input-border)] placeholder:text-[var(--color-text-secondary)]/70 focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
            />
          </div>
          <Button variant="secondary" size="sm" type="submit" className="shrink-0">
            Apply filter
          </Button>
        </form>
      </Card>

      {/* Logs Card — matches Account ListRow pattern */}
      <Card variant="surface" padding="lg">
        {loading && logs.length === 0 ? (
          <div className="flex flex-col gap-3">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : logs.length === 0 ? (
          <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] py-4">
            No audit records found matching your criteria.
          </p>
        ) : (
          <div style={{ borderColor: 'var(--color-border-subtle)' }} className="divide-y">
            {logs.map((log) => (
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
                  log.ipAddress ? ` · IP ${log.ipAddress}` : ''
                }`}
                trailing={
                  <span
                    style={{ color: 'var(--color-text-secondary)' }}
                    className="text-[12px] tabular-nums whitespace-nowrap"
                  >
                    {new Date(log.createdAt).toLocaleString(undefined, {
                      dateStyle: 'short',
                      timeStyle: 'medium',
                    })}
                  </span>
                }
              />
            ))}
          </div>
        )}

        {/* Pagination */}
        {total > limit && (
          <div
            style={{ borderColor: 'var(--color-border-subtle)' }}
            className="mt-6 pt-4 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <span
              style={{ color: 'var(--color-text-secondary)' }}
              className="text-[12px] tabular-nums"
            >
              Showing {offset + 1}–{Math.min(offset + limit, total)} of {total} audit records
            </span>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<ChevronLeft className="h-4 w-4" />}
                disabled={offset === 0 || loading}
                onClick={() => setOffset((prev) => Math.max(0, prev - limit))}
              >
                Previous
              </Button>
              <span className="text-[12px] font-semibold px-2 tabular-nums">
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
