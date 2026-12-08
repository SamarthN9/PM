import { Role } from '@prisma/client';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/db/prisma';
import { hashPassword } from '../src/lib/crypto';
import { ensureIntegrityRuleConfig } from '../src/services/integrity.service';

export const app = createApp();

export async function resetDatabase() {
  if (!process.env.DATABASE_URL?.includes('test')) {
    throw new Error(`Refusing to truncate non-test database: ${process.env.DATABASE_URL}`);
  }

  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "Appeal",
      "IntegrityFlag",
      "IntegrityEvent",
      "Response",
      "Attempt",
      "Assignment",
      "Question",
      "Examination",
      "Session",
      "AuditRecord",
      "IntegrityRuleConfig",
      "User"
    RESTART IDENTITY CASCADE;
  `);

  await ensureIntegrityRuleConfig();
}

export async function createTestUser(params: {
  email: string;
  name: string;
  password: string;
  role: Role;
}) {
  return prisma.user.create({
    data: {
      email: params.email.toLowerCase(),
      name: params.name,
      passwordHash: hashPassword(params.password),
      role: params.role
    }
  });
}

export async function loginAgent(email: string, password: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password });
  if (res.status !== 200) {
    throw new Error(`Login failed for ${email}: status=${res.status} body=${JSON.stringify(res.body)}`);
  }
  return { agent, res };
}
