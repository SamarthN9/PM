# ProctorX — Implementation Status

- **Current Phase:** Phase 1 — Backend Foundation & Core API (Complete)
- **Implemented:**
  - PostgreSQL + Prisma schema and initial migration (`prisma/schema.prisma`, `prisma/migrations/`)
  - Server-managed cookie sessions (`httpOnly`) and `scrypt` password hashing
  - Role-based access control (`ADMIN`, `CANDIDATE`) and admin-only candidate creation
  - Examination & single-choice MCQ management with post-start lock enforcement
  - Fixed-window scheduling (`[startTime, startTime + durationMinutes]`) and just-in-time question delivery (`Cache-Control: no-store`, no pre-start exposure, no candidate answer keys or scores)
  - Idempotent answer saving and atomic single-submission scoring
  - Database-stored deterministic integrity rules (`>= 3` combined `FOCUS_LOSS`/`TAB_SWITCH`, `>= 1` `UNAUTHORIZED_RESOURCE_ACCESS`) with human review & candidate appeals
  - Hash-linked `AuditRecord` chain (`pg_advisory_xact_lock` serialized) and `/api/audit/verify`
  - Vitest + Supertest backend test suite (`tests/`)
- **Next Required Action:** Phase 2 — Backend validation and security review before starting the React frontend (Phase 3).
