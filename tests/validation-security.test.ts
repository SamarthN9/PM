import { Role } from '@prisma/client';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/db/prisma';
import { loadEnv } from '../src/config/env';
import { app, createTestUser, loginAgent, resetDatabase } from './helpers';

describe('Phase 2 Security, Concurrency, Time-Window & Error Validation', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('enforces exact deterministic time boundaries and remaining time for late starters', async () => {
    await createTestUser({
      email: 'admin@test.local',
      name: 'Admin',
      password: 'AdminPassword123!',
      role: Role.ADMIN
    });
    const cand = await createTestUser({
      email: 'cand@test.local',
      name: 'Candidate',
      password: 'CandPassword123!',
      role: Role.CANDIDATE
    });

    const baseTime = new Date('2026-12-10T10:00:00.000Z');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(baseTime.getTime() - 60 * 60_000)); // 09:00

    const { agent: adminAgent } = await loginAgent('admin@test.local', 'AdminPassword123!');
    const examRes = await adminAgent.post('/api/admin/exams').send({
      title: 'Deterministic Window Exam',
      description: 'Fixed schedule boundary check',
      startTime: baseTime.toISOString(),
      durationMinutes: 30,
      isPublished: true
    });
    expect(examRes.status).toBe(201);
    const examId = examRes.body.exam.id;

    const qRes = await adminAgent.post(`/api/admin/exams/${examId}/questions`).send({
      prompt: 'Boundary test question?',
      options: ['Yes', 'No'],
      correctOptionIndex: 0,
      marks: 10
    });
    const questionId = qRes.body.question.id;

    await adminAgent.post(`/api/admin/exams/${examId}/assignments`).send({
      candidateIds: [cand.id]
    });

    const { agent: candAgent } = await loginAgent('cand@test.local', 'CandPassword123!');

    // 1ms before startTime -> UPCOMING, blocked
    vi.setSystemTime(new Date(baseTime.getTime() - 1));
    expect((await candAgent.get(`/api/candidate/exams/${examId}`)).body.exam.status).toBe('UPCOMING');
    expect((await candAgent.post(`/api/candidate/exams/${examId}/start`)).status).toBe(403);
    expect((await candAgent.get(`/api/candidate/exams/${examId}/questions`)).status).toBe(403);

    // 10 minutes late -> receives only 20 minutes remaining
    vi.setSystemTime(new Date(baseTime.getTime() + 10 * 60_000));
    const metaLate = await candAgent.get(`/api/candidate/exams/${examId}`);
    expect(metaLate.headers['cache-control']).toContain('no-store');
    expect(metaLate.body.exam.status).toBe('AVAILABLE_TO_START');

    const startLate = await candAgent.post(`/api/candidate/exams/${examId}/start`);
    expect(startLate.status).toBe(201);
    const attemptId = startLate.body.attempt.id;
    expect(startLate.body.attempt.expiresAt).toBe(
      new Date(baseTime.getTime() + 30 * 60_000).toISOString()
    );

    const questionsRes = await candAgent.get(`/api/candidate/exams/${examId}/questions`);
    expect(questionsRes.status).toBe(200);
    expect(questionsRes.body.remainingSeconds).toBe(20 * 60);

    // Exact deadline (startTime + 30m) -> expired for save, submit, questions, and integrity events
    vi.setSystemTime(new Date(baseTime.getTime() + 30 * 60_000));
    expect(
      (
        await candAgent.put(`/api/candidate/attempts/${attemptId}/responses`).send({
          questionId,
          selectedOptionIndex: 0
        })
      ).status
    ).toBe(403);
    expect((await candAgent.post(`/api/candidate/attempts/${attemptId}/submit`)).status).toBe(403);
    expect((await candAgent.get(`/api/candidate/exams/${examId}/questions`)).status).toBe(403);
    expect(
      (
        await candAgent.post(`/api/candidate/attempts/${attemptId}/integrity-events`).send({
          eventType: 'FOCUS_LOSS'
        })
      ).status
    ).toBe(409);
  });

  it('prevents cross-candidate access, cross-exam question answering, and modifying resolved appeals', async () => {
    await createTestUser({
      email: 'admin@test.local',
      name: 'Admin',
      password: 'AdminPassword123!',
      role: Role.ADMIN
    });
    const candA = await createTestUser({
      email: 'canda@test.local',
      name: 'Candidate A',
      password: 'CandPassword123!',
      role: Role.CANDIDATE
    });
    const candB = await createTestUser({
      email: 'candb@test.local',
      name: 'Candidate B',
      password: 'CandPassword123!',
      role: Role.CANDIDATE
    });

    const { agent: adminAgent } = await loginAgent('admin@test.local', 'AdminPassword123!');
    const start = new Date(Date.now() - 5 * 60_000).toISOString();

    const exam1Res = await adminAgent.post('/api/admin/exams').send({
      title: 'Exam One',
      description: 'First exam',
      startTime: start,
      durationMinutes: 60,
      isPublished: false
    });
    const exam2Res = await adminAgent.post('/api/admin/exams').send({
      title: 'Exam Two',
      description: 'Second exam',
      startTime: start,
      durationMinutes: 60,
      isPublished: false
    });
    const exam1Id = exam1Res.body.exam.id;
    const exam2Id = exam2Res.body.exam.id;

    const q2Res = await adminAgent.post(`/api/admin/exams/${exam2Id}/questions`).send({
      prompt: 'Question in Exam 2',
      options: ['A', 'B'],
      correctOptionIndex: 0
    });
    expect(q2Res.status).toBe(201);
    const q2Id = q2Res.body.question.id;

    await adminAgent.post(`/api/admin/exams/${exam1Id}/assignments`).send({
      candidateIds: [candA.id, candB.id]
    });
    await adminAgent.patch(`/api/admin/exams/${exam1Id}`).send({ isPublished: true });
    await adminAgent.patch(`/api/admin/exams/${exam2Id}`).send({ isPublished: true });

    const { agent: candAAgent } = await loginAgent('canda@test.local', 'CandPassword123!');
    const { agent: candBAgent } = await loginAgent('candb@test.local', 'CandPassword123!');

    const startA = await candAAgent.post(`/api/candidate/exams/${exam1Id}/start`);
    const attemptAId = startA.body.attempt.id;

    // Candidate A cannot answer a question belonging to Exam 2
    const crossExamSave = await candAAgent.put(`/api/candidate/attempts/${attemptAId}/responses`).send({
      questionId: q2Id,
      selectedOptionIndex: 0
    });
    expect(crossExamSave.status).toBe(400);

    // Candidate B cannot touch Candidate A's attempt
    expect(
      (
        await candBAgent.put(`/api/candidate/attempts/${attemptAId}/responses`).send({
          questionId: q2Id,
          selectedOptionIndex: 0
        })
      ).status
    ).toBe(403);
    expect((await candBAgent.post(`/api/candidate/attempts/${attemptAId}/submit`)).status).toBe(403);
    expect(
      (
        await candBAgent.post(`/api/candidate/attempts/${attemptAId}/integrity-events`).send({
          eventType: 'FOCUS_LOSS'
        })
      ).status
    ).toBe(403);

    // Candidate cannot access audit endpoints
    expect((await candAAgent.get('/api/audit')).status).toBe(403);
    expect((await candAAgent.get('/api/audit/verify')).status).toBe(403);

    // Trigger flag for Candidate A, appeal, resolve, then confirm resolved appeal is immutable
    await candAAgent.post(`/api/candidate/attempts/${attemptAId}/integrity-events`).send({
      eventType: 'UNAUTHORIZED_RESOURCE_ACCESS'
    });
    const flagsA = await candAAgent.get('/api/candidate/flags');
    const flagId = flagsA.body.flags[0].id;
    const appealRes = await candAAgent.post('/api/candidate/appeals').send({
      integrityFlagId: flagId,
      reason: 'Clicked outside accidentally.'
    });
    const appealId = appealRes.body.appeal.id;

    const resolved = await adminAgent.post(`/api/admin/appeals/${appealId}/review`).send({
      status: 'RESOLVED',
      decision: 'REJECTED',
      decisionReason: 'Confirmed unauthorized route access.'
    });
    expect(resolved.status).toBe(200);

    const overwriteAttempt = await adminAgent.post(`/api/admin/appeals/${appealId}/review`).send({
      status: 'UNDER_REVIEW'
    });
    expect(overwriteAttempt.status).toBe(409);
    expect(overwriteAttempt.body.error.code).toBe('APPEAL_ALREADY_RESOLVED');
  });

  it('deduplicates repeated integrity events by clientEventId and handles concurrent submissions and audit writes safely', async () => {
    await createTestUser({
      email: 'admin@test.local',
      name: 'Admin',
      password: 'AdminPassword123!',
      role: Role.ADMIN
    });
    const cand = await createTestUser({
      email: 'cand@test.local',
      name: 'Candidate',
      password: 'CandPassword123!',
      role: Role.CANDIDATE
    });

    const { agent: adminAgent } = await loginAgent('admin@test.local', 'AdminPassword123!');
    const examRes = await adminAgent.post('/api/admin/exams').send({
      title: 'Concurrency Exam',
      description: 'Concurrency & deduplication tests',
      startTime: new Date(Date.now() - 5 * 60_000).toISOString(),
      durationMinutes: 45,
      isPublished: false
    });
    const examId = examRes.body.exam.id;

    const qRes = await adminAgent.post(`/api/admin/exams/${examId}/questions`).send({
      prompt: 'Concurrent submit check?',
      options: ['Correct', 'Wrong'],
      correctOptionIndex: 0,
      marks: 7
    });
    expect(qRes.status).toBe(201);

    await adminAgent.post(`/api/admin/exams/${examId}/assignments`).send({
      candidateIds: [cand.id]
    });
    await adminAgent.patch(`/api/admin/exams/${examId}`).send({ isPublished: true });

    const { agent: candAgent } = await loginAgent('cand@test.local', 'CandPassword123!');
    const attemptId = (await candAgent.post(`/api/candidate/exams/${examId}/start`)).body.attempt.id;

    await candAgent.put(`/api/candidate/attempts/${attemptId}/responses`).send({
      questionId: qRes.body.question.id,
      selectedOptionIndex: 0
    });

    // 4 concurrent retries with the same clientEventId must create only 1 event and 0 flags
    const eventRetries = await Promise.all(
      Array.from({ length: 4 }, () =>
        candAgent.post(`/api/candidate/attempts/${attemptId}/integrity-events`).send({
          eventType: 'FOCUS_LOSS',
          clientEventId: 'evt-retry-001'
        })
      )
    );
    expect(eventRetries.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    expect(await prisma.integrityEvent.count({ where: { attemptId } })).toBe(1);
    expect(await prisma.integrityFlag.count({ where: { attemptId } })).toBe(0);

    // 5 concurrent submissions -> exactly 1 succeeds (200) and 4 return 409
    const submitResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        candAgent.post(`/api/candidate/attempts/${attemptId}/submit`)
      )
    );
    const okCount = submitResults.filter((r) => r.status === 200).length;
    const conflictCount = submitResults.filter((r) => r.status === 409).length;
    expect(okCount).toBe(1);
    expect(conflictCount).toBe(4);

    // Verify only 1 EXAM_SUBMITTED event and score is accurately 7
    const submittedEvents = await prisma.integrityEvent.count({
      where: { attemptId, eventType: 'EXAM_SUBMITTED' }
    });
    expect(submittedEvents).toBe(1);
    const adminAttempt = await adminAgent.get(`/api/admin/attempts/${attemptId}`);
    expect(adminAttempt.body.attempt.score).toBe(7);

    // Concurrent admin operations generating audit records -> chain remains valid
    await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        adminAgent.post('/api/admin/users').send({
          email: `concurrent${i}@test.local`,
          name: `Concurrent User ${i}`,
          password: 'Password123!'
        })
      )
    );

    const verify = await adminAgent.get('/api/audit/verify');
    expect(verify.status).toBe(200);
    expect(verify.body.valid).toBe(true);
    expect(verify.body.checkedCount).toBeGreaterThanOrEqual(10);
  });

  it('handles malformed JSON cleanly without leaking internals and validates env loading', async () => {
    const malformed = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "bad');

    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('INVALID_JSON');
    expect(malformed.body.stack).toBeUndefined();

    const originalDbUrl = process.env.DATABASE_URL;
    try {
      delete process.env.DATABASE_URL;
      expect(() => loadEnv()).toThrow(/DATABASE_URL/);
    } finally {
      process.env.DATABASE_URL = originalDbUrl;
    }
  });
});
