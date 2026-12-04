# Opastar Central Identity — Authentication & Verification Flow

## 1. Account Registration (`RegisterPage.tsx` -> `/api/v1/auth/register`)
Account registration enforces server- and client-side validation across 6 steps:
1. First name + optional Last name
2. Required Birth Date (calendar-date validated, non-future, minimum age **13 years**) and required Gender (`female`, `male`, `rather_not_say`, or `custom` — never auto-defaulted)
3. Unique `@opastar.com` username (`^[a-z0-9]+(\.[a-z0-9]+)*$`, normalized lowercase)
4. Private Recovery Email (separate from `<username>@opastar.com` identity email)
5. Password (12–128 chars, hashed server-side with **Argon2id**)
6. Terms & Privacy Policy acceptance

Phone remains optional and omitted from registration. `birth_date`, `gender`, and `custom_gender` (when `gender = 'custom'`, up to 50 chars) are required for newly registered accounts via backend validation and database constraints (or a new-row trigger when legacy NULL rows are preserved without `CHECK NOT VALID`). These demographic fields are never exposed in public profiles or default OIDC claims, never shared with connected products by default, and excluded from diagnostic/audit logs.

## 2. Username & Identity Email Consistency
- `usernames.username` and `users.opastar_email` are kept synchronized inside atomic PostgreSQL transactions.
- Case-insensitive uniqueness is enforced at the database layer via normalized lowercase checks and `LOWER(...)` unique indexes.
- Changed usernames transition from `active` to `reserved` permanently to prevent impersonation.

## 3. Persistent OTP & Security Alerts (`EmailService`)
- `OtpSecurityStore` persists 6-digit `HMAC-SHA256` digests, attempt counters (5 max), resend cooldowns (60s), and 10-minute expiration windows in PostgreSQL `otp_challenges`.
- Emails are dispatched through `EmailService` -> `EmailTransport` (`ResendTransport` active via `RESEND_API_KEY`, replaceable with `SmtpTransport` without changing auth services).

## 4. Sessions, Step-Up Auth & OIDC SSO
- Central sessions live in PostgreSQL `sessions` linked to `devices`, authenticated via `HttpOnly`, `Secure`, `SameSite=Lax` HostOnly cookies on `accounts.opastar.com`.
- Sensitive actions require recent re-authentication (`sessions.last_reauth_at`).
- OIDC tokens use **EdDSA (Ed25519)** signed JWTs with `kid` headers and `AES-256-GCM` encrypted private keys stored in `oidc_signing_keys`.
- By default, OIDC `email` claims return the user's `<username>@opastar.com` identity email (never exposing the private recovery email without explicit authorized scope).
