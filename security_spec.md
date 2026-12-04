# Opastar Central Identity — Security Invariants (`opastar_identity`)

## 1. Data & Identity Invariants
1. **Immutable Global UUID:** `users.id` (`opastar_user_id`) is immutable and serves as the canonical OIDC `sub` across all Opastar products.
2. **Case-Insensitive Uniqueness:** `usernames.username`, `users.opastar_email`, and `user_emails.email` enforce lowercase normalization (`CHECK col = LOWER(col)`) and functional `LOWER(...)` unique indexes.
3. **Username Impersonation Prevention:** Username changes transition previous usernames to `status = 'reserved'` permanently.
4. **No Plaintext Credentials or Tokens:** Passwords and backup codes use Argon2id; sessions, verification tokens, recovery tokens, OTPs, authorization codes, and refresh tokens store keyed HMAC-SHA256 hashes only; TOTP seeds and OIDC private keys use versioned AES-256-GCM authenticated encryption.
5. **Strict OAuth & PKCE Policy:**
   - Zero wildcard redirect URIs (`oauth_clients` rejects wildcards and requires exact HTTPS callbacks).
   - Public clients (`accounts-portal`) enforce `PKCE S256`.
   - Confidential BFF clients (`opastar-web`, `kespend`) keep client secrets and OAuth tokens strictly server-side.
   - Refresh tokens rotate on every use with `family_id` reuse detection and family revocation.
6. **Separate Product Access & Consent:** `user_app_access` (product enablement/suspension) and `user_consents` (user-granted OAuth scopes) remain distinct tables.
7. **Registration Demographics & Privacy Isolation:** `birth_date` (age $\ge$ 13, valid non-future calendar date), `gender`, and `custom_gender` (up to 50 validated chars when `gender = 'custom'`) are required for newly registered accounts with no auto-default gender. Legacy rows with `NULL` values are preserved without fabrication and without `CHECK NOT VALID` constraints that would block unrelated updates (enforcing `SET NOT NULL` only when 0 legacy NULLs exist, or an insert/demotion trigger otherwise). Demographic fields are strictly excluded from public profiles, default OIDC claims, connected apps, and logs. `phone` remains optional.
8. **Product Isolation:** Zero cross-database foreign keys or joins; product databases reference `opastar_user_id` exclusively.
