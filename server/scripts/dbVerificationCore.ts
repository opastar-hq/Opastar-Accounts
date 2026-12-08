export interface QueryablePool {
  query<T = Record<string, unknown>>(
    text: string,
    params?: unknown[]
  ): Promise<{ rows: T[] }>;
}

export const EXPECTED_MIGRATIONS = [
  '20261203000000_init',
  '20261203010000_phase3a_identity_foundation',
  '20261203020000_require_birth_date_and_gender',
  '20261205000000_add_developer_console',
  '20261208000000_add_domain_verification',
] as const;

export const EXPECTED_PUBLIC_TABLES = [
  'devices',
  'developer_audit_logs',
  'developer_owners',
  'login_history',
  'mfa_methods',
  'oauth_authorization_codes',
  'oauth_client_credentials',
  'oauth_clients',
  'oauth_refresh_tokens',
  'oidc_signing_keys',
  'otp_challenges',
  'passkeys',
  'password_credentials',
  'rate_limit_buckets',
  'recovery_tokens',
  'security_audit_logs',
  'sessions',
  'user_app_access',
  'user_consents',
  'user_emails',
  'user_security_settings',
  'usernames',
  'users',
  'verification_tokens',
] as const;

export const EXPECTED_ENUMS = [
  'AccountStatus',
  'AppAccessStatus',
  'AuditOutcome',
  'ConsentStatus',
  'DataExportStatus',
  'DeviceKind',
  'EmailType',
  'GenderType',
  'LoginOutcome',
  'MfaMethodType',
  'OAuthClientStatus',
  'OAuthClientType',
  'OtpPurpose',
  'RecoveryTokenPurpose',
  'SigningKeyStatus',
  'UsernameStatus',
  'VerificationTokenPurpose',
] as const;

export const EXPECTED_CUSTOM_INDEXES = [
  'uq_user_emails_email_lower',
  'uq_user_emails_primary_per_user',
  'uq_users_opastar_email_lower',
  'uq_usernames_username_lower',
  'oauth_client_credentials_key_id_key',
  'oauth_client_credentials_client_id_revoked_at_idx',
  'developer_audit_logs_actor_user_id_created_at_idx',
  'developer_audit_logs_target_client_id_created_at_idx',
  'developer_audit_logs_action_created_at_idx',
] as const;

export const EXPECTED_CHECK_CONSTRAINTS = [
  'chk_users_opastar_email_lower',
  'chk_usernames_username_lower',
  'chk_user_emails_email_lower',
  'chk_oauth_clients_redirect_uris_nonempty',
  'chk_oauth_clients_public_requires_pkce',
  'chk_oauth_auth_codes_pkce_s256',
] as const;

export const BLOCKED_OTHER_PRODUCT_DATABASES = new Set([
  'opastar_web',
  'kespend',
  'kespend_app',
  'notes_app',
  'opastar_notes',
]);

export interface DatabaseSchemaVerificationReport {
  passed: boolean;
  databaseName: string;
  currentSchema: string;
  currentRole: string;
  canCreateInPublic: boolean;
  hasMigrationsTable: boolean;
  recordedMigrations: string[];
  missingMigrations: string[];
  failedOrRolledBackMigrations: string[];
  missingTables: string[];
  missingEnums: string[];
  verificationTokenHasEmailAdd: boolean;
  missingCustomIndexes: string[];
  missingCheckConstraints: string[];
  hasDemographicsFunction: boolean;
  hasDemographicsTrigger: boolean;
  usersBirthDateNullable: boolean;
  usersGenderNullable: boolean;
  counts: {
    users: number;
    developerOwners: number;
    oauthClients: number;
    oauthClientCredentials: number;
    developerAuditLogs: number;
  };
  issues: string[];
}

export function validateCleanResetGuardrails(params: {
  argv: string[];
  actualDatabaseName: string;
}): { allowed: boolean; targetDbArg: string; reason?: string } {
  const hasConfirmFlag = params.argv.includes('--confirm-clean-reset');
  const targetFlag = params.argv.find((arg) => arg.startsWith('--target-db='));
  const targetDbArg = targetFlag ? targetFlag.slice('--target-db='.length).trim() : '';

  if (!hasConfirmFlag) {
    return {
      allowed: false,
      targetDbArg,
      reason: 'Missing explicit --confirm-clean-reset confirmation flag.',
    };
  }

  if (!targetDbArg) {
    return {
      allowed: false,
      targetDbArg,
      reason: 'Missing required --target-db=<database_name> verification flag.',
    };
  }

  const normalizedActual = params.actualDatabaseName.trim();
  if (!normalizedActual) {
    return {
      allowed: false,
      targetDbArg,
      reason: 'Unable to determine target PostgreSQL database name.',
    };
  }

  if (BLOCKED_OTHER_PRODUCT_DATABASES.has(normalizedActual.toLowerCase())) {
    return {
      allowed: false,
      targetDbArg,
      reason: `Refusing destructive reset: "${normalizedActual}" belongs to another Opastar product database.`,
    };
  }

  if (normalizedActual !== targetDbArg) {
    return {
      allowed: false,
      targetDbArg,
      reason: `Target database mismatch: connected database is "${normalizedActual}", expected "${targetDbArg}".`,
    };
  }

  return {
    allowed: true,
    targetDbArg,
  };
}

export async function inspectDatabaseSchema(
  pool: QueryablePool
): Promise<DatabaseSchemaVerificationReport> {
  const issues: string[] = [];

  const metaRes = await pool.query<{
    db_name: string;
    schema_name: string;
    role_name: string;
    can_create: boolean;
  }>(`
    SELECT
      current_database() AS db_name,
      current_schema() AS schema_name,
      current_user AS role_name,
      has_schema_privilege(current_user, 'public', 'CREATE') AS can_create;
  `);
  const meta = metaRes.rows[0] ?? {
    db_name: '',
    schema_name: '',
    role_name: '',
    can_create: false,
  };

  const migTableRes = await pool.query<{ exists: boolean }>(`
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = '_prisma_migrations'
    ) AS exists;
  `);
  const hasMigrationsTable = Boolean(migTableRes.rows[0]?.exists);

  let recordedMigrations: string[] = [];
  let failedOrRolledBackMigrations: string[] = [];
  if (hasMigrationsTable) {
    const migRows = await pool.query<{
      migration_name: string;
      finished_at: string | null;
      rolled_back_at: string | null;
    }>(`
      SELECT migration_name, finished_at, rolled_back_at
      FROM public._prisma_migrations
      ORDER BY started_at ASC;
    `);
    recordedMigrations = migRows.rows
      .filter((r) => r.finished_at !== null && r.rolled_back_at === null)
      .map((r) => r.migration_name);
    failedOrRolledBackMigrations = migRows.rows
      .filter((r) => r.finished_at === null || r.rolled_back_at !== null)
      .map((r) => r.migration_name);
  } else {
    issues.push('Missing _prisma_migrations table in public schema.');
  }

  const missingMigrations = EXPECTED_MIGRATIONS.filter(
    (m) => !recordedMigrations.includes(m)
  );
  if (missingMigrations.length > 0) {
    issues.push(`Missing applied Prisma migrations: ${missingMigrations.join(', ')}`);
  }
  if (failedOrRolledBackMigrations.length > 0) {
    issues.push(
      `Incomplete or rolled-back Prisma migrations detected: ${failedOrRolledBackMigrations.join(', ')}`
    );
  }

  const tablesRes = await pool.query<{ table_name: string }>(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public';
  `);
  const tableSet = new Set(tablesRes.rows.map((r) => r.table_name));
  const missingTables = EXPECTED_PUBLIC_TABLES.filter((t) => !tableSet.has(t));
  if (missingTables.length > 0) {
    issues.push(`Missing public tables: ${missingTables.join(', ')}`);
  }

  const enumsRes = await pool.query<{ enum_name: string; vals: string }>(`
    SELECT t.typname AS enum_name, string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) AS vals
    FROM pg_type t
    JOIN pg_enum e ON e.enumtypid = t.oid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public'
    GROUP BY t.typname;
  `);
  const enumMap = new Map(enumsRes.rows.map((r) => [r.enum_name, r.vals.split(',')]));
  const missingEnums = EXPECTED_ENUMS.filter((e) => !enumMap.has(e));
  if (missingEnums.length > 0) {
    issues.push(`Missing PostgreSQL enums: ${missingEnums.join(', ')}`);
  }
  const verificationTokenHasEmailAdd = Boolean(
    enumMap.get('VerificationTokenPurpose')?.includes('email_add')
  );
  if (!verificationTokenHasEmailAdd) {
    issues.push('Enum VerificationTokenPurpose is missing "email_add" value.');
  }

  const idxRes = await pool.query<{ indexname: string }>(`
    SELECT indexname
    FROM pg_indexes
    WHERE schemaname = 'public';
  `);
  const indexSet = new Set(idxRes.rows.map((r) => r.indexname));
  const missingCustomIndexes = EXPECTED_CUSTOM_INDEXES.filter((i) => !indexSet.has(i));
  if (missingCustomIndexes.length > 0) {
    issues.push(`Missing required indexes: ${missingCustomIndexes.join(', ')}`);
  }

  const chkRes = await pool.query<{ conname: string }>(`
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_namespace nsp ON nsp.oid = con.connamespace
    WHERE nsp.nspname = 'public' AND con.contype = 'c';
  `);
  const chkSet = new Set(chkRes.rows.map((r) => r.conname));
  const missingCheckConstraints = EXPECTED_CHECK_CONSTRAINTS.filter((c) => !chkSet.has(c));
  if (missingCheckConstraints.length > 0) {
    issues.push(`Missing CHECK constraints: ${missingCheckConstraints.join(', ')}`);
  }

  const fnRes = await pool.query<{ exists: boolean }>(`
    SELECT EXISTS (
      SELECT 1
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = 'opastar_enforce_new_user_demographics'
    ) AS exists;
  `);
  const hasDemographicsFunction = Boolean(fnRes.rows[0]?.exists);
  if (!hasDemographicsFunction) {
    issues.push('Missing function opastar_enforce_new_user_demographics().');
  }

  const trgRes = await pool.query<{ exists: boolean }>(`
    SELECT EXISTS (
      SELECT 1
      FROM pg_trigger tg
      JOIN pg_class rel ON rel.oid = tg.tgrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
      WHERE nsp.nspname = 'public'
        AND rel.relname = 'users'
        AND tg.tgname = 'trg_users_require_demographics_on_new_rows'
        AND NOT tg.tgisinternal
    ) AS exists;
  `);
  const hasDemographicsTrigger = Boolean(trgRes.rows[0]?.exists);
  if (!hasDemographicsTrigger) {
    issues.push('Missing trigger trg_users_require_demographics_on_new_rows on users.');
  }

  const userNullRes = await pool.query<{ column_name: string; is_nullable: string }>(`
    SELECT column_name, is_nullable
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'users'
      AND column_name IN ('birth_date', 'gender');
  `);
  const birthCol = userNullRes.rows.find((c) => c.column_name === 'birth_date');
  const genderCol = userNullRes.rows.find((c) => c.column_name === 'gender');
  const usersBirthDateNullable = birthCol?.is_nullable === 'YES';
  const usersGenderNullable = genderCol?.is_nullable === 'YES';
  if (!usersBirthDateNullable || !usersGenderNullable) {
    issues.push('users.birth_date and users.gender must be nullable in PostgreSQL.');
  }

  let counts = {
    users: 0,
    developerOwners: 0,
    oauthClients: 0,
    oauthClientCredentials: 0,
    developerAuditLogs: 0,
  };

  if (missingTables.length === 0) {
    const countsRes = await pool.query<{
      users_cnt: number;
      owners_cnt: number;
      clients_cnt: number;
      creds_cnt: number;
      audit_cnt: number;
    }>(`
      SELECT
        (SELECT COUNT(*)::int FROM public.users) AS users_cnt,
        (SELECT COUNT(*)::int FROM public.developer_owners) AS owners_cnt,
        (SELECT COUNT(*)::int FROM public.oauth_clients) AS clients_cnt,
        (SELECT COUNT(*)::int FROM public.oauth_client_credentials) AS creds_cnt,
        (SELECT COUNT(*)::int FROM public.developer_audit_logs) AS audit_cnt;
    `);
    const c = countsRes.rows[0];
    if (c) {
      counts = {
        users: c.users_cnt,
        developerOwners: c.owners_cnt,
        oauthClients: c.clients_cnt,
        oauthClientCredentials: c.creds_cnt,
        developerAuditLogs: c.audit_cnt,
      };
    }
  }

  return {
    passed: issues.length === 0,
    databaseName: meta.db_name,
    currentSchema: meta.schema_name,
    currentRole: meta.role_name,
    canCreateInPublic: Boolean(meta.can_create),
    hasMigrationsTable,
    recordedMigrations,
    missingMigrations: [...missingMigrations],
    failedOrRolledBackMigrations,
    missingTables: [...missingTables],
    missingEnums: [...missingEnums],
    verificationTokenHasEmailAdd,
    missingCustomIndexes: [...missingCustomIndexes],
    missingCheckConstraints: [...missingCheckConstraints],
    hasDemographicsFunction,
    hasDemographicsTrigger,
    usersBirthDateNullable,
    usersGenderNullable,
    counts,
    issues,
  };
}
