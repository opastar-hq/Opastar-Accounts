import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  KeyRound,
  Copy,
  Check,
  Eye,
  EyeOff,
  AlertTriangle,
  Trash2,
  Plus,
  RefreshCw,
  History,
  Settings,
} from 'lucide-react';
import { DeveloperLayout } from '../../layouts/DeveloperLayout';
import { Card } from '../../design/components/Card';
import { Button } from '../../design/components/Button';
import { Badge } from '../../design/components/Badge';
import { Alert } from '../../design/components/Alert';
import { Modal } from '../../design/components/Modal';
import { Input } from '../../design/components/Input';
import { Skeleton } from '../../design/components/Skeleton';
import {
  developerClient,
  type DeveloperAppDetail,
  type DeveloperAuditItem,
} from '../../services/developerClient';

export function DeveloperAppDetailPage() {
  const { clientId } = useParams<{ clientId: string }>();

  const [app, setApp] = useState<DeveloperAppDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'config' | 'credentials' | 'audit'>('config');

  // Edit config states
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [href, setHref] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'active' | 'disabled' | 'coming_soon'>('active');
  const [requirePkce, setRequirePkce] = useState(true);
  const [redirectUrisRaw, setRedirectUrisRaw] = useState('');
  const [postLogoutUrisRaw, setPostLogoutUrisRaw] = useState('');
  const [allowedScopes, setAllowedScopes] = useState<string[]>([]);
  const [savingConfig, setSavingConfig] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // New Secret Modal
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);
  const [secretLabel, setSecretLabel] = useState('');
  const [secretExpiresDays, setSecretExpiresDays] = useState<number | ''>('');
  const [generatingSecret, setGeneratingSecret] = useState(false);

  // One-time Plaintext Secret Reveal Modal
  const [revealedSecret, setRevealedSecret] = useState<{
    keyId: string;
    rawSecret: string;
  } | null>(null);
  const [secretCopied, setSecretCopied] = useState(false);
  const [showPlaintext, setShowPlaintext] = useState(false);

  // Revoke Credential Confirmation Modal
  const [revokingKeyId, setRevokingKeyId] = useState<string | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [revoking, setRevoking] = useState(false);

  // Decommission Legacy Secret Confirmation Modal
  const [isDecommissionModalOpen, setIsDecommissionModalOpen] = useState(false);
  const [decommissioning, setDecommissioning] = useState(false);

  // Audit Logs for this client
  const [clientAuditLogs, setClientAuditLogs] = useState<DeveloperAuditItem[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  const loadApp = async () => {
    if (!clientId) return;
    try {
      setLoading(true);
      setError(null);
      const res = await developerClient.getApp(clientId);
      setApp(res);
      setName(res.name);
      setDomain(res.domain);
      setHref(res.href);
      setDescription(res.description);
      setStatus(res.status);
      setRequirePkce(res.requirePkce);
      setRedirectUrisRaw(res.redirectUris.join('\n'));
      setPostLogoutUrisRaw((res.postLogoutRedirectUris || []).join('\n'));
      setAllowedScopes(res.allowedScopes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load application details.');
    } finally {
      setLoading(false);
    }
  };

  const loadClientAudit = async () => {
    if (!clientId) return;
    try {
      setLoadingAudit(true);
      const res = await developerClient.listAuditLogs({ clientId, limit: 50 });
      setClientAuditLogs(res.logs);
    } catch {
      // Non-blocking
    } finally {
      setLoadingAudit(false);
    }
  };

  useEffect(() => {
    loadApp();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId]);

  useEffect(() => {
    if (activeTab === 'audit') {
      loadClientAudit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, clientId]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId) return;
    try {
      setSavingConfig(true);
      setError(null);
      setSaveSuccess(false);

      const redirectUris = redirectUrisRaw
        .split('\n')
        .map((u) => u.trim())
        .filter(Boolean);

      const postLogoutRedirectUris = postLogoutUrisRaw
        .split('\n')
        .map((u) => u.trim())
        .filter(Boolean);

      const updated = await developerClient.updateApp(clientId, {
        name,
        domain,
        href,
        description,
        status,
        requirePkce: app?.clientType === 'public' ? true : requirePkce,
        redirectUris,
        postLogoutRedirectUris,
        allowedScopes,
      });

      setApp(updated);
      setSaveSuccess(true);
      window.setTimeout(() => setSaveSuccess(false), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update application.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleGenerateSecret = async () => {
    if (!clientId) return;
    try {
      setGeneratingSecret(true);
      setError(null);
      const res = await developerClient.generateCredential(clientId, {
        label: secretLabel.trim() || undefined,
        expiresInDays:
          typeof secretExpiresDays === 'number' && secretExpiresDays > 0
            ? secretExpiresDays
            : undefined,
      });

      setIsGenerateModalOpen(false);
      setSecretLabel('');
      setSecretExpiresDays('');

      setRevealedSecret({
        keyId: res.credential.keyId,
        rawSecret: res.rawSecret,
      });
      setShowPlaintext(false);
      setSecretCopied(false);

      await loadApp();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate credential.');
    } finally {
      setGeneratingSecret(false);
    }
  };

  const handleRevokeConfirm = async () => {
    if (!clientId || !revokingKeyId) return;
    try {
      setRevoking(true);
      setError(null);
      await developerClient.revokeCredential(clientId, revokingKeyId, {
        reason: revokeReason.trim() || undefined,
      });

      setRevokingKeyId(null);
      setRevokeReason('');
      await loadApp();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke credential.');
    } finally {
      setRevoking(false);
    }
  };

  const handleDecommissionConfirm = async () => {
    if (!clientId) return;
    try {
      setDecommissioning(true);
      setError(null);
      await developerClient.decommissionLegacySecret(clientId);
      setIsDecommissionModalOpen(false);
      await loadApp();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to decommission legacy secret.');
    } finally {
      setDecommissioning(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard?.writeText(text);
    setSecretCopied(true);
    window.setTimeout(() => setSecretCopied(false), 3000);
  };

  if (loading && !app) {
    return (
      <DeveloperLayout>
        <div className="flex flex-col gap-4 max-w-3xl">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-64 w-full" rounded="lg" />
          <Skeleton className="h-48 w-full" rounded="lg" />
        </div>
      </DeveloperLayout>
    );
  }

  if (!app) {
    return (
      <DeveloperLayout>
        <Card variant="surface" padding="lg" className="text-center max-w-md mx-auto">
          <AlertTriangle
            style={{ color: 'var(--color-warning)' }}
            className="h-10 w-10 mx-auto mb-3"
          />
          <h2 className="type-h3 text-[18px]">Application not found</h2>
          <p style={{ color: 'var(--color-text-secondary)' }} className="mt-1 text-[14px]">
            The requested client ID "{clientId}" does not exist.
          </p>
          <div className="mt-4">
            <Link to="/developer/apps">
              <Button variant="secondary" size="sm">
                Back to applications
              </Button>
            </Link>
          </div>
        </Card>
      </DeveloperLayout>
    );
  }

  return (
    <DeveloperLayout
      title={app.name}
      subtitle={`Client ID: ${app.clientId} · ${app.domain}`}
      actions={
        <Link to="/developer/apps">
          <Button variant="secondary" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
            All applications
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

      {saveSuccess && (
        <div className="mb-6">
          <Alert variant="success" title="Saved">
            Application configuration updated successfully.
          </Alert>
        </div>
      )}

      {/* Tabs Header */}
      <div
        style={{ borderColor: 'var(--color-border-subtle)' }}
        className="flex items-center gap-2 border-b mb-6 overflow-x-auto"
      >
        <button
          type="button"
          onClick={() => setActiveTab('config')}
          style={{
            borderColor: activeTab === 'config' ? 'var(--color-link)' : 'transparent',
            color: activeTab === 'config' ? 'var(--color-link)' : 'var(--color-text-secondary)',
          }}
          className="opastar-transition flex items-center gap-2 px-4 py-2.5 text-[14px] font-semibold border-b-2 whitespace-nowrap shrink-0 cursor-pointer hover:text-[var(--color-text)]"
        >
          <Settings className="h-4 w-4" />
          <span>Configuration</span>
        </button>

        {app.clientType === 'confidential' && (
          <button
            type="button"
            onClick={() => setActiveTab('credentials')}
            style={{
              borderColor: activeTab === 'credentials' ? 'var(--color-link)' : 'transparent',
              color:
                activeTab === 'credentials' ? 'var(--color-link)' : 'var(--color-text-secondary)',
            }}
            className="opastar-transition flex items-center gap-2 px-4 py-2.5 text-[14px] font-semibold border-b-2 whitespace-nowrap shrink-0 cursor-pointer hover:text-[var(--color-text)]"
          >
            <KeyRound className="h-4 w-4" />
            <span>Credentials ({app.credentials.filter((c) => !c.isRevoked).length})</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          style={{
            borderColor: activeTab === 'audit' ? 'var(--color-link)' : 'transparent',
            color: activeTab === 'audit' ? 'var(--color-link)' : 'var(--color-text-secondary)',
          }}
          className="opastar-transition flex items-center gap-2 px-4 py-2.5 text-[14px] font-semibold border-b-2 whitespace-nowrap shrink-0 cursor-pointer hover:text-[var(--color-text)]"
        >
          <History className="h-4 w-4" />
          <span>Audit trail</span>
        </button>
      </div>

      {/* TAB 1: Configuration Form */}
      {activeTab === 'config' && (
        <form onSubmit={handleSaveConfig} className="flex flex-col gap-6 max-w-3xl">
          <Card variant="surface" padding="lg" className="flex flex-col gap-5">
            <h2
              style={{ borderColor: 'var(--color-border-subtle)' }}
              className="type-h3 text-[18px] border-b pb-3"
            >
              Application metadata
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Application name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />

              <Input
                label="Primary domain"
                required
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
              />
            </div>

            <Input
              type="url"
              label="Homepage URL"
              required
              value={href}
              onChange={(e) => setHref(e.target.value)}
            />

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="detail-description"
                style={{ color: 'var(--color-text)' }}
                className="text-[14px] font-semibold"
              >
                Description
              </label>
              <textarea
                id="detail-description"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                style={{
                  backgroundColor: 'var(--color-surface-2)',
                  color: 'var(--color-text)',
                }}
                className="opastar-transition w-full rounded-[12px] border border-[var(--color-input-border)] px-3.5 py-2.5 text-[15px] focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div className="flex flex-col gap-1.5">
                <span className="text-[14px] font-semibold">Client type</span>
                <div
                  style={{
                    backgroundColor: 'var(--color-surface-2)',
                    borderColor: 'var(--color-card-border)',
                  }}
                  className="min-h-[44px] px-3.5 py-2.5 rounded-[12px] border text-[15px] font-medium flex items-center justify-between gap-2"
                >
                  <span className="capitalize">{app.clientType}</span>
                  <Badge variant={app.clientType === 'confidential' ? 'accent' : 'neutral'}>
                    Fixed
                  </Badge>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="detail-status"
                  style={{ color: 'var(--color-text)' }}
                  className="text-[14px] font-semibold"
                >
                  Status
                </label>
                <select
                  id="detail-status"
                  value={status === 'coming_soon' ? 'disabled' : status}
                  onChange={(e) => setStatus(e.target.value as 'active' | 'disabled')}
                  style={{
                    backgroundColor: 'var(--color-surface-2)',
                    color: 'var(--color-text)',
                  }}
                  className="opastar-transition w-full min-h-[44px] rounded-[12px] border border-[var(--color-input-border)] px-3.5 py-2.5 text-[15px] focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
                >
                  <option value="active">Active</option>
                  <option value="disabled">Disabled</option>
                </select>
              </div>
            </div>
          </Card>

          <Card variant="surface" padding="lg" className="flex flex-col gap-5">
            <h2
              style={{ borderColor: 'var(--color-border-subtle)' }}
              className="type-h3 text-[18px] border-b pb-3"
            >
              OAuth & OIDC parameters
            </h2>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="detail-redirect-uris"
                style={{ color: 'var(--color-text)' }}
                className="text-[14px] font-semibold"
              >
                Exact redirect URIs (one per line)
              </label>
              <textarea
                id="detail-redirect-uris"
                rows={3}
                required
                value={redirectUrisRaw}
                onChange={(e) => setRedirectUrisRaw(e.target.value)}
                style={{
                  backgroundColor: 'var(--color-surface-2)',
                  color: 'var(--color-text)',
                }}
                className="opastar-transition w-full rounded-[12px] border border-[var(--color-input-border)] px-3.5 py-2.5 font-mono text-[13px] focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
              />
              <p style={{ color: 'var(--color-text-secondary)' }} className="text-[12px]">
                HTTPS enforced. Wildcards and fragments are blocked.
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="detail-post-logout-uris"
                style={{ color: 'var(--color-text)' }}
                className="text-[14px] font-semibold"
              >
                Post-logout redirect URIs (optional, one per line)
              </label>
              <textarea
                id="detail-post-logout-uris"
                rows={2}
                value={postLogoutUrisRaw}
                onChange={(e) => setPostLogoutUrisRaw(e.target.value)}
                style={{
                  backgroundColor: 'var(--color-surface-2)',
                  color: 'var(--color-text)',
                }}
                className="opastar-transition w-full rounded-[12px] border border-[var(--color-input-border)] px-3.5 py-2.5 font-mono text-[13px] focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
              />
            </div>

            <div className="pt-1">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={app.clientType === 'public' ? true : requirePkce}
                  disabled={app.clientType === 'public'}
                  onChange={(e) => setRequirePkce(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded accent-[var(--color-accent)] cursor-pointer"
                />
                <div className="text-[14px]">
                  <span className="font-semibold">Enforce PKCE S256 code challenge</span>
                  <p style={{ color: 'var(--color-text-secondary)' }} className="text-[12px] mt-0.5">
                    Mandatory for public clients and recommended for confidential clients.
                  </p>
                </div>
              </label>
            </div>
          </Card>

          <div className="flex justify-end gap-3">
            <Button variant="primary" type="submit" loading={savingConfig}>
              Save configuration
            </Button>
          </div>
        </form>
      )}

      {/* TAB 2: Credentials (Confidential only) */}
      {activeTab === 'credentials' && app.clientType === 'confidential' && (
        <div className="flex flex-col gap-6 max-w-4xl">
          <Alert variant="info" title="Zero-downtime secret rotation">
            Multiple active credentials can exist concurrently. Generate a new versioned secret,
            deploy it to your application service, verify authentication, and revoke the previous
            credential.
          </Alert>

          {app.hasLegacySecret && (
            <Alert variant="warning" title="Legacy client secret active">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span>
                  This client retains an unversioned legacy secret hash. Once you deploy a versioned
                  credential, you can decommission the legacy record.
                </span>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setIsDecommissionModalOpen(true)}
                  className="shrink-0 self-start sm:self-center"
                >
                  Decommission legacy secret
                </Button>
              </div>
            </Alert>
          )}

          {/* Versioned Credentials Card */}
          <Card variant="surface" padding="lg">
            <div
              style={{ borderColor: 'var(--color-border-subtle)' }}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4 mb-4"
            >
              <div>
                <h2 className="type-h3 text-[18px]">Versioned client credentials</h2>
                <p style={{ color: 'var(--color-text-secondary)' }} className="mt-0.5 text-[13px]">
                  All secrets are hashed with Argon2id upon creation. Plaintext values are never stored.
                </p>
              </div>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={() => setIsGenerateModalOpen(true)}
                className="shrink-0 self-start sm:self-center"
              >
                Generate new secret
              </Button>
            </div>

            {app.credentials.length === 0 ? (
              <div
                style={{ color: 'var(--color-text-secondary)' }}
                className="py-8 text-center text-[14px]"
              >
                No versioned credentials generated yet. Click "Generate new secret" to create one.
              </div>
            ) : (
              <div style={{ borderColor: 'var(--color-border-subtle)' }} className="divide-y">
                {app.credentials.map((cred) => (
                  <div
                    key={cred.keyId}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="text-[13px] font-mono font-bold break-all">
                          {cred.keyId}
                        </code>
                        {cred.label && (
                          <span
                            style={{ color: 'var(--color-text-secondary)' }}
                            className="text-[12px] font-medium"
                          >
                            ({cred.label})
                          </span>
                        )}
                        {cred.isRevoked ? (
                          <Badge variant="error">Revoked</Badge>
                        ) : cred.isExpired ? (
                          <Badge variant="warning">Expired</Badge>
                        ) : (
                          <Badge variant="success">Active</Badge>
                        )}
                      </div>

                      <div
                        style={{ color: 'var(--color-text-secondary)' }}
                        className="flex flex-wrap items-center gap-3 text-[12px] tabular-nums"
                      >
                        <span>Created: {new Date(cred.createdAt).toLocaleDateString()}</span>
                        {cred.expiresAt && (
                          <span>· Expires: {new Date(cred.expiresAt).toLocaleDateString()}</span>
                        )}
                        {cred.revokedAt && (
                          <span style={{ color: 'var(--color-error)' }}>
                            · Revoked {new Date(cred.revokedAt).toLocaleDateString()}
                            {cred.revokedReason ? ` (${cred.revokedReason})` : ''}
                          </span>
                        )}
                      </div>
                    </div>

                    {!cred.isRevoked && (
                      <div className="shrink-0">
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => {
                            setRevokingKeyId(cred.keyId);
                            setRevokeReason('');
                          }}
                          leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                        >
                          Revoke
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 3: Audit Trail */}
      {activeTab === 'audit' && (
        <Card variant="surface" padding="lg" className="max-w-4xl">
          <div
            style={{ borderColor: 'var(--color-border-subtle)' }}
            className="flex flex-wrap items-center justify-between gap-3 border-b pb-4 mb-4"
          >
            <div>
              <h2 className="type-h3 text-[18px]">Audit trail for {app.clientId}</h2>
              <p style={{ color: 'var(--color-text-secondary)' }} className="mt-0.5 text-[13px]">
                Immutable record of management actions performed on this application.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${loadingAudit ? 'animate-spin' : ''}`} />}
              onClick={loadClientAudit}
            >
              Refresh
            </Button>
          </div>

          {loadingAudit ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : clientAuditLogs.length === 0 ? (
            <div
              style={{ color: 'var(--color-text-secondary)' }}
              className="py-8 text-center text-[14px]"
            >
              No audit records recorded for this application yet.
            </div>
          ) : (
            <div style={{ borderColor: 'var(--color-border-subtle)' }} className="divide-y">
              {clientAuditLogs.map((log) => (
                <div
                  key={log.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5"
                >
                  <div className="min-w-0 space-y-1">
                    <span className="font-mono text-[13px] font-bold break-all">
                      {log.action}
                    </span>
                    <div
                      style={{ color: 'var(--color-text-secondary)' }}
                      className="text-[12px] break-words"
                    >
                      Actor: {log.actorName} ({log.actorEmail})
                      {log.ipAddress ? ` · IP: ${log.ipAddress}` : ''}
                    </div>
                    {Boolean(log.details && typeof log.details === 'object') && (
                      <pre
                        style={{
                          backgroundColor: 'var(--color-surface-2)',
                          borderColor: 'var(--color-border-subtle)',
                          color: 'var(--color-text-secondary)',
                        }}
                        className="mt-1 p-2.5 rounded-[10px] border font-mono text-[11px] overflow-x-auto"
                      >
                        {String(JSON.stringify(log.details, null, 2))}
                      </pre>
                    )}
                  </div>
                  <div
                    style={{ color: 'var(--color-text-secondary)' }}
                    className="text-[12px] tabular-nums whitespace-nowrap shrink-0"
                  >
                    {new Date(log.createdAt).toLocaleString(undefined, {
                      dateStyle: 'short',
                      timeStyle: 'medium',
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* MODAL 1: Generate New Secret Prompt */}
      <Modal
        open={isGenerateModalOpen}
        onClose={() => !generatingSecret && setIsGenerateModalOpen(false)}
        title="Generate new client secret"
        description="A high-entropy 256-bit cryptographic secret will be generated and shown once."
      >
        <div className="flex flex-col gap-4">
          <Input
            label="Credential label (optional)"
            placeholder="e.g. Production Server Key"
            value={secretLabel}
            onChange={(e) => setSecretLabel(e.target.value)}
            autoFocus
          />

          <Input
            type="number"
            min="1"
            label="Expiration in days (optional)"
            placeholder="Leave blank for no expiry"
            value={secretExpiresDays}
            onChange={(e) =>
              setSecretExpiresDays(e.target.value === '' ? '' : parseInt(e.target.value, 10))
            }
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsGenerateModalOpen(false)}
              disabled={generatingSecret}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleGenerateSecret}
              loading={generatingSecret}
            >
              Generate secret
            </Button>
          </div>
        </div>
      </Modal>

      {/* MODAL 2: One-Time Plaintext Secret Reveal */}
      <Modal
        open={Boolean(revealedSecret)}
        onClose={() => setRevealedSecret(null)}
        title="Secret generated"
      >
        {revealedSecret && (
          <div className="flex flex-col gap-4">
            <Alert variant="warning" title="Copy this secret now">
              For security reasons, this secret is hashed with Argon2id and will never be displayed again.
            </Alert>

            <div className="flex flex-col gap-1.5">
              <span
                style={{ color: 'var(--color-text-secondary)' }}
                className="text-[12px] font-semibold"
              >
                Key ID
              </span>
              <div
                style={{
                  backgroundColor: 'var(--color-surface-2)',
                  borderColor: 'var(--color-card-border)',
                }}
                className="px-3 py-2.5 rounded-[12px] border font-mono text-[13px] break-all"
              >
                {revealedSecret.keyId}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="text-[12px] font-semibold"
                >
                  Plaintext client secret
                </span>
                <button
                  type="button"
                  onClick={() => setShowPlaintext((prev) => !prev)}
                  style={{ color: 'var(--color-link)' }}
                  className="flex items-center gap-1 text-[12px] font-semibold hover:underline cursor-pointer"
                >
                  {showPlaintext ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" /> Hide
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" /> Reveal
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type={showPlaintext ? 'text' : 'password'}
                  readOnly
                  value={revealedSecret.rawSecret}
                  style={{
                    backgroundColor: 'var(--color-surface-2)',
                    color: 'var(--color-text)',
                  }}
                  className="flex-1 min-h-[42px] px-3 py-2 rounded-[12px] font-mono text-[13px] border border-[var(--color-input-border)] select-all focus:outline-none"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={
                    secretCopied ? (
                      <Check style={{ color: 'var(--color-success)' }} className="h-4 w-4" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )
                  }
                  onClick={() => copyToClipboard(revealedSecret.rawSecret)}
                >
                  {secretCopied ? 'Copied' : 'Copy'}
                </Button>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button variant="primary" size="sm" onClick={() => setRevealedSecret(null)}>
                I have saved this secret
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL 3: Revoke Credential Confirmation */}
      <Modal
        open={Boolean(revokingKeyId)}
        onClose={() => !revoking && setRevokingKeyId(null)}
        title="Revoke credential"
      >
        <div className="flex flex-col gap-4">
          <p className="text-[14px] leading-[1.5]">
            Are you sure you want to revoke credential{' '}
            <code className="font-mono font-bold break-all">{revokingKeyId}</code>? Instances using
            this secret will immediately lose authentication access.
          </p>

          <Input
            label="Reason for revocation (optional)"
            placeholder="e.g. Scheduled rotation completed"
            value={revokeReason}
            onChange={(e) => setRevokeReason(e.target.value)}
            autoFocus
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setRevokingKeyId(null)}
              disabled={revoking}
            >
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={handleRevokeConfirm} loading={revoking}>
              Confirm revoke
            </Button>
          </div>
        </div>
      </Modal>

      {/* MODAL 4: Decommission Legacy Secret Confirmation */}
      <Modal
        open={isDecommissionModalOpen}
        onClose={() => !decommissioning && setIsDecommissionModalOpen(false)}
        title="Decommission legacy client secret"
      >
        <div className="flex flex-col gap-4">
          <Alert variant="warning" title="Permanent decommissioning">
            This clears the single unversioned legacy secret hash for{' '}
            <code className="font-mono">{app.clientId}</code>. Ensure your service already uses an
            active versioned credential.
          </Alert>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsDecommissionModalOpen(false)}
              disabled={decommissioning}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleDecommissionConfirm}
              loading={decommissioning}
            >
              Confirm decommission
            </Button>
          </div>
        </div>
      </Modal>
    </DeveloperLayout>
  );
}
