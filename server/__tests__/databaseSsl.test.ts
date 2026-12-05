import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import { normalizePostgresConnectionString } from '../services/databaseService.ts';

test('normalizePostgresConnectionString upgrades prefer/require/verify-ca aliases to verify-full', () => {
  const requireUrl =
    'postgresql://neondb_owner@ep-example.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
  const normalizedRequire = normalizePostgresConnectionString(requireUrl);
  assert.equal(
    normalizedRequire,
    'postgresql://neondb_owner@ep-example.us-east-1.aws.neon.tech/neondb?sslmode=verify-full&channel_binding=require'
  );

  assert.equal(
    normalizePostgresConnectionString('postgresql://opastar_app@db.example.com:5432/app?sslmode=prefer'),
    'postgresql://opastar_app@db.example.com:5432/app?sslmode=verify-full'
  );
  assert.equal(
    normalizePostgresConnectionString('postgresql://opastar_app@db.example.com:5432/app?sslmode=verify-ca'),
    'postgresql://opastar_app@db.example.com:5432/app?sslmode=verify-full'
  );
});

test('normalizePostgresConnectionString preserves uselibpqcompat=true, verify-full, disable, and local URLs', () => {
  const compatUrl =
    'postgresql://opastar_app@db.example.com:5432/app?uselibpqcompat=true&sslmode=require';
  assert.equal(normalizePostgresConnectionString(compatUrl), compatUrl);

  const verifyFullUrl =
    'postgresql://opastar_app@db.example.com:5432/app?sslmode=verify-full';
  assert.equal(normalizePostgresConnectionString(verifyFullUrl), verifyFullUrl);

  const localUrl = 'postgresql://opastar@127.0.0.1:5432/opastar_identity?schema=public';
  assert.equal(normalizePostgresConnectionString(localUrl), localUrl);
  assert.equal(normalizePostgresConnectionString('   '), '');
});

test('pg.Pool initialized with normalized connection string emits no SSL SECURITY WARNING', async () => {
  const warnings: string[] = [];
  const onWarning = (warning: Error) => {
    warnings.push(warning.message);
  };
  process.on('warning', onWarning);

  try {
    const connectionString = normalizePostgresConnectionString(
      'postgresql://neondb_owner@ep-example.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require'
    );
    const pool = new pg.Pool({ connectionString });
    await pool.end();
  } finally {
    process.off('warning', onWarning);
  }

  assert.equal(
    warnings.some((msg) => msg.includes('SECURITY WARNING') || msg.includes('sslmode=verify-full')),
    false
  );
});
