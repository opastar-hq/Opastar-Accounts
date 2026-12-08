import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Globe,
  History,
  KeyRound,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { DeveloperLayout } from '../../layouts/DeveloperLayout';
import { Card } from '../../design/components/Card';
import { Button } from '../../design/components/Button';
import { Badge } from '../../design/components/Badge';
import { Alert } from '../../design/components/Alert';
import { Modal } from '../../design/components/Modal';
import { Input } from '../../design/components/Input';
import { ListRow } from '../../design/components/ListRow';
import { Skeleton } from '../../design/components/Skeleton';
import { useToast } from '../../design/components/Toast';
import { ReauthModal } from '../../design/components/ReauthModal';
import { DeleteAppModal } from './DeleteAppModal';
import {
  developerClient,
  DeveloperApiError,
  type DeveloperAppDetail,
  type DeveloperAuditItem,
} from '../../services/developerClient';
import {
  APP_FIELD_LIMITS,
  validateAppDescription,
  validateAppName,
  validateHomepageUrl,
  validatePrimaryDomain,
  validateUriList,
  type UpdateAppFieldErrors,
} from '../../lib/developerAppValidation';

const ALLOW_LOCALHOST = import.meta.env.DEV;

export function DeveloperAppDetailPage() {
  const { clientId } = useParams<{ clientId: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();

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
  const [fieldErrors, setFieldErrors] = useState<UpdateAppFieldErrors>({});
  const [savingConfig, setSavingConfig] = useState(false);

  // Pending sensitive action for ReauthModal
  const [pendingReauthAction, setPendingReauthAction] = useState<
    null | 'save' | 'generate' | 'revoke' | 'decommission' | 'verify-domain' | 'rotate-domain-token'
  >(null);

  // Domain Verification states
  const [verifyingDomain, setVerifyingDomain] = useState(false);
  const [domainVerifyError, setDomainVerifyError] = useState<string | null>(null);
  const [tokenCopied, setTokenCopied] = useState(false);
  const [urlCopied, setUrlCopied] = useState(false);
  const [isRotateTokenModalOpen, setIsRotateTokenModalOpen] = useState(false);
  const [rotatingToken, setRotatingToken] = useState(false);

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

  // Delete Application Modal
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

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

  const setFieldError = (field: keyof UpdateAppFieldErrors, message?: string) => {
    setFieldErrors((prev) => {
      if (!message && !prev[field]) return prev;
      const next = { ...prev };
      if (message) next[field] = message;
      else delete next[field];
      return next;
    });
  };

  const validateSingleField = (field: keyof UpdateAppFieldErrors, overrideValue?: string) => {
    const domainRes = validatePrimaryDomain(
      field === 'domain' ? (overrideValue ?? domain) : domain,
      ALLOW_LOCALHOST
    );
    const validDomain = domainRes.valid ? domainRes.value : undefined;

    switch (field) {
      case 'name': {
        const res = validateAppName(overrideValue ?? name);
        setFieldError('name', res.valid ? undefined : res.error);
        break;
      }
      case 'domain': {
        setFieldError('domain', domainRes.valid ? undefined : domainRes.error);
        if (href.trim()) {
          const hrefRes = validateHomepageUrl(href, ALLOW_LOCALHOST, validDomain);
          setFieldError('href', hrefRes.valid ? undefined : hrefRes.error);
        }
        if (redirectUrisRaw.trim()) {
          const rRes = validateUriList(redirectUrisRaw, {
            label: 'Redirect URI',
            required: true,
            maxCount: APP_FIELD_LIMITS.maxRedirectUris,
            allowLocalhost: ALLOW_LOCALHOST,
            primaryDomain: validDomain,
          });
          setFieldError('redirectUris', rRes.valid ? undefined : rRes.error);
        }
        if (postLogoutUrisRaw.trim()) {
          const pRes = validateUriList(postLogoutUrisRaw, {
            label: 'Post-logout redirect URI',
            required: false,
            maxCount: APP_FIELD_LIMITS.maxPostLogoutRedirectUris,
            allowLocalhost: ALLOW_LOCALHOST,
            primaryDomain: validDomain,
          });
          setFieldError('postLogoutRedirectUris', pRes.valid ? undefined : pRes.error);
        }
        break;
      }
      case 'href': {
        const res = validateHomepageUrl(overrideValue ?? href, ALLOW_LOCALHOST, validDomain);
        setFieldError('href', res.valid ? undefined : res.error);
        break;
      }
      case 'description': {
        const res = validateAppDescription(overrideValue ?? description);
        setFieldError('description', res.valid ? undefined : res.error);
        break;
      }
      case 'redirectUris': {
        const res = validateUriList(overrideValue ?? redirectUrisRaw, {
          label: 'Redirect URI',
          required: true,
          maxCount: APP_FIELD_LIMITS.maxRedirectUris,
          allowLocalhost: ALLOW_LOCALHOST,
          primaryDomain: validDomain,
        });
        setFieldError('redirectUris', res.valid ? undefined : res.error);
        break;
      }
      case 'postLogoutRedirectUris': {
        const res = validateUriList(overrideValue ?? postLogoutUrisRaw, {
          label: 'Post-logout redirect URI',
          required: false,
          maxCount: APP_FIELD_LIMITS.maxPostLogoutRedirectUris,
          allowLocalhost: ALLOW_LOCALHOST,
          primaryDomain: validDomain,
        });
        setFieldError('postLogoutRedirectUris', res.valid ? undefined : res.error);
        break;
      }
      default:
        break;
    }
  };

  const executeSaveConfig = async () => {
    if (!clientId) return;
    setError(null);

    const errors: UpdateAppFieldErrors = {};
    const nameRes = validateAppName(name);
    if (!nameRes.valid) errors.name = nameRes.error;

    const domainRes = validatePrimaryDomain(domain, ALLOW_LOCALHOST);
    if (!domainRes.valid) errors.domain = domainRes.error;

    const validDomain = domainRes.valid ? domainRes.value : undefined;
    const hrefRes = validateHomepageUrl(href, ALLOW_LOCALHOST, validDomain);
    if (!hrefRes.valid) errors.href = hrefRes.error;

    const descRes = validateAppDescription(description);
    if (!descRes.valid) errors.description = descRes.error;

    const redirectRes = validateUriList(redirectUrisRaw, {
      label: 'Redirect URI',
      required: true,
      maxCount: APP_FIELD_LIMITS.maxRedirectUris,
      allowLocalhost: ALLOW_LOCALHOST,
      primaryDomain: validDomain,
    });
    if (!redirectRes.valid) errors.redirectUris = redirectRes.error;

    const postLogoutRes = validateUriList(postLogoutUrisRaw, {
      label: 'Post-logout redirect URI',
      required: false,
      maxCount: APP_FIELD_LIMITS.maxPostLogoutRedirectUris,
      allowLocalhost: ALLOW_LOCALHOST,
      primaryDomain: validDomain,
    });
    if (!postLogoutRes.valid) errors.postLogoutRedirectUris = postLogoutRes.error;

    if (
      Object.keys(errors).length > 0 ||
      !nameRes.valid ||
      !domainRes.valid ||
      !hrefRes.valid ||
      !descRes.valid ||
      !redirectRes.valid ||
      !postLogoutRes.valid
    ) {
      setFieldErrors(errors);
      setError('Please fix the highlighted fields below before saving.');
      return;
    }

    setFieldErrors({});

    try {
      setSavingConfig(true);
      const updated = await developerClient.updateApp(clientId, {
        name: nameRes.value,
        domain: domainRes.value,
        href: hrefRes.value,
        description: descRes.value,
        status,
        requirePkce: app?.clientType === 'public' ? true : requirePkce,
        redirectUris: redirectRes.value,
        postLogoutRedirectUris: postLogoutRes.value,
        allowedScopes,
      });

      setApp(updated);
      setDomainVerifyError(null);
      showToast('Application configuration updated.', 'success');
    } catch (err) {
      if (err instanceof DeveloperApiError && err.code === 'REAUTH_REQUIRED') {
        setPendingReauthAction('save');
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to update application.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    void executeSaveConfig();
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

      showToast('Client secret generated.', 'success');
      await loadApp();
    } catch (err) {
      if (err instanceof DeveloperApiError && err.code === 'REAUTH_REQUIRED') {
        setPendingReauthAction('generate');
        return;
      }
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

      showToast(`Revoked credential ${revokingKeyId}.`, 'info');
      setRevokingKeyId(null);
      setRevokeReason('');
      await loadApp();
    } catch (err) {
      if (err instanceof DeveloperApiError && err.code === 'REAUTH_REQUIRED') {
        setPendingReauthAction('revoke');
        return;
      }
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
      showToast('Legacy client secret decommissioned.', 'info');
      await loadApp();
    } catch (err) {
      if (err instanceof DeveloperApiError && err.code === 'REAUTH_REQUIRED') {
        setPendingReauthAction('decommission');
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to decommission legacy secret.');
    } finally {
      setDecommissioning(false);
    }
  };

  const copyToClipboard = async (text: string) => {
    await navigator.clipboard?.writeText(text);
    setSecretCopied(true);
    showToast('Client secret copied to clipboard.', 'success');
    window.setTimeout(() => setSecretCopied(false), 3000);
  };

  const handleCopyVerificationToken = async () => {
    if (!app) return;
    await navigator.clipboard?.writeText(app.domainVerificationToken);
    setTokenCopied(true);
    showToast('Verification token copied to clipboard.', 'success');
    window.setTimeout(() => setTokenCopied(false), 3000);
  };

  const handleCopyVerificationUrl = async () => {
    if (!app) return;
    await navigator.clipboard?.writeText(app.domainVerificationUrl);
    setUrlCopied(true);
    showToast('Verification URL copied to clipboard.', 'success');
    window.setTimeout(() => setUrlCopied(false), 3000);
  };

  const handleDownloadVerificationFile = () => {
    if (!app) return;
    const blob = new Blob([`${app.domainVerificationToken}\n`], {
      type: 'text/plain;charset=utf-8',
    });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = app.domainVerificationFileName || 'opastar-domain-verification.txt';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
    showToast(`Downloaded ${link.download}`, 'success');
  };

  const handleVerifyDomain = async () => {
    if (!clientId) return;
    try {
      setVerifyingDomain(true);
      setDomainVerifyError(null);
      setError(null);
      const result = await developerClient.verifyDomain(clientId);
      setApp(result.app);
      if (result.verified) {
        showToast(`Verified ownership of ${result.domain}.`, 'success');
      } else {
        setDomainVerifyError(
          result.reason || 'Could not verify domain ownership using the .well-known file.'
        );
      }
    } catch (err) {
      if (err instanceof DeveloperApiError && err.code === 'REAUTH_REQUIRED') {
        setPendingReauthAction('verify-domain');
        return;
      }
      setDomainVerifyError(
        err instanceof Error ? err.message : 'Failed to run domain verification check.'
      );
    } finally {
      setVerifyingDomain(false);
    }
  };

  const handleRotateDomainTokenConfirm = async () => {
    if (!clientId) return;
    try {
      setRotatingToken(true);
      setDomainVerifyError(null);
      setError(null);
      const updated = await developerClient.rotateDomainToken(clientId);
      setApp(updated);
      setIsRotateTokenModalOpen(false);
      showToast('Generated a new domain verification token.', 'info');
    } catch (err) {
      if (err instanceof DeveloperApiError && err.code === 'REAUTH_REQUIRED') {
        setIsRotateTokenModalOpen(false);
        setPendingReauthAction('rotate-domain-token');
        return;
      }
      setError(
        err instanceof Error ? err.message : 'Failed to regenerate domain verification token.'
      );
    } finally {
      setRotatingToken(false);
    }
  };

  if (loading && !app) {
    return (
      <DeveloperLayout>
        <div className="flex flex-col gap-4">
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
          <h2 className="type-h3 text-[19px]">Application not found</h2>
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

  const tabs: Array<{
    id: 'config' | 'credentials' | 'audit';
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'config', label: 'Configuration', Icon: Settings },
    ...(app.clientType === 'confidential'
      ? [
          {
            id: 'credentials' as const,
            label: `Credentials (${app.credentials.filter((c) => !c.isRevoked).length})`,
            Icon: KeyRound,
          },
        ]
      : []),
    { id: 'audit', label: 'Audit trail', Icon: History },
  ];

  return (
    <DeveloperLayout
      title={app.name}
      subtitle={`Client ID: ${app.clientId} · ${app.domain}`}
      actions={
        <Link to="/developer/apps">
          <Button variant="secondary" size="sm" leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
            All applications
          </Button>
        </Link>
      }
    >
      {error && (
        <Alert variant="error" title="Error">
          {error}
        </Alert>
      )}

      {/* Segmented pill tab bar matching ThemeToggle style */}
      <div className="overflow-x-auto pb-1">
        <div
          role="tablist"
          aria-label="Application settings sections"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-card-border)',
          }}
          className="inline-flex items-center gap-1 rounded-full border p-1"
        >
          {tabs.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                style={
                  active
                    ? {
                        backgroundColor: 'var(--color-surface-2)',
                        color: 'var(--color-text)',
                        boxShadow: 'var(--shadow-card)',
                      }
                    : {
                        color: 'var(--color-text-secondary)',
                      }
                }
                className="opastar-transition inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer hover:text-[var(--color-text)]"
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: Configuration Form + Danger Zone */}
      {activeTab === 'config' && (
        <div className="flex flex-col gap-6">
          <form onSubmit={handleSaveConfig} noValidate className="flex flex-col gap-6">
            <Card variant="surface" padding="lg" className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="type-h3 text-[19px]">Application metadata</h2>
                <span style={{ color: 'var(--color-text-secondary)' }} className="text-[12px]">
                  Fields marked * are required
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Application name *"
                  required
                  maxLength={APP_FIELD_LIMITS.nameMax}
                  value={name}
                  onChange={(e) => {
                    const next = e.target.value;
                    setName(next);
                    if (fieldErrors.name) validateSingleField('name', next);
                  }}
                  onBlur={() => validateSingleField('name')}
                  error={fieldErrors.name}
                />

                <Input
                  label="Primary domain *"
                  required
                  maxLength={APP_FIELD_LIMITS.domainMax}
                  value={domain}
                  onChange={(e) => {
                    const next = e.target.value.toLowerCase();
                    setDomain(next);
                    if (fieldErrors.domain) validateSingleField('domain', next);
                  }}
                  onBlur={() => validateSingleField('domain')}
                  error={fieldErrors.domain}
                  helperText="Hostname only (no https:// or /path)."
                />
              </div>

              <Input
                type="url"
                label="Homepage URL *"
                required
                maxLength={APP_FIELD_LIMITS.hrefMax}
                value={href}
                onChange={(e) => {
                  const next = e.target.value;
                  setHref(next);
                  if (fieldErrors.href) validateSingleField('href', next);
                }}
                onBlur={() => validateSingleField('href')}
                error={fieldErrors.href}
              />

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="detail-description"
                    style={{ color: 'var(--color-text)' }}
                    className="text-[14px] font-semibold"
                  >
                    Description (optional)
                  </label>
                  <span
                    style={{
                      color:
                        description.length > APP_FIELD_LIMITS.descriptionMax
                          ? 'var(--color-error)'
                          : 'var(--color-text-secondary)',
                    }}
                    className="text-[12px] tabular-nums"
                  >
                    {description.length}/{APP_FIELD_LIMITS.descriptionMax}
                  </span>
                </div>
                <textarea
                  id="detail-description"
                  rows={2}
                  maxLength={APP_FIELD_LIMITS.descriptionMax}
                  value={description}
                  onChange={(e) => {
                    const next = e.target.value;
                    setDescription(next);
                    if (fieldErrors.description) validateSingleField('description', next);
                  }}
                  onBlur={() => validateSingleField('description')}
                  style={{
                    backgroundColor: 'var(--color-surface-2)',
                    color: 'var(--color-text)',
                    borderColor: fieldErrors.description ? 'var(--color-error)' : undefined,
                  }}
                  className="opastar-transition w-full rounded-[12px] border border-[var(--color-input-border)] px-3.5 py-2.5 text-[15px] focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
                />
                {fieldErrors.description && (
                  <p role="alert" style={{ color: 'var(--color-error)' }} className="text-[13px]">
                    {fieldErrors.description}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                    Status *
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
              <h2 className="type-h3 text-[19px]">OAuth & OIDC parameters</h2>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="detail-redirect-uris"
                  style={{ color: 'var(--color-text)' }}
                  className="text-[14px] font-semibold"
                >
                  Exact redirect URIs * (one per line)
                </label>
                <textarea
                  id="detail-redirect-uris"
                  rows={3}
                  required
                  value={redirectUrisRaw}
                  onChange={(e) => {
                    const next = e.target.value;
                    setRedirectUrisRaw(next);
                    if (fieldErrors.redirectUris) validateSingleField('redirectUris', next);
                  }}
                  onBlur={() => validateSingleField('redirectUris')}
                  style={{
                    backgroundColor: 'var(--color-surface-2)',
                    color: 'var(--color-text)',
                    borderColor: fieldErrors.redirectUris ? 'var(--color-error)' : undefined,
                  }}
                  className="opastar-transition w-full rounded-[12px] border border-[var(--color-input-border)] px-3.5 py-2.5 font-mono text-[13px] focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
                />
                {fieldErrors.redirectUris ? (
                  <p role="alert" style={{ color: 'var(--color-error)' }} className="text-[13px]">
                    {fieldErrors.redirectUris}
                  </p>
                ) : (
                  <p style={{ color: 'var(--color-text-secondary)' }} className="text-[13px]">
                    Exact HTTPS URLs matching your primary domain. Wildcards and fragments are blocked.
                  </p>
                )}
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
                  onChange={(e) => {
                    const next = e.target.value;
                    setPostLogoutUrisRaw(next);
                    if (fieldErrors.postLogoutRedirectUris) {
                      validateSingleField('postLogoutRedirectUris', next);
                    }
                  }}
                  onBlur={() => validateSingleField('postLogoutRedirectUris')}
                  style={{
                    backgroundColor: 'var(--color-surface-2)',
                    color: 'var(--color-text)',
                    borderColor: fieldErrors.postLogoutRedirectUris
                      ? 'var(--color-error)'
                      : undefined,
                  }}
                  className="opastar-transition w-full rounded-[12px] border border-[var(--color-input-border)] px-3.5 py-2.5 font-mono text-[13px] focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
                />
                {fieldErrors.postLogoutRedirectUris && (
                  <p role="alert" style={{ color: 'var(--color-error)' }} className="text-[13px]">
                    {fieldErrors.postLogoutRedirectUris}
                  </p>
                )}
              </div>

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
                  <p style={{ color: 'var(--color-text-secondary)' }} className="text-[13px] mt-0.5">
                    Mandatory for public clients and recommended for confidential clients.
                  </p>
                </div>
              </label>
            </Card>

            <div className="flex justify-end gap-3">
              <Button variant="primary" type="submit" loading={savingConfig}>
                Save configuration
              </Button>
            </div>
          </form>

          {/* .well-known Domain Verification Card */}
          <Card variant="surface" padding="lg" className="flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div className="flex items-start gap-3.5 min-w-0 flex-1">
                <span
                  style={{
                    backgroundColor: app.domainVerified
                      ? 'var(--color-success-tint)'
                      : 'var(--color-accent-tint)',
                    color: app.domainVerified ? 'var(--color-success)' : 'var(--color-link)',
                  }}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px]"
                >
                  {app.domainVerified ? (
                    <ShieldCheck className="h-5 w-5" />
                  ) : (
                    <Globe className="h-5 w-5" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="type-h3 text-[19px]">Domain verification (.well-known)</h2>
                    {app.domainVerified ? (
                      <Badge variant="success">Verified</Badge>
                    ) : (
                      <Badge variant="neutral">Unverified</Badge>
                    )}
                  </div>
                  <p
                    style={{ color: 'var(--color-text-secondary)' }}
                    className="text-[14px] leading-[1.5] mt-1 break-words"
                  >
                    Prove ownership of <span className="font-semibold">{app.domain}</span> by
                    hosting a plain-text verification file on your domain. Verification is optional
                    for testing and displays a verified badge on sign-in prompts.
                  </p>
                </div>
              </div>
            </div>

            {domain.trim().toLowerCase() !== app.domain && (
              <Alert variant="warning" title="Unsaved primary domain change">
                You edited Primary domain to <span className="font-mono">{domain || '(empty)'}</span>.
                Save configuration first before verifying{' '}
                <span className="font-mono">{app.domain}</span> or generating its verification file.
              </Alert>
            )}

            {domainVerifyError && (
              <Alert variant="error" title="Domain verification failed">
                {domainVerifyError}
              </Alert>
            )}

            {app.domainVerified && app.domainVerifiedAt && (
              <Alert variant="success" title="Domain verified">
                Verified ownership of <span className="font-mono">{app.domain}</span> on{' '}
                {new Date(app.domainVerifiedAt).toLocaleString(undefined, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
                .
              </Alert>
            )}

            <div
              style={{
                backgroundColor: 'var(--color-surface-2)',
                borderColor: 'var(--color-card-border)',
              }}
              className="rounded-[14px] border p-4 flex flex-col gap-4"
            >
              <div className="flex flex-col gap-1.5">
                <span
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="text-[12px] font-semibold uppercase tracking-[0.04em]"
                >
                  1. Upload file to this exact URL
                </span>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div
                    style={{
                      backgroundColor: 'var(--color-surface)',
                      borderColor: 'var(--color-card-border)',
                    }}
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-[12px] border font-mono text-[13px] break-all"
                  >
                    {app.domainVerificationUrl}
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleCopyVerificationUrl}
                    leftIcon={
                      urlCopied ? (
                        <Check style={{ color: 'var(--color-success)' }} className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )
                    }
                  >
                    {urlCopied ? 'Copied' : 'Copy URL'}
                  </Button>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="text-[12px] font-semibold uppercase tracking-[0.04em]"
                >
                  2. File contents ({app.domainVerificationFileName})
                </span>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div
                    style={{
                      backgroundColor: 'var(--color-surface)',
                      borderColor: 'var(--color-card-border)',
                    }}
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-[12px] border font-mono text-[13px] break-all select-all"
                  >
                    {app.domainVerificationToken}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={handleCopyVerificationToken}
                      leftIcon={
                        tokenCopied ? (
                          <Check style={{ color: 'var(--color-success)' }} className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )
                      }
                    >
                      {tokenCopied ? 'Copied' : 'Copy token'}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={handleDownloadVerificationFile}
                      leftIcon={<Download className="h-3.5 w-3.5" />}
                    >
                      Download .txt
                    </Button>
                  </div>
                </div>
                <p style={{ color: 'var(--color-text-secondary)' }} className="text-[12px] mt-0.5">
                  Serve the file with HTTP 200 and <span className="font-mono">text/plain</span>{' '}
                  (ensure SPA redirects do not rewrite <span className="font-mono">/.well-known/*</span>{' '}
                  to HTML).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div style={{ color: 'var(--color-text-secondary)' }} className="text-[12px]">
                {app.domainVerificationCheckedAt
                  ? `Last checked ${new Date(app.domainVerificationCheckedAt).toLocaleString(
                      undefined,
                      {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      }
                    )}`
                  : 'Never checked yet'}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setIsRotateTokenModalOpen(true)}
                  loading={rotatingToken}
                  disabled={verifyingDomain || rotatingToken}
                >
                  Regenerate token
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleVerifyDomain}
                  loading={verifyingDomain}
                  disabled={
                    verifyingDomain ||
                    rotatingToken ||
                    domain.trim().toLowerCase() !== app.domain
                  }
                  leftIcon={<ShieldCheck className="h-4 w-4" />}
                >
                  {app.domainVerified ? 'Re-verify domain' : 'Verify domain'}
                </Button>
              </div>
            </div>
          </Card>

          {/* Danger Zone Card — matches PrivacyPage delete card */}
          <Card variant="surface" padding="lg">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0 flex-1">
                <span
                  style={{
                    backgroundColor: 'var(--color-error-tint)',
                    color: 'var(--color-error)',
                  }}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px]"
                >
                  <Trash2 className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h2 className="type-h3 text-[19px]">Delete application</h2>
                  <p
                    style={{ color: 'var(--color-text-secondary)' }}
                    className="text-[14px] leading-[1.5] mt-1 break-words"
                  >
                    Permanently remove{' '}
                    <span className="font-mono font-medium">{app.clientId}</span> and all of its
                    credentials, active OAuth tokens, and user connections. This action cannot be
                    undone.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end shrink-0">
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                  onClick={() => setIsDeleteModalOpen(true)}
                >
                  Delete application
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2: Credentials (Confidential only) — matches SecurityPage ListRow */}
      {activeTab === 'credentials' && app.clientType === 'confidential' && (
        <div className="flex flex-col gap-6">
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

          <Card variant="surface" padding="lg">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-3">
              <div>
                <h2 className="type-h3 text-[19px]">Versioned client credentials</h2>
                <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px]">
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
              <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] py-4">
                No versioned credentials generated yet. Click "Generate new secret" to create one.
              </p>
            ) : (
              <div style={{ borderColor: 'var(--color-border-subtle)' }} className="divide-y">
                {app.credentials.map((cred) => (
                  <ListRow
                    key={cred.keyId}
                    icon={<KeyRound className="h-4.5 w-4.5" />}
                    title={
                      <span className="font-mono text-[14px] break-all">
                        {cred.keyId}
                        {cred.label ? ` · ${cred.label}` : ''}
                      </span>
                    }
                    meta={
                      cred.isRevoked ? (
                        <Badge variant="error">Revoked</Badge>
                      ) : cred.isExpired ? (
                        <Badge variant="warning">Expired</Badge>
                      ) : (
                        <Badge variant="success">Active</Badge>
                      )
                    }
                    subtitle={[
                      `Created ${new Date(cred.createdAt).toLocaleDateString()}`,
                      cred.expiresAt
                        ? `Expires ${new Date(cred.expiresAt).toLocaleDateString()}`
                        : null,
                      cred.revokedAt
                        ? `Revoked ${new Date(cred.revokedAt).toLocaleDateString()}${
                            cred.revokedReason ? ` (${cred.revokedReason})` : ''
                          }`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    trailing={
                      !cred.isRevoked ? (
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
                      ) : undefined
                    }
                  />
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 3: Audit Trail */}
      {activeTab === 'audit' && (
        <Card variant="surface" padding="lg">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="type-h3 text-[19px]">Audit trail</h2>
              <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px]">
                Management actions recorded for {app.clientId}.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={
                <RefreshCw className={`h-3.5 w-3.5 ${loadingAudit ? 'animate-spin' : ''}`} />
              }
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
            <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] py-4">
              No audit records recorded for this application yet.
            </p>
          ) : (
            <div style={{ borderColor: 'var(--color-border-subtle)' }} className="divide-y">
              {clientAuditLogs.map((log) => (
                <ListRow
                  key={log.id}
                  icon={<FileText className="h-4 w-4" />}
                  title={<span className="font-mono text-[14px]">{log.action}</span>}
                  subtitle={`${log.actorName} (${log.actorEmail})${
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
        </Card>
      )}

      {/* MODAL 1: Generate New Secret Prompt */}
      <Modal
        open={isGenerateModalOpen}
        onClose={() => !generatingSecret && setIsGenerateModalOpen(false)}
        title="Generate new client secret"
        description="A high-entropy 256-bit cryptographic secret will be generated and shown once."
        footer={
          <>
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
          </>
        }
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
        </div>
      </Modal>

      {/* MODAL 2: One-Time Plaintext Secret Reveal */}
      <Modal
        open={Boolean(revealedSecret)}
        onClose={() => setRevealedSecret(null)}
        title="Secret generated"
        footer={
          <Button variant="primary" size="sm" onClick={() => setRevealedSecret(null)}>
            I have saved this secret
          </Button>
        }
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
                className="px-3.5 py-2.5 rounded-[12px] border font-mono text-[13px] break-all"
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
                  className="flex-1 min-h-[42px] px-3.5 py-2 rounded-[12px] font-mono text-[13px] border border-[var(--color-input-border)] select-all focus:outline-none"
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
          </div>
        )}
      </Modal>

      {/* MODAL 3: Revoke Credential Confirmation */}
      <Modal
        open={Boolean(revokingKeyId)}
        onClose={() => !revoking && setRevokingKeyId(null)}
        title="Revoke credential"
        footer={
          <>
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
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] leading-[1.5]">
            Are you sure you want to revoke credential{' '}
            <code style={{ color: 'var(--color-text)' }} className="font-mono font-bold break-all">
              {revokingKeyId}
            </code>
            ? Instances using this secret will immediately lose authentication access.
          </p>

          <Input
            label="Reason for revocation (optional)"
            placeholder="e.g. Scheduled rotation completed"
            value={revokeReason}
            onChange={(e) => setRevokeReason(e.target.value)}
            autoFocus
          />
        </div>
      </Modal>

      {/* MODAL 4: Decommission Legacy Secret Confirmation */}
      <Modal
        open={isDecommissionModalOpen}
        onClose={() => !decommissioning && setIsDecommissionModalOpen(false)}
        title="Decommission legacy client secret"
        footer={
          <>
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
          </>
        }
      >
        <Alert variant="warning" title="Permanent decommissioning">
          This clears the single unversioned legacy secret hash for{' '}
          <code className="font-mono">{app.clientId}</code>. Ensure your service already uses an
          active versioned credential.
        </Alert>
      </Modal>

      {/* MODAL 5: Delete Application Permanently */}
      <DeleteAppModal
        target={isDeleteModalOpen ? app : null}
        onClose={() => setIsDeleteModalOpen(false)}
        onDeleted={() => navigate('/developer/apps', { replace: true })}
      />

      {/* MODAL 6: Rotate Domain Verification Token Confirmation */}
      <Modal
        open={isRotateTokenModalOpen}
        onClose={() => !rotatingToken && setIsRotateTokenModalOpen(false)}
        title="Regenerate domain verification token?"
        description="Issuing a new verification token resets the current verification status."
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsRotateTokenModalOpen(false)}
              disabled={rotatingToken}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleRotateDomainTokenConfirm}
              loading={rotatingToken}
            >
              Regenerate token
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {app.domainVerified ? (
            <Alert variant="warning" title="Resets verified badge">
              <span className="font-mono">{app.domain}</span> is currently verified. Generating a
              new token will mark the domain unverified until you upload the updated{' '}
              <span className="font-mono">{app.domainVerificationFileName}</span> file and verify
              again.
            </Alert>
          ) : (
            <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] leading-[1.5]">
              The previous verification token for <span className="font-mono">{app.domain}</span>{' '}
              will stop working immediately. You will need to host the newly generated file at{' '}
              <span className="font-mono">{app.domainVerificationUrl}</span>.
            </p>
          )}
        </div>
      </Modal>

      <ReauthModal
        open={Boolean(pendingReauthAction)}
        onClose={() => setPendingReauthAction(null)}
        onVerified={() => {
          const action = pendingReauthAction;
          setPendingReauthAction(null);
          if (action === 'save') void executeSaveConfig();
          else if (action === 'generate') void handleGenerateSecret();
          else if (action === 'revoke') void handleRevokeConfirm();
          else if (action === 'decommission') void handleDecommissionConfirm();
          else if (action === 'verify-domain') void handleVerifyDomain();
          else if (action === 'rotate-domain-token') void handleRotateDomainTokenConfirm();
        }}
        title="Verify password to continue"
        description="Developer Console changes require recent authentication within the last 15 minutes."
      />
    </DeveloperLayout>
  );
}
