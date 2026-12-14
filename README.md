# ProctorX

Online certification exams where the questions stay on the server until the start time, a person reviews anything unusual, and candidates can appeal.

Software Engineering & Project Management, Case Study 10.

## Case study checklist

### Deliverables

| Deliverable | Document |
| --- | --- |
| Function point estimation report | [docs/1-function-point-report.docx](./docs/1-function-point-report.docx) |
| Software requirements specification | [docs/2-srs.docx](./docs/2-srs.docx) |
| Design pack | [docs/3-design-pack.docx](./docs/3-design-pack.docx) |
| Security test plan | [docs/4-security-test-plan.docx](./docs/4-security-test-plan.docx) |
| Accuracy evaluation plan | [docs/5-accuracy-evaluation-plan.docx](./docs/5-accuracy-evaluation-plan.docx) |
| Risk register and ethics note | [docs/6-risk-register-and-ethics.docx](./docs/6-risk-register-and-ethics.docx) |
| Flowcharts of how everything works | [docs/7-flowcharts.docx](./docs/7-flowcharts.docx), and as pictures in [docs/flowcharts](./docs/flowcharts) |

![How the whole system works](./docs/flowcharts/01-whole-system.png)

### Requirements

| The case study asks for | Where it is met |
| --- | --- |
| Stream questions just in time | `src/services/exam.service.ts`; proof in the [design pack](./docs/3-design-pack.docx) |
| Re-test the original cache attack | SEC-01 and SEC-02; `e2e/proctorx.e2e.spec.ts` |
| Flag behaviour without accusing | `src/services/integrity.service.ts`; [SRS 5.2](./docs/2-srs.docx) |
| Tamper-evident audit trail | `src/services/audit.service.ts`; `tests/audit-chain.test.ts` |
| State which error the system avoids, with justification | [SRS 5.2, AR-03](./docs/2-srs.docx) |
| Thresholds of 2% and 5% | [SRS 5.1](./docs/2-srs.docx). **Not yet shown to be met:** this needs the trial in the [evaluation plan](./docs/5-accuracy-evaluation-plan.docx) |
| Appeal process as a requirement | [SRS 5.5](./docs/2-srs.docx) |
| Warn the student, lock the exam, let them appeal | `src/services/lock.service.ts`; [SRS 5.4](./docs/2-srs.docx); `tests/exam-lock.test.ts` |
| UFP, VAF, AFP, KLOC, COCOMO | 318, 1.08, 343.44, 18.20, 77.35 person-months |
| Why FP before code, and not LOC | [Estimation report, section 5](./docs/1-function-point-report.docx) |
| Is a 12% security budget enough? | [Estimation report, section 6](./docs/1-function-point-report.docx) |
| Shift-left checks and manual testing | [Security test plan, sections 4 and 5](./docs/4-security-test-plan.docx); `.github/workflows/ci.yml` |
| Reputational risk scored beside technical risk | [Risk register](./docs/6-risk-register-and-ethics.docx) |

## Run it

You need Node.js 22 or newer and PostgreSQL 17.

```bash
createdb proctorx_dev && createdb proctorx_test
cp .env.example .env            # then set your database address
npm install && npm run prisma:generate && npm run prisma:migrate
npm run db:seed                 # demo accounts
npm run dev                     # API on port 4000
```

In a second terminal:

```bash
cd frontend && npm install && npm run dev
```

Open http://localhost:5173.

| Account (development only) | Password |
| --- | --- |
| `admin@proctorx.local` | `AdminDevPass123!` |
| `candidate1@proctorx.local` | `CandidateDevPass123!` |
| `candidate2@proctorx.local` | `CandidateDevPass123!` |

The sign-in page has a one-click button for each account.

## Show it (about 3 minutes)

Use two windows, one of them private, so both people stay signed in.

1. **Window 1:** choose **Examiner**. **Window 2:** choose **Student**.
2. **Student:** choose 15 sec and press **Load sample exam**.
3. Press **Try to get the questions early**. The server refuses. This is the original breach, repeated.
4. The Start button appears by itself. Start, and answer a question.
5. Switch to another window and back. A warning appears each time. The third time, the exam locks.
6. **Student:** write an appeal on the locked page and send it.
7. **Examiner:** the Overview says a student is locked out. Press **Open appeals**, open the case, accept it and send the answer.
8. **Student:** the exam opens again by itself, with the lost time added back. Finish the exam.
9. **Examiner:** open **Audit trail** and press **Check the whole trail**.

To show the automatic hand-in, load a sample exam that lasts 1 minute and wait.

The demo accounts and the sample exam do not exist when `NODE_ENV=production`.

## Guide videos

Short videos of the real app are on the **Help** page, on the public page, and behind **Watch how** buttons. To film them again after changing the interface (needs `ffmpeg`):

```bash
npm run guides:record
```

## Word documents

The documents in `docs` are made from the text and flowcharts in `docs/source`. Edit those, then run:

```bash
npm run docs:build
```

## Test it

```bash
DATABASE_URL="postgresql://<user>@localhost:5432/proctorx_test?schema=public" npm run prisma:migrate:deploy
npm run build:all
npm test                        # API and security, real database
(cd frontend && npm test)       # interface
npm run test:e2e                # whole system in a real browser
```

## Deploy it

`render.yaml` describes one web service and one PostgreSQL database. After the first deploy, create the first administrator with `npm run db:bootstrap-admin`, using `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD`. The development seed refuses to run in production. Rollback steps are in the [design pack](./docs/3-design-pack.docx).
