export interface DeveloperStats {
  totalApps: number;
  confidentialApps: number;
  publicApps: number;
  activeApps: number;
  disabledApps: number;
  comingSoonApps: number;
  pkceEnforcedApps: number;
  activeCredentialsCount: number;
}

export interface DeveloperAuditItem {
  id: string;
  action: string;
  targetClientId: string | null;
  createdAt: string;
  actorName: string;
  actorEmail: string;
  ipAddress: string | null;
  userAgent?: string | null;
  details: unknown;
}

export interface DeveloperOverviewData {
  stats: DeveloperStats;
  recentAuditLogs: DeveloperAuditItem[];
}

export interface DeveloperAppSummary {
  id: string;
  clientId: string;
  clientType: 'public' | 'confidential';
  name: string;
  domain: string;
  href: string;
  description: string;
  isFirstParty: boolean;
  requirePkce: boolean;
  redirectUris: string[];
  postLogoutRedirectUris: string[];
  allowedScopes: string[];
  status: 'active' | 'disabled' | 'coming_soon';
  hasLegacySecret: boolean;
  domainVerified: boolean;
  domainVerifiedAt: string | null;
  activeCredentialsCount: number;
  totalCredentialsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DeveloperCredential {
  id: string;
  keyId: string;
  label: string | null;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
  isRevoked: boolean;
  isExpired: boolean;
}

export interface DeveloperAppDetail {
  id: string;
  clientId: string;
  clientType: 'public' | 'confidential';
  name: string;
  domain: string;
  href: string;
  description: string;
  isFirstParty: boolean;
  requirePkce: boolean;
  redirectUris: string[];
  postLogoutRedirectUris: string[];
  allowedScopes: string[];
  status: 'active' | 'disabled' | 'coming_soon';
  hasLegacySecret: boolean;
  domainVerificationToken: string;
  domainVerificationFileName: string;
  domainVerificationUrl: string;
  domainVerified: boolean;
  domainVerifiedAt: string | null;
  domainVerificationCheckedAt: string | null;
  credentials: DeveloperCredential[];
  createdAt: string;
  updatedAt: string;
}

export interface DomainVerificationResult {
  verified: boolean;
  domain: string;
  verificationUrl: string;
  verifiedAt: string | null;
  checkedAt: string;
  reason: string | null;
  app: DeveloperAppDetail;
}

export interface CreateAppPayload {
  clientId: string;
  name: string;
  domain: string;
  href: string;
  description?: string;
  clientType: 'public' | 'confidential';
  requirePkce?: boolean;
  redirectUris: string[];
  postLogoutRedirectUris?: string[];
  allowedScopes?: string[];
  status?: 'active' | 'disabled' | 'coming_soon';
}

export interface UpdateAppPayload {
  name?: string;
  domain?: string;
  href?: string;
  description?: string;
  requirePkce?: boolean;
  redirectUris?: string[];
  postLogoutRedirectUris?: string[];
  allowedScopes?: string[];
  status?: 'active' | 'disabled' | 'coming_soon';
}

export interface GeneratedCredentialResult {
  credential: {
    id: string;
    keyId: string;
    label: string | null;
    createdAt: string;
    expiresAt: string | null;
  };
  rawSecret: string;
}

export class DeveloperApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'DeveloperApiError';
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`/api/v1/developer${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  const body = await res.json().catch(() => ({}));

  if (!res.ok) {
    const error = body?.error || {};
    throw new DeveloperApiError(
      res.status,
      error.code || 'UNKNOWN_ERROR',
      error.message || `Request failed with status ${res.status}`
    );
  }

  return body.data as T;
}

export const developerClient = {
  async getOverview(): Promise<DeveloperOverviewData> {
    return request<DeveloperOverviewData>('/overview');
  },

  async listApps(params?: {
    search?: string;
    clientType?: string;
    status?: string;
  }): Promise<DeveloperAppSummary[]> {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.clientType) query.set('clientType', params.clientType);
    if (params?.status) query.set('status', params.status);
    const qs = query.toString();
    return request<DeveloperAppSummary[]>(`/apps${qs ? `?${qs}` : ''}`);
  },

  async getApp(clientId: string): Promise<DeveloperAppDetail> {
    return request<DeveloperAppDetail>(`/apps/${encodeURIComponent(clientId)}`);
  },

  async createApp(payload: CreateAppPayload): Promise<DeveloperAppDetail> {
    return request<DeveloperAppDetail>('/apps', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateApp(clientId: string, payload: UpdateAppPayload): Promise<DeveloperAppDetail> {
    return request<DeveloperAppDetail>(`/apps/${encodeURIComponent(clientId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async deleteApp(clientId: string): Promise<{ success: boolean; clientId: string }> {
    return request<{ success: boolean; clientId: string }>(
      `/apps/${encodeURIComponent(clientId)}`,
      {
        method: 'DELETE',
      }
    );
  },

  async verifyDomain(clientId: string): Promise<DomainVerificationResult> {
    return request<DomainVerificationResult>(
      `/apps/${encodeURIComponent(clientId)}/verify-domain`,
      {
        method: 'POST',
      }
    );
  },

  async rotateDomainToken(clientId: string): Promise<DeveloperAppDetail> {
    return request<DeveloperAppDetail>(
      `/apps/${encodeURIComponent(clientId)}/domain-verification/rotate`,
      {
        method: 'POST',
      }
    );
  },

  async generateCredential(
    clientId: string,
    params: { label?: string; expiresInDays?: number }
  ): Promise<GeneratedCredentialResult> {
    return request<GeneratedCredentialResult>(`/apps/${encodeURIComponent(clientId)}/credentials`, {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  async revokeCredential(
    clientId: string,
    keyId: string,
    params: { reason?: string }
  ): Promise<{ success: boolean; keyId: string }> {
    return request<{ success: boolean; keyId: string }>(
      `/apps/${encodeURIComponent(clientId)}/credentials/${encodeURIComponent(keyId)}/revoke`,
      {
        method: 'POST',
        body: JSON.stringify(params),
      }
    );
  },

  async decommissionLegacySecret(clientId: string): Promise<{ success: boolean }> {
    return request<{ success: boolean }>(
      `/apps/${encodeURIComponent(clientId)}/legacy-secret/decommission`,
      {
        method: 'POST',
      }
    );
  },

  async listAuditLogs(params?: {
    limit?: number;
    offset?: number;
    clientId?: string;
  }): Promise<{ total: number; limit: number; offset: number; logs: DeveloperAuditItem[] }> {
    const query = new URLSearchParams();
    if (params?.limit) query.set('limit', String(params.limit));
    if (params?.offset) query.set('offset', String(params.offset));
    if (params?.clientId) query.set('clientId', params.clientId);
    const qs = query.toString();
    return request<{ total: number; limit: number; offset: number; logs: DeveloperAuditItem[] }>(
      `/audit${qs ? `?${qs}` : ''}`
    );
  },
};
