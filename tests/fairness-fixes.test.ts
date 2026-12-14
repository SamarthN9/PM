import { IntegrityEventType, Role } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db/prisma';
import { createTestUser, loginAgent, resetDatabase } from './helpers';

describe('Deadline marking, server-observed access, and preserved decision history', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function setup() {
    const admin = await createTestUser({
      email: 'admin@test.local', name: 'Admin', password: 'AdminPassword123!', role: Role.ADMIN
    });
    const cand = await createTestUser({
      email: 'cand@test.local', name: 'Candidate', password: 'CandPassword123!', role: Role.CANDIDATE
    });
    const makeExam = async (title: string, startOffsetMinutes: number, assigned: boolean) =>
      prisma.examination.create({
        data: {
          title,
          description: title,
          startTime: new Date(Date.now() + startOffsetMinutes * 60_000),
          durationMinutes: 60,
          isPublished: true,
          createdById: admin.id,
          questions: {
            create: [
              { orderIndex: 1, prompt: 'One?', options: ['a', 'b'], correctOptionIndex: 0, marks: 2 },
              { orderIndex: 2, prompt: 'Two?', options: ['a', 'b'], correctOptionIndex: 1, marks: 3 }
            ]
          },
          ...(assigned ? { assignments: { create: { candidateId: cand.id, assignedById: admin.id } } } : {})
        },
        include: { questions: { orderBy: { orderIndex: 'asc' } } }
      });
    const { agent: adminAgent } = await loginAgent('admin@test.local', 'AdminPassword123!');
    const { agent: candAgent } = await loginAgent('cand@test.local', 'CandPassword123!');
    return { cand, makeExam, adminAgent, candAgent };
  }

  it('submits and marks saved answers when time runs out, exactly once, with an audit record', async () => {
    const { makeExam, adminAgent, candAgent } = await setup();
    const exam = await makeExam('Open exam', -5, true);
    const start = await candAgent.post(`/api/candidate/exams/${exam.id}/start`);
    const attemptId = start.body.attempt.id as string;
    await candAgent
      .put(`/api/candidate/attempts/${attemptId}/responses`)
      .send({ questionId: exam.questions[0]!.id, selectedOptionIndex: 0 });

    const deadline = new Date(Date.now() - 1000);
    await prisma.attempt.update({ where: { id: attemptId }, data: { expiresAt: deadline } });

    const views = await Promise.all([
      candAgent.get(`/api/candidate/exams/${exam.id}`),
      candAgent.get('/api/candidate/exams'),
      adminAgent.get(`/api/admin/exams/${exam.id}/attempts`)
    ]);
    expect(views.every((r) => r.status === 200)).toBe(true);
    expect(views[0].body.exam.status).toBe('SUBMITTED');
    expect(JSON.stringify(views[0].body)).not.toContain('score');

    const attempt = await prisma.attempt.findUniqueOrThrow({ where: { id: attemptId } });
    expect(attempt).toMatchObject({ status: 'SUBMITTED', score: 2, maxScore: 5, submittedAt: deadline });
    expect(await prisma.auditRecord.count({ where: { eventType: 'ATTEMPT_AUTO_SUBMITTED' } })).toBe(1);
  });

  it('attaches requests for a paper the candidate may not see to the attempt in progress', async () => {
    const { makeExam, candAgent } = await setup();
    const open = await makeExam('Open exam', -5, true);
    const upcoming = await makeExam('Upcoming exam', 30, true);

    // With no attempt in progress the request is refused and audited, but there is nothing to flag.
    expect((await candAgent.get(`/api/candidate/exams/${upcoming.id}/questions`)).status).toBe(403);
    expect(await prisma.integrityEvent.count()).toBe(0);

    await candAgent.post(`/api/candidate/exams/${open.id}/start`);
    const refused = await candAgent.get(`/api/candidate/exams/${upcoming.id}/questions`);
    expect(refused.status).toBe(403);
    expect(refused.text).not.toContain('One?');

    const events = await prisma.integrityEvent.findMany();
    expect(events).toHaveLength(1);
    expect(events[0]!.eventType).toBe(IntegrityEventType.UNAUTHORIZED_RESOURCE_ACCESS);
    const flags = await prisma.integrityFlag.findMany();
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ ruleCode: 'UNAUTHORIZED_RESOURCE_ACCESS', reviewStatus: 'PENDING' });
  });

  it('keeps every review decision and its notes in the audit trail when a flag is reviewed again', async () => {
    const { makeExam, adminAgent, candAgent } = await setup();
    const exam = await makeExam('Open exam', -5, true);
    const start = await candAgent.post(`/api/candidate/exams/${exam.id}/start`);
    for (let i = 0; i < 3; i++) {
      await candAgent
        .post(`/api/candidate/attempts/${start.body.attempt.id}/integrity-events`)
        .send({ eventType: 'FOCUS_LOSS' });
    }
    const flag = await prisma.integrityFlag.findFirstOrThrow();
    await adminAgent
      .post(`/api/admin/flags/${flag.id}/review`)
      .send({ reviewStatus: 'CONFIRMED_VIOLATION', reviewNotes: 'First opinion' });
    await adminAgent
      .post(`/api/admin/flags/${flag.id}/review`)
      .send({ reviewStatus: 'NO_VIOLATION', reviewNotes: 'Second opinion' });

    const records = await prisma.auditRecord.findMany({
      where: { eventType: 'INTEGRITY_FLAG_REVIEWED' },
      orderBy: { sequence: 'asc' }
    });
    expect(records.map((r) => r.eventData)).toEqual([
      { previousReviewStatus: 'PENDING', reviewStatus: 'CONFIRMED_VIOLATION', reviewNotes: 'First opinion' },
      { previousReviewStatus: 'CONFIRMED_VIOLATION', reviewStatus: 'NO_VIOLATION', reviewNotes: 'Second opinion' }
    ]);

    const verify = await adminAgent.get('/api/audit/verify');
    const newest = await prisma.auditRecord.findFirstOrThrow({ orderBy: { sequence: 'desc' } });
    expect(verify.body).toMatchObject({ valid: true, headHash: newest.currentHash });
  });
});
