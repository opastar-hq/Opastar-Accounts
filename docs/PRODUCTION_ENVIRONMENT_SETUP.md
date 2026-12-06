# Opastar Accounts (`accounts.opastar.com`) — Authoritative Production Environment & Deployment Guide

This guide defines the authoritative environment variables, cryptographic secret generation workflow, Neon PostgreSQL connection & migration handling, Resend email sender verification, Owner bootstrap sequence, and Bengali step-by-step Vercel setup instructions for **Opastar Accounts**.

> **Security Rule:** Never commit `.env` files, paste live connection strings, API keys, or cryptographic secrets into chat/issues/logs, or prefix any backend secret with `VITE_`.

---

## 1. Quick Overview: Required vs Optional Variables

| Variable | Classification | Vercel Environments | Server-Only (`VITE_`-Free) | Primary Source |
| --- | --- | --- | --- | --- |
| `DATABASE_URL` | **Required (Runtime & CLI)** | Production (separate DB for Preview/Dev) | Yes (Sensitive) | Neon Dashboard (Connection Details) |
| `NODE_ENV` | **Required** | Production (`production`) | Yes | Set manually (Vercel sets automatically in runtime) |
| `APP_URL` | **Required** | Production (Preview optional per preview URL) | Yes | Custom domain `https://accounts.opastar.com` |
| `OIDC_ISSUER` | **Required** | Production | Yes | Must match `https://accounts.opastar.com` |
| `ALLOWED_ORIGINS` | **Required** | Production | Yes | Trusted web origins (comma-separated) |
| `COOKIE_SAMESITE` | **Required** | Production (`lax`) | Yes | Static policy (`lax` for custom domain) |
| `SESSION_SECRET` | **Required (Sensitive)** | Production / Preview / Development | Yes (Sensitive) | `openssl rand -hex 32` |
| `OTP_HASH_SECRET` | **Required (Sensitive)** | Production / Preview / Development | Yes (Sensitive) | `openssl rand -hex 32` |
| `KEY_ENCRYPTION_KEY` | **Required (Sensitive)** | Production / Preview / Development | Yes (Sensitive) | `openssl rand -hex 32` |
| `KEY_ENCRYPTION_KEY_VERSION` | **Recommended** | Production | Yes | Static version tag (`v1`, `v2`, ...) |
| `KEY_ENCRYPTION_KEYS_JSON` | **Optional (Required during key rotation)** | Production | Yes (Sensitive) | JSON map of `{ "v1": "<64-hex>", "v2": "<64-hex>" }` |
| `EMAIL_TRANSPORT` | **Required** | Production / Preview | Yes | `resend` (default; `smtp` reserved for future) |
| `RESEND_API_KEY` | **Required for Email/Signup Verification** | Production / Preview | Yes (Sensitive) | Resend Dashboard -> API Keys |
| `RESEND_FROM_EMAIL` | **Required for Email** | Production / Preview | Yes | Verified domain sender (`Opastar Accounts <no-reply@accounts.opastar.com>`) |
| `OPASTAR_OWNER_USER_ID` | **Required after 1st Owner signup + TOTP MFA** | Production | Yes (Sensitive) | `users.id` UUID from Opastar PostgreSQL (`owner:verify-bootstrap`) |
| `OPASTAR_WEB_CLIENT_SECRET` | **CLI Seed / Client App Only** (NOT used by server runtime) | **Not needed in `accounts.opastar.com` Vercel runtime** | Yes (Sensitive) | Generate in `/developer` Console after deploy |
| `KESPEND_CLIENT_SECRET` | **CLI Seed / Client App Only** (NOT used by server runtime) | **Not needed in `accounts.opastar.com` Vercel runtime** | Yes (Sensitive) | Generate in `/developer` Console after deploy |
| `NOTES_APP_CLIENT_SECRET` | **CLI Seed / Client App Only** (`coming_soon`) | **Not needed in `accounts.opastar.com` Vercel runtime** | Yes (Sensitive) | Generate in `/developer` Console when Notes launches |

---

## 2. Authoritative Environment Variable Reference

### 2.1 `DATABASE_URL`
1. **Exact Name:** `DATABASE_URL`
2. **Exact Purpose:** Primary PostgreSQL connection URI used by `DatabaseService` (`pg.Pool` + `@prisma/adapter-pg`) and Prisma CLI (`prisma.config.ts`) for all identity, session, MFA, OAuth/OIDC, and Developer Console tables.
3. **Required vs Optional:** **Required** (`server/config.ts` aborts startup in `production` if missing).
4. **Format / Example:**
   `postgresql://<db_user>:<db_password>@<neon_host>/<db_name>?sslmode=verify-full`
   *(Note: `DatabaseService` automatically normalizes `sslmode=require`/`prefer`/`verify-ca` to `verify-full` and caps serverless pool connections at `max: 5` on Vercel.)*
5. **Neon Pooled vs Direct Note:** `prisma.config.ts` reads `DATABASE_URL` directly (there is **no** separate `DIRECT_URL` variable configured in `prisma.config.ts`). For **Vercel serverless runtime**, Neon's pooled (`-pooler`) or standard TLS URL works cleanly. When running **`npx prisma migrate deploy`** or **`npm run db:clean-setup`** from a workstation/CI runner, use Neon's **direct (non-pooler)** connection string in `DATABASE_URL` so PostgreSQL advisory locks used by Prisma migrations never hit PgBouncer transaction-pooling limits.
6. **Where to Obtain:** Neon Console -> Select **Opastar Accounts** project & production branch -> **Connection Details**.
7. **Vercel Environments:** **Production** (point Preview/Development to a separate non-production Neon branch/database, never Production!).
8. **Sensitive / Server-Only:** **Yes (Sensitive)**. Never expose to client code or add `VITE_`.
9. **Zero-Downtime Rotation:** Create a new Neon database role/password or rotate the Neon user credential -> update `DATABASE_URL` in Vercel -> Redeploy -> revoke the old database password once the new deployment is serving traffic.

### 2.2 `NODE_ENV`
1. **Exact Name:** `NODE_ENV`
2. **Exact Purpose:** Enables strict fail-closed production enforcement (disables ephemeral dev fallback secrets, blocks `http://localhost` OAuth redirects, sets `Secure` cookie flags, activates production HSTS/security posture).
3. **Required vs Optional:** **Required** in production (`production`).
4. **Format / Example:** `production`
5. **Where to Obtain:** Static value (`production`).
6. **Vercel Environments:** **Production** (Vercel Production deployments automatically set `NODE_ENV=production`, but verifying it is helpful when running production CLI checks locally).
7. **Sensitive / Server-Only:** Server runtime flag.
8. **Rotation:** Not a secret; keep fixed at `production`.

### 2.3 `APP_URL`
1. **Exact Name:** `APP_URL`
2. **Exact Purpose:** Canonical public HTTPS origin for Opastar Accounts used in verification links, password reset links, email-change confirmation links, security alerts, and default CORS origin.
3. **Required vs Optional:** **Required** in Production.
4. **Format / Example:** `https://accounts.opastar.com` (no trailing slash).
5. **Where to Obtain:** Your configured Vercel custom domain.
6. **Vercel Environments:** **Production** (omit or leave unset on Preview so `VERCEL_URL` works cleanly per preview deployment).
7. **Sensitive / Server-Only:** Non-secret public origin (server-side config).
8. **Rotation:** Only update if changing the primary custom domain.

### 2.4 `OIDC_ISSUER`
1. **Exact Name:** `OIDC_ISSUER`
2. **Exact Purpose:** Exact `iss` claim inside EdDSA (`Ed25519`) ID tokens and OpenID Connect Discovery (`/.well-known/openid-configuration`).
3. **Required vs Optional:** **Required** for OIDC compliance.
4. **Format / Example:** `https://accounts.opastar.com` (no trailing slash).
5. **Where to Obtain:** Canonical Opastar Identity issuer URL.
6. **Vercel Environments:** **Production**.
7. **Sensitive / Server-Only:** Public OIDC identifier.
8. **Rotation Warning:** Keep stable permanently — changing `OIDC_ISSUER` breaks existing OIDC client validation until all downstream RP apps update their issuer configuration.

### 2.5 `ALLOWED_ORIGINS`
1. **Exact Name:** `ALLOWED_ORIGINS`
2. **Exact Purpose:** Comma-separated allowlist of origins permitted for cross-origin API/OAuth token/userinfo/revoke CORS and cookie mutation CSRF checks (`APP_URL` is automatically included).
3. **Required vs Optional:** **Required** if first-party apps (`opastar.com`, `kespend.opastar.com`) call CORS-enabled OAuth endpoints from browsers; **Recommended** explicitly even for single-origin deployments.
4. **Format / Example:**
   `https://accounts.opastar.com,https://opastar.com,https://www.opastar.com,https://kespend.opastar.com`
5. **Where to Obtain:** Your active production HTTPS origins (only HTTPS production domains, no wildcards `*`).
6. **Vercel Environments:** **Production** (set preview/local origins only in Preview/Development).
7. **Sensitive / Server-Only:** Non-secret security allowlist.
8. **Rotation:** Add/remove domains in Vercel -> Redeploy.

### 2.6 `COOKIE_SAMESITE`
1. **Exact Name:** `COOKIE_SAMESITE`
2. **Exact Purpose:** Controls `SameSite` attribute on HttpOnly session and MFA challenge cookies (`opastar_session`, `opastar_mfa_challenge`).
3. **Required vs Optional:** **Required** (defaults to `lax` if unset, set explicitly to prevent misconfiguration).
4. **Format / Example:** `lax` (standalone `accounts.opastar.com` deployment; `none` is only for cross-site HTTPS iframe previews).
5. **Where to Obtain:** Static policy setting.
6. **Vercel Environments:** **Production** (`lax`), **Preview** (`lax`).
7. **Sensitive / Server-Only:** Server cookie policy.
8. **Rotation:** Keep fixed at `lax` on `accounts.opastar.com`.

### 2.7 `SESSION_SECRET`
1. **Exact Name:** `SESSION_SECRET`
2. **Exact Purpose:** HMAC-SHA256 signing/hashing secret for browser sessions, MFA challenges, OAuth authorization codes, and OAuth refresh token digests (`server/config.ts` requires `>= 32` characters in production).
3. **Required vs Optional:** **Required**.
4. **Format / Example:** 64-character lowercase hex string (`openssl rand -hex 32`). Never reuse `OTP_HASH_SECRET` or `KEY_ENCRYPTION_KEY`.
5. **Where to Generate:** Run locally: `openssl rand -hex 32`
6. **Vercel Environments:** **Production**, **Preview** (use a distinct secret per environment).
7. **Sensitive / Server-Only:** **Yes (Sensitive)**. Never expose to frontend.
8. **Rotation:** Changing `SESSION_SECRET` immediately invalidates active sessions, pending authorization codes, and refresh tokens (users and OAuth apps re-authenticate cleanly). Perform rotation during a maintenance window if needed.

### 2.8 `OTP_HASH_SECRET`
1. **Exact Name:** `OTP_HASH_SECRET`
2. **Exact Purpose:** Dedicated HMAC-SHA256 key for hashing email verification OTPs, verification link tokens, and password-reset tokens stored in PostgreSQL (`>= 32` characters required in production).
3. **Required vs Optional:** **Required**.
4. **Format / Example:** Independent 64-character hex string (`openssl rand -hex 32`).
5. **Where to Generate:** Run locally: `openssl rand -hex 32`
6. **Vercel Environments:** **Production**, **Preview** (distinct value).
7. **Sensitive / Server-Only:** **Yes (Sensitive)**.
8. **Rotation:** Rotating `OTP_HASH_SECRET` invalidates unredeemed OTP codes and password-reset links (they expire after 10–30 minutes anyway, so users can simply request a fresh code).

### 2.9 `KEY_ENCRYPTION_KEY`
1. **Exact Name:** `KEY_ENCRYPTION_KEY`
2. **Exact Purpose:** Primary AES-256-GCM master encryption key (exact 64 hex characters = 32 bytes) encrypting TOTP MFA secrets (`mfa_methods.secret_encrypted`) and Ed25519 OIDC private signing keys (`oidc_signing_keys.private_key_encrypted`).
3. **Required vs Optional:** **Required** (`server/config.ts` aborts production startup unless present and valid 64-char hex, or matching entry exists in `KEY_ENCRYPTION_KEYS_JSON`).
4. **Format / Example:** Independent 64-character hex string (`openssl rand -hex 32`).
5. **Where to Generate:** Run locally: `openssl rand -hex 32`
6. **Vercel Environments:** **Production**, **Preview** (distinct value).
7. **Sensitive / Server-Only:** **Yes (Sensitive)**.
8. **Zero-Downtime Rotation:** See Section 2.10–2.11 (`KEY_ENCRYPTION_KEY_VERSION` + `KEY_ENCRYPTION_KEYS_JSON`) — **never overwrite `KEY_ENCRYPTION_KEY` without keeping the previous version in `KEY_ENCRYPTION_KEYS_JSON`**, or existing MFA secrets and OIDC private keys cannot be decrypted!

### 2.10 `KEY_ENCRYPTION_KEY_VERSION`
1. **Exact Name:** `KEY_ENCRYPTION_KEY_VERSION`
2. **Exact Purpose:** Identifies the active encryption key version tag stored inside encrypted ciphertexts (defaults to `v1`).
3. **Required vs Optional:** **Recommended** (set explicitly to `v1`).
4. **Format / Example:** `v1` (increment to `v2`, `v3`, etc. during rotation).
5. **Where to Obtain:** Static version string.
6. **Vercel Environments:** **Production**, **Preview**.
7. **Sensitive / Server-Only:** Non-secret metadata tag.
8. **Rotation:** Increment together with `KEY_ENCRYPTION_KEYS_JSON` during key ring rotation.

### 2.11 `KEY_ENCRYPTION_KEYS_JSON`
1. **Exact Name:** `KEY_ENCRYPTION_KEYS_JSON`
2. **Exact Purpose:** JSON object mapping historic and active key versions to 64-hex AES-256-GCM keys (`VersionedAesGcmEncryptor`), enabling **zero-downtime encryption key rotation** while decrypting older rows.
3. **Required vs Optional:** **Optional** initially; **Required** when rotating `KEY_ENCRYPTION_KEY`.
4. **Format / Example:**
   `{"v1":"<old_64_hex_key>","v2":"<new_64_hex_key>"}`
5. **Where to Generate:** Combine prior key(s) with a new `openssl rand -hex 32` key.
6. **Vercel Environments:** **Production** (when rotating keys).
7. **Sensitive / Server-Only:** **Yes (Sensitive)**.
8. **Zero-Downtime Rotation Procedure:**
   1. Generate a new 64-hex key (`v2`) with `openssl rand -hex 32`.
   2. Set `KEY_ENCRYPTION_KEYS_JSON={"v1":"<current_v1_key>","v2":"<new_v2_key>"}`.
   3. Set `KEY_ENCRYPTION_KEY=<new_v2_key>` and `KEY_ENCRYPTION_KEY_VERSION=v2`.
   4. Redeploy Vercel Production. All previously encrypted `v1` TOTP/OIDC records continue decrypting seamlessly while all new keys encrypt with `v2`.

### 2.12 `EMAIL_TRANSPORT`
1. **Exact Name:** `EMAIL_TRANSPORT`
2. **Exact Purpose:** Selects the active modular transactional email driver (`resend` active default; `smtp` interface ready for future self-hosted mail servers).
3. **Required vs Optional:** **Required** (`resend`).
4. **Format / Example:** `resend`
5. **Where to Obtain:** Static driver selector.
6. **Vercel Environments:** **Production**, **Preview**.
7. **Sensitive / Server-Only:** Server configuration.
8. **Rotation:** Change to `smtp` along with `SMTP_*` env vars only if migrating off Resend later.

### 2.13 `RESEND_API_KEY`
1. **Exact Name:** `RESEND_API_KEY`
2. **Exact Purpose:** Authenticates `ResendTransport` (`resend` SDK) to send email verification OTPs/links, username recovery, password resets, email change confirmations, and security alerts.
3. **Required vs Optional:** **Required** for user email verification and account recovery in production.
4. **Format / Example:** Starts with `re_...` (from Resend Dashboard).
5. **Where to Obtain:** [Resend Dashboard](https://resend.com) -> **API Keys** -> **Create API Key** (grant **Sending access** scoped to your verified `accounts.opastar.com` domain).
6. **Vercel Environments:** **Production**, **Preview**.
7. **Sensitive / Server-Only:** **Yes (Sensitive)**.
8. **Zero-Downtime Rotation:** Create a second API key in Resend -> update `RESEND_API_KEY` in Vercel -> Redeploy -> verify verification email sends -> revoke the old API key in Resend.

### 2.14 `RESEND_FROM_EMAIL`
1. **Exact Name:** `RESEND_FROM_EMAIL`
2. **Exact Purpose:** Verified `From` header used on all transactional emails sent by Opastar Accounts.
3. **Required vs Optional:** **Required** (falls back to `Opastar Accounts <no-reply@accounts.opastar.com>`, set explicitly so there is no ambiguity).
4. **Format / Example:** `Opastar Accounts <no-reply@accounts.opastar.com>`
5. **Where to Obtain:** Must use a sender domain verified in your Resend account (see Section 4).
6. **Vercel Environments:** **Production**, **Preview**.
7. **Sensitive / Server-Only:** Server configuration.
8. **Rotation:** Update only after verifying the new sender domain in Resend.

### 2.15 `OPASTAR_OWNER_USER_ID`
1. **Exact Name:** `OPASTAR_OWNER_USER_ID`
2. **Exact Purpose:** Bootstraps the single authorized Opastar Platform Owner UUID allowed to access `/developer` and `/api/v1/developer/*`. On first verified access (`verifyOwnerAccess`), `DeveloperService` grants `developer_owners` membership to this exact UUID.
3. **Required vs Optional:** **Leave blank/unset before initial registration**; **Required after registering the first Owner account, verifying its email, and enabling TOTP MFA**.
4. **Format / Example:** PostgreSQL UUID (`users.id`), e.g. `00000000-0000-4000-8000-000000000000` (format example only).
5. **Where to Obtain:** After registering the sole Owner account on `https://accounts.opastar.com/register`, verifying recovery email, and enabling TOTP MFA in `/account/security`, run:
   `DATABASE_URL="<direct_neon_url>" npm run owner:verify-bootstrap -- --print-candidate-uuid`
6. **Vercel Environments:** **Production** (optional separate test user UUID for Preview/Development).
7. **Sensitive / Server-Only:** **Yes (Sensitive)**. Never expose in frontend code or `VITE_` variables.
8. **Rotation / Transfer:** Server-side `DeveloperOwner` grants/ownership transfers must be intentionally updated in DB/env together; removing/changing `OPASTAR_OWNER_USER_ID` without a DB `developer_owners` update preserves strict fail-closed access checks.

### 2.16 Clarification on OAuth Client Secrets (`OPASTAR_WEB_CLIENT_SECRET`, `KESPEND_CLIENT_SECRET`, `NOTES_APP_CLIENT_SECRET`)
**Important Architecture Clarification:**
- The running **Opastar Accounts** Express/Vercel server (`server/config.ts`, `server/services/oidcService.ts`, `server/services/developerService.ts`) does **NOT** read `OPASTAR_WEB_CLIENT_SECRET`, `KESPEND_CLIENT_SECRET`, or `NOTES_APP_CLIENT_SECRET` at runtime.
- Instead, `/oauth/token` validates client secrets against **versioned Argon2id hashes stored in PostgreSQL** (`oauth_client_credentials` and legacy `oauth_clients.client_secret_hash`) via `DeveloperService.verifyClientSecret()`.
- These three variables are **only optional CLI inputs** if you run `npm run oauth:seed-clients` or `npm run oauth:provision-opastar-web` manually from a terminal.
- **Recommended Production Workflow:**
  1. Do **NOT** put `OPASTAR_WEB_CLIENT_SECRET`, `KESPEND_CLIENT_SECRET`, or `NOTES_APP_CLIENT_SECRET` into `accounts.opastar.com`'s Vercel Environment Variables.
  2. After bootstrapping the Owner Developer Console (`https://accounts.opastar.com/developer`), open each confidential application (`opastar-web`, `kespend`), click **Generate New Secret**, copy the plaintext secret **once**, and store that secret ONLY inside the **respective client application's backend/BFF environment** (e.g., `opastar.com` or `kespend.opastar.com`).
  3. Keep `notes-app` with status `coming_soon` until Notes launches — do not issue active production credentials until needed.

---

## 3. Generating Independent Cryptographic Secrets

Generate **three separate, independent** 256-bit (64-hex-character) values on your local terminal:

```bash
# 1. SESSION_SECRET
openssl rand -hex 32

# 2. OTP_HASH_SECRET
openssl rand -hex 32

# 3. KEY_ENCRYPTION_KEY
openssl rand -hex 32
```

Rules:
- Never reuse the same output across multiple variables.
- Never reuse local/preview secrets in Production.
- Store them directly in Vercel Environment Variables (`Sensitive` toggle enabled) without pasting them into chat or committing them to Git.

---

## 4. Resend Domain Verification & DNS Setup (`accounts.opastar.com`)

For `RESEND_FROM_EMAIL=Opastar Accounts <no-reply@accounts.opastar.com>` to send verification OTPs and security alerts reliably in Production:

1. Sign in to **Resend Dashboard** -> **Domains** -> **Add Domain**.
2. Enter **`accounts.opastar.com`** (subdomain of `opastar.com` — keeping transactional email reputation isolated cleanly) and pick your preferred sending region.
3. Resend will display exact DNS records required for that domain — typically:
   - **DKIM (`TXT`)** record(s) (e.g., `resend._domainkey.accounts.opastar.com` or subdomain equivalent)
   - **SPF (`MX` + `TXT`)** records on the Resend bounce/return-path subdomain (e.g., `send.accounts.opastar.com`)
4. Open your domain DNS provider (e.g., Cloudflare, Namecheap, Route53, Vercel DNS) and copy the **exact Host/Name and Value strings shown in your Resend Dashboard**.
   - **Important:** Never guess or hand-type SPF/DKIM values from memory; always copy directly from Resend. If using Cloudflare DNS, set Resend DNS records to **DNS only (grey cloud)** rather than proxied.
5. Also ensure a **DMARC (`TXT`)** record exists at `_dmarc.accounts.opastar.com` (or parent `_dmarc.opastar.com`) according to your organization email policy (e.g., `v=DMARC1; p=quarantine;` once verified, starting with `p=none;` while testing).
6. Return to Resend Dashboard and click **Verify DNS Records**. Wait until the domain status shows **Verified**.
7. Confirm in Resend **API Keys** that your `RESEND_API_KEY` has **Sending access** for `accounts.opastar.com`.

---

## 5. Vercel Environment Variables সেটআপ গাইড (বাংলায় ধাপে ধাপে)

নিচের ধাপগুলো অনুসরণ করে Vercel ড্যাশবোর্ডে **Opastar Accounts** প্রজেক্টের সব Environment Variable নিরাপদে সেট করুন:

### ধাপ ১: Vercel প্রজেক্ট খুলুন
1. [Vercel Dashboard](https://vercel.com/dashboard)-এ লগইন করুন।
2. আপনার **Opastar Accounts** প্রজেক্টে ক্লিক করুন (`accounts.opastar.com` যে প্রজেক্টের সাথে যুক্ত)।
3. উপরের নেভিগেশন মেনু থেকে **Settings** ট্যাবে যান।
4. বাম পাশের মেনু থেকে **Environment Variables** অপশনে ক্লিক করুন।

### ধাপ ২: প্রতিটি Environment Variable নিরাপদে যোগ করুন
প্রতিটি ভ্যারিয়েবলের জন্য **Key** এবং **Value** লিখুন, উপযুক্ত Environment চেকবক্স নির্বাচন করুন এবং গোপন তথ্য হলে **Sensitive** টগল চালু করে **Save** চাপুন:

1. **Database ও Runtime ভ্যারিয়েবল:**
   - `DATABASE_URL` -> Neon Production ডাটাবেস কানেকশন স্ট্রিং বসান -> শুধু **Production** সিলেক্ট করুন (Preview/Development-এর জন্য আলাদা non-production Neon branch দিন) -> **Sensitive** অন করুন -> **Save**।
   - `APP_URL` -> `https://accounts.opastar.com` -> শুধু **Production** সিলেক্ট করুন -> **Save**।
   - `OIDC_ISSUER` -> `https://accounts.opastar.com` -> শুধু **Production** সিলেক্ট করুন -> **Save**।
   - `ALLOWED_ORIGINS` -> `https://accounts.opastar.com,https://opastar.com,https://www.opastar.com,https://kespend.opastar.com` -> **Production** সিলেক্ট করুন -> **Save**।
   - `COOKIE_SAMESITE` -> `lax` -> **Production** ও **Preview** সিলেক্ট করুন -> **Save**।

2. **Cryptographic Secrets (প্রতিটি আলাদাভাবে `openssl rand -hex 32` দিয়ে তৈরি করুন):**
   - `SESSION_SECRET` -> তৈরি করা ৬৪-অক্ষরের প্রথম hex মান দিন -> **Production** সিলেক্ট করুন -> **Sensitive** অন করুন -> **Save**।
   - `OTP_HASH_SECRET` -> তৈরি করা ৬৪-অক্ষরের দ্বিতীয় hex মান দিন -> **Production** সিলেক্ট করুন -> **Sensitive** অন করুন -> **Save**।
   - `KEY_ENCRYPTION_KEY` -> তৈরি করা ৬৪-অক্ষরের তৃতীয় hex মান দিন -> **Production** সিলেক্ট করুন -> **Sensitive** অন করুন -> **Save**।
   - `KEY_ENCRYPTION_KEY_VERSION` -> `v1` -> **Production** সিলেক্ট করুন -> **Save**।
   - *(নোট: `KEY_ENCRYPTION_KEYS_JSON` শুধু পরবর্তীতে key rotate করার সময় দরকার হবে; শুরুতে ফাঁকা রাখা বা না দেওয়াই স্বাভাবিক।)*

3. **Email (Resend) ভ্যারিয়েবল:**
   - `EMAIL_TRANSPORT` -> `resend` -> **Production** ও **Preview** সিলেক্ট করুন -> **Save**।
   - `RESEND_API_KEY` -> Resend Dashboard থেকে নেওয়া `re_...` key বসান -> **Production** ও **Preview** সিলেক্ট করুন -> **Sensitive** অন করুন -> **Save**।
   - `RESEND_FROM_EMAIL` -> `Opastar Accounts <no-reply@accounts.opastar.com>` -> **Production** ও **Preview** সিলেক্ট করুন -> **Save**।

4. **Owner Bootstrap ভ্যারিয়েবল (প্রথমবার ধাপ):**
   - ক্লিন সেটআপ ও প্রথম ডিপ্লয়মেন্টের আগে `OPASTAR_OWNER_USER_ID` **খালি রাখুন বা যোগ করবেন না** (অথবা আগের ভুল UUID থাকলে মুছে ফেলুন)।
   - আপনি প্রথম Owner অ্যাকাউন্ট রেজিস্টার করে ইমেইল ভেরিফাই এবং TOTP MFA চালু করার পরই কেবল প্রকৃত `OPASTAR_OWNER_USER_ID` যোগ করবেন (নিচে সেকশন ৬ দেখুন)।

### ধাপ ৩: নতুন Production Deploy / Redeploy করুন
Vercel-এ কোনো Environment Variable যোগ বা পরিবর্তন করলে চলমান পুরনো ডিপ্লয়মেন্টে তা সাথে সাথে কার্যকর হয় না:
1. আগে নিশ্চিত করুন সর্বশেষ কোড GitHub রিপোজিটরিতে push করা হয়েছে।
2. প্রজেক্টের **Deployments** ট্যাবে যান।
3. সর্বশেষ Production deployment-এর ডান পাশের **`...`** মেনুতে ক্লিক করে **Redeploy** সিলেক্ট করুন (অথবা GitHub push-এর পর স্বয়ংক্রিয় Production deployment শেষ হওয়া পর্যন্ত অপেক্ষা করুন)।
4. বিল্ড লগে দেখুন `npx prisma generate && npm run build && npm run build:vercel` সফল হয়েছে এবং কোন `DATABASE_URL` / `SESSION_SECRET` / `KEY_ENCRYPTION_KEY` সংক্রান্ত startup error নেই।

### ধাপ ৪: কোনো Secret না দেখিয়েই Backend ঠিকমতো কাজ করছে কিনা যাচাই করুন
ডিপ্লয়মেন্ট `Ready` হলে ব্রাউজার বা টার্মিনালে নিচের পাবলিক স্বাস্থ্য/ডিসকভারি এন্ডপয়েন্টগুলো যাচাই করুন:

```bash
curl -sS https://accounts.opastar.com/api/v1/health
curl -sS https://accounts.opastar.com/.well-known/openid-configuration
curl -sS https://accounts.opastar.com/oauth/jwks
```

**সফল হলে কী দেখবেন:**
- `/api/v1/health` রেসপন্সে `"status": "ok"`, `"databaseConfigured": true`, `"databaseConnected": true`, `"emailDeliveryConfigured": true`, `"emailTransport": "resend"` দেখাবে (কোনো পাসওয়ার্ড বা কানেকশন স্ট্রিং প্রিন্ট করবে না)।
- `/.well-known/openid-configuration` JSON ডকুমেন্ট রিটার্ন করবে যেখানে `"issuer": "https://accounts.opastar.com"` থাকবে।
- `/oauth/jwks` বৈধ `keys` অ্যারেসহ `200 OK` দেবে।

---

## 6. Post-Deploy Clean Database, Owner Bootstrap & First-Party Seeding Sequence

Execute these commands locally against the **Opastar Accounts Neon Production direct connection URL** (replace `<OPASTAR_DB_NAME>` with the actual Neon database name):

1. **Clean Schema Setup & All 4 Prisma Migrations:**
   ```bash
   DATABASE_URL="<neon_direct_production_url>" \
     npm run db:clean-setup -- --confirm-clean-reset --target-db=<OPASTAR_DB_NAME>
   ```
   *(This script drops ONLY `SCHEMA "public"` inside the verified database, runs `npx prisma migrate deploy`, verifies all 4 migrations, 24 tables, 17 enums, indexes, CHECK constraints, and birth-date/gender triggers, and strictly blocks `opastar_web`, `kespend`, or `notes_app` databases.)*

2. **Verify Schema Independently (Read-Only):**
   ```bash
   DATABASE_URL="<neon_direct_production_url>" npm run db:verify
   ```

3. **Register & Harden the Sole Owner Account in Browser:**
   - Open `https://accounts.opastar.com/register` -> register the sole Owner account (`>= 13` years DOB, gender, username, recovery email, strong password).
   - Verify the recovery email via the 6-digit OTP or verification link delivered by Resend.
   - Open `https://accounts.opastar.com/account/security` -> enroll and confirm **TOTP Authenticator MFA**.

4. **Retrieve Verified Owner UUID & Complete Bootstrap:**
   ```bash
   DATABASE_URL="<neon_direct_production_url>" \
     npm run owner:verify-bootstrap -- --print-candidate-uuid
   ```
   - Copy the printed `users.id` UUID -> add `OPASTAR_OWNER_USER_ID` in **Vercel -> Settings -> Environment Variables (Production, Sensitive)** -> **Redeploy** Vercel Production.
   - Sign in again, re-authenticate password + TOTP MFA, and open `https://accounts.opastar.com/developer` -> `DeveloperService` automatically records the `developer_owners` bootstrap row.

5. **Seed First-Party Ecosystem Clients (Idempotent):**
   ```bash
   DATABASE_URL="<neon_direct_production_url>" npm run oauth:seed-clients
   ```
   - Registers/preserves `accounts-portal` (public), `opastar-web` (confidential), `kespend` (confidential), and `notes-app` (confidential, `coming_soon`).
   - Then open `https://accounts.opastar.com/developer/apps` as Owner to generate versioned client secrets for `opastar-web` and `kespend` (copied once into those apps' own backend environments).
