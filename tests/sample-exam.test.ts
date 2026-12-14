import { Role } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/db/prisma';
import { createTestUser, loginAgent, resetDatabase } from './helpers';

describe('Sample exam for demonstrations', () => {
  beforeEach(async () => {
    await resetDatabase();
    await createTestUser({ email: 'admin@test.local', name: 'Admin', password: 'AdminPassword123!', role: Role.ADMIN });
    for (const n of [1, 2]) {
      await createTestUser({ email: `c${n}@test.local`, name: `C${n}`, password: 'CandPassword123!', role: Role.CANDIDATE });
    }
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('is an ordinary exam: refused before its start time, assigned only to the student who loaded it', async () => {
    const { agent } = await loginAgent('c1@test.local', 'CandPassword123!');
    const { agent: other } = await loginAgent('c2@test.local', 'CandPassword123!');
    const res = await agent.post('/api/demo/exam').send({ startsInSeconds: 60 });
    expect(res.status).toBe(201);
    const early = await agent.get(`/api/candidate/exams/${res.body.exam.id}/questions`);
    expect(early.status).toBe(403);
    expect(early.body.error.code).toBe('EXAM_NOT_STARTED');
    expect((await agent.post(`/api/candidate/exams/${res.body.exam.id}/start`)).status).toBe(403);
    expect((await other.get(`/api/candidate/exams/${res.body.exam.id}`)).status).toBe(403);

    await prisma.examination.update({ where: { id: res.body.exam.id }, data: { startTime: new Date(Date.now() - 100) } });
    expect((await agent.post(`/api/candidate/exams/${res.body.exam.id}/start`)).status).toBe(201);
    const open = await agent.get(`/api/candidate/exams/${res.body.exam.id}/questions`);
    expect(open.body.questions).toHaveLength(5);
    expect(JSON.stringify(open.body)).not.toContain('correctOptionIndex');
  });

  it('reaches every student when an examiner loads it, and checks its input', async () => {
    const { agent } = await loginAgent('admin@test.local', 'AdminPassword123!');
    const res = await agent.post('/api/demo/exam').send({ startsInSeconds: 5, durationMinutes: 1 });
    expect(await prisma.assignment.count({ where: { examinationId: res.body.exam.id } })).toBe(2);
    expect((await agent.post('/api/demo/exam').send({ startsInSeconds: 0 })).status).toBe(400);
  });

  it('needs a sign-in, and does not exist in production', async () => {
    const { createApp } = await import('../src/app');
    expect((await request(createApp()).post('/api/demo/exam').send({ startsInSeconds: 5 })).status).toBe(401);

    vi.resetModules();
    vi.stubEnv('NODE_ENV', 'production');
    const production = (await import('../src/app')).createApp();
    expect((await request(production).get('/api/demo')).status).toBe(404);
    expect((await request(production).post('/api/demo/exam').send({ startsInSeconds: 5 })).status).toBe(404);
    vi.unstubAllEnvs();
  });
});
