import 'dotenv/config';
import { DatabaseService } from '../services/databaseService.ts';

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error('[owner:verify] Error: DATABASE_URL environment variable is missing.');
    process.exit(1);
  }

  const configuredOwnerId = process.env.OPASTAR_OWNER_USER_ID?.trim() || '';
  const printCandidateUuid = process.argv.includes('--print-candidate-uuid');

  const db = new DatabaseService(databaseUrl);
  const prisma = db.getClient();

  try {
    const totalUsers = await prisma.user.count();
    console.log(`[owner:verify] Total accounts in users table: ${totalUsers}`);

    if (configuredOwnerId) {
      const targetUser = await prisma.user.findUnique({
        where: { id: configuredOwnerId },
        select: {
          id: true,
          status: true,
          emails: {
            where: { isPrimary: true },
            take: 1,
            select: { verifiedAt: true },
          },
          mfaMethods: {
            where: { methodType: 'totp', isEnabled: true },
            take: 1,
            select: { id: true },
          },
          developerOwner: {
            select: { grantedAt: true, grantedBy: true },
          },
        },
      });

      if (!targetUser) {
        console.error('[owner:verify] OPASTAR_OWNER_USER_ID does not match any user in database.');
        await db.disconnect();
        process.exit(1);
      }

      const emailVerified = Boolean(targetUser.emails[0]?.verifiedAt);
      const totpEnabled = targetUser.mfaMethods.length > 0;
      const isBootstrapped = Boolean(targetUser.developerOwner);

      console.log(`[owner:verify] OPASTAR_OWNER_USER_ID status=${targetUser.status}, emailVerified=${emailVerified}, totpEnabled=${totpEnabled}, developerOwnerRow=${isBootstrapped}`);

      if (targetUser.status !== 'active' || !emailVerified || !totpEnabled) {
        console.error('[owner:verify] Owner prerequisites NOT satisfied yet (requires active account, verified primary email, and enabled TOTP MFA).');
        await db.disconnect();
        process.exit(1);
      }

      console.log('[owner:verify] Owner bootstrap configuration is READY.');
      await db.disconnect();
      process.exit(0);
    }

    if (totalUsers === 0) {
      console.log('[owner:verify] No user registered yet. Register the first Owner account, verify email, enable TOTP MFA, then re-run this check.');
      await db.disconnect();
      process.exit(0);
    }

    const activeUsers = await prisma.user.findMany({
      where: { status: 'active' },
      orderBy: { createdAt: 'asc' },
      take: 2,
      select: {
        id: true,
        status: true,
        emails: {
          where: { isPrimary: true },
          take: 1,
          select: { verifiedAt: true },
        },
        mfaMethods: {
          where: { methodType: 'totp', isEnabled: true },
          take: 1,
          select: { id: true },
        },
        developerOwner: {
          select: { userId: true },
        },
      },
    });

    const firstUser = activeUsers[0];
    if (!firstUser) {
      console.log('[owner:verify] No active user account found.');
      await db.disconnect();
      process.exit(1);
    }

    const emailVerified = Boolean(firstUser.emails[0]?.verifiedAt);
    const totpEnabled = firstUser.mfaMethods.length > 0;
    console.log(
      `[owner:verify] OPASTAR_OWNER_USER_ID is not set in env. Earliest active account: emailVerified=${emailVerified}, totpEnabled=${totpEnabled}, developerOwnerRow=${Boolean(firstUser.developerOwner)}`
    );

    if (printCandidateUuid && activeUsers.length === 1 && emailVerified && totpEnabled) {
      console.log(`[owner:verify] Verified single-account Owner UUID: ${firstUser.id}`);
    } else if (printCandidateUuid) {
      console.log(
        '[owner:verify] Refusing to emit candidate UUID automatically: ensure exactly 1 active account exists with verified email and active TOTP MFA.'
      );
    }

    await db.disconnect();
    process.exit(0);
  } catch (err) {
    await db.disconnect().catch(() => {});
    console.error('[owner:verify] Failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

main();
