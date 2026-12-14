# ProctorX — Technical Reference Document (TRD)

**Phase:** 1 (Backend Foundation & Core API)  
**Source of truth:** [CORE_PRD.md](./CORE_PRD.md)

## 1. Stack

- **Runtime & Language:** Node.js, TypeScript (`strict: true`)
- **HTTP Framework:** Express
- **Database & ORM:** PostgreSQL 17, Prisma ORM
- **Validation:** Zod
- **Sessions & Password Hashing:** Server-managed PostgreSQL sessions (`httpOnly` cookie holding an opaque random token stored as SHA-256 `tokenHash`); Node `crypto.scrypt` with per-user random salt and `crypto.timingSafeEqual`
- **Testing:** Vitest + Supertest

## 2. Module Layout

```text
prisma/
  schema.prisma        # Data model & enums
  migrations/          # SQL migrations
  seed.ts              # Synthetic local development seed
src/
  config/env.ts        # Zod-validated environment configuration
  db/prisma.ts         # Shared PrismaClient instance
  lib/
    crypto.ts          # Password hashing, session token hashing, canonical JSON SHA-256
    errors.ts          # Typed AppError & Express error handler
    logger.ts          # Safe structured logger (redacts credentials/tokens)
  middleware/
    auth.ts            # Session lookup, expiration check, role guards
    validate.ts        # Zod request validation middleware
  services/
    audit.service.ts   # Serialized hash-linked AuditRecord writer & chain verifier
    exam.service.ts    # Server-time scheduling, JIT question delivery, attempt/scoring logic
    integrity.service.ts # Deterministic rule evaluation from DB-stored IntegrityRuleConfig
  routes/
    auth.routes.ts
    admin.routes.ts
    candidate.routes.ts
    system.routes.ts
  app.ts               # Express app factory (no network listen side-effect)
  server.ts            # HTTP server entrypoint
tests/                 # Vitest + Supertest integration & security suite
```

## 3. Core Security & Integrity Specifications

### 3.1 Session Management (FR-01, SR-05)
- `POST /api/auth/login` verifies credentials and creates a `Session` record with `expiresAt = now + SESSION_TTL_HOURS`.
- Cookie `proctorx_session` is set with `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` when `NODE_ENV === "production"`.
- Missing, expired, or revoked sessions return `401 Unauthorized`.
- Passwords, raw session tokens, and secrets are never logged or returned in API payloads.

### 3.2 Server-Controlled Scheduling & Just-in-Time Delivery (FR-02, FR-04, SR-01, SR-03)
- Fixed window: `[startTime, startTime + durationMinutes]`.
- Candidate exam list/metadata endpoints return status (`UPCOMING`, `AVAILABLE_TO_START`, `IN_PROGRESS`, `SUBMITTED`, `EXPIRED`) and basic metadata/instructions only—never questions or options.
- `GET /api/candidate/exams/:examId/questions` enforces:
  1. Authenticated `CANDIDATE` role
  2. Assignment exists and `examination.isPublished === true`
  3. `serverNow >= startTime` and `serverNow < startTime + durationMinutes`
  4. Active `IN_PROGRESS` `Attempt` exists
  5. Response includes `Cache-Control: no-store, no-cache, must-revalidate, private`
  6. `correctOptionIndex` is stripped from all candidate payloads.
- Once a published exam reaches `startTime` (or has any attempts), its questions and timing fields (`startTime`, `durationMinutes`, `isPublished`) cannot be modified through admin endpoints.

### 3.3 Deterministic Integrity Rules (FR-06, FR-07)
- Thresholds are persisted in `IntegrityRuleConfig` (`id = "default"`):
  - `combinedFocusTabThreshold = 3` (`FOCUS_LOSS` + `TAB_SWITCH`) -> creates `REPEATED_FOCUS_OR_TAB_SWITCH` flag
  - `unauthorizedAccessThreshold = 1` (`UNAUTHORIZED_RESOURCE_ACCESS`) -> creates `UNAUTHORIZED_RESOURCE_ACCESS` flag
  - `FOCUS_REGAIN` and `EXAM_SUBMITTED` are recorded for timeline review without triggering flags.
- Optional `clientEventId` per attempt deduplicates retried event submissions (`@@unique([attemptId, clientEventId])`) so retries cannot inflate counts.
- Each `(attemptId, ruleCode)` produces at most one `IntegrityFlag` so original flag evidence and review state are preserved.
- Flags never automatically disqualify an attempt or alter scores. Resolved appeals (`RESOLVED`) are immutable.

### 3.4 Tamper-Evident Audit Chain (SR-04)
- `AuditRecord` rows are appended inside a PostgreSQL transaction using `pg_advisory_xact_lock` to preserve a strict linear `sequence`.
- `previousHash` equals the prior record's `currentHash` (or `"GENESIS"` for `sequence = 1`).
- `currentHash` = SHA-256 hex digest of canonicalized JSON (recursively sorted keys):
  `{ id, sequence, timestamp, eventType, relevantEntityIds, eventData, previousHash }`.
- `GET /api/audit/verify` recomputes every link from `sequence = 1` and flags any missing sequence, `previousHash` mismatch, or `currentHash` mismatch.

## 4. API Endpoints

- **System:** `GET /api/health`, `GET /api/audit`, `GET /api/audit/verify`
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

---

## 5. Deliverable 3 — Design Pack

### 5.1 Just-in-Time Question Delivery Sequence Diagram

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

### 5.2 Deployment Diagram (Same-Origin Render Architecture)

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

### 5.3 Data Protection, Production Config & Rollback Design

- **In-Transit Protection:** Render terminates HTTPS externally; `app.set('trust proxy', 1)` + Express middleware redirects `x-forwarded-proto === 'http'` (`301`) to `https://` in production.
- **Session & Credential Protection:** Passwords hashed with 16-byte random salt + `crypto.scrypt` (`64`-byte derived key) verified via `crypto.timingSafeEqual`. Sessions stored as SHA-256 `tokenHash` in PostgreSQL; cookie attributes in production: `HttpOnly`, `SameSite=Lax`, `Secure=true`, `Path=/`.
- **Anti-Caching & Bundle Isolation:** All candidate metadata and `/questions` responses carry `Cache-Control: no-store, no-cache, must-revalidate, private`. Built `frontend/dist/index.html` carries `Cache-Control: no-store` while hashed `/assets/*` bundles carry `max-age=1y, immutable`. Zero question data, credentials, or keys exist in static assets.
- **Production Admin Bootstrap:** `prisma/seed.ts` refuses `NODE_ENV === 'production'`. Initial production admin provisioning uses `npm run db:bootstrap-admin` (`prisma/bootstrap-admin.ts`), which requires `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` (min 12 chars) from environment variables and runs only if zero `ADMIN` users exist.
- **Rollback & Recovery Procedure:**
  1. *Application rollback:* In Render Dashboard -> **Events / Deploys**, select the last known-good deploy and trigger **Rollback to this deploy** (restarts the service on the prior commit/build).
  2. *Migration compatibility:* Prisma migrations (`prisma migrate deploy`) are forward-only; before rolling back code across a breaking schema change, restore a Render PostgreSQL point-in-time / pre-deploy snapshot or deploy a forward-compatible corrective migration.
  3. *Emergency containment:* Suspend the Render Web Service or clear/rotate active `Session` rows in PostgreSQL if a credential or session issue is suspected.
  4. *Diagnostics:* Inspect Render Web Service **Logs** and **Metrics**, and run `GET /api/audit/verify` (as `ADMIN`) to verify audit-chain integrity.
