import { Role } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db/prisma';
import { createTestUser, loginAgent, resetDatabase } from './helpers';

describe('Just-in-Time Question Delivery, Scheduling, Saving & Submission', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('blocks question retrieval before authorized start time and returns no question text or answers', async () => {
    await createTestUser({
      email: 'admin@test.local',
      name: 'Admin',
      password: 'AdminPassword123!',
      role: Role.ADMIN
    });
    const candidate = await createTestUser({
      email: 'cand@test.local',
      name: 'Candidate',
      password: 'CandPassword123!',
      role: Role.CANDIDATE
    });

    const { agent: adminAgent } = await loginAgent('admin@test.local', 'AdminPassword123!');

    const futureStart = new Date(Date.now() + 15 * 60_000).toISOString();
    const examRes = await adminAgent.post('/api/admin/exams').send({
      title: 'Security Midterm',
      description: 'Pre-exam breach prevention test',
      instructions: 'Read carefully before starting.',
      startTime: futureStart,
      durationMinutes: 60,
      isPublished: true
    });
    expect(examRes.status).toBe(201);
    const examId = examRes.body.exam.id;

    const qRes = await adminAgent.post(`/api/admin/exams/${examId}/questions`).send({
      prompt: 'SECRET_QUESTION_TEXT_SHOULD_NOT_LEAK',
      options: ['Option Alpha', 'Option Beta', 'Option Gamma'],
      correctOptionIndex: 1,
      marks: 2
    });
    expect(qRes.status).toBe(201);

    const assignRes = await adminAgent.post(`/api/admin/exams/${examId}/assignments`).send({
      candidateIds: [candidate.id]
    });
    expect(assignRes.status).toBe(201);

    const { agent: candAgent } = await loginAgent('cand@test.local', 'CandPassword123!');

    // Dashboard and metadata show UPCOMING without questions
    const listRes = await candAgent.get('/api/candidate/exams');
    expect(listRes.status).toBe(200);
    expect(listRes.body.exams).toHaveLength(1);
    expect(listRes.body.exams[0].status).toBe('UPCOMING');
    expect(JSON.stringify(listRes.body)).not.toContain('SECRET_QUESTION_TEXT_SHOULD_NOT_LEAK');
    expect(JSON.stringify(listRes.body)).not.toContain('Option Alpha');

    const metaRes = await candAgent.get(`/api/candidate/exams/${examId}`);
    expect(metaRes.status).toBe(200);
    expect(metaRes.body.exam.status).toBe('UPCOMING');
    expect(metaRes.body.exam.instructions).toBe('Read carefully before starting.');
    expect(JSON.stringify(metaRes.body)).not.toContain('SECRET_QUESTION_TEXT_SHOULD_NOT_LEAK');

    // Direct API attempts to start or fetch questions before startTime must fail
    const startBefore = await candAgent.post(`/api/candidate/exams/${examId}/start`);
    expect(startBefore.status).toBe(403);
    expect(JSON.stringify(startBefore.body)).not.toContain('SECRET_QUESTION_TEXT_SHOULD_NOT_LEAK');

    const questionsBefore = await candAgent.get(`/api/candidate/exams/${examId}/questions`);
    expect(questionsBefore.status).toBe(403);
    expect(JSON.stringify(questionsBefore.body)).not.toContain('SECRET_QUESTION_TEXT_SHOULD_NOT_LEAK');
  });

  it('delivers questions only to assigned candidates during active window, hides answer keys, saves idempotently, and prevents duplicate submission', async () => {
    await createTestUser({
      email: 'admin@test.local',
      name: 'Admin',
      password: 'AdminPassword123!',
      role: Role.ADMIN
    });
    const assignedCand = await createTestUser({
      email: 'assigned@test.local',
      name: 'Assigned Candidate',
      password: 'CandPassword123!',
      role: Role.CANDIDATE
    });
    await createTestUser({
      email: 'unassigned@test.local',
      name: 'Unassigned Candidate',
      password: 'CandPassword123!',
      role: Role.CANDIDATE
    });

    const { agent: adminAgent } = await loginAgent('admin@test.local', 'AdminPassword123!');

    const startTime = new Date(Date.now() - 5 * 60_000);
    const examRes = await adminAgent.post('/api/admin/exams').send({
      title: 'Live Network Security Exam',
      description: 'Active window test',
      startTime: startTime.toISOString(),
      durationMinutes: 30,
      isPublished: false
    });
    expect(examRes.status).toBe(201);
    const examId = examRes.body.exam.id;

    const q1Res = await adminAgent.post(`/api/admin/exams/${examId}/questions`).send({
      prompt: 'Which protocol encrypts HTTP traffic?',
      options: ['FTP', 'TLS', 'ARP'],
      correctOptionIndex: 1,
      marks: 5
    });
    const q2Res = await adminAgent.post(`/api/admin/exams/${examId}/questions`).send({
      prompt: 'Which status code indicates Forbidden?',
      options: ['200', '401', '403'],
      correctOptionIndex: 2,
      marks: 5
    });
    expect(q1Res.status).toBe(201);
    expect(q2Res.status).toBe(201);

    // Reject invalid question option index
    const badQ = await adminAgent.post(`/api/admin/exams/${examId}/questions`).send({
      prompt: 'Invalid index question',
      options: ['A', 'B'],
      correctOptionIndex: 2
    });
    expect(badQ.status).toBe(400);

    await adminAgent.post(`/api/admin/exams/${examId}/assignments`).send({
      candidateIds: [assignedCand.id]
    });

    // Publish exam
    const pubRes = await adminAgent.patch(`/api/admin/exams/${examId}`).send({
      isPublished: true
    });
    expect(pubRes.status).toBe(200);

    // Once published & started, admin cannot alter questions or timing
    const editLocked = await adminAgent.patch(`/api/admin/exams/${examId}`).send({
      durationMinutes: 90
    });
    expect(editLocked.status).toBe(409);

    const addQuestionLocked = await adminAgent.post(`/api/admin/exams/${examId}/questions`).send({
      prompt: 'Late question',
      options: ['A', 'B'],
      correctOptionIndex: 0
    });
    expect(addQuestionLocked.status).toBe(409);

    // Unassigned candidate is blocked
    const { agent: unassignedAgent } = await loginAgent('unassigned@test.local', 'CandPassword123!');
    expect((await unassignedAgent.post(`/api/candidate/exams/${examId}/start`)).status).toBe(403);
    expect((await unassignedAgent.get(`/api/candidate/exams/${examId}/questions`)).status).toBe(403);

    // Assigned candidate cannot fetch questions before starting attempt
    const { agent: candAgent } = await loginAgent('assigned@test.local', 'CandPassword123!');
    expect((await candAgent.get(`/api/candidate/exams/${examId}/questions`)).status).toBe(403);

    // Start attempt -> fixed deadline = startTime + durationMinutes
    const startRes = await candAgent.post(`/api/candidate/exams/${examId}/start`);
    expect(startRes.status).toBe(201);
    const attemptId = startRes.body.attempt.id;
    const expectedExpiresAt = new Date(startTime.getTime() + 30 * 60_000).toISOString();
    expect(startRes.body.attempt.expiresAt).toBe(expectedExpiresAt);

    // Fetch questions with anti-cache headers and zero answer keys
    const questionsRes = await candAgent.get(`/api/candidate/exams/${examId}/questions`);
    expect(questionsRes.status).toBe(200);
    expect(questionsRes.headers['cache-control']).toContain('no-store');
    expect(questionsRes.body.questions).toHaveLength(2);
    for (const q of questionsRes.body.questions) {
      expect(q.correctOptionIndex).toBeUndefined();
    }

    // Save answer and update same answer idempotently
    const save1 = await candAgent.put(`/api/candidate/attempts/${attemptId}/responses`).send({
      questionId: q1Res.body.question.id,
      selectedOptionIndex: 0
    });
    expect(save1.status).toBe(200);

    const save1Update = await candAgent.put(`/api/candidate/attempts/${attemptId}/responses`).send({
      questionId: q1Res.body.question.id,
      selectedOptionIndex: 1
    });
    expect(save1Update.status).toBe(200);

    const save2 = await candAgent.put(`/api/candidate/attempts/${attemptId}/responses`).send({
      questionId: q2Res.body.question.id,
      selectedOptionIndex: 2
    });
    expect(save2.status).toBe(200);

    // Out-of-range option rejected
    const badAnswer = await candAgent.put(`/api/candidate/attempts/${attemptId}/responses`).send({
      questionId: q1Res.body.question.id,
      selectedOptionIndex: 9
    });
    expect(badAnswer.status).toBe(400);

    // Verify only 2 response rows in DB (no duplicate rows)
    const dbResponses = await prisma.response.findMany({ where: { attemptId } });
    expect(dbResponses).toHaveLength(2);

    // Submit once -> succeeds, hides score from candidate
    const submit1 = await candAgent.post(`/api/candidate/attempts/${attemptId}/submit`);
    expect(submit1.status).toBe(200);
    expect(submit1.body.status).toBe('SUBMITTED');
    expect(submit1.body.score).toBeUndefined();
    expect(submit1.body.maxScore).toBeUndefined();

    // Duplicate submission rejected
    const submit2 = await candAgent.post(`/api/candidate/attempts/${attemptId}/submit`);
    expect(submit2.status).toBe(409);

    // Saving or fetching questions after submit rejected
    expect(
      (
        await candAgent.put(`/api/candidate/attempts/${attemptId}/responses`).send({
          questionId: q1Res.body.question.id,
          selectedOptionIndex: 0
        })
      ).status
    ).toBe(409);
    expect((await candAgent.get(`/api/candidate/exams/${examId}/questions`)).status).toBe(409);

    // Admin can view stored score
    const adminAttemptRes = await adminAgent.get(`/api/admin/attempts/${attemptId}`);
    expect(adminAttemptRes.status).toBe(200);
    expect(adminAttemptRes.body.attempt.score).toBe(10);
    expect(adminAttemptRes.body.attempt.maxScore).toBe(10);
  });

  it('rejects starting or submitting expired exams', async () => {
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

    const expiredStart = new Date(Date.now() - 90 * 60_000).toISOString();
    const examRes = await adminAgent.post('/api/admin/exams').send({
      title: 'Expired Exam',
      description: 'Window already ended',
      startTime: expiredStart,
      durationMinutes: 30,
      isPublished: true
    });
    const examId = examRes.body.exam.id;
    await adminAgent.post(`/api/admin/exams/${examId}/assignments`).send({
      candidateIds: [cand.id]
    });

    const { agent: candAgent } = await loginAgent('cand@test.local', 'CandPassword123!');
    const listRes = await candAgent.get('/api/candidate/exams');
    expect(listRes.body.exams[0].status).toBe('EXPIRED');

    const startExpired = await candAgent.post(`/api/candidate/exams/${examId}/start`);
    expect(startExpired.status).toBe(403);
  });
});
