# ProctorX — Security Test Plan, Accuracy Evaluation Plan & Validation Results

**Deliverables Covered:** Deliverable 4 (Security Test Plan) & Deliverable 5 (Accuracy Evaluation Plan)  
**Source of truth:** [CORE_PRD.md](./CORE_PRD.md)

---

## 1. Test Layers & Separation

| Layer | Runner & Location | Database / Network | Purpose |
| --- | --- | --- | --- |
| **Backend Integration & Security** | Root `npm test` (`vitest.config.ts` -> `tests/*.test.ts`) | Live PostgreSQL 17 (`proctorx_test`) + Supertest | Auth, RBAC, JIT delivery, fake-clock deadlines, idempotency, concurrency, audit-chain tampering, same-origin production serving, accuracy harness |
| **Frontend Unit / Component** | `cd frontend && npm test` (`frontend/vitest.config.ts` -> `frontend/tests/*.test.tsx`) | `jsdom` + mocked `fetch` | Form validation, route separation, UI state transitions, accessibility landmarks, native `<dialog>`, inline question edit |
| **Live Browser E2E** | Root `npm run test:e2e` (`playwright.config.ts` -> `e2e/*.spec.ts`) | Real Chromium + Vite frontend (`5173`) + Express backend (`4000`) + PostgreSQL 17 (`proctorx_test`) | Full multi-role workflows, `httpOnly` cookie handling, network/DOM/cache/bundle inspection, mid-session deadline enforcement |

---

## 2. Deliverable 4 — Security Test Plan (PRD §10.2 & §11)

### 2.1 Security Attack Test Cases

| ID | Attack / Threat Scenario | Verification Method | Expected & Observed Result |
| --- | --- | --- | --- |
| **SEC-01** | **Historic 15-min Pre-Exam Cache Inspection:** Candidate loads exam page before `startTime` and inspects DOM, Network, Storage, and Cache. | Supertest (`tests/exam-delivery.test.ts`), Fake Clock (`tests/validation-security.test.ts`), Playwright (`e2e/proctorx.e2e.spec.ts`) | **Pass:** Only metadata/instructions returned; `/questions` & `/start` not called; zero prompt/option text in HTML, web storage, or `frontend/dist/assets/*`; `Cache-Control: no-store` enforced. |
| **SEC-02** | **Direct Pre-Start API Bypass:** Candidate sends `GET /api/candidate/exams/:id/questions` or `POST .../start` at `startTime - 1ms`. | Supertest + Browser `fetch()` inside Playwright | **Pass:** Rejected with `403 EXAM_NOT_STARTED`; `UNAUTHORIZED_QUESTION_ACCESS` recorded in `AuditRecord`. |
| **SEC-03** | **Unassigned / Unpublished Exam Access & IDOR:** Unassigned candidate or Candidate B accesses Candidate A's attempt, responses, or appeals. | Supertest (`tests/exam-delivery.test.ts`, `tests/validation-security.test.ts`) | **Pass:** Rejected with `403`. |
| **SEC-04** | **Privilege Escalation (RBAC):** Candidate calls `/api/admin/*` or `/api/audit*`; Admin calls `/api/candidate/*`. | Supertest + Playwright | **Pass:** Rejected with `403 FORBIDDEN`. |
| **SEC-05** | **Answer Key & Score Leakage:** Inspect `/questions`, `/responses`, `/submit`, and candidate UI DOM for `correctOptionIndex` or `score`. | Supertest + Playwright network capture | **Pass:** Candidate payloads and UI never contain `correctOptionIndex` or `score`; admin routes expose scores only to `ADMIN`. |
| **SEC-06** | **Session Expiration / Revocation / Forgery:** Replay logged-out, expired, or forged cookie. | Supertest (`tests/auth.test.ts`) + Playwright DB revocation | **Pass:** Rejected with `401 SESSION_INVALID`; frontend clears state and routes to `/login`. |
| **SEC-07** | **Submission Race & Event Inflation:** 5 concurrent `POST /submit` calls; 4 concurrent retries with same `clientEventId`. | Supertest `Promise.all` (`tests/validation-security.test.ts`) + Playwright | **Pass:** Exactly 1 submit succeeds (`200`), 4 return `409`; `clientEventId` deduplicates retries (`deduplicated: true`) without inflating counts. |
| **SEC-08** | **Audit Chain Tampering & Deletion:** Directly modify `eventData` or delete row `#2` in PostgreSQL. | Supertest (`tests/audit-chain.test.ts`) | **Pass:** `GET /api/audit/verify` detects mismatch (`valid: false`, `brokenAtSequence: 2`) and never silently repairs the chain. |
| **SEC-09** | **HTTPS Redirect & Same-Origin Production Headers:** `X-Forwarded-Proto: http` in `NODE_ENV=production`. | Supertest (`tests/production-serving.test.ts`) | **Pass:** `301` redirect to `https://`; `index.html` served with `no-store`; unknown `/api/*` returns `404` JSON. |

### 2.2 DevSecOps: Shift-Left Automated Pipeline vs Manual Penetration Testing

- **Shift-Left Automated Pipeline (`.github/workflows/ci.yml`):**
  - Secret & `.env` commit guard (`git ls-files` check)
  - TypeScript strict checks (`tsc --noEmit` on backend + frontend)
  - Backend PostgreSQL integration & security suite (`npm test`)
  - Frontend component & security-state tests (`cd frontend && npm test`)
  - Dependency vulnerability scanning (`npm audit --omit=dev`)
  - Production build verification (`npm run build:all`)
- **Manual Penetration Testing Scope (Pre-Production / Phase 5 Live Target):**
  - Browser DevTools cache, memory, and bundle inspection on live HTTPS URL
  - Cross-user IDOR and session-cookie flag inspection (`Secure`, `HttpOnly`, `SameSite=Lax`)
  - Burp/curl rate-abuse and malformed-payload fuzzing against live Render endpoints
  - Direct PostgreSQL audit-chain modification verification test in staging
  - *(Note: No external third-party penetration test has been performed.)*
- **Security Testing Budget Link:** 12% of COCOMO effort (`9.28 PM` Semi-Detached / `6.06 PM` Organic) covers the automated suite, manual pentest scope, and accuracy evaluation harness, as detailed in [report.md](./report.md).

---

## 3. Deliverable 5 — Accuracy Evaluation Plan

### 3.1 Dataset Definition & Required Scenarios (PRD AR-04)

Executed reproducibly via [accuracy-eval.test.ts](../tests/accuracy-eval.test.ts) against PostgreSQL using the fixed deterministic rules (`FOCUS_LOSS` + `TAB_SWITCH >= 3`; `UNAUTHORIZED_RESOURCE_ACCESS >= 1`):

1. **Honest clean (`40` scenarios):** `FOCUS_REGAIN` only.
2. **Innocent browser focus changes (`18` scenarios):** `1–2` accidental `FOCUS_LOSS` / `TAB_SWITCH` events (below threshold `3`).
3. **Accidental/legitimate interruptions >= threshold (`2` scenarios):** `3` benign `FOCUS_LOSS` events (e.g., OS popups / sibling interruption).
4. **Repeated suspicious events (`10` scenarios):** `3+` combined `TAB_SWITCH` / `FOCUS_LOSS` events.
5. **Unauthorized resource access (`8` scenarios):** `1` `UNAUTHORIZED_RESOURCE_ACCESS` event.
6. **Second person entering room (`2` scenarios):** Physical-room cheating emitting `0` browser events.

### 3.2 Metric Definitions

$$
\text{False Positive Rate (FPR)} = \frac{\text{FP}}{\text{FP} + \text{TN}} \quad (\text{Target } < 2\%)
$$

$$
\text{False Negative Rate (FNR)} = \frac{\text{FN}}{\text{TP} + \text{FN}} \quad (\text{Target } < 5\%)
$$

### 3.3 Observed Synthetic Evaluation Results & Limitations

| Subset | Counts | Confusion Matrix | Observed Rates | PRD Target Status |
| --- | --- | --- | --- | --- |
| **Overall Synthetic Dataset** | 80 (60 honest, 20 cheating) | `TP=18, FP=2, TN=58, FN=2` | **FPR = 3.33%**, **FNR = 10.00%** | **Not met** |
| **Browser-Observable Violations** | 60 honest + 18 observable cheating | `TP=18, FP=2, TN=58, FN=0` | **FPR = 3.33%**, **Observable FNR = 0.00%** | FPR not met |
| **Physical-Room (Unobservable)** | 2 physical-room cheating | `TP=0, FN=2` | **Non-observable FNR = 100.00%** | Unobservable |

- **Limitations & Unresolved PRD Status:**
  1. Because webcam, microphone, and gaze monitoring are explicitly prohibited (PRD §2.2, FR-06), physical-room cheating without browser events cannot be detected (`100%` FN on that scenario).
  2. Static count rules (`>= 3` focus/tab events) cannot distinguish 3 cheating tab switches from 3 benign interruptions, underscoring why flags are **human-review triggers only** and never automatic proof of cheating.
  3. Synthetic scenario counts validate rule determinism—not real-world population rates. AR-01/AR-02/AR-04 remain **unresolved** pending review of the proposed browser-observable scope clarification.

---

## 4. Known UI / Implementation Notes

- Draft question editing (`PATCH /api/admin/exams/:examId/questions/:questionId`) is supported in [AdminExamDetailPage.tsx](../frontend/src/pages/admin/AdminExamDetailPage.tsx) alongside add and delete.
- No exam deletion or candidate unassignment endpoints exist on the backend, so those actions are intentionally omitted from the UI.
