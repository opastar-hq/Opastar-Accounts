# Opastar Central Identity — Portability & Self-Hosting Migration Strategy

## Core Portability Principles
- **Zero Vendor Lock-In:** Application code uses standard Node.js, Express, TypeScript, Prisma ORM, and `pg` (`@prisma/adapter-pg`). No Neon-specific or BaaS-specific drivers exist in business logic.
- **Logical Database Separation:** `opastar_identity` stores all central identity tables. Future product databases (`kespend_app`, `notes_app`) live in separate databases with dedicated least-privilege roles and zero cross-database foreign keys.

---

## Migration Stages

### Stage 1: Initial Development (Neon PostgreSQL + Resend)
1. Configure `DATABASE_URL` pointing to Neon PostgreSQL (`opastar_identity`).
2. Apply version-controlled migrations (`npm run db:deploy`).
3. Configure `RESEND_API_KEY` and `RESEND_FROM_EMAIL` (`EMAIL_TRANSPORT=resend`).

### Stage 2: Independent Ubuntu VPS / Docker Compose
1. Provision PostgreSQL 16 and create `opastar_identity`, `opastar_identity_migrator`, and `opastar_identity_app` using `deploy/postgres/init-roles.sql`.
2. Export & restore cleanly via `pg_dump -Fc` and `pg_restore --no-owner`.
3. Run behind Nginx TLS (`deploy/nginx/accounts.opastar.com.conf`) or `docker compose up -d --build`.

### Stage 3: Private Data Center & Independent SMTP
1. Point `DATABASE_URL` to dedicated PostgreSQL 16 primary/replica cluster.
2. Switch `EMAIL_TRANSPORT=smtp` with `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`—zero changes to authentication or OTP workflows.
3. Add product databases (`kespend_app`) on the same or separate database hosts referencing only `opastar_user_id` (`sub` UUID).
