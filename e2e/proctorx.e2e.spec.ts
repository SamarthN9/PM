import { expect, test } from '@playwright/test';
import { PrismaClient, Role } from '@prisma/client';
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from '../src/lib/crypto';
import { ensureIntegrityRuleConfig } from '../src/services/integrity.service';

dotenv.config();

const testDbUrl = process.env.TEST_DATABASE_URL;
if (!testDbUrl) {
  throw new Error('TEST_DATABASE_URL must be set (e.g. in .env) before running Playwright E2E tests.');
}

const prisma = new PrismaClient({
  datasources: { db: { url: testDbUrl } }
});

const ADMIN_CREDS = {
  email: 'admin@proctorx.local',
  name: 'ProctorX Test Admin',
  password: 'AdminDevPass123!'
};

const CAND_CREDS = {
  email: 'candidate1@proctorx.local',
  name: 'Synthetic Candidate One',
  password: 'CandidateDevPass123!'
};

async function resetAndSeedTestDb() {
  if (!testDbUrl.includes('test')) {
    throw new Error(`Refusing to reset non-test DB: ${testDbUrl}`);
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

  await ensureIntegrityRuleConfig(prisma);

  const admin = await prisma.user.create({
    data: {
      email: ADMIN_CREDS.email,
      name: ADMIN_CREDS.name,
      role: Role.ADMIN,
      passwordHash: hashPassword(ADMIN_CREDS.password)
    }
  });

  const candidate = await prisma.user.create({
    data: {
      email: CAND_CREDS.email,
      name: CAND_CREDS.name,
      role: Role.CANDIDATE,
      passwordHash: hashPassword(CAND_CREDS.password)
    }
  });

  return { admin, candidate };
}

async function signIn(page: import('@playwright/test').Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test.describe('ProctorX Phase 4 Live Browser E2E & Security Validation', () => {
  test.beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  test.afterAll(async () => {
    await prisma.$disconnect();
  });

  test('authentication, httpOnly cookies, session persistence, role isolation, and logout/expiry', async ({
    page,
    context
  }) => {
    // Invalid login returns safe 401 message
    await signIn(page, CAND_CREDS.email, 'WrongPassword!');
    await expect(page.getByRole('alert')).toContainText('Invalid email or password');

    // Candidate signs in
    await signIn(page, CAND_CREDS.email, CAND_CREDS.password);
    await expect(page.getByRole('heading', { name: 'My Assigned Examinations' })).toBeVisible();

    // Session cookie is httpOnly and NOT stored in localStorage/sessionStorage
    const cookies = await context.cookies();
    const sessionCookie = cookies.find((c) => c.name === 'proctorx_session');
    expect(sessionCookie).toBeTruthy();
    expect(sessionCookie?.httpOnly).toBe(true);

    const storageCounts = await page.evaluate(() => ({
      local: window.localStorage.length,
      session: window.sessionStorage.length
    }));
    expect(storageCounts).toEqual({ local: 0, session: 0 });

    // Reload preserves authenticated session via /api/auth/me
    await page.reload();
    await expect(page.getByRole('heading', { name: 'My Assigned Examinations' })).toBeVisible();

    // Candidate cannot access admin UI or admin API
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Permission Denied' })).toBeVisible();

    const adminApiStatus = await page.evaluate(async () => {
      const r = await fetch('/api/admin/dashboard', { credentials: 'include' });
      return r.status;
    });
    expect(adminApiStatus).toBe(403);

    // Sign out clears session
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('heading', { name: 'ProctorX Sign In' })).toBeVisible();

    // Admin signs in and is blocked from candidate routes/API
    await signIn(page, ADMIN_CREDS.email, ADMIN_CREDS.password);
    await expect(page.getByRole('heading', { name: 'Administration Dashboard' })).toBeVisible();
    await page.goto('/candidate');
    await expect(page.getByRole('heading', { name: 'Permission Denied' })).toBeVisible();

    const candApiStatus = await page.evaluate(async () => {
      const r = await fetch('/api/candidate/exams', { credentials: 'include' });
      return r.status;
    });
    expect(candApiStatus).toBe(403);

    // Simulate expired/revoked session in DB -> next API call returns 401 and redirects to /login
    await prisma.session.updateMany({
      data: { revokedAt: new Date() }
    });
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'ProctorX Sign In' })).toBeVisible();
  });

  test('blocks pre-start question exposure in DOM, network, cache, and storage; enforces expired window', async ({
    page
  }) => {
    const { admin, candidate } = await resetAndSeedTestDb();
    const secretPrompt = 'E2E_SECRET_PRE_START_QUESTION_XYZ';

    const upcomingExam = await prisma.examination.create({
      data: {
        title: 'Upcoming Protected Exam',
        description: 'Pre-start breach prevention',
        instructions: 'Wait until scheduled start.',
        startTime: new Date(Date.now() + 20 * 60_000),
        durationMinutes: 60,
        isPublished: true,
        createdById: admin.id
      }
    });
    await prisma.question.create({
      data: {
        examinationId: upcomingExam.id,
        orderIndex: 1,
        prompt: secretPrompt,
        options: ['SECRET_OPT_A', 'SECRET_OPT_B'],
        correctOptionIndex: 1,
        marks: 5
      }
    });
    await prisma.assignment.create({
      data: {
        examinationId: upcomingExam.id,
        candidateId: candidate.id,
        assignedById: admin.id
      }
    });

    const expiredExam = await prisma.examination.create({
      data: {
        title: 'Expired Window Exam',
        description: 'Already ended',
        instructions: '',
        startTime: new Date(Date.now() - 90 * 60_000),
        durationMinutes: 30,
        isPublished: true,
        createdById: admin.id
      }
    });
    await prisma.assignment.create({
      data: {
        examinationId: expiredExam.id,
        candidateId: candidate.id,
        assignedById: admin.id
      }
    });

    const apiResponses: Array<{ url: string; status: number; cacheControl: string | undefined; body: string }> = [];
    page.on('response', async (res) => {
      if (res.url().includes('/api/')) {
        let body = '';
        try {
          body = await res.text();
        } catch {
          body = '';
        }
        apiResponses.push({
          url: res.url(),
          status: res.status(),
          cacheControl: res.headers()['cache-control'],
          body
        });
      }
    });

    await signIn(page, CAND_CREDS.email, CAND_CREDS.password);
    await expect(page.getByText('Upcoming Protected Exam')).toBeVisible();
    await expect(page.getByText('Expired Window Exam')).toBeVisible();

    // Open upcoming exam metadata
    await page.getByRole('link', { name: 'View Instructions' }).click();
    await expect(page.getByRole('heading', { name: 'Examination Not Yet Started' })).toBeVisible();

    // No /questions or /start call was made, no-store headers present, and secret text is absent everywhere
    expect(apiResponses.some((r) => r.url.includes('/questions'))).toBe(false);
    expect(apiResponses.some((r) => r.url.includes('/start'))).toBe(false);
    for (const r of apiResponses) {
      expect(r.body).not.toContain(secretPrompt);
      expect(r.body).not.toContain('SECRET_OPT_A');
    }
    const examMetaResp = apiResponses.find((r) => r.url.includes(`/api/candidate/exams/${upcomingExam.id}`));
    expect(examMetaResp?.cacheControl).toContain('no-store');

    const htmlContent = await page.content();
    expect(htmlContent).not.toContain(secretPrompt);

    // Direct API bypass attempt from browser before startTime is rejected by server
    const directQuestionFetch = await page.evaluate(async (id) => {
      const r = await fetch(`/api/candidate/exams/${id}/questions`, { credentials: 'include' });
      return { status: r.status, text: await r.text() };
    }, upcomingExam.id);
    expect(directQuestionFetch.status).toBe(403);
    expect(directQuestionFetch.text).not.toContain(secretPrompt);

    // Check built frontend bundle contains zero test secrets or question prompts
    const distAssetsDir = path.resolve(process.cwd(), 'frontend/dist/assets');
    if (fs.existsSync(distAssetsDir)) {
      for (const file of fs.readdirSync(distAssetsDir)) {
        const content = fs.readFileSync(path.join(distAssetsDir, file), 'utf8');
        expect(content).not.toContain(secretPrompt);
        expect(content).not.toContain('AdminDevPass123!');
        expect(content).not.toContain('CandidateDevPass123!');
      }
    }

    // Expired exam state
    await page.goto(`/candidate/exams/${expiredExam.id}`);
    await expect(page.getByRole('heading', { name: 'Examination Window Closed' })).toBeVisible();
  });

  test('full end-to-end admin setup -> candidate exam/save/retry/integrity/submit/appeal -> admin score/review/audit workflow', async ({
    page
  }) => {
    // 1. Admin creates candidate, exam, 2 MCQs, assigns Candidate 1, publishes
    await signIn(page, ADMIN_CREDS.email, ADMIN_CREDS.password);
    await expect(page.getByRole('heading', { name: 'Administration Dashboard' })).toBeVisible();

    // Admin creates a second candidate via UI
    await page.getByLabel('Full name').fill('E2E Created Candidate');
    await page.getByLabel('Email').fill('candidate2@proctorx.local');
    await page.getByLabel('Initial password').fill('Candidate2Pass123!');
    await page.getByRole('button', { name: 'Create Candidate' }).click();
    await expect(page.getByText('Created candidate account for candidate2@proctorx.local.')).toBeVisible();

    // Create exam starting 2 minutes ago (active window)
    await page.getByRole('link', { name: 'Examinations', exact: true }).click();
    const startLocal = (() => {
      const d = new Date(Date.now() - 2 * 60_000);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    })();

    await page.getByLabel('Title').fill('E2E Live Security Assessment');
    await page.getByLabel(/^Start time/i).fill(startLocal);
    await page.getByLabel('Description').fill('Full browser integration test');
    await page.getByLabel('Duration (minutes)').fill('45');
    await page.getByLabel(/Candidate instructions/i).fill('Answer all questions carefully.');
    await page.getByRole('button', { name: 'Create Examination' }).click();
    await expect(page.getByText('Created examination "E2E Live Security Assessment".')).toBeVisible();

    await page.getByRole('link', { name: 'Manage & Attempts' }).first().click();

    // Add Question 1
    await page.getByLabel('Question prompt').fill('Which header prevents caching of exam questions?');
    await page.getByLabel('Option 1').fill('ETag');
    await page.getByLabel('Option 2').fill('Cache-Control: no-store');
    await page.getByLabel('Correct option').selectOption('1');
    await page.getByLabel('Marks').fill('5');
    await page.getByRole('button', { name: 'Add Question' }).click();
    await expect(page.getByText('Question added.')).toBeVisible();

    // Add Question 2
    await page.getByLabel('Question prompt').fill('Which HTTP status rejects unauthorized role access?');
    await page.getByLabel('Option 1').fill('403 Forbidden');
    await page.getByLabel('Option 2').fill('200 OK');
    await page.getByLabel('Correct option').selectOption('0');
    await page.getByLabel('Marks').fill('5');
    await page.getByRole('button', { name: 'Add Question' }).click();
    await expect(page.getByText('Q2 (5 marks)')).toBeVisible();

    // Assign Candidate 1 & publish
    await page.getByLabel(/Synthetic Candidate One/i).check();
    await page.getByRole('button', { name: 'Assign Selected Candidates' }).click();
    await expect(page.getByText(/Assigned 1 new candidate/)).toBeVisible();

    await page.getByLabel('Published').check();
    await page.getByRole('button', { name: 'Save Configuration' }).click();
    await expect(page.getByText('Examination updated.')).toBeVisible();

    // Sign out admin
    await page.getByRole('button', { name: 'Sign out' }).click();

    // 2. Candidate 1 signs in, starts exam, tests save recovery, persistence, integrity events & submission
    await signIn(page, CAND_CREDS.email, CAND_CREDS.password);
    await expect(page.getByText('E2E Live Security Assessment')).toBeVisible();
    await page.getByRole('link', { name: 'Open & Start Exam' }).click();
    await expect(page.getByRole('heading', { name: 'Ready to Start' })).toBeVisible();

    // Capture /questions response to verify no correctOptionIndex or score leaked
    let questionsResponseBody = '';
    let questionsCacheControl = '';
    page.on('response', async (res) => {
      if (res.url().includes('/questions') && res.status() === 200) {
        questionsCacheControl = res.headers()['cache-control'] ?? '';
        questionsResponseBody = await res.text();
      }
    });

    await page.getByRole('button', { name: 'Start Examination' }).click();
    await expect(page.getByText('Which header prevents caching of exam questions?')).toBeVisible();
    expect(questionsCacheControl).toContain('no-store');
    expect(questionsResponseBody).not.toContain('correctOptionIndex');
    expect(questionsResponseBody).not.toContain('"score"');

    // Answer Q1 -> verify save indicator
    await page.getByLabel('Cache-Control: no-store').check();
    await expect(page.getByText(/Saved at/i)).toBeVisible();

    // Reload page -> verify attempt resumes and Q1 answer persisted in PostgreSQL
    await page.reload();
    await expect(page.getByLabel('Cache-Control: no-store')).toBeChecked();

    // Navigate to Q2, simulate one 500 error on save, confirm UI shows error + Retry, then succeed
    await page.getByRole('button', { name: 'Next Question' }).click();
    await expect(page.getByText('Which HTTP status rejects unauthorized role access?')).toBeVisible();

    await page.route('**/api/candidate/attempts/*/responses', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'TRANSIENT_ERROR', message: 'Simulated save failure' } })
      });
    });
    await page.getByLabel('403 Forbidden').check();
    await expect(page.getByRole('alert')).toContainText('Simulated save failure');
    await page.unroute('**/api/candidate/attempts/*/responses');
    await page.getByRole('button', { name: 'Retry Save' }).click();
    await expect(page.getByText(/Saved at/i)).toBeVisible();

    // Trigger 3 browser focus losses -> generates integrity flag without disqualifying candidate
    for (let i = 0; i < 3; i++) {
      const eventPromise = page.waitForResponse(
        (res) => res.url().includes('/integrity-events') && res.request().method() === 'POST'
      );
      await page.evaluate(() => {
        window.dispatchEvent(new Event('blur'));
      });
      await eventPromise;
    }

    // Verify duplicate clientEventId retry does not inflate event count
    const attemptPath = page.url();
    const attemptId = await page.evaluate(async () => {
      const r = await fetch('/api/candidate/exams', { credentials: 'include' });
      const d = await r.json();
      return d.exams[0].attempt.id as string;
    });
    const dedupResult = await page.evaluate(async (id) => {
      const r1 = await fetch(`/api/candidate/attempts/${id}/integrity-events`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventType: 'FOCUS_LOSS', clientEventId: 'e2e-fixed-key-1' })
      });
      const r2 = await fetch(`/api/candidate/attempts/${id}/integrity-events`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventType: 'FOCUS_LOSS', clientEventId: 'e2e-fixed-key-1' })
      });
      return { s1: r1.status, d1: await r1.json(), s2: r2.status, d2: await r2.json() };
    }, attemptId);
    expect(dedupResult.d1.deduplicated).toBe(false);
    expect(dedupResult.d2.deduplicated).toBe(true);
    expect(attemptPath).toContain('/candidate/exams/');

    // Submit via native dialog
    await page.getByRole('button', { name: 'Submit Examination' }).click();
    await expect(page.getByRole('heading', { name: 'Submit Examination?' })).toBeVisible();
    await page.getByRole('button', { name: 'Confirm Submit' }).click();

    await expect(page.getByRole('heading', { name: 'Examination Submitted' })).toBeVisible();
    // Candidate never sees scores or correct answers
    const submittedText = await page.locator('main').innerText();
    expect(submittedText).not.toMatch(/10\s*\/\s*10/);

    // Duplicate direct submission rejected with 409
    const dupSubmitStatus = await page.evaluate(async (id) => {
      const r = await fetch(`/api/candidate/attempts/${id}/submit`, {
        method: 'POST',
        credentials: 'include'
      });
      return r.status;
    }, attemptId);
    expect(dupSubmitStatus).toBe(409);

    // Candidate views integrity flag and submits appeal
    await page.getByRole('link', { name: 'View Integrity Flags & Appeals' }).click();
    await expect(page.getByText('REPEATED_FOCUS_OR_TAB_SWITCH')).toBeVisible();
    await page
      .getByLabel(/Submit an appeal explaining the circumstances/i)
      .fill('My OS battery alert caused brief focus shifts.');
    await page.getByRole('button', { name: 'Submit Appeal' }).click();
    await expect(page.getByText('Your appeal has been submitted for administrator review.')).toBeVisible();

    await page.getByRole('button', { name: 'Sign out' }).click();

    // 3. Admin inspects attempt score (10 / 10), reviews flag, resolves appeal, and verifies audit chain
    await signIn(page, ADMIN_CREDS.email, ADMIN_CREDS.password);
    await page.getByRole('link', { name: 'Examinations', exact: true }).click();
    await page.getByRole('link', { name: 'Manage & Attempts' }).first().click();
    await expect(page.getByText('10 / 10')).toBeVisible();

    await page.getByRole('link', { name: 'View Attempt' }).click();
    await expect(page.getByRole('heading', { name: /Attempt Review: Synthetic Candidate One/i })).toBeVisible();
    await expect(page.getByText('10 / 10')).toBeVisible();
    await expect(page.getByText('EXAM_SUBMITTED')).toBeVisible();

    // Review integrity flag & resolve appeal
    await page.getByRole('link', { name: 'Integrity & Appeals' }).click();
    await page.getByRole('button', { name: /Inspect Evidence & Review/i }).click();
    await page.getByLabel('Review reason / notes').fill('Battery warning explanation verified.');
    await page.getByRole('button', { name: 'Save Review Decision' }).click();
    await expect(page.getByText(/Flag review decision recorded/i)).toBeVisible();

    await page.getByRole('tab', { name: /Candidate Appeals/i }).click();
    await page.getByLabel('Decision reason').fill('Explanation accepted after event timeline review.');
    await page.getByRole('button', { name: 'Resolve Appeal' }).click();
    await expect(page.getByText('Appeal resolved and decision recorded.')).toBeVisible();
    await expect(page.getByText(/Resolved Decision:/i)).toBeVisible();

    // Verify dashboard metrics and audit chain integrity
    await page.getByRole('link', { name: 'Dashboard & Users' }).click();
    await page.getByRole('button', { name: 'Verify Audit Chain' }).click();
    await expect(page.getByText(/Chain intact:/i)).toBeVisible();

    // 404 unknown exam handling
    await page.goto('/admin/exams/00000000-0000-0000-0000-000000000000');
    await expect(page.getByRole('alert')).toContainText('Examination not found');
  });

  test('enforces authoritative server deadline when an active attempt expires mid-session', async ({
    page
  }) => {
    const { admin, candidate } = await resetAndSeedTestDb();
    const exam = await prisma.examination.create({
      data: {
        title: 'Mid-Session Expiry Exam',
        description: 'Authoritative deadline test',
        instructions: 'Answer before deadline.',
        startTime: new Date(Date.now() - 5 * 60_000),
        durationMinutes: 30,
        isPublished: true,
        createdById: admin.id
      }
    });
    await prisma.question.create({
      data: {
        examinationId: exam.id,
        orderIndex: 1,
        prompt: 'Deadline check question?',
        options: ['Option 1', 'Option 2'],
        correctOptionIndex: 0,
        marks: 2
      }
    });
    await prisma.assignment.create({
      data: {
        examinationId: exam.id,
        candidateId: candidate.id,
        assignedById: admin.id
      }
    });

    await signIn(page, CAND_CREDS.email, CAND_CREDS.password);
    await page.getByRole('link', { name: 'Open & Start Exam' }).click();
    await page.getByRole('button', { name: 'Start Examination' }).click();
    await expect(page.getByText('Deadline check question?')).toBeVisible();

    // Expire exam and attempt on the server while browser still has the question open
    const pastStart = new Date(Date.now() - 40 * 60_000);
    const pastExpiry = new Date(Date.now() - 10 * 60_000);
    await prisma.examination.update({
      where: { id: exam.id },
      data: { startTime: pastStart }
    });
    await prisma.attempt.updateMany({
      where: { examinationId: exam.id, candidateId: candidate.id },
      data: { expiresAt: pastExpiry }
    });

    // Candidate attempts to save an answer -> backend rejects with 403 EXAM_EXPIRED and UI transitions to expired state
    await page.getByLabel('Option 1').check();
    await expect(page.getByRole('heading', { name: 'Examination Window Closed' })).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Examination deadline has passed');
  });
});
