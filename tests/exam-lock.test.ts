import { Role } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db/prisma';
import { createTestUser, loginAgent, resetDatabase } from './helpers';

describe('Locking an exam after leaving it three times', () => {
  beforeEach(resetDatabase);
  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function lockedExam() {
    await createTestUser({ email: 'admin@test.local', name: 'Admin', password: 'AdminPassword123!', role: Role.ADMIN });
    await createTestUser({ email: 'cand@test.local', name: 'Cand', password: 'CandPassword123!', role: Role.CANDIDATE });
    const { agent: admin } = await loginAgent('admin@test.local', 'AdminPassword123!');
    const { agent: cand } = await loginAgent('cand@test.local', 'CandPassword123!');
    const examId = (await cand.post('/api/demo/exam').send({ startsInSeconds: 5, durationMinutes: 5 })).body.exam.id as string;
    await prisma.examination.update({ where: { id: examId }, data: { startTime: new Date(Date.now() - 1000) } });
    const attemptId = (await cand.post(`/api/candidate/exams/${examId}/start`)).body.attempt.id as string;
    const { questions } = (await cand.get(`/api/candidate/exams/${examId}/questions`)).body;
    const save = (option: number) =>
      cand.put(`/api/candidate/attempts/${attemptId}/responses`).send({ questionId: questions[0].id, selectedOptionIndex: option });
    const event = (eventType: string) => cand.post(`/api/candidate/attempts/${attemptId}/integrity-events`).send({ eventType });
    const status = async () => (await cand.get(`/api/candidate/exams/${examId}`)).body.exam.status;

    await save(1); // the correct answer, worth 2 marks
    const counts = [];
    for (let i = 0; i < 2; i++) counts.push((await event('TAB_SWITCH')).body.leaving);
    expect(counts).toEqual([
      { count: 1, limit: 3, reviewRequested: false },
      { count: 2, limit: 3, reviewRequested: false }
    ]);
    expect(await status()).toBe('IN_PROGRESS');
    expect((await event('TAB_SWITCH')).body.leaving).toEqual({ count: 3, limit: 3, reviewRequested: true });
    const flagId = (await cand.get('/api/candidate/flags')).body.flags[0].id as string;
    return { admin, cand, examId, attemptId, flagId, save, event, status };
  }

  const appealAndDecide = async (x: Awaited<ReturnType<typeof lockedExam>>, decision: string) => {
    const { appeal } = (await x.cand.post('/api/candidate/appeals').send({ integrityFlagId: x.flagId, reason: 'Pop-ups.' })).body;
    const res = await x.admin
      .post(`/api/admin/appeals/${appeal.id}/review`)
      .send({ status: 'RESOLVED', decision, decisionReason: 'Checked.' });
    expect(res.status).toBe(200);
  };

  it('is enforced by the server: no questions, no answers, no restart, but coming back is still noted', async () => {
    const x = await lockedExam();
    expect(await x.status()).toBe('LOCKED');
    const questions = await x.cand.get(`/api/candidate/exams/${x.examId}/questions`);
    expect([questions.status, questions.body.error.code]).toEqual([409, 'ATTEMPT_LOCKED']);
    expect((await x.save(0)).body.error.code).toBe('ATTEMPT_LOCKED');
    expect((await x.cand.post(`/api/candidate/exams/${x.examId}/start`)).body.error.code).toBe('ATTEMPT_LOCKED');
    expect((await x.event('FOCUS_REGAIN')).status).toBe(201);
    expect((await x.event('TAB_SWITCH')).status).toBe(409);
  });

  it('returns the lost time when the appeal is accepted, even after the exam itself has ended', async () => {
    const x = await lockedExam();
    // Pretend the lock began 10 minutes ago with 4 minutes left. The five-minute exam is long over.
    const minute = 60_000;
    await prisma.examination.update({ where: { id: x.examId }, data: { startTime: new Date(Date.now() - 11 * minute) } });
    await prisma.attempt.update({
      where: { id: x.attemptId },
      data: { lockedAt: new Date(Date.now() - 10 * minute), expiresAt: new Date(Date.now() - 6 * minute) }
    });
    expect(await x.status()).toBe('LOCKED'); // not handed in while a person still has to decide

    await appealAndDecide(x, 'APPROVED');
    expect(await x.status()).toBe('IN_PROGRESS');
    const paper = (await x.cand.get(`/api/candidate/exams/${x.examId}/questions`)).body;
    expect(paper.remainingSeconds).toBeGreaterThan(230);
    expect(paper.remainingSeconds).toBeLessThanOrEqual(240);
    expect((await x.save(0)).status).toBe(200);

    // It can be locked only once: leaving again is noted, with the same single review.
    expect((await x.event('TAB_SWITCH')).status).toBe(201);
    expect(await x.status()).toBe('IN_PROGRESS');
    expect((await x.cand.post(`/api/candidate/attempts/${x.attemptId}/submit`)).status).toBe(200);
  });

  it('hands in and marks the saved answers when the appeal is rejected', async () => {
    const x = await lockedExam();
    await appealAndDecide(x, 'REJECTED');
    expect(await x.status()).toBe('SUBMITTED');
    expect(await prisma.attempt.findUnique({ where: { id: x.attemptId } })).toMatchObject({ score: 2, maxScore: 10 });
  });

  it('unlocks when the reviewer finds no problem or is not sure, and stays locked on a confirmed violation', async () => {
    const x = await lockedExam();
    const review = (reviewStatus: string) =>
      x.admin.post(`/api/admin/flags/${x.flagId}/review`).send({ reviewStatus, reviewNotes: 'Checked.' });
    await review('CONFIRMED_VIOLATION');
    expect(await x.status()).toBe('LOCKED');
    await review('INCONCLUSIVE');
    expect(await x.status()).toBe('IN_PROGRESS');

    const events = (await prisma.auditRecord.findMany({ orderBy: { sequence: 'asc' } })).map((r) => r.eventType);
    expect(events.filter((e) => e === 'ATTEMPT_LOCKED' || e === 'ATTEMPT_UNLOCKED')).toEqual(['ATTEMPT_LOCKED', 'ATTEMPT_UNLOCKED']);
    expect((await x.admin.get('/api/audit/verify')).body.valid).toBe(true);
  });

  it('lets a locked candidate hand in instead of appealing', async () => {
    const x = await lockedExam();
    expect((await x.cand.post(`/api/candidate/attempts/${x.attemptId}/submit`)).status).toBe(200);
    expect(await x.status()).toBe('SUBMITTED');
  });
});
