# Opastar Central Identity — Backend Architecture (`accounts.opastar.com`)

## Purpose & Design Goals

**Opastar Accounts (`accounts.opastar.com`)** is the standalone Central Identity Provider (IdP) and account management portal for the entire Opastar ecosystem (`opastar.com`, `accounts.opastar.com`, `kespend.opastar.com`, and future Opastar products).

The platform runs on **Node.js + Express + TypeScript + PostgreSQL 16 + Prisma ORM + Resend** (behind a modular `EmailTransport`), completely independent of third-party BaaS providers and portable across Neon, Ubuntu VPS, Docker Compose, and private data centers.

## Layered Architecture

```text
React UI Pages & Layouts (src/pages/**, src/layouts/**)
        │
        ├── AuthContext (src/context/AuthContext.tsx)
        ├── Pure Domain Validation (src/services/registrationValidation.ts)
        ▼
Provider Registry (src/core/provider.ts)
        │
        ▼
Infrastructure Ports & API Contracts
  ├── src/core/ports/infrastructure.ts
  └── src/core/api/contracts.ts + httpBackendClient.ts (/api/v1/*)
        │
        ▼
Self-Hosted REST Adapter (src/adapters/selfHosted/selfHostedAdapter.ts)
        │   HttpOnly cookies (`credentials: 'include'`)
        ▼
Express Trusted Backend (server.ts, server/**)
  ├── Security Headers, Origin Validation, Strict CSRF, PostgreSQL Rate Limiting
  ├── Versioned AES-256-GCM, Argon2id, HMAC-SHA256, EdDSA (Ed25519) Crypto
  ├── Persistent OTP Challenges & Central Identity Repository (Prisma / pg)
  ├── Modular EmailService -> ResendTransport (active) | SmtpTransport (portable)
  └── PostgreSQL 16 (`opastar_identity` database)
```

## Ecosystem Isolation & OIDC Model

- **Global Subject:** Every user has one immutable UUID (`users.id` = `opastar_user_id` = OIDC `sub`).
- **OAuth 2.0 / OIDC Strategy:**
  - `accounts-portal`: Public OAuth client with mandatory PKCE `S256` and exact HTTPS redirect URI.
  - `opastar-web` & `kespend`: BFF Confidential OAuth clients keeping tokens strictly server-side in `HttpOnly` cookies.
- **Database Isolation:** Initially only `opastar_identity` exists. Product databases (`kespend_app`, etc.) are provisioned separately when product backends begin, referencing only `opastar_user_id` with zero cross-database foreign keys or joins.
