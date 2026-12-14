import { prisma } from '../src/db/prisma';
import { hashPassword } from '../src/lib/crypto';
import { ensureIntegrityRuleConfig } from '../src/services/integrity.service';
import { DEMO_ACCOUNTS } from '../src/services/sample-exam.service';

async function seed() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run development seed in production environment');
  }

  await ensureIntegrityRuleConfig();

  for (const account of DEMO_ACCOUNTS) {
    await prisma.user.upsert({
      where: { email: account.email },
      update: { name: account.name },
      create: {
        email: account.email,
        name: account.name,
        role: account.role,
        passwordHash: hashPassword(account.password)
      }
    });
  }

  console.log('Seeded local demo accounts and rule configuration.');
  console.log('WARNING: Local dev credentials only — change or remove before any non-local environment.');
}

seed()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
