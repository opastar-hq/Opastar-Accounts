# Security Policy — Opastar (`opastar-hq`)

Opastar takes the security of our applications, infrastructure, and user accounts seriously. This policy applies across repositories under the **`opastar-hq`** GitHub Organization, including `opastar-accounts`, `opastar-web`, `opastar-design-system`, and future services.

---

## Reporting a Security Vulnerability Privately

**Do not open a public GitHub issue, pull request, or public discussion for security vulnerabilities or suspected credential leaks.**

Please report potential security issues privately through either of these channels:

1. **Private Security Contact Email:** `[Insert Security Contact Email]`
2. **GitHub Private Vulnerability Reporting:** Use the **Report a vulnerability** button under the repository's **Security** tab (once enabled on GitHub by organization maintainers).

> **Important:** Until an official security contact email address is finalized, do not send sensitive exploit details to unverified addresses. Use `[Insert Security Contact Email]` as configured by Opastar maintainers or GitHub's Private Vulnerability Reporting feature.

---

## What to Include in a Security Report

To help us investigate and resolve issues quickly, please include:

- Affected repository, URL, or component (for example, `opastar-accounts` or `accounts.opastar.com`).
- A clear description of the vulnerability and potential impact.
- Step-by-step instructions or a minimal proof of concept to reproduce the issue safely.
- Any relevant browser, OS, environment, or configuration details.
- Suggested remediation or mitigations, if known.

Please avoid testing against production systems in a way that could disrupt availability, access other users' data, or modify accounts you do not own.

---

## How Security Issues Are Reviewed

1. **Receipt & Triage:** Maintainers review incoming private reports and confirm whether the behavior reproduces under our threat model.
2. **Acknowledgement:** We aim to acknowledge receipt promptly and keep the reporter updated as investigation progresses.
3. **Assessment & Fix:** Validated issues are prioritized by severity and patched in a private branch before release.
4. **Verification & Release:** Fixes are verified with automated checks and peer review prior to deployment.

---

## Reporting Exposed Credentials or Secrets

If you discover an accidentally committed API key, token, service-account JSON, private certificate, database connection string, or `.env` file in any Opastar repository:

1. **Report it privately immediately** via `[Insert Security Contact Email]` or private maintainer outreach.
2. Include the repository name, file path, and commit identifier.
3. **Do not paste or repost the live secret value** in public issues, screenshots, or chat logs.

Maintainers will immediately revoke/rotate the affected credential, audit access logs where available, remove the secret from the repository, and perform Git history cleanup if required.

---

## Coordinated Disclosure

We ask all researchers and contributors to follow **responsible, coordinated disclosure**:

- Give Opastar maintainers a reasonable opportunity to investigate, patch, and deploy fixes before publishing technical details or exploit code.
- Do not publicly disclose vulnerabilities, exposed secrets, or unpatched attack paths prior to maintainer coordination.
