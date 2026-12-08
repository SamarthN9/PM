import { Role } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db/prisma';
import { hashSessionToken } from '../src/lib/crypto';
import { app, createTestUser, loginAgent, resetDatabase } from './helpers';

describe('Authentication, Sessions & Role Authorization', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('checks health endpoint and rejects unauthenticated protected requests', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');
    expect(health.body.database).toBe('connected');

    const me = await request(app).get('/api/auth/me');
    expect(me.status).toBe(401);

    const candidateExams = await request(app).get('/api/candidate/exams');
    expect(candidateExams.status).toBe(401);

    const adminDashboard = await request(app).get('/api/admin/dashboard');
    expect(adminDashboard.status).toBe(401);
  });

  it('rejects public registration routes and enforces admin-only candidate creation', async () => {
    const publicSignup = await request(app).post('/api/auth/register').send({
      email: 'stranger@example.com',
      name: 'Stranger',
      password: 'Password123!'
    });
    expect(publicSignup.status).toBe(404);

    await createTestUser({
      email: 'admin@test.local',
      name: 'Test Admin',
      password: 'AdminPassword123!',
      role: Role.ADMIN
    });
    await createTestUser({
      email: 'cand1@test.local',
      name: 'Candidate One',
      password: 'CandPassword123!',
      role: Role.CANDIDATE
    });

    const { agent: candAgent } = await loginAgent('cand1@test.local', 'CandPassword123!');
    const candCreateAttempt = await candAgent.post('/api/admin/users').send({
      email: 'cand2@test.local',
      name: 'Candidate Two',
      password: 'CandPassword123!'
    });
    expect(candCreateAttempt.status).toBe(403);

    const { agent: adminAgent } = await loginAgent('admin@test.local', 'AdminPassword123!');
    const adminCreate = await adminAgent.post('/api/admin/users').send({
      email: 'cand2@test.local',
      name: 'Candidate Two',
      password: 'CandPassword123!'
    });
    expect(adminCreate.status).toBe(201);
    expect(adminCreate.body.user.role).toBe('CANDIDATE');
    expect(adminCreate.body.user.passwordHash).toBeUndefined();
  });

  it('sets httpOnly cookie on login, enforces role boundaries, and invalidates on logout/expiry', async () => {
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

    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'cand@test.local',
      password: 'WrongPassword!'
    });
    expect(badLogin.status).toBe(401);

    const { agent: candAgent, res: loginRes } = await loginAgent('cand@test.local', 'CandPassword123!');
    const setCookie = loginRes.headers['set-cookie']?.[0] ?? '';
    expect(setCookie).toContain('HttpOnly');

    const meRes = await candAgent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('cand@test.local');

    // Candidate blocked from admin routes
    const adminCheck = await candAgent.get('/api/admin/exams');
    expect(adminCheck.status).toBe(403);

    // Admin blocked from candidate exam-taking routes
    const { agent: adminAgent } = await loginAgent('admin@test.local', 'AdminPassword123!');
    const candCheck = await adminAgent.get('/api/candidate/exams');
    expect(candCheck.status).toBe(403);

    // Logout revokes session
    const logoutRes = await candAgent.post('/api/auth/logout');
    expect(logoutRes.status).toBe(200);

    const afterLogout = await candAgent.get('/api/auth/me');
    expect(afterLogout.status).toBe(401);

    // Expired session rejected
    const expiredRawToken = 'expired-test-token-123456';
    await prisma.session.create({
      data: {
        tokenHash: hashSessionToken(expiredRawToken),
        userId: candidate.id,
        expiresAt: new Date(Date.now() - 60_000)
      }
    });

    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [`proctorx_session=${expiredRawToken}`]);
    expect(expiredRes.status).toBe(401);

    // Tampered/unknown cookie rejected
    const forgedRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', ['proctorx_session=forged-token-value']);
    expect(forgedRes.status).toBe(401);
  });

  it('rejects malformed input payloads and invalid UUID route params', async () => {
    await createTestUser({
      email: 'admin@test.local',
      name: 'Admin',
      password: 'AdminPassword123!',
      role: Role.ADMIN
    });

    const { agent: adminAgent } = await loginAgent('admin@test.local', 'AdminPassword123!');

    const badExam = await adminAgent.post('/api/admin/exams').send({
      title: 'A',
      description: '',
      startTime: 'not-a-date',
      durationMinutes: -10
    });
    expect(badExam.status).toBe(400);

    const badUuid = await adminAgent.get('/api/admin/exams/not-a-uuid');
    expect(badUuid.status).toBe(400);
  });
});
