import React, { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  KeyRound,
  Shield,
  Lock,
  Globe,
  Copy,
  Check,
  Eye,
  EyeOff,
  AlertTriangle,
  Trash2,
  Plus,
  RefreshCw,
  ExternalLink,
  History,
  Settings,
  ShieldAlert,
} from 'lucide-react';
import { DeveloperLayout } from '../../layouts/DeveloperLayout';
import { Card } from '../../design/components/Card';
import { Button } from '../../design/components/Button';
import { Badge } from '../../design/components/Badge';
import { Alert } from '../../design/components/Alert';
import { Modal } from '../../design/components/Modal';
import {
  developerClient,
  type DeveloperAppDetail,
  type DeveloperAuditItem,
} from '../../services/developerClient';

export function DeveloperAppDetailPage() {
  const { clientId } = useParams<{ clientId: string }>();
  const navigate = useNavigate();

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
  }, [clientId]);

  useEffect(() => {
    if (activeTab === 'audit') {
      loadClientAudit();
    }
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
      setTimeout(() => setSaveSuccess(false), 4000);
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
        expiresInDays: typeof secretExpiresDays === 'number' && secretExpiresDays > 0 ? secretExpiresDays : undefined,
      });

      setIsGenerateModalOpen(false);
      setSecretLabel('');
      setSecretExpiresDays('');

      // Open one-time reveal modal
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
    navigator.clipboard.writeText(text);
    setSecretCopied(true);
    setTimeout(() => setSecretCopied(false), 3000);
  };

  if (loading && !app) {
    return (
      <DeveloperLayout>
        <div className="py-20 text-center text-[var(--color-text-secondary)]">
          Loading application details...
        </div>
      </DeveloperLayout>
    );
  }

  if (!app) {
    return (
      <DeveloperLayout>
        <Card className="p-8 text-center max-w-md mx-auto">
          <AlertTriangle className="h-10 w-10 text-[var(--color-warning)] mx-auto mb-3" />
          <h3 className="text-[17px] font-bold text-[var(--color-text)]">
            Application Not Found
          </h3>
          <p className="mt-1 text-[13px] text-[var(--color-text-secondary)]">
            The requested client ID "{clientId}" does not exist in the database.
          </p>
          <div className="mt-4">
            <Link to="/developer/apps">
              <Button variant="secondary" size="sm">
                Back to Applications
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
      subtitle={`Client ID: ${app.clientId} • ${app.domain}`}
      actions={
        <Link to="/developer/apps">
          <Button variant="secondary" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
            All Applications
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
          <Alert variant="success" title="Success">
            Application configuration updated successfully.
          </Alert>
        </div>
      )}

      {/* Tabs Header */}
      <div className="flex items-center gap-2 border-b border-[var(--color-border-subtle)] mb-6">
        <button
          onClick={() => setActiveTab('config')}
          className={`flex items-center gap-2 px-4 py-2.5 text-[14px] font-medium border-b-2 transition-colors ${
            activeTab === 'config'
              ? 'border-[var(--color-link)] text-[var(--color-link)] font-semibold'
              : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text)]'
          }`}
        >
          <Settings className="h-4 w-4" />
          <span>Configuration</span>
        </button>

        {app.clientType === 'confidential' && (
          <button
            onClick={() => setActiveTab('credentials')}
            className={`flex items-center gap-2 px-4 py-2.5 text-[14px] font-medium border-b-2 transition-colors ${
              activeTab === 'credentials'
                ? 'border-[var(--color-link)] text-[var(--color-link)] font-semibold'
                : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text)]'
            }`}
          >
            <KeyRound className="h-4 w-4" />
            <span>Credentials ({app.credentials.filter((c) => !c.isRevoked).length})</span>
          </button>
        )}

        <button
          onClick={() => setActiveTab('audit')}
          className={`flex items-center gap-2 px-4 py-2.5 text-[14px] font-medium border-b-2 transition-colors ${
            activeTab === 'audit'
              ? 'border-[var(--color-link)] text-[var(--color-link)] font-semibold'
              : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text)]'
          }`}
        >
          <History className="h-4 w-4" />
          <span>Audit Trail</span>
        </button>
      </div>

      {/* TAB 1: Configuration Form */}
      {activeTab === 'config' && (
        <form onSubmit={handleSaveConfig} className="space-y-6 max-w-3xl">
          <Card className="p-6 space-y-5">
            <h3 className="text-[16px] font-bold text-[var(--color-text)] border-b border-[var(--color-border-subtle)] pb-3">
              Application Metadata
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[13px] font-semibold text-[var(--color-text)]">
                  Application Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-[10px] text-[14px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] text-[var(--color-text)]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[13px] font-semibold text-[var(--color-text)]">
                  Primary Domain
                </label>
                <input
                  type="text"
                  required
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-[10px] text-[14px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] text-[var(--color-text)]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-[var(--color-text)]">
                Homepage URL
              </label>
              <input
                type="url"
                required
                value={href}
                onChange={(e) => setHref(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-[10px] text-[14px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] text-[var(--color-text)]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-[var(--color-text)]">
                Description
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3.5 py-2 rounded-[10px] text-[14px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] text-[var(--color-text)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="space-y-1.5">
                <label className="text-[13px] font-semibold text-[var(--color-text)]">
                  Client Type
                </label>
                <div className="px-3.5 py-2.5 rounded-[10px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] text-[14px] font-medium text-[var(--color-text)] flex items-center justify-between">
                  <span className="capitalize">{app.clientType}</span>
                  <Badge variant={app.clientType === 'confidential' ? 'accent' : 'neutral'}>
                    Immutable
                  </Badge>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[13px] font-semibold text-[var(--color-text)]">
                  Launch Status
                </label>
                <select
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as 'active' | 'disabled' | 'coming_soon')
                  }
                  className="w-full px-3.5 py-2.5 rounded-[10px] text-[14px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] text-[var(--color-text)]"
                >
                  <option value="active">Active</option>
                  <option value="coming_soon">Coming Soon</option>
                  <option value="disabled">Disabled</option>
                </select>
              </div>
            </div>
          </Card>

          <Card className="p-6 space-y-5">
            <h3 className="text-[16px] font-bold text-[var(--color-text)] border-b border-[var(--color-border-subtle)] pb-3">
              OAuth & OIDC Parameters
            </h3>

            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-[var(--color-text)]">
                Exact Redirect URIs (One per line)
              </label>
              <textarea
                rows={3}
                required
                value={redirectUrisRaw}
                onChange={(e) => setRedirectUrisRaw(e.target.value)}
                className="w-full px-3.5 py-2 rounded-[10px] text-[13px] font-mono bg-[var(--color-surface)] border border-[var(--color-border-subtle)] text-[var(--color-text)]"
              />
              <p className="text-[12px] text-[var(--color-text-secondary)]">
                HTTPS enforced. Wildcards and fragments are blocked.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-[var(--color-text)]">
                Post-Logout Redirect URIs (Optional, one per line)
              </label>
              <textarea
                rows={2}
                value={postLogoutUrisRaw}
                onChange={(e) => setPostLogoutUrisRaw(e.target.value)}
                className="w-full px-3.5 py-2 rounded-[10px] text-[13px] font-mono bg-[var(--color-surface)] border border-[var(--color-border-subtle)] text-[var(--color-text)]"
              />
            </div>

            <div className="pt-2">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={app.clientType === 'public' ? true : requirePkce}
                  disabled={app.clientType === 'public'}
                  onChange={(e) => setRequirePkce(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded text-[var(--color-link)]"
                />
                <div className="text-[13px]">
                  <span className="font-semibold text-[var(--color-text)]">
                    Enforce PKCE S256 Code Challenge
                  </span>
                  <p className="text-[12px] text-[var(--color-text-secondary)]">
                    Mandatory for public clients. Highly recommended for confidential BFF clients.
                  </p>
                </div>
              </label>
            </div>
          </Card>

          <div className="flex justify-end gap-3">
            <Button variant="primary" type="submit" disabled={savingConfig}>
              {savingConfig ? 'Saving Changes...' : 'Save Configuration'}
            </Button>
          </div>
        </form>
      )}

      {/* TAB 2: Credentials (Confidential only) */}
      {activeTab === 'credentials' && app.clientType === 'confidential' && (
        <div className="space-y-6 max-w-4xl">
          {/* Zero Downtime Rotation Notice */}
          <Card className="p-5 border-l-4 border-l-[var(--color-link)] bg-[var(--color-surface)]">
            <div className="flex items-start gap-3">
              <KeyRound className="h-5 w-5 text-[var(--color-link)] shrink-0 mt-0.5" />
              <div>
                <h4 className="text-[14px] font-bold text-[var(--color-text)]">
                  Zero-Downtime Secret Rotation
                </h4>
                <p className="mt-1 text-[13px] text-[var(--color-text-secondary)]">
                  Multiple active credentials can exist concurrently. Generate a new versioned secret, deploy it to your client application service, verify that authentication succeeds, and then revoke the deprecated credential safely.
                </p>
              </div>
            </div>
          </Card>

          {/* Legacy Secret Notice & Decommissioning */}
          {app.hasLegacySecret && (
            <Card className="p-5 border-l-4 border-l-[var(--color-warning)] bg-[var(--color-surface)]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4.5 w-4.5 text-[var(--color-warning)]" />
                    <h4 className="text-[14px] font-bold text-[var(--color-text)]">
                      Legacy Client Secret Active
                    </h4>
                    <Badge variant="warning">Legacy Argon2id Hash</Badge>
                  </div>
                  <p className="text-[13px] text-[var(--color-text-secondary)]">
                    This client retains an unversioned single clientSecretHash. Once you have generated and deployed versioned credentials, decommission this legacy record.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setIsDecommissionModalOpen(true)}
                  className="shrink-0 text-[var(--color-error)] hover:border-[var(--color-error)]"
                >
                  Decommission Legacy Secret
                </Button>
              </div>
            </Card>
          )}

          {/* Versioned Credentials Table */}
          <Card className="p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--color-border-subtle)] pb-4 mb-4">
              <div>
                <h3 className="text-[16px] font-bold text-[var(--color-text)]">
                  Versioned Client Credentials
                </h3>
                <p className="mt-0.5 text-[12px] text-[var(--color-text-secondary)]">
                  All secrets are hashed with Argon2id upon generation. Plaintext secrets are never stored.
                </p>
              </div>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={() => setIsGenerateModalOpen(true)}
              >
                Generate New Secret
              </Button>
            </div>

            {app.credentials.length === 0 ? (
              <div className="py-8 text-center text-[13px] text-[var(--color-text-secondary)]">
                No versioned credentials generated yet. Click "Generate New Secret" to create one.
              </div>
            ) : (
              <div className="divide-y divide-[var(--color-border-subtle)]">
                {app.credentials.map((cred) => (
                  <div
                    key={cred.keyId}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <code className="text-[13px] font-mono font-bold text-[var(--color-text)]">
                          {cred.keyId}
                        </code>
                        {cred.label && (
                          <span className="text-[12px] font-medium text-[var(--color-text-secondary)]">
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

                      <div className="flex flex-wrap items-center gap-3 text-[12px] text-[var(--color-text-secondary)]">
                        <span>Created: {new Date(cred.createdAt).toLocaleDateString()}</span>
                        {cred.expiresAt && (
                          <span>• Expires: {new Date(cred.expiresAt).toLocaleDateString()}</span>
                        )}
                        {cred.revokedAt && (
                          <span className="text-[var(--color-error)]">
                            • Revoked on {new Date(cred.revokedAt).toLocaleDateString()}
                            {cred.revokedReason ? ` (${cred.revokedReason})` : ''}
                          </span>
                        )}
                      </div>
                    </div>

                    {!cred.isRevoked && (
                      <div className="shrink-0 self-end sm:self-center">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setRevokingKeyId(cred.keyId);
                            setRevokeReason('');
                          }}
                          className="text-[var(--color-error)] hover:border-[var(--color-error)]"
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
        <Card className="p-6 max-w-4xl">
          <div className="flex items-center justify-between border-b border-[var(--color-border-subtle)] pb-4 mb-4">
            <div>
              <h3 className="text-[16px] font-bold text-[var(--color-text)]">
                Audit Trail for {app.clientId}
              </h3>
              <p className="mt-0.5 text-[12px] text-[var(--color-text-secondary)]">
                Immutable record of all management actions performed on this application.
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
            <div className="py-8 text-center text-[13px] text-[var(--color-text-secondary)]">
              Loading audit records...
            </div>
          ) : clientAuditLogs.length === 0 ? (
            <div className="py-8 text-center text-[13px] text-[var(--color-text-secondary)]">
              No audit records recorded for this application yet.
            </div>
          ) : (
            <div className="divide-y divide-[var(--color-border-subtle)]">
              {clientAuditLogs.map((log) => (
                <div key={log.id} className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[13px] font-bold text-[var(--color-text)]">
                        {log.action}
                      </span>
                    </div>
                    <div className="text-[12px] text-[var(--color-text-secondary)]">
                      Actor: {log.actorName} ({log.actorEmail})
                      {log.ipAddress ? ` • IP: ${log.ipAddress}` : ''}
                    </div>
                    {Boolean(log.details && typeof log.details === 'object') && (
                      <pre className="mt-1 p-2 rounded-[6px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] font-mono text-[11px] text-[var(--color-text-secondary)] overflow-x-auto">
                        {String(JSON.stringify(log.details, null, 2))}
                      </pre>
                    )}
                  </div>
                  <div className="text-[12px] text-[var(--color-text-secondary)] whitespace-nowrap shrink-0">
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
      {isGenerateModalOpen && (
        <Modal
          open={isGenerateModalOpen}
          onClose={() => !generatingSecret && setIsGenerateModalOpen(false)}
          title="Generate New Client Secret"
        >
          <div className="space-y-4">
            <p className="text-[13px] text-[var(--color-text-secondary)]">
              A high-entropy 256-bit cryptographic secret will be generated. The plaintext value is shown only once and cannot be retrieved later.
            </p>

            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-[var(--color-text)]">
                Credential Label (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Primary Production BFF, KESpend Server Key"
                value={secretLabel}
                onChange={(e) => setSecretLabel(e.target.value)}
                className="w-full px-3 py-2 rounded-[8px] text-[13px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] text-[var(--color-text)]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-[var(--color-text)]">
                Expiration in Days (Optional, leave blank for no expiry)
              </label>
              <input
                type="number"
                min="1"
                placeholder="e.g. 90, 180, 365"
                value={secretExpiresDays}
                onChange={(e) =>
                  setSecretExpiresDays(e.target.value === '' ? '' : parseInt(e.target.value, 10))
                }
                className="w-full px-3 py-2 rounded-[8px] text-[13px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] text-[var(--color-text)]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-4">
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
                disabled={generatingSecret}
              >
                {generatingSecret ? 'Generating...' : 'Generate Secret'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL 2: One-Time Plaintext Secret Reveal */}
      {revealedSecret && (
        <Modal
          open={Boolean(revealedSecret)}
          onClose={() => setRevealedSecret(null)}
          title="Secret Generated Successfully"
        >
          <div className="space-y-4">
            <div className="p-3.5 rounded-[10px] bg-[var(--color-warning-tint)] border border-[var(--color-warning)]/40 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-[var(--color-warning)] shrink-0 mt-0.5" />
              <div className="text-[13px] text-[var(--color-text)]">
                <span className="font-bold">Copy this secret now.</span>
                <p className="mt-0.5 text-[12px] text-[var(--color-text-secondary)]">
                  For security reasons, this secret is hashed with Argon2id and will never be shown again.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[12px] font-semibold text-[var(--color-text-secondary)]">
                Key ID
              </label>
              <div className="px-3 py-2 rounded-[8px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] font-mono text-[13px] text-[var(--color-text)]">
                {revealedSecret.keyId}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[12px] font-semibold text-[var(--color-text-secondary)]">
                  Plaintext Client Secret
                </label>
                <button
                  type="button"
                  onClick={() => setShowPlaintext((prev) => !prev)}
                  className="flex items-center gap-1 text-[12px] text-[var(--color-link)] hover:underline"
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

              <div className="flex items-center gap-2">
                <input
                  type={showPlaintext ? 'text' : 'password'}
                  readOnly
                  value={revealedSecret.rawSecret}
                  className="flex-1 px-3 py-2 rounded-[8px] font-mono text-[13px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] text-[var(--color-text)] select-all"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={secretCopied ? <Check className="h-4 w-4 text-[var(--color-success)]" /> : <Copy className="h-4 w-4" />}
                  onClick={() => copyToClipboard(revealedSecret.rawSecret)}
                >
                  {secretCopied ? 'Copied' : 'Copy'}
                </Button>
              </div>
            </div>

            <div className="flex justify-end pt-4">
              <Button
                variant="primary"
                size="sm"
                onClick={() => setRevealedSecret(null)}
              >
                I have saved this secret
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL 3: Revoke Credential Confirmation */}
      {revokingKeyId && (
        <Modal
          open={Boolean(revokingKeyId)}
          onClose={() => !revoking && setRevokingKeyId(null)}
          title="Revoke Credential"
        >
          <div className="space-y-4">
            <p className="text-[13px] text-[var(--color-text)]">
              Are you sure you want to revoke credential <code className="font-mono font-bold">{revokingKeyId}</code>? Any application instances using this secret will immediately lose the ability to authenticate.
            </p>

            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-[var(--color-text)]">
                Reason for Revocation
              </label>
              <input
                type="text"
                placeholder="e.g. Scheduled rotation completed, compromised secret"
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                className="w-full px-3 py-2 rounded-[8px] text-[13px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] text-[var(--color-text)]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-4">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setRevokingKeyId(null)}
                disabled={revoking}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleRevokeConfirm}
                disabled={revoking}
                className="bg-[var(--color-error)] hover:bg-[var(--color-error)]/90 border-transparent text-white"
              >
                {revoking ? 'Revoking...' : 'Confirm Revoke'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL 4: Decommission Legacy Secret Confirmation */}
      {isDecommissionModalOpen && (
        <Modal
          open={isDecommissionModalOpen}
          onClose={() => !decommissioning && setIsDecommissionModalOpen(false)}
          title="Decommission Legacy Client Secret"
        >
          <div className="space-y-4">
            <div className="p-3.5 rounded-[10px] bg-[var(--color-warning-tint)] border border-[var(--color-warning)]/40 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-[var(--color-warning)] shrink-0 mt-0.5" />
              <div className="text-[13px] text-[var(--color-text)]">
                <span className="font-bold">Permanent Decommissioning</span>
                <p className="mt-0.5 text-[12px] text-[var(--color-text-secondary)]">
                  This will nullify the single unversioned <code>clientSecretHash</code> for <code>{app.clientId}</code>. Ensure your service is already using one of the active versioned credentials.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-4">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setIsDecommissionModalOpen(false)}
                disabled={decommissioning}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleDecommissionConfirm}
                disabled={decommissioning}
                className="bg-[var(--color-error)] hover:bg-[var(--color-error)]/90 border-transparent text-white"
              >
                {decommissioning ? 'Decommissioning...' : 'Confirm Decommission'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </DeveloperLayout>
  );
}
