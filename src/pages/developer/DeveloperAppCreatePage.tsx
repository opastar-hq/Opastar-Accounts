import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { DeveloperLayout } from '../../layouts/DeveloperLayout';
import { Card } from '../../design/components/Card';
import { Button } from '../../design/components/Button';
import { Input } from '../../design/components/Input';
import { Alert } from '../../design/components/Alert';
import { ReauthModal } from '../../design/components/ReauthModal';
import { useToast } from '../../design/components/Toast';
import { developerClient, DeveloperApiError } from '../../services/developerClient';
import {
  ALLOWED_OAUTH_SCOPES,
  APP_FIELD_LIMITS,
  validateAppDescription,
  validateAppName,
  validateClientId,
  validateCreateAppForm,
  validateHomepageUrl,
  validatePrimaryDomain,
  validateUriList,
  type CreateAppFieldErrors,
} from '../../lib/developerAppValidation';

const ALLOW_LOCALHOST = import.meta.env.DEV;

export function DeveloperAppCreatePage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [clientId, setClientId] = useState('');
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [href, setHref] = useState('');
  const [description, setDescription] = useState('');
  const [clientType, setClientType] = useState<'confidential' | 'public'>('confidential');
  const [requirePkce, setRequirePkce] = useState(true);
  const [redirectUrisRaw, setRedirectUrisRaw] = useState('');
  const [postLogoutUrisRaw, setPostLogoutUrisRaw] = useState('');
  const [allowedScopes, setAllowedScopes] = useState<string[]>([...ALLOWED_OAUTH_SCOPES]);
  const [status, setStatus] = useState<'active' | 'disabled'>('active');

  const [fieldErrors, setFieldErrors] = useState<CreateAppFieldErrors>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reauthOpen, setReauthOpen] = useState(false);

  const setFieldError = (field: keyof CreateAppFieldErrors, message?: string) => {
    setFieldErrors((prev) => {
      if (!message && !prev[field]) return prev;
      const next = { ...prev };
      if (message) next[field] = message;
      else delete next[field];
      return next;
    });
  };

  const validDomainOrUndefined = () => {
    const res = validatePrimaryDomain(domain, ALLOW_LOCALHOST);
    return res.valid ? res.value : undefined;
  };

  const validateSingleField = (field: keyof CreateAppFieldErrors, overrideValue?: string) => {
    const cleanDomain = validDomainOrUndefined();

    switch (field) {
      case 'clientId': {
        const res = validateClientId(overrideValue ?? clientId);
        setFieldError('clientId', res.valid ? undefined : res.error);
        break;
      }
      case 'name': {
        const res = validateAppName(overrideValue ?? name);
        setFieldError('name', res.valid ? undefined : res.error);
        break;
      }
      case 'domain': {
        const nextDomainRaw = overrideValue ?? domain;
        const res = validatePrimaryDomain(nextDomainRaw, ALLOW_LOCALHOST);
        setFieldError('domain', res.valid ? undefined : res.error);
        const nextValidDomain = res.valid ? res.value : undefined;
        if (href.trim()) {
          const hrefRes = validateHomepageUrl(href, ALLOW_LOCALHOST, nextValidDomain);
          setFieldError('href', hrefRes.valid ? undefined : hrefRes.error);
        }
        if (redirectUrisRaw.trim()) {
          const rRes = validateUriList(redirectUrisRaw, {
            label: 'Redirect URI',
            required: true,
            maxCount: APP_FIELD_LIMITS.maxRedirectUris,
            allowLocalhost: ALLOW_LOCALHOST,
            primaryDomain: nextValidDomain,
          });
          setFieldError('redirectUris', rRes.valid ? undefined : rRes.error);
        }
        if (postLogoutUrisRaw.trim()) {
          const pRes = validateUriList(postLogoutUrisRaw, {
            label: 'Post-logout redirect URI',
            required: false,
            maxCount: APP_FIELD_LIMITS.maxPostLogoutRedirectUris,
            allowLocalhost: ALLOW_LOCALHOST,
            primaryDomain: nextValidDomain,
          });
          setFieldError('postLogoutRedirectUris', pRes.valid ? undefined : pRes.error);
        }
        break;
      }
      case 'href': {
        const res = validateHomepageUrl(overrideValue ?? href, ALLOW_LOCALHOST, cleanDomain);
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
          primaryDomain: cleanDomain,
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
          primaryDomain: cleanDomain,
        });
        setFieldError('postLogoutRedirectUris', res.valid ? undefined : res.error);
        break;
      }
      default:
        break;
    }
  };

  const handleScopeToggle = (scope: string) => {
    if (scope === 'openid') return;
    setAllowedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const submitRegistration = async () => {
    setError(null);

    const validation = validateCreateAppForm(
      {
        clientId,
        name,
        domain,
        href,
        description,
        clientType,
        status,
        redirectUrisRaw,
        postLogoutUrisRaw,
        allowedScopes,
      },
      ALLOW_LOCALHOST
    );

    if (!validation.valid || !validation.cleaned) {
      setFieldErrors(validation.fieldErrors);
      setError('Please fix the highlighted fields below before registering.');
      return;
    }

    setFieldErrors({});
    const cleaned = validation.cleaned;

    try {
      setLoading(true);
      const app = await developerClient.createApp({
        clientId: cleaned.clientId,
        name: cleaned.name,
        domain: cleaned.domain,
        href: cleaned.href,
        description: cleaned.description,
        clientType: cleaned.clientType,
        requirePkce: cleaned.clientType === 'public' ? true : requirePkce,
        redirectUris: cleaned.redirectUris,
        postLogoutRedirectUris: cleaned.postLogoutRedirectUris,
        allowedScopes: cleaned.allowedScopes,
        status: cleaned.status,
      });

      showToast(`Registered ${app.name}.`, 'success');
      navigate(`/developer/apps/${app.clientId}`);
    } catch (err) {
      if (err instanceof DeveloperApiError) {
        if (err.code === 'REAUTH_REQUIRED') {
          setReauthOpen(true);
          return;
        }
        if (err.code === 'CLIENT_ID_TAKEN') {
          setFieldError('clientId', err.message);
        }
      }
      setError(err instanceof Error ? err.message : 'Failed to register application.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitRegistration();
  };

  return (
    <DeveloperLayout
      title="Register application"
      subtitle="Define a new Opastar OAuth 2.0 / OpenID Connect client."
      actions={
        <Link to="/developer/apps">
          <Button variant="secondary" size="sm" leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
            All applications
          </Button>
        </Link>
      }
    >
      {error && (
        <Alert variant="error" title="Registration error">
          {error}
        </Alert>
      )}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
        <Card variant="surface" padding="lg" className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="type-h3 text-[19px]">Application details</h2>
            <span style={{ color: 'var(--color-text-secondary)' }} className="text-[12px]">
              Fields marked * are required
            </span>
          </div>

          <Input
            label="Client ID *"
            required
            maxLength={APP_FIELD_LIMITS.clientIdMax}
            placeholder="e.g. opastar-web"
            value={clientId}
            onChange={(e) => {
              const next = e.target.value.toLowerCase();
              setClientId(next);
              if (fieldErrors.clientId) validateSingleField('clientId', next);
            }}
            onBlur={() => validateSingleField('clientId')}
            error={fieldErrors.clientId}
            helperText="Permanent unique identifier (3–64 lowercase letters, numbers, hyphens, underscores)."
            className="font-mono text-[14px]"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Application name *"
              required
              maxLength={APP_FIELD_LIMITS.nameMax}
              placeholder="e.g. Opastar"
              value={name}
              onChange={(e) => {
                const next = e.target.value;
                setName(next);
                if (fieldErrors.name) validateSingleField('name', next);
              }}
              onBlur={() => validateSingleField('name')}
              error={fieldErrors.name}
              helperText={`2–${APP_FIELD_LIMITS.nameMax} characters displayed on consent screens.`}
            />

            <Input
              label="Primary domain *"
              required
              maxLength={APP_FIELD_LIMITS.domainMax}
              placeholder="e.g. opastar.com"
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
            label="Homepage / portal URL *"
            required
            maxLength={APP_FIELD_LIMITS.hrefMax}
            placeholder="https://opastar.com"
            value={href}
            onChange={(e) => {
              const next = e.target.value;
              setHref(next);
              if (fieldErrors.href) validateSingleField('href', next);
            }}
            onBlur={() => validateSingleField('href')}
            error={fieldErrors.href}
            helperText="HTTPS URL belonging to your registered primary domain or its subdomain."
          />

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="app-description"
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
              id="app-description"
              rows={2}
              maxLength={APP_FIELD_LIMITS.descriptionMax}
              placeholder="Brief description of the application."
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
              className="opastar-transition w-full rounded-[12px] border border-[var(--color-input-border)] px-3.5 py-2.5 text-[15px] placeholder:text-[var(--color-text-secondary)]/70 focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
            />
            {fieldErrors.description && (
              <p role="alert" style={{ color: 'var(--color-error)' }} className="text-[13px]">
                {fieldErrors.description}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="client-type"
                style={{ color: 'var(--color-text)' }}
                className="text-[14px] font-semibold"
              >
                Client type *
              </label>
              <select
                id="client-type"
                value={clientType}
                onChange={(e) => setClientType(e.target.value as 'confidential' | 'public')}
                style={{
                  backgroundColor: 'var(--color-surface-2)',
                  color: 'var(--color-text)',
                }}
                className="opastar-transition w-full min-h-[44px] rounded-[12px] border border-[var(--color-input-border)] px-3.5 py-2.5 text-[15px] focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
              >
                <option value="confidential">Confidential (Server / Backend)</option>
                <option value="public">Public (SPA / Native App)</option>
              </select>
              <p style={{ color: 'var(--color-text-secondary)' }} className="text-[13px]">
                {clientType === 'confidential'
                  ? 'Uses a server-side client secret with PKCE. Permanent after creation.'
                  : 'Public browser or mobile app using PKCE without a secret. Permanent after creation.'}
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="launch-status"
                style={{ color: 'var(--color-text)' }}
                className="text-[14px] font-semibold"
              >
                Status *
              </label>
              <select
                id="launch-status"
                value={status}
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
          <h2 className="type-h3 text-[19px]">OAuth 2.0 & OIDC endpoints</h2>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="redirect-uris"
              style={{ color: 'var(--color-text)' }}
              className="text-[14px] font-semibold"
            >
              Redirect URIs * (one per line)
            </label>
            <textarea
              id="redirect-uris"
              rows={3}
              required
              placeholder="https://opastar.com/auth/callback"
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
              className="opastar-transition w-full rounded-[12px] border border-[var(--color-input-border)] px-3.5 py-2.5 font-mono text-[13px] placeholder:text-[var(--color-text-secondary)]/70 focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
            />
            {fieldErrors.redirectUris ? (
              <p role="alert" style={{ color: 'var(--color-error)' }} className="text-[13px]">
                {fieldErrors.redirectUris}
              </p>
            ) : (
              <p style={{ color: 'var(--color-text-secondary)' }} className="text-[13px]">
                Exact HTTPS URLs matching your primary domain (max {APP_FIELD_LIMITS.maxRedirectUris} URIs, up to{' '}
                {APP_FIELD_LIMITS.uriMaxLength} chars each). Wildcards (*) and fragments (#) are blocked.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="post-logout-uris"
              style={{ color: 'var(--color-text)' }}
              className="text-[14px] font-semibold"
            >
              Post-logout redirect URIs (optional, one per line)
            </label>
            <textarea
              id="post-logout-uris"
              rows={2}
              placeholder="https://opastar.com/"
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
              className="opastar-transition w-full rounded-[12px] border border-[var(--color-input-border)] px-3.5 py-2.5 font-mono text-[13px] placeholder:text-[var(--color-text-secondary)]/70 focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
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
              checked={clientType === 'public' ? true : requirePkce}
              disabled={clientType === 'public'}
              onChange={(e) => setRequirePkce(e.target.checked)}
              className="mt-1 h-4 w-4 rounded accent-[var(--color-accent)] cursor-pointer"
            />
            <div className="text-[14px]">
              <span className="font-semibold">
                Enforce Proof Key for Code Exchange (PKCE S256)
              </span>
              <p style={{ color: 'var(--color-text-secondary)' }} className="text-[13px] mt-0.5">
                Mandatory for public clients and strongly recommended for confidential clients.
              </p>
            </div>
          </label>

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[14px] font-semibold">Allowed scopes *</span>
              <span style={{ color: 'var(--color-text-secondary)' }} className="text-[12px]">
                openid is mandatory for OpenID Connect
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {ALLOWED_OAUTH_SCOPES.map((scope) => (
                <label
                  key={scope}
                  style={{
                    backgroundColor: 'var(--color-surface-2)',
                    borderColor: 'var(--color-card-border)',
                  }}
                  className="opastar-transition flex items-center gap-2.5 rounded-[12px] border px-3 py-2.5 cursor-pointer hover:border-[var(--color-accent)]"
                >
                  <input
                    type="checkbox"
                    checked={allowedScopes.includes(scope)}
                    disabled={scope === 'openid'}
                    onChange={() => handleScopeToggle(scope)}
                    className="h-4 w-4 rounded accent-[var(--color-accent)] cursor-pointer"
                  />
                  <span className="text-[13px] font-mono font-medium">{scope}</span>
                </label>
              ))}
            </div>
          </div>
        </Card>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <Link to="/developer/apps">
            <Button variant="secondary" type="button" disabled={loading}>
              Cancel
            </Button>
          </Link>
          <Button variant="primary" type="submit" loading={loading}>
            Register application
          </Button>
        </div>
      </form>

      <ReauthModal
        open={reauthOpen}
        onClose={() => setReauthOpen(false)}
        onVerified={() => {
          setReauthOpen(false);
          void submitRegistration();
        }}
        title="Verify password to register app"
        description="Registering a new OAuth application requires recent authentication within the last 15 minutes."
      />
    </DeveloperLayout>
  );
}
