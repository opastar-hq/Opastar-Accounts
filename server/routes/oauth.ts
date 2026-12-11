import express, { type Request, type Response, type Router } from 'express';
import type { ServerConfig } from '../config.ts';
import {
  createRateLimiter,
  extractClientIp,
  type RateLimitStore,
} from '../middleware/rateLimit.ts';
import { isAllowedRequestOrigin } from '../middleware/securityHeaders.ts';
import {
  buildOAuthRedirectUrl,
  OAuthProtocolError,
  type OidcService,
  type ValidatedAuthorizeParams,
} from '../services/oidcService.ts';
import { MFA_CHALLENGE_COOKIE_NAME } from '../services/authService.ts';
import {
  clearNamedHttpOnlyCookie,
  clearSessionCookie,
} from '../services/sessionCookie.ts';

function setNoStoreHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
}

function serializeAuthorizeQuery(
  validated: ValidatedAuthorizeParams,
  options?: { omitLoginPrompt?: boolean }
): URLSearchParams {
  const params = new URLSearchParams();
  params.set('client_id', validated.client.clientId);
  params.set('redirect_uri', validated.redirectUri);
  params.set('response_type', validated.responseType);
  params.set('scope', validated.scopes.join(' '));
  params.set('state', validated.state);
  params.set('code_challenge', validated.codeChallenge);
  params.set('code_challenge_method', validated.codeChallengeMethod);
  if (validated.nonce) {
    params.set('nonce', validated.nonce);
  }
  if (validated.prompt && !(options?.omitLoginPrompt && validated.prompt === 'login')) {
    params.set('prompt', validated.prompt);
  }
  return params;
}

function sendOAuthJsonError(res: Response, error: unknown, contextLabel: string): void {
  if (error instanceof OAuthProtocolError) {
    if (error.status === 401 && error.oauthError === 'invalid_token') {
      res.setHeader('WWW-Authenticate', 'Bearer error="invalid_token"');
    } else if (error.status === 401 && error.oauthError === 'invalid_client') {
      res.setHeader('WWW-Authenticate', 'Basic realm="opastar-oauth"');
    }
    res.status(error.status).json({
      error: error.oauthError,
      error_description: error.message,
    });
    return;
  }

  console.error(
    `[oauth] ${contextLabel} error:`,
    error instanceof Error ? error.message : 'Unexpected server error'
  );
  res.status(500).json({
    error: 'server_error',
    error_description: 'An unexpected OAuth authorization server error occurred.',
  });
}

function extractBearerToken(req: Request): string {
  const header = req.header('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() ?? '';
}

export function createOAuthRouter(deps: {
  config: ServerConfig;
  oidcService: OidcService;
  rateLimitStore?: RateLimitStore;
}): Router {
  const router = express.Router();
  const { config, oidcService, rateLimitStore } = deps;

  const tokenLimiter = createRateLimiter({
    bucket: 'oauth_token',
    maxRequests: 60,
    windowSeconds: 300,
    keyResolver: (req) => extractClientIp(req),
    store: rateLimitStore,
  });

  const revokeLimiter = createRateLimiter({
    bucket: 'oauth_revoke',
    maxRequests: 60,
    windowSeconds: 300,
    keyResolver: (req) => extractClientIp(req),
    store: rateLimitStore,
  });

  const userInfoLimiter = createRateLimiter({
    bucket: 'oauth_userinfo',
    maxRequests: 120,
    windowSeconds: 300,
    keyResolver: (req) => extractClientIp(req),
    store: rateLimitStore,
  });

  const logoutLimiter = createRateLimiter({
    bucket: 'oauth_logout',
    maxRequests: 60,
    windowSeconds: 300,
    keyResolver: (req) => extractClientIp(req),
    store: rateLimitStore,
  });

  const applyOAuthCors = (req: Request, res: Response, methods: string): boolean => {
    const origin = req.header('origin');
    if (origin) {
      if (!isAllowedRequestOrigin(origin, req, config)) {
        res.status(403).json({
          error: 'access_denied',
          error_description: 'Origin is not permitted for this OAuth endpoint.',
        });
        return false;
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', methods);
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return false;
    }

    return true;
  };

  // ---------------------------------------------------------------------------
  // 1. OpenID Connect Discovery Document
  // ---------------------------------------------------------------------------
  router.get('/.well-known/openid-configuration', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.status(200).json(oidcService.getDiscoveryDocument());
  });

  // ---------------------------------------------------------------------------
  // 2. JSON Web Key Set (Public Ed25519 Keys)
  // ---------------------------------------------------------------------------
  router.get('/oauth/jwks', async (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    try {
      const jwks = await oidcService.getJwks();
      res.status(200).json(jwks);
    } catch (error) {
      sendOAuthJsonError(res, error, 'jwks');
    }
  });

  // ---------------------------------------------------------------------------
  // 3. OAuth 2.0 / OIDC Authorization Endpoint (Authorization Code + PKCE S256)
  // ---------------------------------------------------------------------------
  router.get('/oauth/authorize', async (req, res) => {
    setNoStoreHeaders(res);

    let validated: ValidatedAuthorizeParams;
    let session: Awaited<ReturnType<typeof oidcService.resolveAuthenticatedSessionFromRequest>>;
    try {
      const hasCookie = oidcService.hasSessionCookie(req);
      const rawPrompt = typeof req.query.prompt === 'string' ? req.query.prompt.trim() : '';
      const allowStaticFirstPartyFallback = !hasCookie && rawPrompt !== 'none';

      const sessionPromise = hasCookie
        ? oidcService.resolveAuthenticatedSessionFromRequest(req).catch(() => null)
        : Promise.resolve(null);
      [validated, session] = await Promise.all([
        oidcService.validateAuthorizeParams(
          {
            clientId: req.query.client_id,
            redirectUri: req.query.redirect_uri,
            responseType: req.query.response_type,
            scope: req.query.scope,
            state: req.query.state,
            codeChallenge: req.query.code_challenge,
            codeChallengeMethod: req.query.code_challenge_method,
            nonce: req.query.nonce,
            prompt: req.query.prompt,
          },
          { allowStaticFirstPartyFallback }
        ),
        sessionPromise,
      ]);
    } catch (error) {
      if (
        error instanceof OAuthProtocolError &&
        error.canRedirectToClient &&
        error.redirectUri
      ) {
        const errorRedirect = buildOAuthRedirectUrl(error.redirectUri, {
          error: error.oauthError,
          error_description: error.message,
          state: error.state,
        });
        res.redirect(302, errorRedirect);
        return;
      }

      // Unverified/unknown client_id or unregistered redirect_uri: NEVER redirect
      sendOAuthJsonError(res, error, 'authorize-validate');
      return;
    }

    try {
      if (!session || validated.prompt === 'login') {
        if (validated.prompt === 'none') {
          res.redirect(
            302,
            buildOAuthRedirectUrl(validated.redirectUri, {
              error: 'login_required',
              error_description: 'User authentication is required.',
              state: validated.state,
            })
          );
          return;
        }

        const returnParams = serializeAuthorizeQuery(validated, { omitLoginPrompt: true });
        const returnPath = `/oauth/authorize?${returnParams.toString()}`;
        const signInUrl = new URL('/signin', 'https://opastar.local');
        if (validated.prompt === 'login') {
          signInUrl.searchParams.set('prompt', 'login');
        }
        signInUrl.searchParams.set('from', returnPath);
        res.redirect(302, `${signInUrl.pathname}${signInUrl.search}`);
        return;
      }

      if (!session.emailVerified) {
        if (validated.prompt === 'none') {
          res.redirect(
            302,
            buildOAuthRedirectUrl(validated.redirectUri, {
              error: 'login_required',
              error_description: 'A verified email address is required.',
              state: validated.state,
            })
          );
          return;
        }

        const returnParams = serializeAuthorizeQuery(validated, { omitLoginPrompt: true });
        const returnPath = `/oauth/authorize?${returnParams.toString()}`;
        res.redirect(302, `/verify-email?from=${encodeURIComponent(returnPath)}`);
        return;
      }

      const accessCheck = await oidcService.checkUserAccessAndConsent({
        userId: session.userId,
        clientDbId: validated.client.id,
        requestedScopes: validated.scopes,
      });
      const { accessBlocked, hasSufficientConsent } = accessCheck;

      if (accessBlocked) {
        res.redirect(
          302,
          buildOAuthRedirectUrl(validated.redirectUri, {
            error: 'access_denied',
            error_description: 'Application access has been suspended or revoked.',
            state: validated.state,
          })
        );
        return;
      }

      const requiresInteractiveConsent =
        validated.prompt === 'consent' ||
        (!hasSufficientConsent && !validated.client.isFirstParty);

      if (requiresInteractiveConsent) {
        if (validated.prompt === 'none') {
          res.redirect(
            302,
            buildOAuthRedirectUrl(validated.redirectUri, {
              error: 'consent_required',
              error_description: 'User consent is required for the requested scopes.',
              state: validated.state,
            })
          );
          return;
        }

        const consentParams = serializeAuthorizeQuery(validated, { omitLoginPrompt: true });
        res.redirect(302, `/authorize?${consentParams.toString()}`);
        return;
      }

      const redirectUrl = await oidcService.issueAuthorizationCode({
        validated,
        userId: session.userId,
        sessionId: session.sessionId,
        grantConsent: !hasSufficientConsent && validated.client.isFirstParty,
        req,
        precheckedAccess: accessCheck,
      });
      res.redirect(302, redirectUrl);
    } catch (error) {
      if (
        error instanceof OAuthProtocolError &&
        error.canRedirectToClient &&
        error.redirectUri
      ) {
        res.redirect(
          302,
          buildOAuthRedirectUrl(error.redirectUri, {
            error: error.oauthError,
            error_description: error.message,
            state: error.state,
          })
        );
        return;
      }

      sendOAuthJsonError(res, error, 'authorize');
    }
  });

  // ---------------------------------------------------------------------------
  // 4. OAuth 2.0 Token Endpoint (authorization_code & refresh_token)
  // ---------------------------------------------------------------------------
  router.options('/oauth/token', (req, res) => {
    applyOAuthCors(req, res, 'POST, OPTIONS');
  });

  router.post('/oauth/token', tokenLimiter, async (req, res) => {
    setNoStoreHeaders(res);
    if (!applyOAuthCors(req, res, 'POST, OPTIONS')) {
      return;
    }

    try {
      const tokenPayload = await oidcService.handleTokenRequest(req);
      res.status(200).json(tokenPayload);
    } catch (error) {
      sendOAuthJsonError(res, error, 'token');
    }
  });

  // ---------------------------------------------------------------------------
  // 5. RFC 7009 Token Revocation Endpoint
  // ---------------------------------------------------------------------------
  router.options('/oauth/revoke', (req, res) => {
    applyOAuthCors(req, res, 'POST, OPTIONS');
  });

  router.post('/oauth/revoke', revokeLimiter, async (req, res) => {
    setNoStoreHeaders(res);
    if (!applyOAuthCors(req, res, 'POST, OPTIONS')) {
      return;
    }

    try {
      await oidcService.revokeToken(req);
      res.status(200).json({ revoked: true });
    } catch (error) {
      sendOAuthJsonError(res, error, 'revoke');
    }
  });

  // ---------------------------------------------------------------------------
  // 6. OIDC UserInfo Endpoint (Bearer Access Token Only)
  // ---------------------------------------------------------------------------
  router.options('/oauth/userinfo', (req, res) => {
    applyOAuthCors(req, res, 'GET, POST, OPTIONS');
  });

  const handleUserInfo = async (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    if (!applyOAuthCors(req, res, 'GET, POST, OPTIONS')) {
      return;
    }

    try {
      const token = extractBearerToken(req);
      const claims = await oidcService.getUserInfoFromBearerToken(token);
      res.status(200).json(claims);
    } catch (error) {
      sendOAuthJsonError(res, error, 'userinfo');
    }
  };

  router.get('/oauth/userinfo', userInfoLimiter, handleUserInfo);
  router.post('/oauth/userinfo', userInfoLimiter, handleUserInfo);

  // ---------------------------------------------------------------------------
  // 7. OIDC RP-Initiated Logout (End Session Endpoint)
  // ---------------------------------------------------------------------------
  const handleEndSession = async (req: Request, res: Response) => {
    setNoStoreHeaders(res);

    const body =
      req.method === 'POST' && req.body && typeof req.body === 'object'
        ? (req.body as Record<string, unknown>)
        : {};

    const readParam = (name: string): unknown =>
      body[name] !== undefined ? body[name] : req.query[name];

    try {
      const result = await oidcService.handleEndSessionRequest(req, {
        idTokenHint: readParam('id_token_hint'),
        postLogoutRedirectUri: readParam('post_logout_redirect_uri'),
        state: readParam('state'),
        clientId: readParam('client_id'),
      });

      if (result.clearCookies) {
        clearSessionCookie(req, res, config);
        clearNamedHttpOnlyCookie(req, res, config, MFA_CHALLENGE_COOKIE_NAME);
      }

      res.redirect(302, result.redirectUrl);
    } catch (error) {
      sendOAuthJsonError(res, error, 'logout');
    }
  };

  router.get('/oauth/logout', logoutLimiter, handleEndSession);
  router.post('/oauth/logout', logoutLimiter, handleEndSession);

  return router;
}
