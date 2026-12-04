# Opastar Account (`accounts.opastar.com`)

The central identity and account management portal for **Opastar** (`opastar.com`). Opastar products—including **kespend** (`kespend.opastar.com`) and upcoming ecosystem services—are designed around this unified account experience.

---

## Design System & Brand Alignment

- **Tokens (`src/design/tokens.css`)**: Tailwind CSS v4 with `@custom-variant dark (&:where(.dark, .dark *));` and Light & **Midnight Ocean** (`#031726`) Dark tokens matching `opastar.com`.
- **Theme Persistence**: Segmented `Light / Dark / Auto` switcher persisted solely under the non-sensitive `localStorage` key `opastar-theme`, paired with a pre-paint inline script in `index.html` to prevent theme flash.
- **Logo Handling (`src/design/components/Logo.tsx`)**: Renders the Opastar `S+O` PNG via `<img>` and applies the `#opastar-logo-dark` SVG filter in dark mode while preserving transparent alpha and the teal `O` ring.
- **Content & Legal Isolation**: UI copy lives in `src/content/content.en.ts` and policy documents live in `src/content/legalPolicies.ts`.

---

## Routes

### Public Auth & Recovery Screens
- `/signin` — Two-step email/username + password sign-in, passkey option, remember device
- `/register` — 6-step account registration flow (Name, DOB & Gender, `@opastar.com` Username, Recovery Email, 12–128 character Password + Confirm Password, Terms & Privacy consent)
- `/verify-email` — 6-digit `OtpInput` verification screen
- `/forgot-password` — Password recovery request screen
- `/recover-username` — Username recovery screen
- `/reset-password` — New password form + expired/invalid link recovery (`?expired=1`)
- `/mfa` — Two-step authenticator OTP & backup code challenge
- `/passkey` — WebAuthn passkey prompt
- `/signed-out` — Sign-out confirmation
- `/authorize` — OAuth consent screen
- `/locked`, `/session-expired`, `/error`, `*` — Dedicated status, error, and 404 pages

### Legal & Policy Pages
- `/terms` — Terms and Conditions (`Version 1.0 – Private Beta`)
- `/privacy` — Privacy Policy (`Version 1.0 – Private Beta`)
- `/acceptable-use` — Acceptable Use Policy (`Version 1.0 – Private Beta`)

### Account Portal Routes
- `/account`, `/account/profile`, `/account/security`, `/account/devices`, `/account/products`, `/account/privacy`, `/account/preferences`

> **Current Phase (Phase 3A Foundation):** `accounts.opastar.com` uses PostgreSQL 16 + Prisma (`opastar_identity`), versioned AES-256-GCM/EdDSA/Argon2id/HMAC-SHA256 security modules, persistent OTP and rate-limit stores, and a modular Resend/SMTP `EmailService`. Auth/session/OIDC endpoints will be activated in Phases 3B–3D.

---

## Local Development & Verification

```bash
npm install
npm run dev
```

Before committing or opening a pull request, verify secrets hygiene, TypeScript types, and the production bundle:

```bash
node .github/scripts/check-secrets.mjs
npm run lint
npm run build
```

---

## Security & Organization Standards

This repository follows the **`opastar-hq`** organization security baseline:

- **Secrets & Env Protection:** Copy `.env.example` to `.env.local` for local-only variables (never commit `.env*` or private keys, and never prefix private secrets with `VITE_`).
- **Vulnerability Reporting:** See [`SECURITY.md`](./SECURITY.md) for private reporting and coordinated disclosure.
- **Contribution Workflow:** See [`CONTRIBUTING.md`](./CONTRIBUTING.md) for branch, PR, and release rules.
- **Organization Standard:** See [`docs/ORGANIZATION_SECURITY_STANDARD.md`](./docs/ORGANIZATION_SECURITY_STANDARD.md) for access control, branch protection, CI/CD, and off-platform backup procedures across `opastar-web`, `opastar-accounts`, `opastar-design-system`, and future services.
