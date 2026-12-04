# Opastar Central Identity — Security Architecture

## Core Security Controls
1. **No Client Secrets:** `DATABASE_URL`, `SESSION_SECRET`, `OTP_HASH_SECRET`, `KEY_ENCRYPTION_KEY`, `RESEND_API_KEY`, OAuth confidential client secrets, and OIDC private signing keys live strictly on the Express backend and are never prefixed with `VITE_`.
2. **Fail-Closed Production Startup:** `loadServerConfig()` aborts immediately in `NODE_ENV=production` if database URL or 256-bit cryptographic secrets are missing.
3. **Cryptographic Protection:**
   - Passwords & backup codes: `Argon2id` (`memoryCost: 65536`, `timeCost: 3`).
   - Session tokens, OTPs, verification tokens, recovery tokens, auth codes, refresh tokens: keyed `HMAC-SHA256` digests + constant-time `timingSafeEqual`.
   - OIDC Ed25519 private keys & TOTP secrets: versioned `AES-256-GCM` (`enc:<version>:<iv>:<tag>:<ciphertext>`) with AAD binding and rotation support.
4. **Strict CSRF & Origin Policy:**
   - Credentialed API mutations validate `Origin` strictly against `ALLOWED_ORIGINS` (request headers such as `X-Requested-With` never override a mismatched `Origin`).
   - `/oauth/token` and `/oauth/revoke` accept standard `application/x-www-form-urlencoded` alongside `application/json`.
5. **Persistent Rate Limiting & OTP State:**
   - Both OTP challenges (`otp_challenges`) and sliding-window rate limits (`rate_limit_buckets`) persist in PostgreSQL across server restarts and multiple instances.
6. **Least-Privilege Database Roles:**
   - Runtime `DATABASE_URL` uses `opastar_identity_app` (DML only: `SELECT, INSERT, UPDATE, DELETE`); schema DDL runs under `opastar_identity_migrator`.
