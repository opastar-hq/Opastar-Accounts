import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { DeveloperLayout } from '../../layouts/DeveloperLayout';
import { Card } from '../../design/components/Card';
import { Button } from '../../design/components/Button';
import { Input } from '../../design/components/Input';
import { Alert } from '../../design/components/Alert';
import { developerClient } from '../../services/developerClient';

export function DeveloperAppCreatePage() {
  const navigate = useNavigate();

  const [clientId, setClientId] = useState('');
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [href, setHref] = useState('');
  const [description, setDescription] = useState('');
  const [clientType, setClientType] = useState<'confidential' | 'public'>('confidential');
  const [requirePkce, setRequirePkce] = useState(true);
  const [redirectUrisRaw, setRedirectUrisRaw] = useState('');
  const [postLogoutUrisRaw, setPostLogoutUrisRaw] = useState('');
  const [allowedScopes, setAllowedScopes] = useState<string[]>([
    'openid',
    'profile',
    'email',
    'offline_access',
  ]);
  const [status, setStatus] = useState<'active' | 'disabled'>('active');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleScopeToggle = (scope: string) => {
    if (scope === 'openid') return;
    setAllowedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanClientId = clientId.trim().toLowerCase();
    if (!cleanClientId || !/^[a-z0-9][a-z0-9_-]{1,62}[a-z0-9]$/.test(cleanClientId)) {
      setError(
        'Client ID must be 3-64 characters and contain only lowercase letters, numbers, hyphens, and underscores.'
      );
      return;
    }

    const redirectUris = redirectUrisRaw
      .split('\n')
      .map((u) => u.trim())
      .filter(Boolean);

    if (redirectUris.length === 0) {
      setError('Please provide at least one valid HTTPS redirect URI.');
      return;
    }

    const postLogoutRedirectUris = postLogoutUrisRaw
      .split('\n')
      .map((u) => u.trim())
      .filter(Boolean);

    try {
      setLoading(true);
      const app = await developerClient.createApp({
        clientId: cleanClientId,
        name: name.trim(),
        domain: domain.trim().toLowerCase(),
        href: href.trim(),
        description: description.trim(),
        clientType,
        requirePkce: clientType === 'public' ? true : requirePkce,
        redirectUris,
        postLogoutRedirectUris,
        allowedScopes,
        status,
      });

      navigate(`/developer/apps/${app.clientId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register application.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <DeveloperLayout
      title="Register Application"
      subtitle="Define a new Opastar ecosystem OAuth 2.0 / OIDC client."
      actions={
        <Link to="/developer/apps">
          <Button variant="secondary" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
            Back to applications
          </Button>
        </Link>
      }
    >
      <div className="max-w-3xl">
        {error && (
          <div className="mb-6">
            <Alert variant="error" title="Registration error">
              {error}
            </Alert>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          <Card variant="surface" padding="lg" className="flex flex-col gap-5">
            <h2
              style={{ borderColor: 'var(--color-border-subtle)' }}
              className="type-h3 text-[18px] border-b pb-3"
            >
              Application details
            </h2>

            <Input
              label="Client ID"
              required
              placeholder="e.g. kespend, opastar-web"
              value={clientId}
              onChange={(e) => setClientId(e.target.value.toLowerCase())}
              helperText="Unique identifier for the OAuth 2.0 / OIDC provider. 3–64 lowercase letters, numbers, hyphens, or underscores."
              className="font-mono text-[14px]"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Application name"
                required
                placeholder="e.g. kespend"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />

              <Input
                label="Primary domain"
                required
                placeholder="e.g. kespend.opastar.com"
                value={domain}
                onChange={(e) => setDomain(e.target.value.toLowerCase())}
              />
            </div>

            <Input
              type="url"
              label="Homepage / portal URL"
              required
              placeholder="https://kespend.opastar.com"
              value={href}
              onChange={(e) => setHref(e.target.value)}
            />

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="app-description"
                style={{ color: 'var(--color-text)' }}
                className="text-[14px] font-semibold"
              >
                Description
              </label>
              <textarea
                id="app-description"
                rows={2}
                placeholder="Brief description of the application's role in the Opastar ecosystem."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                style={{
                  backgroundColor: 'var(--color-surface-2)',
                  color: 'var(--color-text)',
                }}
                className="opastar-transition w-full rounded-[12px] border border-[var(--color-input-border)] px-3.5 py-2.5 text-[15px] placeholder:text-[var(--color-text-secondary)]/70 focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="client-type"
                  style={{ color: 'var(--color-text)' }}
                  className="text-[14px] font-semibold"
                >
                  Client type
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
                <p style={{ color: 'var(--color-text-secondary)' }} className="text-[12px]">
                  {clientType === 'confidential'
                    ? 'Maintains client secret credentials securely on a server.'
                    : 'Runs in browser or mobile without a secret; authenticates via PKCE S256.'}
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="launch-status"
                  style={{ color: 'var(--color-text)' }}
                  className="text-[14px] font-semibold"
                >
                  Status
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
            <h2
              style={{ borderColor: 'var(--color-border-subtle)' }}
              className="type-h3 text-[18px] border-b pb-3"
            >
              OAuth 2.0 & OIDC endpoints
            </h2>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="redirect-uris"
                style={{ color: 'var(--color-text)' }}
                className="text-[14px] font-semibold"
              >
                Redirect URIs (one per line)
              </label>
              <textarea
                id="redirect-uris"
                rows={3}
                required
                placeholder="https://kespend.opastar.com/auth/callback"
                value={redirectUrisRaw}
                onChange={(e) => setRedirectUrisRaw(e.target.value)}
                style={{
                  backgroundColor: 'var(--color-surface-2)',
                  color: 'var(--color-text)',
                }}
                className="opastar-transition w-full rounded-[12px] border border-[var(--color-input-border)] px-3.5 py-2.5 font-mono text-[13px] placeholder:text-[var(--color-text-secondary)]/70 focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
              />
              <p style={{ color: 'var(--color-text-secondary)' }} className="text-[12px]">
                Strict HTTPS validation enforced. Wildcards (*) and URL fragments (#) are rejected.
              </p>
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
                placeholder="https://kespend.opastar.com/"
                value={postLogoutUrisRaw}
                onChange={(e) => setPostLogoutUrisRaw(e.target.value)}
                style={{
                  backgroundColor: 'var(--color-surface-2)',
                  color: 'var(--color-text)',
                }}
                className="opastar-transition w-full rounded-[12px] border border-[var(--color-input-border)] px-3.5 py-2.5 font-mono text-[13px] placeholder:text-[var(--color-text-secondary)]/70 focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent-tint)]"
              />
            </div>

            <div className="pt-1">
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
                  <p style={{ color: 'var(--color-text-secondary)' }} className="text-[12px] mt-0.5">
                    Mandatory for public clients and strongly recommended for confidential clients.
                  </p>
                </div>
              </label>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <span className="text-[14px] font-semibold">Allowed scopes</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {['openid', 'profile', 'email', 'offline_access'].map((scope) => (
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
      </div>
    </DeveloperLayout>
  );
}
