import { Role } from '@prisma/client';
import dotenv from 'dotenv';
import { z } from 'zod';
import { prisma } from '../src/db/prisma';
import { hashPassword } from '../src/lib/crypto';
import { recordAuditEvent } from '../src/services/audit.service';
import { ensureIntegrityRuleConfig } from '../src/services/integrity.service';

dotenv.config();

const bootstrapSchema = z.object({
  ADMIN_BOOTSTRAP_EMAIL: z.string().email().transform((v) => v.trim().toLowerCase()),
  ADMIN_BOOTSTRAP_NAME: z.string().trim().min(2).max(120).default('ProctorX Administrator'),
  ADMIN_BOOTSTRAP_PASSWORD: z.string().min(12).max(128)
});

async function bootstrapAdmin() {
  await ensureIntegrityRuleConfig();

  const existingAdmin = await prisma.user.findFirst({
    where: { role: Role.ADMIN },
    select: { id: true, email: true }
  });

  if (existingAdmin) {
    console.log('An administrator account already exists; skipping bootstrap.');
    return;
  }

  const parsed = bootstrapSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid bootstrap admin environment configuration: ${issues}`);
  }

  const created = await prisma.user.create({
    data: {
      email: parsed.data.ADMIN_BOOTSTRAP_EMAIL,
      name: parsed.data.ADMIN_BOOTSTRAP_NAME,
      role: Role.ADMIN,
      passwordHash: hashPassword(parsed.data.ADMIN_BOOTSTRAP_PASSWORD)
    },
    select: { id: true, email: true, role: true }
  });

  await recordAuditEvent({
    eventType: 'ADMIN_BOOTSTRAPPED',
    actorId: created.id,
    relevantEntityIds: { adminId: created.id },
    eventData: { email: created.email }
  });

  console.log(`Bootstrapped initial administrator account (${created.email}).`);
}

bootstrapAdmin()
  .catch((err) => {
    console.error('Admin bootstrap failed:', err instanceof Error ? err.message : 'Unknown error');
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
