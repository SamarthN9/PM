# Security Test Plan

ProctorX, Case Study 10.

## 1. Test layers

| Layer | Command | Runs against |
| --- | --- | --- |
| Backend and security | `npm test` | Real PostgreSQL 17 test database |
| Interface components | `cd frontend && npm test` | Simulated browser and API |
| Full system | `npm run build && npm run test:e2e` | Real Chromium, API and PostgreSQL |

## 2. The original attack, repeated

In the old system, a candidate opened the exam page fifteen minutes early and found the paper in the browser cache. **SEC-01 and SEC-02 repeat this on every change.** The browser test puts a marker sentence in a question, opens the exam 20 minutes early as the assigned candidate, and then looks for the marker in:

1. every API response the page received
2. the rendered page
3. the reply to a direct request for the questions
4. the built JavaScript files

It also checks that the page made no request for questions, that replies carry `Cache-Control: no-store`, and that nothing is in browser storage after sign-in. The test fails if the marker appears anywhere.

## 3. Attack cases

| ID | Attack / Threat Scenario | Verification Method | Expected & Observed Result |
| --- | --- | --- | --- |
| **SEC-01** | **Historic 15-min Pre-Exam Cache Inspection:** Candidate loads exam page before `startTime` and inspects DOM, Network, Storage, and Cache. | Supertest (`tests/exam-delivery.test.ts`), Fake Clock (`tests/validation-security.test.ts`), Playwright (`e2e/proctorx.e2e.spec.ts`) | **Pass:** Only metadata/instructions returned; `/questions` & `/start` not called; zero prompt/option text in HTML, web storage, or the built JavaScript files; `Cache-Control: no-store` enforced. |
| **SEC-02** | **Direct Pre-Start API Bypass:** Candidate sends `GET /api/candidate/exams/:id/questions` or `POST .../start` at `startTime - 1ms`. | Supertest + Browser `fetch()` inside Playwright | **Pass:** Rejected with `403 EXAM_NOT_STARTED`; `UNAUTHORIZED_QUESTION_ACCESS` recorded in `AuditRecord`. |
| **SEC-03** | **Unassigned / Unpublished Exam Access & IDOR:** Unassigned candidate or Candidate B accesses Candidate A's attempt, responses, or appeals. | Supertest (`tests/exam-delivery.test.ts`, `tests/validation-security.test.ts`) | **Pass:** Rejected with `403`. |
| **SEC-04** | **Privilege Escalation (RBAC):** Candidate calls `/api/admin/*` or `/api/audit*`; Admin calls `/api/candidate/*`. | Supertest + Playwright | **Pass:** Rejected with `403 FORBIDDEN`. |
| **SEC-05** | **Answer Key & Score Leakage:** Inspect `/questions`, `/responses`, `/submit`, and candidate UI DOM for `correctOptionIndex` or `score`. | Supertest + Playwright network capture | **Pass:** Candidate payloads and UI never contain `correctOptionIndex` or `score`; admin routes expose scores only to `ADMIN`. |
| **SEC-06** | **Session Expiration / Revocation / Forgery:** Replay logged-out, expired, or forged cookie. | Supertest (`tests/auth.test.ts`) + Playwright DB revocation | **Pass:** Rejected with `401 SESSION_INVALID`; frontend clears state and routes to `/login`. |
| **SEC-07** | **Submission Race & Event Inflation:** 5 concurrent `POST /submit` calls; 4 concurrent retries with same `clientEventId`. | Supertest `Promise.all` (`tests/validation-security.test.ts`) + Playwright | **Pass:** Exactly 1 submit succeeds (`200`), 4 return `409`; `clientEventId` deduplicates retries (`deduplicated: true`) without inflating counts. |
| **SEC-08** | **Audit Chain Tampering & Deletion:** Directly modify `eventData` or delete row `#2` in PostgreSQL. | Supertest (`tests/audit-chain.test.ts`) | **Pass:** `GET /api/audit/verify` detects mismatch (`valid: false`, `brokenAtSequence: 2`) and never silently repairs the chain. |
| **SEC-09** | **HTTPS Redirect & Same-Origin Production Headers:** `X-Forwarded-Proto: http` in `NODE_ENV=production`. | Supertest (`tests/production-serving.test.ts`) | **Pass:** `301` redirect to `https://`; `index.html` served with `no-store`; unknown `/api/*` returns `404` JSON. |
| **SEC-10** | **Peeking at another paper during an exam:** a candidate sitting exam A requests the questions of exam B. | Supertest (`tests/fairness-fixes.test.ts`) | **Pass:** Refused with `403`, no question text returned, and a human review is requested on the attempt in progress. |
| **SEC-11** | **Rewriting a decision:** a reviewer changes an earlier decision and its notes. | Supertest (`tests/fairness-fixes.test.ts`) | **Pass:** Both decisions and both reasons remain in the audit trail. |
| **SEC-12** | **Demo tools in production:** request the demo accounts or create a sample exam on the live system. | Supertest (`tests/sample-exam.test.ts`) | **Pass:** `404` for both. Outside production, a sample exam's questions are still refused before its start time. |
| **SEC-13** | **Getting round the lock:** a locked candidate refreshes, restarts, asks for the questions or sends an answer directly. | Supertest (`tests/exam-lock.test.ts`) + Playwright | **Pass:** Refused with `409 ATTEMPT_LOCKED`. After an accepted appeal, the time returned matches the time lost, and the audit chain stays valid. |

## 4. Security checks in the pipeline (shift left)

These run on every push and pull request, in `.github/workflows/ci.yml`. A failure marks the change as failed. To make it impossible to merge a failed change, turn on branch protection for `main` in GitHub. They suit automation because the right answer is known in advance.

![Figure 1. What happens to every change](../flowcharts/09-security-pipeline.png)

| Gate | What it stops |
| --- | --- |
| Committed `.env` files and secret scanning (Gitleaks) | Credentials in the repository |
| Static analysis (CodeQL) | Injection and other known unsafe code patterns |
| Type checking | Missing or misused fields, such as an answer key in a reply |
| Dependency audit | Known vulnerabilities in packages that ship |
| Backend security tests | Access-control, timing, race and audit-chain failures (SEC-02 to SEC-13) |
| Browser test of the original attack | The return of the historic breach (SEC-01) |
| Production build | Code that works only in development |

CodeQL is the exception: it lists findings in the repository's Security tab and does not fail the run. Its first scan raised four high-severity alerts, all still open:

- **Missing rate limiting (three).** A real gap on sign-in, recorded as R-09 in the [risk register](./6-risk-register-and-ethics.md). It must be closed before go-live.
- **No CSRF token (one).** Session cookies are `SameSite=Lax`, so browsers do not send them with cross-site `POST`, `PUT`, `PATCH` or `DELETE` requests. The penetration test should confirm this is enough.

The dependency gate fails on any advisory in the interface, and on critical ones in the backend. At the time of writing, the backend audit reports four high-severity advisories that come from the Prisma command-line tool. The fix is a major Prisma upgrade, which is a separate piece of work.

## 5. Manual penetration testing

These need a person, because the attacker's next step depends on what the last one revealed.

| Target | Why automation is not enough |
| --- | --- |
| Finding the paper early by a route nobody listed: proxies, browser extensions, memory, timing differences | The suite checks only the places we thought of |
| Chaining small weaknesses, such as a guessed ID and a stale session | Each step looks harmless alone |
| Evading the integrity rules: a second device, a virtual machine, blocked event requests. A candidate who blocks the event request is never warned or locked | Needs human creativity |
| Password guessing and request flooding on the live host | There is **no login rate limit yet**; depends on hosting |
| Cookie flags, HTTPS and headers on the deployed site | Depends on the real proxy |
| Removing the newest audit records with database access | Needs a comparison with a fingerprint kept elsewhere |

**When:** before go-live, after any change to question delivery or sign-in, and at least once a year. **Who:** testers who did not build the system.

**Status:** no independent penetration test has been carried out.

## 6. Budget

12% of the estimated effort is 9.28 person-months. Whether that is enough is argued in the [estimation report](./1-function-point-report.md#6-is-12-of-effort-enough-for-security-testing).
