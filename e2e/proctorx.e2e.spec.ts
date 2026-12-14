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
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test.describe('ProctorX in a real browser', () => {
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
    await expect(page.getByRole('heading', { name: /^Hello/ })).toBeVisible();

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
    await expect(page.getByRole('heading', { name: /^Hello/ })).toBeVisible();

    // Candidate cannot access admin UI or admin API
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'This page is not for your account' })).toBeVisible();

    const adminApiStatus = await page.evaluate(async () => {
      const r = await fetch('/api/admin/dashboard', { credentials: 'include' });
      return r.status;
    });
    expect(adminApiStatus).toBe(403);

    // Sign out clears session
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

    // Admin signs in and is blocked from candidate routes/API
    await signIn(page, ADMIN_CREDS.email, ADMIN_CREDS.password);
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await page.goto('/candidate');
    await expect(page.getByRole('heading', { name: 'This page is not for your account' })).toBeVisible();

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
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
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
    await page.getByRole('link', { name: 'Open', exact: true }).click();
    await expect(page.getByRole('heading', { name: /^Starts in/ })).toBeVisible();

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
    await expect(page.getByRole('heading', { name: 'This exam is closed' })).toBeVisible();
  });

  test('full end-to-end admin setup -> candidate exam/save/retry/integrity/submit/appeal -> admin score/review/audit workflow', async ({
    page
  }) => {
    // 1. Admin creates candidate, exam, 2 MCQs, assigns Candidate 1, publishes
    await signIn(page, ADMIN_CREDS.email, ADMIN_CREDS.password);
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();

    await page.getByRole('link', { name: 'Candidates', exact: true }).click();
    await page.getByLabel('Full name').fill('E2E Created Candidate');
    await page.getByRole('textbox', { name: 'Email' }).fill('candidate2@proctorx.local');
    await page.getByLabel('First password').fill('Candidate2Pass123!');
    await page.getByRole('button', { name: 'Add candidate' }).click();
    await expect(page.getByText(/can now sign in with candidate2@proctorx.local/)).toBeVisible();

    // Create an exam that is already inside its window
    await page.getByRole('link', { name: 'Exams', exact: true }).click();
    await page.getByRole('link', { name: 'Create an exam' }).click();
    const startLocal = (() => {
      const d = new Date(Date.now() - 2 * 60_000);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    })();
    await page.getByLabel('Exam name').fill('E2E Live Security Assessment');
    await page.getByLabel('Short description').fill('Full browser integration test');
    await page.getByLabel('Start date and time').fill(startLocal);
    await page.getByLabel('Length in minutes').fill('45');
    await page.getByLabel('Instructions for candidates').fill('Answer all questions carefully.');
    await page.getByRole('button', { name: 'Save and add questions' }).click();
    await expect(page.getByRole('heading', { name: 'E2E Live Security Assessment' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Publish exam' })).toBeDisabled();

    const addQuestion = async (prompt: string, a: string, b: string, correct: 'A' | 'B') => {
      await page.getByLabel('Question', { exact: true }).fill(prompt);
      await page.getByLabel('Answer A', { exact: true }).fill(a);
      await page.getByLabel('Answer B', { exact: true }).fill(b);
      await page.getByLabel(`Answer ${correct} is correct`).check({ force: true });
      await page.getByLabel('Marks').fill('5');
      await page.getByRole('button', { name: 'Add question' }).click();
      await expect(page.getByRole('heading', { name: prompt })).toBeVisible();
    };
    await addQuestion('Which header prevents caching of exam questions?', 'ETag', 'Cache-Control: no-store', 'B');
    await addQuestion('Which HTTP status rejects unauthorized role access?', '403 Forbidden', '200 OK', 'A');

    await page.getByLabel(/Synthetic Candidate One/).check();
    await page.getByRole('button', { name: 'Add to exam' }).click();
    await expect(page.getByText('1 candidate added to this exam.')).toBeVisible();
    await page.getByRole('button', { name: 'Publish exam' }).click();
    await expect(page.getByText('The exam is published.')).toBeVisible();

    // Sign out admin
    await page.getByRole('button', { name: 'Sign out' }).click();

    // 2. Candidate 1 signs in, starts exam, tests save recovery, persistence, integrity events & submission
    await signIn(page, CAND_CREDS.email, CAND_CREDS.password);
    await expect(page.getByText('E2E Live Security Assessment')).toBeVisible();
    await page.getByRole('link', { name: 'Go to exam' }).click();
    await expect(page.getByRole('heading', { name: 'You can start now' })).toBeVisible();

    // Capture /questions response to verify no correctOptionIndex or score leaked
    let questionsResponseBody = '';
    let questionsCacheControl = '';
    page.on('response', async (res) => {
      if (res.url().includes('/questions') && res.status() === 200) {
        questionsCacheControl = res.headers()['cache-control'] ?? '';
        questionsResponseBody = await res.text();
      }
    });

    await page.getByRole('button', { name: 'Start exam' }).click();
    await expect(page.getByText('Which header prevents caching of exam questions?')).toBeVisible();
    expect(questionsCacheControl).toContain('no-store');
    expect(questionsResponseBody).not.toContain('correctOptionIndex');
    expect(questionsResponseBody).not.toContain('"score"');

    // Answer Q1 -> verify save indicator
    await page.getByText('Cache-Control: no-store').click();
    await expect(page.getByText(/Answer saved at/)).toBeVisible();

    // Reload page -> verify attempt resumes and Q1 answer persisted in PostgreSQL
    await page.reload();
    await expect(page.getByLabel('Cache-Control: no-store')).toBeChecked();

    // Navigate to Q2, simulate one 500 error on save, confirm UI shows error + Retry, then succeed
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('Which HTTP status rejects unauthorized role access?')).toBeVisible();

    await page.route('**/api/candidate/attempts/*/responses', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'TRANSIENT_ERROR', message: 'Simulated save failure' } })
      });
    });
    await page.getByText('403 Forbidden').click();
    await expect(page.getByRole('alert')).toContainText('Simulated save failure');
    await page.unroute('**/api/candidate/attempts/*/responses');
    await page.getByRole('button', { name: 'Save again' }).click();
    await expect(page.getByText(/Answer saved at/)).toBeVisible();

    // One tab switch fires blur AND visibilitychange but must count once; three absences raise one review
    const leaveAndReturn = async () => {
      const back = page.waitForResponse(
        (res) => res.url().includes('/integrity-events') && (res.request().postData() ?? '').includes('FOCUS_REGAIN')
      );
      await page.evaluate(() => {
        const setVisibility = (value: string) => {
          Object.defineProperty(document, 'visibilityState', { value, configurable: true });
          document.dispatchEvent(new Event('visibilitychange'));
        };
        window.dispatchEvent(new Event('blur'));
        setVisibility('hidden');
        setVisibility('visible');
        window.dispatchEvent(new Event('focus'));
      });
      await back;
    };
    const awayEvents = () =>
      prisma.integrityEvent.count({ where: { eventType: { in: ['FOCUS_LOSS', 'TAB_SWITCH'] } } });
    expect(await awayEvents()).toBe(0); // the refresh above is not an absence
    await leaveAndReturn();
    await expect(page.getByRole('heading', { name: 'Warning 1 of 3' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to my exam' }).click();
    await page.goto('/candidate'); // leaving the exam page and reopening it is one absence
    await page.getByRole('link', { name: 'Continue exam' }).click();
    await expect(page.getByRole('heading', { name: 'Last warning' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to my exam' }).click();
    await expect.poll(awayEvents).toBe(2);
    expect(await prisma.integrityFlag.count()).toBe(0);
    await leaveAndReturn();
    await expect.poll(() => prisma.integrityFlag.count()).toBe(1);
    await expect(page.getByRole('heading', { name: 'Your exam is locked' })).toBeVisible();
    await page.reload(); // refreshing does not get around the lock
    await expect(page.getByRole('heading', { name: 'Your exam is locked' })).toBeVisible();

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
        body: JSON.stringify({ eventType: 'FOCUS_REGAIN', clientEventId: 'e2e-fixed-key-1' })
      });
      const r2 = await fetch(`/api/candidate/attempts/${id}/integrity-events`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventType: 'FOCUS_REGAIN', clientEventId: 'e2e-fixed-key-1' })
      });
      return { s1: r1.status, d1: await r1.json(), s2: r2.status, d2: await r2.json() };
    }, attemptId);
    expect(dedupResult.d1.deduplicated).toBe(false);
    expect(dedupResult.d2.deduplicated).toBe(true);
    expect(attemptPath).toContain('/candidate/exams/');

    // The student appeals on the locked screen, the examiner accepts, and the exam opens again by itself
    await page.getByLabel('Tell us what happened').fill('My OS battery alert caused brief focus shifts.');
    await page.getByRole('button', { name: 'Send my appeal' }).click();
    await expect(page.getByText('You sent an appeal')).toBeVisible();
    const examinerContext = await page.context().browser()!.newContext({ baseURL: new URL(page.url()).origin });
    const examiner = await examinerContext.newPage();
    await signIn(examiner, ADMIN_CREDS.email, ADMIN_CREDS.password);
    await expect(examiner.getByText('1 student is locked out of an exam.')).toBeVisible();
    await examiner.getByRole('link', { name: 'Reviews', exact: true }).click();
    await examiner.getByRole('link', { name: 'Synthetic Candidate One' }).click();
    await examiner.getByLabel('An exam rule was broken').check(); // the exam stays locked, and the appeal stays open
    await examiner.getByLabel('Why?').fill('Three absences.');
    await examiner.getByRole('button', { name: 'Save decision' }).click();
    await expect(examiner.getByText(/Decision saved/)).toBeVisible();
    await expect(examiner.getByText('Exam locked', { exact: true })).toBeVisible();
    await examiner.getByLabel('Accept the appeal', { exact: true }).check();
    await examiner.getByLabel('What should we tell the candidate?').fill('Explanation accepted after timeline review.');
    await examiner.getByRole('button', { name: 'Send final answer' }).click();
    await expect(examiner.getByText(/This answer is final/)).toBeVisible();
    await examinerContext.close();
    await expect(page.getByText('Your exam is unlocked.')).toBeVisible();

    // Submit via native dialog
    await page.getByRole('button', { name: 'Finish exam' }).click();
    await expect(page.getByRole('heading', { name: 'Hand in your exam?' })).toBeVisible();
    await page.getByRole('button', { name: 'Yes, hand it in' }).click();

    await expect(page.getByRole('heading', { name: 'Your exam is handed in' })).toBeVisible();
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

    // Candidate sees the review and the answer to the appeal
    await page.getByRole('link', { name: 'Reviews and appeals' }).first().click();
    await expect(page.getByText(/Left the exam window several times/)).toBeVisible();
    await expect(page.getByText(/Explanation accepted/)).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).click();

    // 3. Admin sees marks, reviews the flag, answers the appeal, and checks the audit trail
    await signIn(page, ADMIN_CREDS.email, ADMIN_CREDS.password);
    await expect(page.getByText('1 review needs a decision')).toBeHidden();
    await page.getByRole('link', { name: 'Exams', exact: true }).click();
    await page.getByRole('link', { name: 'E2E Live Security Assessment' }).click();
    await expect(page.getByText('10 of 10')).toBeVisible();
    await page.getByRole('link', { name: /Open Synthetic Candidate One/ }).click();
    await expect(page.getByText('10 of 10')).toBeVisible();
    await expect(page.getByText('Finished the exam')).toBeVisible();

    await page.getByRole('link', { name: 'Reviews', exact: true }).click();
    await page.getByRole('link', { name: 'All (1)' }).click();
    await page.getByRole('link', { name: 'Synthetic Candidate One' }).click();
    await page.getByRole('button', { name: 'Change this decision' }).click();
    await page.getByLabel('No problem found').check();
    await page.getByLabel('Why?').fill('Battery warning explanation verified.');
    await page.getByRole('button', { name: 'Save decision' }).click();
    await expect(page.getByText(/original record has not been changed/)).toBeVisible();
    await expect(page.getByText(/This answer is final/)).toBeVisible();

    await page.getByRole('link', { name: 'Audit trail' }).click();
    await page.getByRole('button', { name: 'Check the whole trail' }).click();
    await expect(page.getByText(/All \d+ records match/)).toBeVisible();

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
    await page.getByRole('link', { name: 'Go to exam' }).click();
    await page.getByRole('button', { name: 'Start exam' }).click();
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

    // Candidate attempts to save an answer -> backend rejects with 403 EXAM_EXPIRED
    await page.getByText('Option 1').click();
    // The late answer is refused, and what was saved before the deadline is handed in and marked.
    await expect(page.getByRole('heading', { name: 'Your exam is handed in' })).toBeVisible();
    await expect(page.getByText(/Time ran out/)).toBeVisible();
    const closed = await prisma.attempt.findFirstOrThrow({ where: { examinationId: exam.id } });
    expect(closed).toMatchObject({ status: 'SUBMITTED', score: 0, maxScore: 2 });
  });

  test('demonstration: one-click sign-in, a sample exam in 5 seconds, and the early request refused', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Student', exact: true }).click();
    await page.getByRole('button', { name: 'Load sample exam' }).click();
    await expect(page.getByRole('heading', { name: /^Starts in/ })).toBeVisible();
    await page.getByRole('button', { name: 'Try to get the questions early' }).click();
    await expect(page.getByText(/Refused \(403\)/)).toBeVisible();
    expect(await page.content()).not.toContain('last in, first out');

    // The button appears by itself when the server says it is time.
    await page.getByRole('button', { name: 'Start exam' }).click({ timeout: 10_000 });
    await expect(page.getByText(/last in, first out/)).toBeVisible();
    expect(await prisma.auditRecord.count({ where: { eventType: 'UNAUTHORIZED_QUESTION_ACCESS' } })).toBe(1);
  });
});
