import 'reflect-metadata';
import { seedTasks } from './catalog/seed-tasks';
import { PrismaClient } from './generated/prisma/client';
import { PrismaService } from './prisma/prisma.service';
import { normalizeEmail } from './users/users.service';

export interface SeedEnv {
  /** Email of the first admin (spec 002/R10). The user registers first, then the seed gives them the ADMIN role. */
  ADMIN_EMAIL?: string;
}

/**
 * Adds the missing seed tasks (spec 002/R4) and gives the user with
 * ADMIN_EMAIL the ADMIN role (spec 002/R10). Safe to run many times.
 * No endpoint makes the first admin.
 */
export async function runSeed(prisma: PrismaClient, env: SeedEnv): Promise<void> {
  const added = await seedTasks(prisma);
  console.log(`Seed: ${added} task(s) added.`);
  if (!env.ADMIN_EMAIL) return;
  const { count } = await prisma.user.updateMany({
    where: { email: normalizeEmail(env.ADMIN_EMAIL) },
    data: { role: 'ADMIN' },
  });
  console.log(
    count > 0
      ? 'Seed: the ADMIN_EMAIL user has the ADMIN role.'
      : 'Seed: no user with ADMIN_EMAIL yet. Register that email, then run the seed again.',
  );
}

/** `pnpm --filter api seed` after a build. */
async function main(): Promise<void> {
  const prisma = new PrismaService();
  try {
    await runSeed(prisma, { ADMIN_EMAIL: process.env.ADMIN_EMAIL });
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
