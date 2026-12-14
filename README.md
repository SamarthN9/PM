# ProctorX

Remote examination platform with server-controlled question delivery, deterministic integrity monitoring, administrator review, candidate appeals, and a tamper-evident audit trail.

**Current status:** Phases 1–4 verified; Phase 5 production configuration & academic deliverables ready (live Render deployment awaiting Render login, GitHub remote, and plan approval).

## Prerequisites

- Node.js 20+ (verified on Node.js 26.8.2)
- PostgreSQL 17

## Local Backend Setup

1. Create local development and test databases:
   ```bash
   createdb proctorx_dev
   createdb proctorx_test
   ```
2. Copy the environment template and set your local PostgreSQL connection strings (never commit `.env`):
   ```bash
   cp .env.example .env
   ```
3. Install dependencies and generate the Prisma client:
   ```bash
   npm install
   npm run prisma:generate
   ```
4. Apply database migrations to both development and test databases:
   ```bash
   npm run prisma:migrate
   DATABASE_URL="postgresql://<user>@localhost:5432/proctorx_test?schema=public" npm run prisma:migrate:deploy
   ```
5. Seed synthetic local development accounts and default integrity rule config:
   ```bash
   npm run db:seed
   ```

## Local Frontend Setup

1. Copy the frontend environment template (defaults to `/api` via Vite dev proxy):
   ```bash
   cp frontend/.env.example frontend/.env
   ```
2. Install frontend dependencies:
   ```bash
   cd frontend && npm install
   ```
3. Run frontend development server (port `5173`), typecheck, build, and tests:
   ```bash
   npm run dev
   npm run typecheck
   npm run build
   npm test
   ```

## Synthetic Development Credentials

The seed script creates clearly synthetic local-only accounts (`prisma/seed.ts`):

- **Admin:** `admin@proctorx.local` / `AdminDevPass123!`
- **Candidate 1:** `candidate1@proctorx.local` / `CandidateDevPass123!`
- **Candidate 2:** `candidate2@proctorx.local` / `CandidateDevPass123!`

> **Security notice:** Replace or remove all seeded credentials before using any non-local environment.

## Running & Testing (Backend)

- Start development server: `npm run dev`
- Type check: `npm run typecheck`
- Production build: `npm run build`
- Combined production build (backend + frontend): `npm run build:all`
- Production initial admin bootstrap (env-driven, only if no admin exists): `npm run db:bootstrap-admin`
- Start built server: `npm start`
- Run backend test suite: `npm test`
- Run live browser E2E suite (Playwright + Chromium against test DB): `npm run test:e2e`

## Documentation & Deliverables

- Product Requirements: [docs/CORE_PRD.md](./docs/CORE_PRD.md)
- Software Requirements Specification (SRS): [docs/SRS.md](./docs/SRS.md)
- Technical Reference & Design Pack (Sequence, Deployment, Rollback): [docs/TRD.md](./docs/TRD.md)
- Security Test Plan & Accuracy Evaluation Plan: [docs/testing.md](./docs/testing.md)
- Project Report, FP/COCOMO Estimation, Risk Register & Ethics Note: [docs/report.md](./docs/report.md)
- Implementation Status: [docs/updateme.md](./docs/updateme.md)
