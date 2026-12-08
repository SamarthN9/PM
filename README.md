# ProctorX

Remote examination platform with server-controlled question delivery, deterministic integrity monitoring, administrator review, candidate appeals, and a tamper-evident audit trail.

**Current status:** Phase 1 (Backend foundation and core REST API).

## Prerequisites

- Node.js 20+ (verified on Node.js 26.8.2)
- PostgreSQL 17

## Local Setup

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

## Synthetic Development Credentials

The seed script creates clearly synthetic local-only accounts (`prisma/seed.ts`):

- **Admin:** `admin@proctorx.local` / `AdminDevPass123!`
- **Candidate 1:** `candidate1@proctorx.local` / `CandidateDevPass123!`
- **Candidate 2:** `candidate2@proctorx.local` / `CandidateDevPass123!`

> **Security notice:** Replace or remove all seeded credentials before using any non-local environment.

## Running & Testing

- Start development server: `npm run dev`
- Type check: `npm run typecheck`
- Production build: `npm run build`
- Start built server: `npm start`
- Run backend test suite: `npm test`

## Documentation

- Product Requirements: [docs/CORE_PRD.md](./docs/CORE_PRD.md)
- Technical Reference: [docs/TRD.md](./docs/TRD.md)
- Implementation Status: [docs/updateme.md](./docs/updateme.md)
