import {
  BackendApiClient,
  BackendApiResponse,
  BackendRequestOptions,
} from '../ports/infrastructure';
import { AuthErrorCode, ServiceError } from '../../services/types';

function sanitizeUrl(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^(['"`])(.*)\1$/, '$2')
    .replace(/\/+$/, '');
}

function mapHttpStatusToErrorCode(status: number, serverCode?: string): AuthErrorCode {
  if (serverCode === 'INVALID_CREDENTIALS') return 'INVALID_CREDENTIALS';
  if (serverCode === 'RATE_LIMITED' || status === 429) return 'RATE_LIMITED';
  if (serverCode === 'ACCOUNT_LOCKED' || status === 423) return 'ACCOUNT_LOCKED';
  if (serverCode === 'INVALID_CODE') return 'INVALID_CODE';
  if (serverCode === 'EXPIRED_TOKEN') return 'EXPIRED_TOKEN';
  if (serverCode === 'PASSKEY_FAILED') return 'PASSKEY_FAILED';
  if (serverCode === 'REAUTH_REQUIRED' || status === 401) return 'REAUTH_REQUIRED';
  if (status >= 500) return 'SERVICE_UNAVAILABLE';
  return 'INVALID_CREDENTIALS';
}

export class HttpBackendApiClient implements BackendApiClient {
  private readonly baseUrl: string;
  private readonly allowSameOrigin: boolean;
  private readonly getAccessToken: () => Promise<string | null>;

  constructor(options?: {
    baseUrl?: string;
    allowSameOrigin?: boolean;
    getAccessToken?: () => Promise<string | null>;
  }) {
    this.baseUrl = sanitizeUrl(options?.baseUrl ?? import.meta.env.VITE_API_BASE_URL);
    this.allowSameOrigin = options?.allowSameOrigin ?? false;
    this.getAccessToken = options?.getAccessToken ?? (async () => null);
  }

  isConfigured(): boolean {
    return Boolean(this.baseUrl) || this.allowSameOrigin;
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  async request<TResponse, TBody = unknown>(
    options: BackendRequestOptions<TBody>
  ): Promise<BackendApiResponse<TResponse>> {
    if (!this.baseUrl && !this.allowSameOrigin) {
      throw new ServiceError(
        'SERVICE_UNAVAILABLE',
        'Trusted backend API is not configured for this environment.'
      );
    }

    const normalizedPath = options.path.startsWith('/') ? options.path : `/${options.path}`;
    const targetUrl = this.baseUrl ? `${this.baseUrl}${normalizedPath}` : normalizedPath;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Requested-With': 'OpastarWeb',
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    };

    if (options.requiresAuth) {
      const token = await this.getAccessToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }

    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = globalThis.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 25_000);

    const externalSignal = options.signal;
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    let response: Response;
    try {
      response = await fetch(targetUrl, {
        method: options.method,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
        credentials: 'include',
      });
    } catch {
      if (timedOut) {
        throw new ServiceError(
          'SERVICE_UNAVAILABLE',
          'The server took too long to respond. Please try again in a moment.'
        );
      }
      throw new ServiceError(
        'NETWORK_ERROR',
        'Unable to reach the backend service. Check your connection and try again.'
      );
    } finally {
      globalThis.clearTimeout(timeoutId);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }

    const requestId = response.headers.get('x-request-id') || undefined;
    let parsed: unknown = null;
    try {
      const text = await response.text();
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }

    if (!response.ok) {
      const errObj =
        parsed && typeof parsed === 'object' && 'error' in parsed
          ? (parsed as { error?: { code?: string; message?: string; retryAfterSeconds?: number } }).error
          : undefined;
      const retryHeader = response.headers.get('retry-after');
      const retrySeconds =
        errObj?.retryAfterSeconds ??
        (retryHeader && /^\d+$/.test(retryHeader) ? Number(retryHeader) : undefined);

      throw new ServiceError(
        mapHttpStatusToErrorCode(response.status, errObj?.code),
        errObj?.message || 'The request could not be completed right now.',
        retrySeconds
      );
    }

    const unwrapped =
      parsed && typeof parsed === 'object' && 'data' in parsed
        ? (parsed as { data: TResponse }).data
        : (parsed as TResponse);

    return {
      status: response.status,
      data: unwrapped,
      requestId,
    };
  }
}
