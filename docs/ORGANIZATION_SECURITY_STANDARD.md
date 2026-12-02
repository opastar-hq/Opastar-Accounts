# Opastar Organization Security, Secrets, Access, Backup & Git Standard

**Organization:** `opastar-hq`
**Target Repositories:** `opastar-web`, `opastar-accounts`, `opastar-design-system`, and all future Opastar applications and services.
**Phase:** Private Beta (5–10 users) & Scalable Production Foundation

---

## 1. Secret and Credential Protection

All sensitive credentials across `opastar-hq` repositories are strictly excluded from Git version control:

- **Prohibited in Git:** API keys, private API tokens, Firebase Admin SDK service-account JSON files, private keys (`.pem`, `.key`, `.p12`, `.pfx`), database passwords/connection strings, JWT signing secrets, OAuth client secrets, SMTP credentials, cloud credentials, payment gateway secret keys, encryption keys, production `.env` values, and private certificates.
- **Configuration Storage:**
  - Local development: `.env.local` (gitignored).
  - CI/CD pipelines: GitHub Actions Secrets / Environment Secrets.
  - Production hosting: Hosting provider's encrypted environment variable / secret manager.
- **Frontend Isolation:** Never prefix private or server-only credentials with `VITE_`, `NEXT_PUBLIC_`, or any client-exposed prefix. Only explicitly public, domain-restricted client identifiers may be exposed to browser bundles when needed.
- **Environment Separation & Rotation:** Maintain strictly separate credentials for `development`, `staging`, and `production`, grant least-privilege scopes, and rotate any exposed or compromised credential immediately.

---

## 2. Secret Leak Incident Response Playbook

Deleting a secret in a newer commit does **not** remove it from Git history. If a secret is ever committed or exposed:

1. **Stop further exposure:** Do not push additional commits containing the secret; disable affected workflows if needed.
2. **Revoke or rotate immediately:** Invalidate the exposed key/token/password at the provider before doing anything else.
3. **Audit access logs:** Check provider/cloud/auth logs for unauthorized usage during the exposure window.
4. **Remove from current source:** Replace hardcoded values with environment variable lookups and add missing patterns to `.gitignore`.
5. **Clean Git history:** Rewrite repository history with `git filter-repo` (never rely on simple `git rm` alone), force-push cleaned branches with maintainer coordination, and instruct collaborators to re-clone.
6. **Verify secure storage:** Confirm the newly rotated credential is stored exclusively in GitHub Secrets / hosting secret manager and re-run `node .github/scripts/check-secrets.mjs`.

---

## 3. Repository Access Control (`opastar-hq`)

Apply the **principle of least privilege** across all repositories:

| Role | Intended Assignment |
| --- | --- |
| **Organization Owner** | Trusted primary organization administrators only (keep minimal). |
| **Repository Admin** | Only maintainers who genuinely require settings/security administration. |
| **Maintain** | Trusted developers managing releases, tags, and day-to-day repo operations. |
| **Write** | Active developers contributing code via branches and pull requests. |
| **Triage** | Contributors managing issues, labels, and PR organization without push access. |
| **Read** | Reviewers or observers needing view-only access. |

### Mandatory Access Hygiene
- Keep all repositories **Private** unless an explicit public/open-source release is approved.
- Enforce **Two-Factor Authentication (2FA)** at the `opastar-hq` organization level.
- Use individual GitHub accounts—never share personal passwords or Personal Access Tokens (PATs).
- Audit organization members and repository collaborators quarterly; revoke access immediately upon offboarding.

---

## 4. Branch Protection & Code Review Policy (`main`)

Configure branch protection (or Repository Rulesets) on `main` in every repository:

- Require a **Pull Request** before merging into `main`.
- Require status checks to pass before merging (`Secret & Config Protection Check` and `Type-Check & Production Build`).
- **Multi-maintainer repositories:** Require at least **1 approving review**, dismiss stale approvals on new commits, and require conversation resolution.
- **Single-developer Private Beta stage:** Allow self-merged PRs when no second maintainer exists, while still requiring PR history, passing CI checks, **no force pushes**, and **no branch deletion** so maintenance is never blocked while safety remains enforced.

---

## 5. GitHub Actions & Deployment Security

- Set workflow default permissions to `permissions: contents: read`. Never grant `write-all` or unnecessary write scopes.
- Set `persist-credentials: false` on `actions/checkout`.
- Never print environment variables (`env`, `printenv`), secret values, or token prefixes in logs.
- Use `workflow_dispatch` / GitHub **Environments** (`staging`, `production`) with required manual reviewer approval for `production` deployments.
- Never auto-deploy unreviewed commits directly to production.
- Pin third-party GitHub Actions to trusted major release versions (or verified commit SHAs for external community actions) and keep them updated via `.github/dependabot.yml`.

---

## 6. Backup and Version History Strategy

GitHub alone is **not** a complete backup strategy. Every critical `opastar-hq` repository should follow:

1. **Git Version History & Releases:**
   - Meaningful commit messages tracing architectural and security changes.
   - Annotated semantic release tags (e.g., `v1.0.0`) and **GitHub Releases** for approved milestones.
2. **Off-Platform Encrypted Backups:**
   - Schedule automated or regular `git bundle` / `--mirror` archives of critical repositories (`opastar-web`, `opastar-accounts`, `opastar-design-system`) to restricted, encrypted external storage (separate cloud bucket or encrypted offline volume).
   - Keep backup storage credentials completely separate from GitHub account credentials.
   - **Never** store production `.env` secrets, private keys, or unencrypted user PII inside source-code backups.
3. **Frequency & Restoration Drills:**
   - **Frequency:** Weekly automated mirror/bundle backup + immediate backup before major releases/migrations.
   - **Verification:** Test restoring a backup archive into a clean temporary directory (`git clone <archive>.bundle test-restore`) at least quarterly and confirm commit integrity (`git fsck --full`).

---

## 7. New Repository Setup Checklist

Run this checklist before creating or onboarding any new repository under `opastar-hq`:

- [ ] Repository visibility set to **Private** (unless public release explicitly approved).
- [ ] `.gitignore` includes `.env`, `.env.*`, `!.env.example`, keys/certs (`*.pem`, `*.key`, `.p12`, `.pfx`), credential JSONs (`service-account.json`, `firebase-adminsdk.json`, `credentials.json`), `secrets/`, `private/`, build outputs, and OS files.
- [ ] `.env.example` created with safe placeholder values only (no real secrets, no `VITE_` private prefixes).
- [ ] `SECURITY.md`, `CONTRIBUTING.md`, `README.md`, and `.github/pull_request_template.md` added.
- [ ] `.github/workflows/ci-security.yml` and `.github/scripts/check-secrets.mjs` configured with least-privilege `contents: read`.
- [ ] `.github/dependabot.yml` enabled for package ecosystem and GitHub Actions.
- [ ] GitHub UI protections manually enabled: Secret Scanning, Push Protection, Dependabot alerts & security updates, `main` branch protection, and organization 2FA.
- [ ] Repository added to the off-platform encrypted backup schedule.
- [ ] Environment separation (`development` / `staging` / `production`) configured in hosting provider & GitHub Environments.
