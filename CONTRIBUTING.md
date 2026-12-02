# Contributing to Opastar (`opastar-hq`)

Thank you for contributing to Opastar. Every repository under the **`opastar-hq`** organization follows strict security, credential hygiene, and version-control practices designed for our Private Beta and long-term platform scale.

---

## 1. Secret & Environment Variable Rules

Never commit, upload, or hardcode sensitive data in source code, configuration files, documentation, or test fixtures, including:

- API keys, private tokens, JWT signing secrets, or OAuth client secrets
- Firebase Admin SDK service-account JSONs or private keys (`.pem`, `.key`, `.p12`, `.pfx`)
- Database connection strings, passwords, SMTP credentials, or payment keys
- Production `.env` files or personal authentication credentials

### Required Practices
- Copy `.env.example` to `.env.local` for local-only development variables (never commit `.env*`).
- Keep `.env.example` tracked with **safe placeholder values only**.
- Never expose server-only credentials to frontend bundles (`VITE_*`, `NEXT_PUBLIC_*`, or client source code).
- Use separate credentials for `development`, `staging`, and `production`.
- Never print secrets, tokens, or `process.env` dumps in build logs, scripts, or CI workflows.

---

## 2. Branching & Pull Request Workflow

- Never push directly to `main` when branch protection is active; create a focused branch (for example, `feat/legal-pages`, `fix/username-validation`, or `chore/security-hardening`).
- Keep commits small, meaningful, and descriptive so changes remain auditable in Git history.
- Complete every item in `.github/pull_request_template.md` before requesting review.
- Resolve all review conversations and verify all CI checks pass before merging.

---

## 3. Local Verification Before Opening a PR

Run all repository checks locally before pushing:

```bash
node .github/scripts/check-secrets.mjs
npm run lint
npm run build
```

All three commands must pass with zero errors.

---

## 4. Versioning & Releases

- Approved production milestones are tagged using semantic versioning (for example, `v1.0.0`).
- Create corresponding **GitHub Releases** with concise, clear release notes for traceability.

---

## 5. Security Issues

If you notice a vulnerability or an exposed credential, follow [`SECURITY.md`](./SECURITY.md) and report it privately—never open a public issue.
