# Design Pack

ProctorX, Case Study 10. Sequence diagram, deployment diagram, and data protection design. Requirements are in the [SRS](./2-srs.md).

## 1. Just-in-time question delivery

```mermaid
sequenceDiagram
    autonumber
    actor Candidate
    participant Browser as "React SPA (Browser)"
    participant API as "Express Backend"
    participant DB as "PostgreSQL 17"

    Note over Candidate,DB: Phase A — 15 Minutes Before Start Time (Historic Attack Prevented)
    Candidate->>Browser: Opens exam page before startTime
    Browser->>API: GET /api/candidate/exams/:examId (httpOnly cookie)
    API->>DB: Verify Session, Role=CANDIDATE, Assignment, Published
    DB-->>API: Exam metadata & instructions (no questions)
    API-->>Browser: 200 OK {status: "UPCOMING", instructions} (Cache-Control: no-store)
    Candidate->>API: Direct bypass GET /api/candidate/exams/:examId/questions
    API->>API: Check serverNow < exam.startTime
    API->>DB: Append UNAUTHORIZED_QUESTION_ACCESS AuditRecord
    API-->>Candidate: 403 EXAM_NOT_STARTED (zero question text or options)

    Note over Candidate,DB: Phase B — Authorized Start & JIT Delivery
    Candidate->>Browser: Clicks Start Examination at serverNow >= startTime
    Browser->>API: POST /api/candidate/exams/:examId/start
    API->>DB: Verify startTime <= serverNow < endTime, create Attempt(IN_PROGRESS) + AuditRecord
    DB-->>API: Attempt {id, expiresAt}
    API-->>Browser: 201 Created {attempt}
    Browser->>API: GET /api/candidate/exams/:examId/questions
    API->>DB: Verify IN_PROGRESS Attempt & window, fetch Questions (strip correctOptionIndex)
    DB-->>API: Questions without correctOptionIndex
    API-->>Browser: 200 OK {questions, remainingSeconds} (Cache-Control: no-store)
```

### Why this proves no paper is client-side before the start

1. **There is one door.** Question text leaves the server only through `GET /api/candidate/exams/:examId/questions`. Candidate metadata responses are built field by field and contain no questions.
2. **The door checks the server's clock.** In steps 6 to 9 the request arrives early and is refused *before* the questions are read from the database. There is nothing to leak or cache.
3. **Time alone is not enough.** After the start time, the candidate must also be assigned, must press Start, and must have an attempt in progress.
4. **Nothing is left behind.** The response is `no-store`, the interface writes nothing to browser storage, and correct answers are never sent to candidates.
5. **It is tested, not assumed.** SEC-01 and SEC-02 in the [security test plan](./4-security-test-plan.md) repeat the original attack in a real browser.

## 2. Deployment diagram

```mermaid
flowchart LR
    Browser["Candidate / Admin Browser"] -->|"HTTPS (TLS 1.2+)"| RenderEdge["Render Edge Proxy (Terminates TLS, sets X-Forwarded-Proto)"]
    RenderEdge -->|"HTTP/1.1 internal"| NodeSvc["ProctorX Node.js + Express Service (dist/src/server.js)"]
    subgraph WebService["Single Render Web Service (proctorx)"]
        NodeSvc --> StaticSPA["Static React SPA (frontend/dist/assets immutable + index.html no-store)"]
        NodeSvc --> RestAPI["REST API (/api/*, Zod, Auth, JIT Delivery, Audit Chain)"]
    end
    RestAPI -->|"TLS / Internal Private Network + Prisma ORM"| PgDB[("Render Managed PostgreSQL 17 (proctorx-db)")]
```

## 3. Data protection and recovery

- **In-Transit Protection:** Render terminates HTTPS externally; `app.set('trust proxy', 1)` + Express middleware redirects `x-forwarded-proto === 'http'` (`301`) to `https://` in production.
- **Session & Credential Protection:** Passwords hashed with 16-byte random salt + `crypto.scrypt` (`64`-byte derived key) verified via `crypto.timingSafeEqual`. Sessions stored as SHA-256 `tokenHash` in PostgreSQL; cookie attributes in production: `HttpOnly`, `SameSite=Lax`, `Secure=true`, `Path=/`.
- **Anti-Caching & Bundle Isolation:** All candidate metadata and `/questions` responses carry `Cache-Control: no-store, no-cache, must-revalidate, private`. Built `frontend/dist/index.html` carries `Cache-Control: no-store` while hashed `/assets/*` bundles carry `max-age=1y, immutable`. Zero question data, credentials, or keys exist in static assets.
- **Production Admin Bootstrap:** `prisma/seed.ts` refuses `NODE_ENV === 'production'`. Initial production admin provisioning uses `npm run db:bootstrap-admin` (`prisma/bootstrap-admin.ts`), which requires `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` (min 12 chars) from environment variables and runs only if zero `ADMIN` users exist.
- **Rollback & Recovery Procedure:**
  1. *Application rollback:* In Render Dashboard -> **Events / Deploys**, select the last known-good deploy and trigger **Rollback to this deploy** (restarts the service on the prior commit/build).
  2. *Migration compatibility:* Prisma migrations (`prisma migrate deploy`) are forward-only; before rolling back code across a breaking schema change, restore a Render PostgreSQL point-in-time / pre-deploy snapshot or deploy a forward-compatible corrective migration.
  3. *Emergency containment:* Suspend the Render Web Service or clear/rotate active `Session` rows in PostgreSQL if a credential or session issue is suspected.
  4. *Diagnostics:* Inspect Render Web Service **Logs** and **Metrics**, and run `GET /api/audit/verify` (as `ADMIN`) to verify audit-chain integrity.

## 4. Structure

| Part | Responsibility |
| --- | --- |
| `src/routes` | REST endpoints, input validation and role checks |
| `src/services/exam.service.ts` | Server-time rules, question delivery, saving, marking |
| `src/services/integrity.service.ts` | Deterministic flagging rules |
| `src/services/audit.service.ts` | Hash-linked audit records and verification |
| `prisma` | Data model, migrations, development seed, first-admin setup |
| `frontend/src/pages` | Candidate and administrator pages |
| `frontend/src/guides` | Guide videos and their steps, filmed from the real app by `guides/record.ts` |
| `frontend/src/landing` | Public page and its 3D exam packet, loaded separately from the exam pages |

Stack: TypeScript, Express, PostgreSQL 17 with Prisma, React with Vite, Three.js and Lenis (public page only), Zod, Vitest, Playwright.

## 5. Security and integrity rules

### 5.1 Session Management (FR-01, SR-05)
- `POST /api/auth/login` verifies credentials and creates a `Session` record with `expiresAt = now + SESSION_TTL_HOURS`.
- Cookie `proctorx_session` is set with `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` when `NODE_ENV === "production"`.
- Missing, expired, or revoked sessions return `401 Unauthorized`.
- Passwords, raw session tokens, and secrets are never logged or returned in API payloads.

### 5.2 Server-Controlled Scheduling & Just-in-Time Delivery (FR-02, FR-04, SR-01, SR-03)
- Fixed window: `[startTime, startTime + durationMinutes]`.
- Candidate exam list/metadata endpoints return status (`UPCOMING`, `AVAILABLE_TO_START`, `IN_PROGRESS`, `SUBMITTED`, `EXPIRED`) and basic metadata/instructions only—never questions or options.
- `GET /api/candidate/exams/:examId/questions` enforces:
  1. Authenticated `CANDIDATE` role
  2. Assignment exists and `examination.isPublished === true`
  3. `serverNow >= startTime` and `serverNow < startTime + durationMinutes`
  4. Active `IN_PROGRESS` `Attempt` exists
  5. Response includes `Cache-Control: no-store, no-cache, must-revalidate, private`
  6. `correctOptionIndex` is stripped from all candidate payloads.
- If the deadline passes while an attempt is open, the server closes it at the deadline and marks the answers already saved (`ATTEMPT_AUTO_SUBMITTED`). This happens once, the next time the candidate or an administrator loads the exam.
- Once a published exam reaches `startTime` (or has any attempts), its questions and timing fields (`startTime`, `durationMinutes`, `isPublished`) cannot be modified through admin endpoints.

### 5.3 Deterministic Integrity Rules (FR-06, FR-07)
- Thresholds are persisted in `IntegrityRuleConfig` (`id = "default"`):
  - `combinedFocusTabThreshold = 3` (`FOCUS_LOSS` + `TAB_SWITCH`) -> creates `REPEATED_FOCUS_OR_TAB_SWITCH` flag
  - `unauthorizedAccessThreshold = 1` (`UNAUTHORIZED_RESOURCE_ACCESS`) -> creates `UNAUTHORIZED_RESOURCE_ACCESS` flag
  - `FOCUS_REGAIN` and `EXAM_SUBMITTED` are recorded for timeline review without triggering flags.
- Optional `clientEventId` per attempt deduplicates retried event submissions (`@@unique([attemptId, clientEventId])`) so retries cannot inflate counts.
- Each `(attemptId, ruleCode)` produces at most one `IntegrityFlag` so original flag evidence and review state are preserved.
- One absence is one event. A tab switch makes the browser fire both `blur` and `visibilitychange`; the client reports it once. A page refresh is not reported. Closing the exam and reopening it is reported once.
- If a candidate sitting one exam requests a paper they may not see, the **server** records `UNAUTHORIZED_RESOURCE_ACCESS` on the attempt in progress.
- Flags never automatically disqualify an attempt or alter scores. Resolved appeals (`RESOLVED`) are immutable.

### 5.4 Tamper-Evident Audit Chain (SR-04)
- `AuditRecord` rows are appended inside a PostgreSQL transaction using `pg_advisory_xact_lock` to preserve a strict linear `sequence`.
- `previousHash` equals the prior record's `currentHash` (or `"GENESIS"` for `sequence = 1`).
- `currentHash` = SHA-256 hex digest of canonicalized JSON (recursively sorted keys):
  `{ id, sequence, timestamp, eventType, relevantEntityIds, eventData, previousHash }`.
- `GET /api/audit/verify` recomputes every link from `sequence = 1` and reports any missing sequence, `previousHash` mismatch, or `currentHash` mismatch.
- The result includes `headHash`. A chain cannot show that its *newest* records were removed, so administrators keep a copy of this value elsewhere.
- Review notes, appeal text and appeal reasons are part of the hashed data, so later edits to them in the database can be shown against the trail.

## 6. API endpoints

- **System:** `GET /api/health`, `GET /api/audit`, `GET /api/audit/verify`
- **Demonstration (not available in production):** `GET /api/demo`, `POST /api/demo/exam`
- **Auth:** `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- **Admin:**
  - `POST /api/admin/users`, `GET /api/admin/users`
  - `POST /api/admin/exams`, `GET /api/admin/exams`, `GET /api/admin/exams/:examId`, `PATCH /api/admin/exams/:examId`
  - `POST /api/admin/exams/:examId/questions`, `PATCH /api/admin/exams/:examId/questions/:questionId`, `DELETE /api/admin/exams/:examId/questions/:questionId`
  - `POST /api/admin/exams/:examId/assignments`
  - `GET /api/admin/exams/:examId/attempts`, `GET /api/admin/attempts/:attemptId`
  - `GET /api/admin/flags`, `GET /api/admin/flags/:flagId`, `POST /api/admin/flags/:flagId/review`
  - `GET /api/admin/appeals`, `POST /api/admin/appeals/:appealId/review`
  - `GET /api/admin/dashboard`
- **Candidate:**
  - `GET /api/candidate/exams`, `GET /api/candidate/exams/:examId`
  - `POST /api/candidate/exams/:examId/start`
  - `GET /api/candidate/exams/:examId/questions`
  - `PUT /api/candidate/attempts/:attemptId/responses`
  - `POST /api/candidate/attempts/:attemptId/submit`
  - `POST /api/candidate/attempts/:attemptId/integrity-events`
  - `GET /api/candidate/flags`
  - `POST /api/candidate/appeals`, `GET /api/candidate/appeals`
