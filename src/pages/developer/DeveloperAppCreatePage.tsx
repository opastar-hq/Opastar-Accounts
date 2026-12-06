import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  ShieldAlert,
  Lock,
  Globe,
  Info,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { DeveloperLayout } from '../../layouts/DeveloperLayout';
import { Card } from '../../design/components/Card';
import { Button } from '../../design/components/Button';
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
  const [status, setStatus] = useState<'active' | 'disabled' | 'coming_soon'>('active');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleScopeToggle = (scope: string) => {
    if (scope === 'openid') return; // openid is mandatory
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
      title="Register New Application"
      subtitle="Define a new first-party Opastar ecosystem client."
      actions={
        <Link to="/developer/apps">
          <Button variant="secondary" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
            Back to Applications
          </Button>
        </Link>
      }
    >
      <div className="max-w-3xl">
        {error && (
          <div className="mb-6">
            <Alert variant="error" title="Registration Error">
              {error}
            </Alert>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <Card className="p-6 space-y-6">
            <h3 className="text-[17px] font-bold text-[var(--color-text)] border-b border-[var(--color-border-subtle)] pb-3">
              Application Details
            </h3>

            {/* Client ID */}
            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-[var(--color-text)]">
                Client ID <span className="text-[var(--color-error)]">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="e.g. kespend, opastar-web, notes-app"
                value={clientId}
                onChange={(e) => setClientId(e.target.value.toLowerCase())}
                className="w-full px-3.5 py-2.5 rounded-[10px] text-[14px] font-mono bg-[var(--color-surface)] border border-[var(--color-border-subtle)] focus:outline-none focus:border-[var(--color-link)] text-[var(--color-text)]"
              />
              <p className="text-[12px] text-[var(--color-text-secondary)]">
                Unique identifier for the OAuth 2.0 / OIDC provider. 3-64 characters, lowercase alphanumeric and hyphens.
              </p>
            </div>

            {/* App Name */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[13px] font-semibold text-[var(--color-text)]">
                  Application Name <span className="text-[var(--color-error)]">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. KESpend, Opastar Workspace"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-[10px] text-[14px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] focus:outline-none focus:border-[var(--color-link)] text-[var(--color-text)]"
                />
              </div>

              {/* Domain */}
              <div className="space-y-1.5">
                <label className="text-[13px] font-semibold text-[var(--color-text)]">
                  Primary Domain <span className="text-[var(--color-error)]">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. kespend.opastar.com"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value.toLowerCase())}
                  className="w-full px-3.5 py-2.5 rounded-[10px] text-[14px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] focus:outline-none focus:border-[var(--color-link)] text-[var(--color-text)]"
                />
              </div>
            </div>

            {/* Homepage URL & Description */}
            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-[var(--color-text)]">
                Homepage / Portal URL <span className="text-[var(--color-error)]">*</span>
              </label>
              <input
                type="url"
                required
                placeholder="https://kespend.opastar.com"
                value={href}
                onChange={(e) => setHref(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-[10px] text-[14px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] focus:outline-none focus:border-[var(--color-link)] text-[var(--color-text)]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-[var(--color-text)]">
                Description
              </label>
              <textarea
                rows={2}
                placeholder="Brief description of the application's role in the Opastar ecosystem."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3.5 py-2 rounded-[10px] text-[14px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] focus:outline-none focus:border-[var(--color-link)] text-[var(--color-text)]"
              />
            </div>

            {/* Client Type & Status */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="space-y-1.5">
                <label className="text-[13px] font-semibold text-[var(--color-text)]">
                  Client Type
                </label>
                <select
                  value={clientType}
                  onChange={(e) =>
                    setClientType(e.target.value as 'confidential' | 'public')
                  }
                  className="w-full px-3.5 py-2.5 rounded-[10px] text-[14px] bg-[var(--color-surface)] border border-[var(--color-border-subtle)] text-[var(--color-text)]"
                >
                  <option value="confidential">Confidential (Backend / BFF Server)</option>
                  <option value="public">Public (SPA / Native Mobile App)</option>
                </select>
                <p className="text-[12px] text-[var(--color-text-secondary)]">
                  {clientType === 'confidential'
                    ? 'Can maintain client secret credentials securely in server environment.'
                    : 'Runs in browser/device without a secret; authenticates via PKCE S256 only.'}
                </p>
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
                  <option value="active">Active (Production Ready)</option>
                  <option value="coming_soon">Coming Soon (Announced / Internal)</option>
                  <option value="disabled">Disabled (Blocked from authorization)</option>
                </select>
              </div>
            </div>
          </Card>

          {/* OIDC & OAuth Security Settings */}
          <Card className="p-6 space-y-6">
            <h3 className="text-[17px] font-bold text-[var(--color-text)] border-b border-[var(--color-border-subtle)] pb-3">
              OAuth 2.0 & OIDC Endpoints
            </h3>

            {/* Redirect URIs */}
            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-[var(--color-text)]">
                Redirect URIs (One per line) <span className="text-[var(--color-error)]">*</span>
              </label>
              <textarea
                rows={3}
                required
                placeholder="https://kespend.opastar.com/auth/callback"
                value={redirectUrisRaw}
                onChange={(e) => setRedirectUrisRaw(e.target.value)}
                className="w-full px-3.5 py-2 rounded-[10px] text-[13px] font-mono bg-[var(--color-surface)] border border-[var(--color-border-subtle)] focus:outline-none focus:border-[var(--color-link)] text-[var(--color-text)]"
              />
              <p className="text-[12px] text-[var(--color-text-secondary)]">
                Strict HTTPS validation enforced. Wildcards (*) and URL fragments (#) are forbidden.
              </p>
            </div>

            {/* Post Logout Redirect URIs */}
            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-[var(--color-text)]">
                Post-Logout Redirect URIs (Optional, one per line)
              </label>
              <textarea
                rows={2}
                placeholder="https://kespend.opastar.com/"
                value={postLogoutUrisRaw}
                onChange={(e) => setPostLogoutUrisRaw(e.target.value)}
                className="w-full px-3.5 py-2 rounded-[10px] text-[13px] font-mono bg-[var(--color-surface)] border border-[var(--color-border-subtle)] focus:outline-none focus:border-[var(--color-link)] text-[var(--color-text)]"
              />
            </div>

            {/* PKCE Requirement */}
            <div className="pt-2">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clientType === 'public' ? true : requirePkce}
                  disabled={clientType === 'public'}
                  onChange={(e) => setRequirePkce(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-[var(--color-border-subtle)] text-[var(--color-link)]"
                />
                <div className="text-[13px]">
                  <span className="font-semibold text-[var(--color-text)]">
                    Enforce Proof Key for Code Exchange (PKCE S256)
                  </span>
                  <p className="text-[12px] text-[var(--color-text-secondary)]">
                    Mandatory for all public clients. Highly recommended for confidential BFF clients to prevent authorization code interception.
                  </p>
                </div>
              </label>
            </div>

            {/* Allowed Scopes */}
            <div className="space-y-2 pt-2">
              <label className="text-[13px] font-semibold text-[var(--color-text)]">
                Allowed Scopes
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {['openid', 'profile', 'email', 'offline_access'].map((scope) => (
                  <label
                    key={scope}
                    className="flex items-center gap-2 p-2.5 rounded-[10px] border border-[var(--color-border-subtle)] bg-[var(--color-surface)] cursor-pointer hover:border-[var(--color-link)]/40 transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={allowedScopes.includes(scope)}
                      disabled={scope === 'openid'}
                      onChange={() => handleScopeToggle(scope)}
                      className="h-4 w-4 rounded text-[var(--color-link)]"
                    />
                    <span className="text-[13px] font-mono font-medium text-[var(--color-text)]">
                      {scope}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </Card>

          <div className="flex items-center justify-end gap-3">
            <Link to="/developer/apps">
              <Button variant="secondary" type="button" disabled={loading}>
                Cancel
              </Button>
            </Link>
            <Button variant="primary" type="submit" disabled={loading}>
              {loading ? 'Registering Application...' : 'Register Application'}
            </Button>
          </div>
        </form>
      </div>
    </DeveloperLayout>
  );
}
