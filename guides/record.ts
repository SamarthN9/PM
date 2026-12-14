import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { type APIRequestContext, type Browser, type Locator, type Page, test } from '@playwright/test';
import { PrismaClient, Role } from '@prisma/client';
import { hashPassword } from '../src/lib/crypto';
import { ensureIntegrityRuleConfig } from '../src/services/integrity.service';

/*
 * Films the real app and writes one video, one poster and one list of steps per guide.
 * The app runs in a frame. The caption and the pointer are drawn around it, so they never cover it,
 * and clicking outside the frame really does count as leaving the exam.
 */

const OUT = path.resolve('frontend/src/guides');
const SIZE = { width: 1120, height: 630 };
const CAPTION = 62;
const PASSWORD = 'GuideRecording123!';
const STUDENT = 'alex@example.com';
const EXAMINER = 'examiner@example.com';
const COLLEAGUE = 'jordan@example.com';

const url = process.env.TEST_DATABASE_URL ?? '';
if (!url.includes('test')) throw new Error('Refusing to film on a database that is not for testing.');
const prisma = new PrismaClient({ datasources: { db: { url } } });

const STAGE = `<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="/node_modules/@fontsource-variable/atkinson-hyperlegible-next/index.css">
<style>
  body { margin: 0; overflow: hidden; background: #17211c; font-family: 'Atkinson Hyperlegible Next Variable'; }
  iframe { display: block; width: 100%; height: ${SIZE.height - CAPTION}px; border: 0; background: #fff; }
  #caption { height: ${CAPTION}px; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 25px; font-weight: 600; }
  #pointer { position: fixed; left: 0; top: 0; z-index: 9; transform: translate(560px, 300px); transition: transform .6s cubic-bezier(.4,0,.2,1); pointer-events: none; }
  #pointer svg { display: block; filter: drop-shadow(0 1px 2px #0006); }
  #pointer i { position: absolute; left: -20px; top: -20px; width: 40px; height: 40px; border-radius: 50%; background: #a3134566; transform: scale(0); }
  #pointer.press i { animation: press .45s ease-out; }
  @keyframes press { 30% { transform: scale(1); opacity: 1 } to { transform: scale(1.5); opacity: 0 } }
  #other { position: fixed; right: 60px; top: 90px; width: 430px; border-radius: 10px; overflow: hidden; background: #fff; box-shadow: 0 12px 50px #0007; font: inherit; border: 0; padding: 0; text-align: left; }
  #other[hidden] { display: none }
  #other b { display: block; padding: 12px 18px; background: #394a41; color: #fff; font-size: 17px }
  #other span { display: block; padding: 34px 18px 60px; font-size: 20px }
</style>
<iframe src="about:blank"></iframe>
<div id="caption"></div>
<button id="other" hidden><b>Another window</b><span>A message has arrived.</span></button>
<div id="pointer"><i></i><svg width="26" height="32" viewBox="0 0 13 16"><path d="M0 0v13.2l3.5-3.3 2.2 5.3 2.2-.9-2.2-5.2H11z" fill="#17211c" stroke="#fff" stroke-width="1"/></svg></div>`;

interface Scene {
  app: ReturnType<Page['frameLocator']>;
  request: APIRequestContext;
  page: Page;
  open: (path: string) => Promise<void>;
  step: (caption: string) => Promise<void>;
  click: (target: Locator) => Promise<void>;
  type: (target: Locator, text: string) => Promise<void>;
  wait: (ms: number) => Promise<void>;
}

const guides: Array<{ id: string; role: 'CANDIDATE' | 'ADMIN'; title: string; steps: string[]; seconds: number }> = [];

async function film(
  browser: Browser,
  guide: { id: string; role: 'CANDIDATE' | 'ADMIN'; title: string; start: string },
  act: (scene: Scene) => Promise<void>
) {
  const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 2, baseURL: 'http://127.0.0.1:5183' });
  const page = await context.newPage();
  await page.route('**/__stage', (route) => route.fulfill({ contentType: 'text/html', body: STAGE }));
  // Show the app as real users see it, without the demonstration tools.
  await page.route('**/api/demo', (route) => route.fulfill({ status: 404, json: {} }));
  await signIn(context.request, guide.role === 'ADMIN' ? EXAMINER : STUDENT);
  await page.goto('/__stage');

  const app = page.frameLocator('iframe');
  const wait = (ms: number) => page.waitForTimeout(ms);
  const steps: string[] = [];
  const point = async (target: Locator) => {
    await target.scrollIntoViewIfNeeded();
    const box = (await target.boundingBox())!;
    const [x, y] = [box.x + Math.min(box.width / 2, 160), box.y + box.height / 2];
    await page.evaluate(([x, y]) => {
      document.getElementById('pointer')!.style.transform = `translate(${x}px, ${y}px)`;
    }, [x, y]);
    await wait(700);
    await page.evaluate(() => {
      const pointer = document.getElementById('pointer')!;
      pointer.classList.remove('press');
      void pointer.offsetWidth;
      pointer.classList.add('press');
    });
    await wait(120);
  };
  const scene: Scene = {
    app,
    page,
    wait,
    request: context.request,
    open: async (to) => {
      await page.evaluate((to) => (document.querySelector('iframe')!.src = to), to);
      await app.locator('h1').first().waitFor();
    },
    step: async (caption) => {
      steps.push(caption);
      await page.evaluate((text) => (document.getElementById('caption')!.textContent = text), `${steps.length}. ${caption}`);
      await wait(1100);
    },
    click: async (target) => {
      await point(target);
      await target.click({ force: true });
      await wait(500);
    },
    type: async (target, text) => {
      await point(target);
      await target.click();
      await target.pressSequentially(text, { delay: 28 });
      await wait(250);
    }
  };

  await scene.open(guide.start);
  await page.evaluate(() => document.fonts.ready);
  await wait(600);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guide-'));
  const frames: Array<{ file: string; at: number }> = [];
  const cdp = await context.newCDPSession(page);
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const file = path.join(dir, `${String(frames.length).padStart(5, '0')}.jpg`);
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
    frames.push({ file, at: metadata.timestamp! });
    void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95 });
  await act(scene);
  await wait(1800);
  const end = Date.now() / 1000;
  await cdp.send('Page.stopScreencast');
  await context.close();

  // The browser sends a frame only when something changes, so each frame is held until the next one.
  const list = frames
    .map((f, i) => `file '${f.file}'\nduration ${Math.max(0.001, (frames[i + 1]?.at ?? end) - f.at).toFixed(4)}`)
    .join('\n');
  fs.writeFileSync(path.join(dir, 'list.txt'), `${list}\nfile '${frames[frames.length - 1]!.file}'\n`);
  const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
  const video = path.join(OUT, `${guide.id}.mp4`);
  ffmpeg(
    '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'),
    '-vf', 'fps=30,scale=1280:720:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-crf', '25',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', video
  );
  fs.rmSync(dir, { recursive: true });

  const length = Number(
    execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video]).toString()
  );
  // A picture from past the middle, where each guide looks different.
  ffmpeg('-ss', String(length * 0.6), '-i', video, '-frames:v', '1', '-q:v', '4', path.join(OUT, `${guide.id}.jpg`));
  const { id, role, title } = guide;
  guides.push({ id, role, title, steps, seconds: Math.round(length) });
}

async function signIn(request: APIRequestContext, email: string) {
  const res = await request.post('/api/auth/login', { data: { email, password: PASSWORD } });
  if (!res.ok()) throw new Error(`Could not sign in as ${email}`);
}

async function loadExam(request: APIRequestContext, startsInSeconds: number): Promise<string> {
  const res = await request.post('/api/demo/exam', { data: { startsInSeconds, durationMinutes: 15 } });
  return (await res.json()).exam.id;
}

test.describe.configure({ mode: 'serial' });

test.beforeEach(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE "User", "Examination", "AuditRecord", "IntegrityRuleConfig" CASCADE');
  await ensureIntegrityRuleConfig(prisma);
  for (const [name, email, role] of [
    ['Exam Office', EXAMINER, Role.ADMIN],
    ['Jordan Blake', COLLEAGUE, Role.ADMIN],
    ['Sam Lee', 'sam@example.com', Role.CANDIDATE],
    ['Alex Morgan', STUDENT, Role.CANDIDATE]
  ] as const) {
    await prisma.user.create({ data: { name, email, role, passwordHash: hashPassword(PASSWORD) } });
  }
});

test.afterAll(async () => {
  fs.writeFileSync(path.join(OUT, 'guides.json'), `${JSON.stringify(guides, null, 2)}\n`);
  await prisma.$disconnect();
});

const asStudent = async (browser: Browser) => {
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:5183' });
  await signIn(context.request, STUDENT);
  return context.request;
};

test('take an exam', async ({ browser }) => {
  await loadExam(await asStudent(browser), 10);
  await film(browser, { id: 'take-exam', role: 'CANDIDATE', title: 'Take an exam', start: '/candidate' }, async (s) => {
    await s.step('Open your exam');
    await s.click(s.app.getByRole('link', { name: 'Open', exact: true }));
    await s.step('Wait for the Start button');
    const start = s.app.getByRole('button', { name: 'Start exam' });
    await start.waitFor({ timeout: 20_000 });
    await s.click(start);
    await s.step('Choose an answer. It saves by itself');
    await s.click(s.app.getByText('Stack', { exact: true }));
    await s.click(s.app.getByRole('button', { name: 'Next' }));
    await s.click(s.app.getByText('Structured Query Language'));
    await s.step('Jump to any question here');
    await s.click(s.app.getByRole('button', { name: /^Question 5/ }));
    await s.click(s.app.getByText('A commit'));
    await s.step('Finish when you are ready');
    await s.click(s.app.getByRole('button', { name: 'Finish exam' }));
    await s.wait(900);
    await s.click(s.app.getByRole('button', { name: 'Yes, hand it in' }));
    await s.app.getByText('Your exam is handed in').waitFor();
  });
});

test('appeal a review', async ({ browser }) => {
  const id = await loadExam(await asStudent(browser), 5);
  await new Promise((r) => setTimeout(r, 5500));
  await film(browser, { id: 'appeal', role: 'CANDIDATE', title: 'If you leave the page', start: `/candidate/exams/${id}` }, async (s) => {
    const other = s.page.locator('#other');
    const leaveAndReturn = async () => {
      await other.evaluate((el) => el.removeAttribute('hidden'));
      await s.click(other);
      await s.wait(500);
      await other.evaluate((el) => el.setAttribute('hidden', ''));
    };
    const back = s.app.getByRole('button', { name: 'Back to my exam' });
    await s.click(s.app.getByRole('button', { name: 'Start exam' }));
    await s.click(s.app.getByText('Stack', { exact: true }));
    await s.step('Leave the page and you get a warning');
    await leaveAndReturn();
    await s.wait(1200);
    await s.click(back);
    await s.step('The second one is your last warning');
    await leaveAndReturn();
    await s.wait(1200);
    await s.click(back);
    await s.step('The third time, your exam locks. Your answers are safe');
    await leaveAndReturn();
    await s.app.getByText('Your exam is locked').waitFor();
    await s.wait(1800);
    await s.step('Tell us what happened, then send');
    await s.type(s.app.getByLabel('Tell us what happened'), 'Message pop-ups kept taking over my screen.');
    await s.click(s.app.getByRole('button', { name: 'Send my appeal' }));
    await s.app.getByText('You sent an appeal').waitFor();
    await s.step('Wait here while a person decides');
    const examiner = await browser.newContext({ baseURL: 'http://127.0.0.1:5183' });
    await signIn(examiner.request, EXAMINER);
    const { appeals } = await (await examiner.request.get('/api/admin/appeals')).json();
    await examiner.request.post(`/api/admin/appeals/${appeals[0].id}/review`, {
      data: { status: 'RESOLVED', decision: 'APPROVED', decisionReason: 'Thank you. Please carry on.' }
    });
    await s.app.getByText('Your exam is unlocked.').waitFor();
    await s.step('Accepted: your exam opens again, with your time back');
    await s.wait(1200);
  });
});

test('create an exam', async ({ browser }) => {
  await film(browser, { id: 'create-exam', role: 'ADMIN', title: 'Create an exam', start: '/admin' }, async (s) => {
    await s.step('Press Create an exam');
    await s.click(s.app.getByRole('link', { name: 'Create an exam' }));
    await s.step('Fill in the basics');
    await s.type(s.app.getByLabel('Exam name'), 'Networks, Unit 1');
    await s.type(s.app.getByLabel('Short description'), 'End of unit test');
    const save = s.app.getByRole('button', { name: 'Save and add questions' });
    await s.click(save);
    await s.step('Write a question and mark the right answer');
    await s.type(s.app.getByLabel('Question', { exact: true }), 'Which port does HTTPS use?');
    await s.type(s.app.getByLabel('Answer A', { exact: true }), '80');
    await s.type(s.app.getByLabel('Answer B', { exact: true }), '443');
    await s.click(s.app.getByLabel('Answer B is correct'));
    await s.click(s.app.getByRole('button', { name: 'Add question' }));
    await s.step('Choose who takes it');
    await s.click(s.app.getByLabel(/Alex Morgan/));
    await s.click(s.app.getByLabel(/Sam Lee/));
    await s.click(s.app.getByRole('button', { name: 'Add to exam' }));
    await s.step('Publish');
    await s.click(s.app.getByRole('button', { name: 'Publish exam' }));
    await s.app.getByText('The exam is published.').waitFor();
  });
});

/** A locked exam with an appeal, ready for an examiner. Returns the flag's id. */
async function prepareAppeal(browser: Browser): Promise<string> {
  const student = await asStudent(browser);
  const exam = await loadExam(student, 5);
  await new Promise((r) => setTimeout(r, 5500));
  const { attempt } = await (await student.post(`/api/candidate/exams/${exam}/start`)).json();
  for (let i = 0; i < 3; i++) {
    for (const [eventType, metadata] of [['TAB_SWITCH', {}], ['FOCUS_REGAIN', { awaySeconds: 2 }]] as const) {
      await student.post(`/api/candidate/attempts/${attempt.id}/integrity-events`, {
        data: { eventType, clientEventId: `guide-${i}-${eventType}`, metadata }
      });
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  const { flags } = await (await student.get('/api/candidate/flags')).json();
  await student.post('/api/candidate/appeals', {
    data: { integrityFlagId: flags[0].id, reason: 'Message pop-ups kept taking over my screen.' }
  });
  return flags[0].id;
}

test('review what happened', async ({ browser }) => {
  await prepareAppeal(browser);
  await film(browser, { id: 'review', role: 'ADMIN', title: 'Review what happened', start: '/admin' }, async (s) => {
    await s.step('A locked student is waiting. Open the review');
    await s.click(s.app.getByRole('link', { name: 'Open reviews' }));
    await s.click(s.app.getByRole('link', { name: 'Alex Morgan' }));
    await s.step('Read what happened');
    await s.wait(1500);
    await s.step('Decide, and say why');
    await s.click(s.app.getByLabel('No problem found'));
    await s.type(s.app.getByLabel('Why?'), 'Short absences that fit the pop-ups.');
    await s.click(s.app.getByRole('button', { name: 'Save decision' }));
    await s.app.getByText(/Decision saved/).waitFor();
    await s.step('The student’s exam is open again');
  });
});

test('answer an appeal', async ({ browser }) => {
  const flagId = await prepareAppeal(browser);
  // A colleague made the first decision, so that a different person answers the appeal.
  const colleague = await browser.newContext({ baseURL: 'http://127.0.0.1:5183' });
  await signIn(colleague.request, COLLEAGUE);
  await colleague.request.post(`/api/admin/flags/${flagId}/review`, {
    data: { reviewStatus: 'CONFIRMED_VIOLATION', reviewNotes: 'Left the exam page three times.' }
  });
  await film(browser, { id: 'answer-appeal', role: 'ADMIN', title: 'Answer an appeal', start: '/admin' }, async (s) => {
    await s.step('Open the appeal');
    await s.click(s.app.getByRole('link', { name: 'Open appeals' }));
    await s.click(s.app.getByRole('link', { name: 'Alex Morgan' }));
    await s.step('Read both sides');
    await s.app.getByText('The candidate’s appeal').scrollIntoViewIfNeeded();
    await s.wait(1500);
    await s.step('Accept it or not, and say why. This is final');
    await s.click(s.app.getByLabel('Accept the appeal', { exact: true }));
    await s.type(s.app.getByLabel('What should we tell the candidate?'), 'Thank you. Please carry on.');
    await s.click(s.app.getByRole('button', { name: 'Send final answer' }));
    await s.app.getByText(/This answer is final/).waitFor();
  });
});

test('check the audit trail', async ({ browser }) => {
  const student = await asStudent(browser);
  await loadExam(student, 5);
  await film(browser, { id: 'audit', role: 'ADMIN', title: 'Check the audit trail', start: '/admin' }, async (s) => {
    await s.step('Open Audit trail');
    await s.click(s.app.getByRole('link', { name: 'Audit trail' }));
    await s.step('Check the whole trail');
    await s.click(s.app.getByRole('button', { name: 'Check the whole trail' }));
    await s.app.getByText(/records match/).waitFor();
    await s.step('Green means nothing was changed');
    await s.wait(1200);
    await s.step('Keep a copy of the fingerprint elsewhere');
  });
});
