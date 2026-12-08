import { Role } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db/prisma';
import { createTestUser, loginAgent, resetDatabase } from './helpers';

describe('Integrity Events, Deterministic Flagging, Review, Appeals & Dashboard', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function setupActiveAttempt() {
    await createTestUser({
      email: 'admin@test.local',
      name: 'Admin',
      password: 'AdminPassword123!',
      role: Role.ADMIN
    });
    const cand1 = await createTestUser({
      email: 'cand1@test.local',
      name: 'Candidate One',
      password: 'CandPassword123!',
      role: Role.CANDIDATE
    });
    const cand2 = await createTestUser({
      email: 'cand2@test.local',
      name: 'Candidate Two',
      password: 'CandPassword123!',
      role: Role.CANDIDATE
    });

    const { agent: adminAgent } = await loginAgent('admin@test.local', 'AdminPassword123!');
    const examRes = await adminAgent.post('/api/admin/exams').send({
      title: 'Integrity Test Exam',
      description: 'Rule verification',
      startTime: new Date(Date.now() - 5 * 60_000).toISOString(),
      durationMinutes: 45,
      isPublished: true
    });
    const examId = examRes.body.exam.id;

    await adminAgent.post(`/api/admin/exams/${examId}/questions`).send({
      prompt: '2 + 2 = ?',
      options: ['3', '4', '5'],
      correctOptionIndex: 1,
      marks: 4
    });

    await adminAgent.post(`/api/admin/exams/${examId}/assignments`).send({
      candidateIds: [cand1.id, cand2.id]
    });

    const { agent: cand1Agent } = await loginAgent('cand1@test.local', 'CandPassword123!');
    const { agent: cand2Agent } = await loginAgent('cand2@test.local', 'CandPassword123!');

    const start1 = await cand1Agent.post(`/api/candidate/exams/${examId}/start`);
    const attempt1Id = start1.body.attempt.id;

    return { adminAgent, cand1Agent, cand2Agent, examId, attempt1Id };
  }

  it('applies deterministic rules without auto-disqualification and isolates sensitive evidence from candidates', async () => {
    const { adminAgent, cand1Agent, cand2Agent, attempt1Id } = await setupActiveAttempt();

    // FOCUS_REGAIN alone should never trigger a flag
    for (let i = 0; i < 4; i++) {
      const r = await cand1Agent.post(`/api/candidate/attempts/${attempt1Id}/integrity-events`).send({
        eventType: 'FOCUS_REGAIN'
      });
      expect(r.status).toBe(201);
    }
    expect((await cand1Agent.get('/api/candidate/flags')).body.flags).toHaveLength(0);

    // 2 combined FOCUS_LOSS / TAB_SWITCH events do not trigger a flag
    await cand1Agent.post(`/api/candidate/attempts/${attempt1Id}/integrity-events`).send({
      eventType: 'FOCUS_LOSS',
      metadata: { source: 'window_blur' }
    });
    await cand1Agent.post(`/api/candidate/attempts/${attempt1Id}/integrity-events`).send({
      eventType: 'TAB_SWITCH',
      metadata: { source: 'visibility_hidden' }
    });
    expect((await cand1Agent.get('/api/candidate/flags')).body.flags).toHaveLength(0);

    // 3rd combined event triggers REPEATED_FOCUS_OR_TAB_SWITCH flag
    await cand1Agent.post(`/api/candidate/attempts/${attempt1Id}/integrity-events`).send({
      eventType: 'FOCUS_LOSS'
    });
    // 4th event should not duplicate the flag
    await cand1Agent.post(`/api/candidate/attempts/${attempt1Id}/integrity-events`).send({
      eventType: 'TAB_SWITCH'
    });

    const candFlagsRes = await cand1Agent.get('/api/candidate/flags');
    expect(candFlagsRes.status).toBe(200);
    expect(candFlagsRes.body.flags).toHaveLength(1);
    const focusFlag = candFlagsRes.body.flags[0];
    expect(focusFlag.ruleCode).toBe('REPEATED_FOCUS_OR_TAB_SWITCH');
    expect(focusFlag.reviewStatus).toBe('PENDING');
    // Sensitive review notes & raw event timeline are omitted for candidate
    expect(focusFlag.reviewNotes).toBeUndefined();
    expect(focusFlag.integrityEvents).toBeUndefined();

    // Candidate can still submit (never auto-disqualified)
    const submitRes = await cand1Agent.post(`/api/candidate/attempts/${attempt1Id}/submit`);
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.status).toBe('SUBMITTED');

    // Admin reviews flag and preserves original flag/events
    const adminFlagDetail = await adminAgent.get(`/api/admin/flags/${focusFlag.id}`);
    expect(adminFlagDetail.status).toBe(200);
    expect(adminFlagDetail.body.flag.attempt.integrityEvents.length).toBeGreaterThanOrEqual(8);

    const reviewRes = await adminAgent.post(`/api/admin/flags/${focusFlag.id}/review`).send({
      reviewStatus: 'NO_VIOLATION',
      reviewNotes: 'Brief benign browser blur verified during review.'
    });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.flag.reviewStatus).toBe('NO_VIOLATION');
    expect(reviewRes.body.flag.reason).toBe(focusFlag.reason);

    // Other candidate cannot appeal cand1's flag
    const otherAppeal = await cand2Agent.post('/api/candidate/appeals').send({
      integrityFlagId: focusFlag.id,
      reason: 'Trying to appeal another user flag'
    });
    expect(otherAppeal.status).toBe(403);

    // Candidate 1 submits appeal
    const appealRes = await cand1Agent.post('/api/candidate/appeals').send({
      integrityFlagId: focusFlag.id,
      reason: 'My screen reader notification stole window focus briefly.'
    });
    expect(appealRes.status).toBe(201);
    const appealId = appealRes.body.appeal.id;
    expect(appealRes.body.appeal.status).toBe('SUBMITTED');

    // Duplicate appeal rejected
    const dupAppeal = await cand1Agent.post('/api/candidate/appeals').send({
      integrityFlagId: focusFlag.id,
      reason: 'Duplicate appeal attempt.'
    });
    expect(dupAppeal.status).toBe(409);

    // Candidate cannot resolve their own appeal
    expect(
      (
        await cand1Agent.post(`/api/admin/appeals/${appealId}/review`).send({
          status: 'RESOLVED',
          decision: 'APPROVED',
          decisionReason: 'Self-approve attempt'
        })
      ).status
    ).toBe(403);

    // Admin moves appeal to UNDER_REVIEW then RESOLVED
    const underReview = await adminAgent.post(`/api/admin/appeals/${appealId}/review`).send({
      status: 'UNDER_REVIEW'
    });
    expect(underReview.status).toBe(200);
    expect(underReview.body.appeal.status).toBe('UNDER_REVIEW');

    const resolved = await adminAgent.post(`/api/admin/appeals/${appealId}/review`).send({
      status: 'RESOLVED',
      decision: 'APPROVED',
      decisionReason: 'Explanation consistent with recorded event timeline.'
    });
    expect(resolved.status).toBe(200);
    expect(resolved.body.appeal.status).toBe('RESOLVED');
    expect(resolved.body.appeal.decision).toBe('APPROVED');
    expect(resolved.body.appeal.decidedAt).toBeTruthy();

    // Dashboard reflects real stored counts
    const dashboard = await adminAgent.get('/api/admin/dashboard');
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.metrics).toEqual({
      totalExaminations: 1,
      totalAttempts: 1,
      totalIntegrityFlags: 1,
      totalAppeals: 1,
      noViolationFlagsCount: 1,
      resolvedAppealsCount: 1
    });
  });

  it('flags immediately on 1 UNAUTHORIZED_RESOURCE_ACCESS event', async () => {
    const { cand1Agent, attempt1Id } = await setupActiveAttempt();

    const evRes = await cand1Agent.post(`/api/candidate/attempts/${attempt1Id}/integrity-events`).send({
      eventType: 'UNAUTHORIZED_RESOURCE_ACCESS',
      metadata: { path: '/api/admin/exams' }
    });
    expect(evRes.status).toBe(201);

    const flagsRes = await cand1Agent.get('/api/candidate/flags');
    expect(flagsRes.status).toBe(200);
    expect(flagsRes.body.flags).toHaveLength(1);
    expect(flagsRes.body.flags[0].ruleCode).toBe('UNAUTHORIZED_RESOURCE_ACCESS');
  });
});
