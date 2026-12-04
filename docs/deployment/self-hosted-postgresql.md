# Self-Hosted Deployment Guide (PostgreSQL 16 + Docker + Ubuntu VPS / Data Center)

This guide covers deploying **Opastar Central Identity (`accounts.opastar.com`)** with PostgreSQL 16 across Neon (initial dev), Docker Compose, Ubuntu VPS, or a private data center.

## 1. Environment Variables

Copy `.env.example` to `.env` and populate persistent 256-bit secrets:

```bash
openssl rand -hex 32   # Generate distinct values for SESSION_SECRET, OTP_HASH_SECRET, KEY_ENCRYPTION_KEY
```

In `NODE_ENV=production`, startup **fails closed** if `DATABASE_URL`, `SESSION_SECRET`, `OTP_HASH_SECRET`, or `KEY_ENCRYPTION_KEY` is missing.

## 2. Database & Least-Privilege Roles (`opastar_identity`)

Provision `opastar_identity` with separate `opastar_identity_migrator` (DDL) and `opastar_identity_app` (DML runtime) roles:

```bash
psql -U postgres -f deploy/postgres/init-roles.sql
```

## 3. Running with Docker Compose (PostgreSQL 16 + App)

```bash
docker compose up -d --build
```

The app container runs `npx prisma migrate deploy` against `opastar_identity` and starts `node server.ts` on `127.0.0.1:3000`.

## 4. Running Directly on Ubuntu VPS / Private Data Center

```bash
npm ci
npx prisma generate
npx prisma migrate deploy
npm run build
npm run start
```

## 5. Backup and Restoration (`pg_dump` / `pg_restore`)

### Encrypted/Compressed Backup
```bash
pg_dump "$DATABASE_URL" -Fc --no-owner --no-acl -f "opastar_identity_$(date -u +%Y%m%dT%H%M%SZ).dump"
```

### Verification Restore Drill
```bash
pg_restore --dbname="$TARGET_DATABASE_URL" --clean --if-exists --no-owner --no-acl opastar_identity_YYYYMMDDTHHMMSSZ.dump
```

Always test restores into a staging database quarterly and verify row counts on `users`, `usernames`, `user_emails`, `oauth_clients`, and `oidc_signing_keys`.

## 6. Nginx & TLS

Place `deploy/nginx/accounts.opastar.com.conf` into `/etc/nginx/sites-available/accounts.opastar.com`, configure TLS certificates, and reload Nginx:

```bash
sudo nginx -t && sudo systemctl reload nginx
```
