# ProctorX — Software Requirements Specification (SRS)

**Project:** ProctorX — Remote Examination Platform with Integrity Monitoring  
**Case Study:** 10 (210,000 annual national certification exams context)  
**Source of Truth:** [CORE_PRD.md](./CORE_PRD.md)

---

## 1. Purpose and Scope

ProctorX replaces a breached legacy examination platform whose question papers were fetched to candidate browsers 15 minutes before exam start and cached in plain text. The platform provides:

1. Server-controlled **just-in-time (JIT)** question delivery.
2. **Deterministic** browser-level integrity event monitoring and review flagging.
3. **Human administrator review** and a formal **candidate appeal** workflow.
4. A **tamper-evident hash-linked audit trail**.

### Explicit Out-of-Scope Boundaries
ProctorX **must not** implement AI/ML cheating detection, facial/emotion recognition, continuous webcam/microphone recording, automated gaze tracking, live human proctoring, automated disqualification, public self-registration, payments, blockchain, or microservices.

---

## 2. User Roles

- **Candidate (`CANDIDATE`):** Signs in, views assigned published exams and statuses, starts authorized exams within the fixed window, answers single-choice MCQs, submits once, views integrity flags associated with their attempts, and submits/tracks appeals. Never sees answer keys, exam scores, raw integrity logs, or admin notes.
- **Administrator (`ADMIN`):** Signs in, provisions candidate accounts, creates/publishes exams and MCQs (locked once started), assigns candidates, views attempts and scores, inspects integrity event timelines, classifies flags (`CONFIRMED_VIOLATION`, `NO_VIOLATION`, `INCONCLUSIVE`), resolves appeals, verifies the audit chain, and views live dashboard metrics.

---

## 3. Functional Requirements

| ID | Requirement | Key Rules & Constraints |
| --- | --- | --- |
| **FR-01** | **Authentication & RBAC** | Cookie-based server-managed sessions (`HttpOnly`, `SameSite=Lax`, `Secure` in production); strict `ADMIN` vs `CANDIDATE` isolation; no public registration. |
| **FR-02** | **Examination Management** | Admins create exams (`title`, `description`, `instructions`, `startTime`, `durationMinutes`, `isPublished`), manage single-choice MCQs, and assign candidates. Published questions and timing lock once `serverNow >= startTime` or attempts exist. |
| **FR-03** | **Candidate Dashboard** | Displays assigned published exams with server-derived status: `UPCOMING`, `AVAILABLE_TO_START`, `IN_PROGRESS`, `SUBMITTED`, `EXPIRED`. |
| **FR-04** | **JIT Question Delivery** | Highest priority. Before `startTime`, only metadata and instructions are accessible. Questions/options require authentication, assignment, published status, `startTime <= serverNow < startTime + durationMinutes`, and an active `IN_PROGRESS` attempt. |
| **FR-05** | **Attempt, Save & Submit** | Fixed exam window `[startTime, startTime + durationMinutes]` enforced by server time. Late starters receive remaining time only. Response saving is idempotent; duplicate submission is rejected (`409`). Server computes and stores scores on submission. |
| **FR-06** | **Integrity Event Recording** | Records browser-level events (`FOCUS_LOSS`, `TAB_SWITCH`, `FOCUS_REGAIN`, `UNAUTHORIZED_RESOURCE_ACCESS`, `EXAM_SUBMITTED`) with server timestamps, attempt/exam/candidate IDs, and optional `clientEventId` deduplication. |
| **FR-07** | **Deterministic Flagging** | DB-stored rules (`IntegrityRuleConfig`): flag `REPEATED_FOCUS_OR_TAB_SWITCH` at `>= 3` combined `FOCUS_LOSS`/`TAB_SWITCH`; flag `UNAUTHORIZED_RESOURCE_ACCESS` at `>= 1` unauthorized access event. Flags trigger human review only—never auto-disqualification. |
| **FR-08** | **Integrity Review** | Admins inspect chronological event timelines and classify flags (`CONFIRMED_VIOLATION`, `NO_VIOLATION`, `INCONCLUSIVE`) with mandatory notes while preserving original flag and event records. |
| **FR-09** | **Candidate Appeals** | Candidates view their flags and submit appeals (`SUBMITTED` -> `UNDER_REVIEW` -> `RESOLVED`). Admins record `decision` (`APPROVED` / `REJECTED`), `decisionReason`, and `decidedAt`. Resolved appeals are immutable and never auto-alter exam scores. |
| **FR-10** | **Integrity Dashboard** | Displays live PostgreSQL counts: total exams, total attempts, total flags, total appeals, `NO_VIOLATION` flags, and `RESOLVED` appeals. |

---

## 4. Security Requirements

- **SR-01 (No Pre-Exam Exposure):** Question text, options, and answer keys must never appear in HTML, API payloads, JavaScript bundles, browser storage (`localStorage`/`sessionStorage`), or browser caches prior to authorized start. Candidate endpoints enforce `Cache-Control: no-store, no-cache, must-revalidate, private`.
- **SR-02 (Server-Side Authorization):** Every protected route verifies session validity and role server-side; client UI guards are convenience only.
- **SR-03 (Answer Key Protection):** `correctOptionIndex` and attempt `score` are stripped from all candidate-facing responses.
- **SR-04 (Tamper-Evident Audit Chain):** Security-relevant actions append `AuditRecord` rows serialized via PostgreSQL advisory lock (`pg_advisory_xact_lock`), linking `previousHash` and SHA-256 canonical JSON `currentHash`. `GET /api/audit/verify` detects modified or deleted records without silently repairing them.
- **SR-05 (Sensitive Data Protection):** Passwords use salted `crypto.scrypt`; session tokens are stored as SHA-256 hashes; logs redact secrets/passwords/tokens; HTTPS is enforced in production.
- **SR-06 (Failure Handling):** Failed response saves report explicit errors and never claim success; unexpected errors omit stack traces in API responses.

---

## 5. Accuracy, Fairness & Error Preference Policy

- **AR-01 (False Positive Target):** Fewer than **2%** of honest candidates must be flagged (`FP / Total Honest < 0.02`).
- **AR-02 (False Negative Target):** Fewer than **5%** of cheating attempts must be missed (`FN / Total Cheating < 0.05`).
- **AR-03 (Explicit Error Preference Policy):** Between a false accusation (flagging an honest candidate as suspicious) and a missed detection, **ProctorX explicitly prioritizes avoiding false accusations (Type I / false-positive harm)** while striving to satisfy the `<5%` false-negative target on detectable violations.
  - *Policy Justification:* Falsely accusing an honest student in a national certification exam causes severe reputational, academic, and psychological harm and violates procedural fairness. Consequently, ProctorX limits automated rules to deterministic thresholds, forbids biometric/AI inference, treats every flag strictly as a non-punitive **human review trigger** rather than proof of misconduct, and guarantees an immutable **appeal workflow**.
- **AR-04 (Evaluation & Current Status — Unresolved):** Pre-release synthetic testing (`tests/accuracy-eval.test.ts`, 80 scenarios) produced overall `FPR = 3.33%` and `FNR = 10.00%` (`0.00%` FNR on browser-observable cheating; `100.00%` FNR on physical-room cheating such as a second person entering the room without webcam/audio monitoring). Because AR-01/AR-02/AR-04 targets are not met across physical-room or 3+ benign interruption scenarios, **AR-01/AR-02/AR-04 remain unresolved** pending owner review of the proposed browser-observable scope clarification.
- **AR-05 (Candidate Fairness):** No automatic penalty or disqualification; full evidence and decision history remain preserved for review and appeals.

---

## 6. System Constraints & Acceptance Criteria

- **Constraints:** Single TypeScript/Node/Express backend + React/Vite SPA served from one origin; PostgreSQL 17 via Prisma ORM; REST API + Zod validation; server-managed cookie sessions.
- **Acceptance Criteria:** Satisfied when all functional/security requirements pass automated backend, frontend, and browser E2E checks (including historic cache-inspection retest), audit tampering is detected, documentation deliverables are complete, and deployment health/HTTPS/cookie checks pass (with unresolved AR-01/AR-02/AR-04 sign-off explicitly tracked).
