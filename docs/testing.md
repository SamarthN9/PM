# ProctorX — Testing Plan & Phase 4 Validation Results

**Scope:** Phases 1–4 (Backend, Security Validation, Frontend UI, End-to-End Integration)  
**Source of truth:** [CORE_PRD.md](./CORE_PRD.md)

## 1. Test Layers & Separation

| Layer | Runner & Location | Database / Network | Purpose |
| --- | --- | --- | --- |
| **Backend Integration & Security** | Root `npm test` (`vitest.config.ts` -> `tests/*.test.ts`) | Live PostgreSQL 17 (`proctorx_test`) + Supertest | Auth, RBAC, JIT delivery, fake-clock deadlines, idempotency, concurrency, audit-chain tampering, synthetic rule evaluation |
| **Frontend Unit / Component** | `cd frontend && npm test` (`frontend/vitest.config.ts` -> `frontend/tests/*.test.tsx`) | `jsdom` + mocked `fetch` | Form validation, route separation, UI state transitions, accessibility landmarks, native `<dialog>` |
| **Live Browser E2E** | Root `npm run test:e2e` (`playwright.config.ts` -> `e2e/*.spec.ts`) | Real Chromium + Vite frontend (`5173`) + Express backend (`4000`) + PostgreSQL 17 (`proctorx_test`) | Full multi-role workflows, `httpOnly` cookie handling, network/DOM/cache/bundle inspection, mid-session deadline enforcement |

## 2. Security & Historic Breach Verification (PRD §10.2)

- **Pre-start question protection:** Verified via both Supertest (`tests/exam-delivery.test.ts`, `tests/validation-security.test.ts`) and Playwright browser inspection (`e2e/proctorx.e2e.spec.ts`) that upcoming exams return metadata/instructions only, never call `/questions` or `/start`, embed zero question text/options in DOM, `localStorage`, `sessionStorage`, or built `frontend/dist/assets/*.js`, set `Cache-Control: no-store`, and reject direct `fetch('/api/candidate/exams/:id/questions')` with `403`.
- **Role isolation & session security:** Verified `401` on expired/revoked/missing sessions, `403` on cross-role API/UI requests, and `httpOnly` cookie storage (zero credentials in browser web storage).
- **Tamper-evident audit chain:** Verified concurrent writes, DB modification detection, DB deletion detection, non-repair on repeated `/api/audit/verify` calls, and admin-only access.
- **No auto-disqualification:** Verified 3+ focus losses create a review flag while allowing the candidate to finish and submit the attempt, appeal the flag, and receive human admin review.

## 3. Accuracy Evaluation Status (Unresolved)

- `tests/accuracy-eval.test.ts` evaluates 80 labeled synthetic scenarios (60 honest, 20 cheating) against the unchanged deterministic rules (`FOCUS_LOSS`/`TAB_SWITCH >= 3`, `UNAUTHORIZED_RESOURCE_ACCESS >= 1`):
  - **Overall synthetic dataset:** `FPR = 3.33%` (`2/60`), `FNR = 10.00%` (`2/20`).
  - **Browser-observable cheating subset (`18` scenarios):** `0.00%` FNR (`18/18` flagged).
  - **Non-browser-observable physical-room cheating (`2` scenarios):** `100.00%` FNR (`0/2` flagged; webcam/audio/gaze tracking are out of scope).
- The proposed AR-01/AR-02/AR-04 clarification remains **unapproved** and unchanged in [CORE_PRD.md](./CORE_PRD.md).

## 4. Known UI / Integration Gaps

- **Editing an existing draft question in UI:** Backend supports `PATCH /api/admin/exams/:examId/questions/:questionId`, while [AdminExamDetailPage.tsx](../frontend/src/pages/admin/AdminExamDetailPage.tsx) currently supports add and delete only (kept out of scope for Phase 4 fixes per Phase 4 fix policy).
- **No exam deletion / candidate unassignment:** Neither backend endpoints nor UI controls exist for deleting exams or unassigning candidates.
