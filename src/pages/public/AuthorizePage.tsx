import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Check, Info, ShieldAlert, ShieldCheck } from 'lucide-react';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { ProductIcon } from '../../design/components/ProductIcon';
import { Skeleton } from '../../design/components/Skeleton';
import { contentEn } from '../../content/content.en';
import { useAuth } from '../../context/AuthContext';
import { useBackend } from '../../lib/useBackend';
import type {
  OAuthAuthorizeContext,
  OAuthAuthorizeRequestParams,
} from '../../core/ports/infrastructure';
import { ServiceError } from '../../services/types';

const SCOPE_DESCRIPTIONS: Record<string, { title: string; detail: string }> = {
  openid: {
    title: 'Verify your Opastar identity',
    detail: 'Shares a unique identifier so the application recognizes your Opastar Account.',
  },
  profile: {
    title: 'Your name, username, and profile photo',
    detail: 'Used to personalize your profile inside the application.',
  },
  email: {
    title: 'Your verified email address',
    detail: 'Used to identify your account and deliver important app notifications.',
  },
  offline_access: {
    title: 'Keep access connected',
    detail: 'Allows the application to refresh your session when you are not actively signing in.',
  },
};

export function AuthorizePage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const backend = useBackend();
  const { loading: authLoading, signedIn, user } = useAuth();
  const copy = contentEn.auth.authorize;

  const oauthParams = useMemo<OAuthAuthorizeRequestParams | null>(() => {
    const clientId = searchParams.get('client_id')?.trim() || '';
    const redirectUri = searchParams.get('redirect_uri')?.trim() || '';
    const responseType = searchParams.get('response_type')?.trim() || '';
    const scope = searchParams.get('scope')?.trim() || '';
    const state = searchParams.get('state')?.trim() || '';
    const codeChallenge = searchParams.get('code_challenge')?.trim() || '';
    const codeChallengeMethod = searchParams.get('code_challenge_method')?.trim() || '';
    const nonce = searchParams.get('nonce')?.trim() || undefined;
    const prompt = searchParams.get('prompt')?.trim() || undefined;

    if (
      !clientId ||
      !redirectUri ||
      !responseType ||
      !scope ||
      !state ||
      !codeChallenge ||
      !codeChallengeMethod
    ) {
      return null;
    }

    return {
      clientId,
      redirectUri,
      responseType,
      scope,
      state,
      codeChallenge,
      codeChallengeMethod,
      nonce,
      prompt,
    };
  }, [searchParams]);

  const [contextLoading, setContextLoading] = useState(true);
  const [contextError, setContextError] = useState('');
  const [context, setContext] = useState<OAuthAuthorizeContext | null>(null);
  const [submittingDecision, setSubmittingDecision] = useState<'allow' | 'deny' | null>(null);

  useEffect(() => {
    if (authLoading) return;

    if (!oauthParams) {
      setContextLoading(false);
      setContextError(
        'This authorization request is missing required OAuth parameters. Return to the requesting application and try again.'
      );
      return;
    }

    if (!signedIn) {
      const qs = new URLSearchParams({
        client_id: oauthParams.clientId,
        redirect_uri: oauthParams.redirectUri,
        response_type: oauthParams.responseType,
        scope: oauthParams.scope,
        state: oauthParams.state,
        code_challenge: oauthParams.codeChallenge,
        code_challenge_method: oauthParams.codeChallengeMethod,
      });
      if (oauthParams.nonce) qs.set('nonce', oauthParams.nonce);
      if (oauthParams.prompt) qs.set('prompt', oauthParams.prompt);
      const returnPath = `/oauth/authorize?${qs.toString()}`;
      navigate(`/signin?from=${encodeURIComponent(returnPath)}`, { replace: true });
      return;
    }

    let active = true;
    setContextLoading(true);
    setContextError('');

    backend.preferences
      .getOAuthAuthorizeContext(oauthParams)
      .then((data) => {
        if (!active) return;
        setContext(data);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ServiceError && err.code === 'REAUTH_REQUIRED') {
          const qs = new URLSearchParams({
            client_id: oauthParams.clientId,
            redirect_uri: oauthParams.redirectUri,
            response_type: oauthParams.responseType,
            scope: oauthParams.scope,
            state: oauthParams.state,
            code_challenge: oauthParams.codeChallenge,
            code_challenge_method: oauthParams.codeChallengeMethod,
          });
          if (oauthParams.nonce) qs.set('nonce', oauthParams.nonce);
          if (oauthParams.prompt) qs.set('prompt', oauthParams.prompt);
          navigate(`/signin?from=${encodeURIComponent(`/oauth/authorize?${qs.toString()}`)}`, {
            replace: true,
          });
          return;
        }
        setContextError(
          err instanceof Error
            ? err.message
            : 'Unable to validate this application authorization request.'
        );
      })
      .finally(() => {
        if (active) setContextLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authLoading, backend, navigate, oauthParams, signedIn]);

  const handleDecision = async (decision: 'allow' | 'deny') => {
    if (!oauthParams || submittingDecision) return;
    setContextError('');
    setSubmittingDecision(decision);
    try {
      const result = await backend.preferences.submitOAuthAuthorizeDecision({
        ...oauthParams,
        decision,
      });
      window.location.assign(result.redirectUrl);
    } catch (err) {
      setContextError(
        err instanceof Error
          ? err.message
          : 'Unable to complete the authorization request. Please try again.'
      );
      setSubmittingDecision(null);
    }
  };

  if (authLoading || contextLoading) {
    return (
      <PublicAuthLayout
        title="Checking application request"
        subtitle="Verifying application details and requested permissions..."
      >
        <div
          style={{
            backgroundColor: 'var(--color-surface-2)',
            borderColor: 'var(--color-card-border)',
          }}
          className="flex flex-col gap-3 rounded-[14px] border p-5"
          aria-busy="true"
          aria-label="Verifying authorization request"
        >
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </PublicAuthLayout>
    );
  }

  if (contextError || !context) {
    return (
      <PublicAuthLayout
        title="Authorization error"
        subtitle="We could not verify this sign-in request."
        badgeIcon={
          <span
            style={{
              backgroundColor: 'var(--color-surface-2)',
              color: 'var(--color-text-secondary)',
              borderColor: 'var(--color-card-border)',
            }}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border"
          >
            <ShieldAlert className="h-4.5 w-4.5" />
          </span>
        }
      >
        <div className="flex flex-col gap-5">
          <Alert variant="error" title="Unable to authorize application">
            {contextError || 'The requested OAuth client or redirect URI could not be verified.'}
          </Alert>
          <div className="flex justify-end">
            <Button variant="primary" size="lg" onClick={() => navigate('/account', { replace: true })}>
              Go to My Account
            </Button>
          </div>
        </div>
      </PublicAuthLayout>
    );
  }

  if (context.accessBlocked) {
    return (
      <PublicAuthLayout
        title={`${context.client.name} access unavailable`}
        subtitle="Access to this application is currently suspended for your account."
      >
        <div className="flex flex-col gap-5">
          <Alert variant="error" title="Access suspended">
            Access to {context.client.name} ({context.client.domain}) has been revoked or
            suspended for your Opastar Account.
          </Alert>
          <div className="flex flex-wrap-reverse items-center justify-end gap-3">
            <Button
              variant="secondary"
              size="lg"
              loading={submittingDecision === 'deny'}
              disabled={Boolean(submittingDecision)}
              onClick={() => handleDecision('deny')}
            >
              Return to {context.client.name}
            </Button>
            <Button variant="primary" size="lg" onClick={() => navigate('/account/products')}>
              Manage Connected Apps
            </Button>
          </div>
        </div>
      </PublicAuthLayout>
    );
  }

  const appName = context.client.name;

  return (
    <PublicAuthLayout
      title={`${copy.titlePrefix} ${appName}`}
      subtitle={
        user
          ? `Signed in as ${user.opastarEmail || user.email} (${user.name})`
          : copy.subtitle
      }
      badgeIcon={
        <ProductIcon
          productId={context.client.clientId}
          domain={context.client.domain}
          size="sm"
        />
      }
      leftExtra={
        <div
          style={{
            backgroundColor: 'var(--color-surface-2)',
            borderColor: 'var(--color-card-border)',
          }}
          className="flex flex-col gap-2 rounded-[12px] border px-3.5 py-2.5 text-[12px] leading-[1.45]"
        >
          <div className="flex items-start gap-2.5">
            <Info className="h-4 w-4 shrink-0 mt-0.5 text-[var(--color-link)]" />
            <span style={{ color: 'var(--color-text-secondary)' }}>
              {context.client.isFirstParty
                ? copy.firstPartyNote
                : `${appName} (${context.client.domain}) is registered with Opastar Accounts.`}
            </span>
          </div>
          {context.client.domainVerified && (
            <div className="flex items-center gap-2 text-[12px] font-semibold text-[var(--color-success)]">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Domain ownership verified ({context.client.domain})</span>
            </div>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        {context.client.description && (
          <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] leading-[1.5]">
            {context.client.description}
          </p>
        )}

        <div>
          <p style={{ color: 'var(--color-text)' }} className="text-[14px] font-semibold mb-2.5">
            {copy.scopesHeading}
          </p>
          <ul
            style={{
              backgroundColor: 'var(--color-surface-2)',
              borderColor: 'var(--color-card-border)',
            }}
            className="flex flex-col divide-y rounded-[14px] border"
          >
            {context.scopes.map((scopeKey) => {
              const scopeMeta = SCOPE_DESCRIPTIONS[scopeKey] ?? {
                title: `Access "${scopeKey}" scope`,
                detail: 'Granted specifically for this application.',
              };
              return (
                <li
                  key={scopeKey}
                  style={{ borderColor: 'var(--color-border-subtle)' }}
                  className="flex items-start gap-3 px-4 py-3"
                >
                  <span style={{ color: 'var(--color-link)' }} className="mt-0.5 shrink-0">
                    <Check className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-[14px] font-semibold">{scopeMeta.title}</p>
                    <p style={{ color: 'var(--color-text-secondary)' }} className="text-[13px]">
                      {scopeMeta.detail}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="flex flex-wrap-reverse items-center justify-end gap-3 pt-1">
          <Button
            variant="secondary"
            size="lg"
            loading={submittingDecision === 'deny'}
            disabled={Boolean(submittingDecision)}
            onClick={() => handleDecision('deny')}
          >
            {copy.cancelButton}
          </Button>
          <Button
            variant="primary"
            size="lg"
            loading={submittingDecision === 'allow'}
            disabled={Boolean(submittingDecision)}
            onClick={() => handleDecision('allow')}
          >
            {copy.continueButton}
          </Button>
        </div>
      </div>
    </PublicAuthLayout>
  );
}
