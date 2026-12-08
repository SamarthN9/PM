import { Role } from '@prisma/client';
import { prisma } from '../src/db/prisma';
import { hashPassword } from '../src/lib/crypto';
import { ensureIntegrityRuleConfig } from '../src/services/integrity.service';

const SYNTHETIC_SEED_ACCOUNTS = [
  {
    email: 'admin@proctorx.local',
    name: 'ProctorX Local Admin',
    role: Role.ADMIN,
    password: 'AdminDevPass123!'
  },
  {
    email: 'candidate1@proctorx.local',
    name: 'Synthetic Candidate One',
    role: Role.CANDIDATE,
    password: 'CandidateDevPass123!'
  },
  {
    email: 'candidate2@proctorx.local',
    name: 'Synthetic Candidate Two',
    role: Role.CANDIDATE,
    password: 'CandidateDevPass123!'
  }
];

async function seed() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run development seed in production environment');
  }

  await ensureIntegrityRuleConfig();

  for (const account of SYNTHETIC_SEED_ACCOUNTS) {
    await prisma.user.upsert({
      where: { email: account.email },
      update: {},
      create: {
        email: account.email,
        name: account.name,
        role: account.role,
        passwordHash: hashPassword(account.password)
      }
    });
  }

  console.log('Seeded synthetic local development accounts and IntegrityRuleConfig.');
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
