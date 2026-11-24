import 'reflect-metadata';
import { seedTasks } from './catalog/seed-tasks';
import { PrismaService } from './prisma/prisma.service';

/** `pnpm --filter api seed` after a build. Safe to run many times (spec 002/R4). */
async function main(): Promise<void> {
  const prisma = new PrismaService();
  try {
    const added = await seedTasks(prisma);
    console.log(`Seed: ${added} task(s) added.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
