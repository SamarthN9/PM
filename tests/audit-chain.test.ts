import { Role } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db/prisma';
import { createTestUser, loginAgent, resetDatabase } from './helpers';

describe('Tamper-Evident Audit Chain & Verification', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('verifies an intact audit chain and detects record modification or deletion', async () => {
    await createTestUser({
      email: 'admin@test.local',
      name: 'Admin',
      password: 'AdminPassword123!',
      role: Role.ADMIN
    });

    const { agent: adminAgent } = await loginAgent('admin@test.local', 'AdminPassword123!');

    // Generate multiple audit records via API operations
    await adminAgent.post('/api/admin/users').send({
      email: 'cand1@test.local',
      name: 'Candidate One',
      password: 'CandPassword123!'
    });
    await adminAgent.post('/api/admin/exams').send({
      title: 'Audit Chain Exam',
      description: 'Verify tamper detection',
      startTime: new Date(Date.now() + 60 * 60_000).toISOString(),
      durationMinutes: 60
    });

    const verifyValid = await adminAgent.get('/api/audit/verify');
    expect(verifyValid.status).toBe(200);
    expect(verifyValid.body.valid).toBe(true);
    expect(verifyValid.body.checkedCount).toBeGreaterThanOrEqual(3);

    // Tamper with record #2 in the database directly
    const secondRecord = await prisma.auditRecord.findUnique({ where: { sequence: 2 } });
    expect(secondRecord).toBeTruthy();

    await prisma.auditRecord.update({
      where: { id: secondRecord!.id },
      data: {
        eventData: { tampered: true }
      }
    });

    const verifyAfterModify = await adminAgent.get('/api/audit/verify');
    expect(verifyAfterModify.status).toBe(200);
    expect(verifyAfterModify.body.valid).toBe(false);
    expect(verifyAfterModify.body.brokenAtSequence).toBe(2);
    expect(verifyAfterModify.body.brokenRecordId).toBe(secondRecord!.id);

    // Verification must not silently repair or rewrite a corrupted chain
    const verifyRepeat = await adminAgent.get('/api/audit/verify');
    expect(verifyRepeat.status).toBe(200);
    expect(verifyRepeat.body.valid).toBe(false);
    expect(verifyRepeat.body.brokenAtSequence).toBe(2);

    // Restore record #2? Better: test deletion detection by creating a fresh sequence or deleting record #1
    await prisma.auditRecord.delete({ where: { id: secondRecord!.id } });

    const verifyAfterDelete = await adminAgent.get('/api/audit/verify');
    expect(verifyAfterDelete.status).toBe(200);
    expect(verifyAfterDelete.body.valid).toBe(false);
  });
});
