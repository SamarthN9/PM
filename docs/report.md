# ProctorX — Project Report, Function Point Estimation & Risk Register

**Project:** ProctorX — Remote Examination Platform with Integrity Monitoring  
**Course:** Software Engineering & Project Management (B.Tech CSE 2025–29, Semester III)  
**Case Study:** 10

---

## 1. Executive Summary & Implementation Status

ProctorX implements a single-origin TypeScript/Node.js/Express + React/Vite + PostgreSQL 17 platform designed to prevent pre-exam question breaches while balancing automated browser-event integrity monitoring with candidate fairness.

- **Phases 1–4 (Backend, Validation, Frontend, Live Browser E2E):** Complete and verified locally (15 backend integration/security tests, 8 mocked frontend component tests, and 4 Playwright live Chromium E2E tests passing against PostgreSQL 17).
- **Phase 5 (Production Readiness & Deployment):** Same-origin SPA serving, HTTPS proxy redirect, production admin bootstrap (`prisma/bootstrap-admin.ts`), Render Blueprint (`render.yaml`), and DevSecOps CI workflow (`.github/workflows/ci.yml`) are implemented locally. Live Render deployment remains pending Render CLI authentication, GitHub remote configuration, and project-owner plan/exposure sign-off.
- **Unresolved Release Item:** PRD accuracy targets AR-01 (`<2%` FPR) and AR-02 (`<5%` FNR) are **not satisfied** by the Phase 2 synthetic evaluation (`FPR = 3.33%`, overall `FNR = 10.00%`; browser-observable `FNR = 0.00%`, physical-room `FNR = 100.00%`) and remain explicitly open for owner/review-lead decision.

---

## 2. Deliverable 1 — Function Point Estimation Report

### 2.1 Unadjusted Function Point (UFP) Calculation

Using the case-study counts and standard IFPUG function point complexity weights:

| Function Type | Complexity | Given Count | Standard Weight | Weighted Points |
| --- | --- | ---: | ---: | ---: |
| External Inputs (EI) | Average | 22 | 4 | 88 |
| External Outputs (EO) | Average | 17 | 5 | 85 |
| External Inquiries (EQ) | Simple | 9 | 3 | 27 |
| Internal Logical Files (ILF) | Complex | 6 | 15 | 90 |
| External Interface Files (EIF) | Average | 4 | 7 | 28 |
| **Total Unadjusted Function Points (UFP)** | | | | **318** |

$$
\text{UFP} = 88 + 85 + 27 + 90 + 28 = 318
$$

### 2.2 Value Adjustment Factor (VAF) & Adjusted Function Points (AFP)

Given General System Characteristics sum $\Sigma F = 43$:

$$
\text{VAF} = 0.65 + (0.01 \times \Sigma F) = 0.65 + (0.01 \times 43) = 0.65 + 0.43 = 1.08
$$

$$
\text{AFP} = \text{UFP} \times \text{VAF} = 318 \times 1.08 = 343.44
$$

### 2.3 AFP-to-KLOC Conversion (TypeScript)

Using the Capers Jones / QSM standard gearing factor for **TypeScript / JavaScript** ($53\text{ LOC/FP}$):

$$
\text{Estimated LOC} = 343.44 \times 53 = 18{,}202.32\text{ LOC} \approx 18.2023\text{ KLOC}
$$

### 2.4 COCOMO Effort Comparison & 12% Security Testing Budget

Applying Basic COCOMO ($E = a \times \text{KLOC}^b$ person-months, $D = 2.5 \times E^c$ months) for $\text{KLOC} = 18.2023$:

| Estimation Model | Effort ($E$) | Schedule ($D$) | Avg Staff | 12% Security Testing Budget |
| --- | ---: | ---: | ---: | ---: |
| **Basic COCOMO — Semi-Detached** ($a=3.0, b=1.12, c=0.35$) | **77.35 PM** | **11.45 mo** | 6.75 | **9.28 PM** |
| **Basic COCOMO — Organic** ($a=2.4, b=1.05, c=0.38$) | **50.51 PM** | **11.10 mo** | 4.55 | **6.06 PM** |
| **Direct FP Productivity** (baseline 10 FP/PM) | **34.34 PM** | — | — | **4.12 PM** |

*Model Interpretation:* Because ProctorX handles security-critical authentication, timing constraints, deterministic proctoring, and tamper-evident audit chains rather than trivial CRUD alone, **Semi-Detached mode (77.35 PM, 9.28 PM security testing allocation)** provides the safer engineering estimate, while Organic mode (50.51 PM, 6.06 PM) represents the lower bound for a small, familiar TypeScript team.

### 2.5 Why Function Points Work Before Code Exists (and LOC Does Not)

1. **Requirement-stage availability:** Function Points count user-facing inputs, outputs, queries, data files, and external interfaces directly from the SRS/PRD *before a single line of code is written*. Lines of Code (LOC) cannot be measured accurately before design and implementation exist; early LOC guesses rely on circular assumptions.
2. **Technology independence:** FP measures functional size independent of programming language, formatting, boilerplate, or libraries, whereas LOC varies dramatically between TypeScript, Java, Python, or SQL/ORM usage (e.g., Prisma eliminates hundreds of lines of manual SQL mapping).
3. **Scope-change traceability:** Adding an appeal form or audit verification endpoint immediately updates EI/EO/EQ counts transparently, enabling early schedule and security-budget planning.

### 2.6 Security Testing Budget (12%) Sufficiency Argument

- **Assigned budget:** 12% of total estimated effort yields **9.28 Person-Months** (Semi-Detached) or **6.06 Person-Months** (Organic).
- **Why 12% is a reasonable baseline—but NOT an unconditional guarantee:**
  - *Strengths:* Allocating 6–9+ PM in a project this size is substantial for covering auth/RBAC tests, historic cache-inspection retests, JIT API fuzzing, audit-chain tampering tests, and shift-left CI gates.
  - *Why it may still be insufficient without targeted discipline:* ProctorX is rebuilding a **recently breached** national certification platform handling 210,000 exams/year where leaked question papers invalidate national exams and erode public trust. Security testing effort must cover both automated regression suites *and* manual penetration testing (session hijacking, race conditions, cache headers, IDOR), plus empirical accuracy validation of the integrity rules. Passing the allocated 12% tests demonstrates baseline rigor, **not** immunity from zero-day browser/network flaws or operational misconfiguration. Residual risks (documented below) require ongoing security maintenance beyond initial release.

---

## 3. Deliverable 6 — Risk Register & Defendable Ethics Note

### 3.1 Scored Risk Register

Scale: **Likelihood** (1 = Rare, 5 = Near Certain) $\times$ **Impact** (1 = Negligible, 5 = Critical) = **Risk Score (1–25)**.

| ID | Category | Risk Description | L | I | Score | Mitigation Measures |
| --- | --- | --- | ---: | ---: | ---: | --- |
| **R-01** | **Security** | Pre-exam question leakage via API caching, HTML bundling, or unauthorized endpoint access (historic breach recurrence). | 2 | 5 | **10** | Server-time JIT delivery gate (`FR-04`), `Cache-Control: no-store`, no client pre-fetching/storage, `correctOptionIndex` stripped, automated E2E + bundle checks. |
| **R-02** | **Reputational / False Accusation** | Innocent candidate flagged by legitimate interruptions (e.g., sibling entering room, OS popup, network drop) leading to unfair stigma or legal challenge. | 3 | 5 | **15** | Non-accusatory UI wording, **zero automatic disqualification**, mandatory human review (`FR-08`), formal appeal workflow (`FR-09`), immutable review/appeal history. |
| **R-03** | **Accuracy / Scope** | Physical-room cheating (second person in room) undetected by browser-only events (`100%` FN on unobservable subset). | 4 | 4 | **16** | Keep AR-01/AR-02/AR-04 explicitly unresolved; disclose browser-only scope limitations honestly rather than shipping invasive webcam/AI surveillance. |
| **R-04** | **Security / Integrity** | Tampering with or deleting audit logs to cover unauthorized access or post-hoc review edits. | 2 | 5 | **10** | Advisory-locked SHA-256 hash-linked `AuditRecord` chain + `/api/audit/verify` detection; append-only design; immutable resolved appeals. |
| **R-05** | **Technical / Concurrency** | Duplicate answer submissions, race conditions on exam submission, or retried focus events inflating flag counts. | 3 | 3 | **9** | Atomic conditional `Attempt` update (`IN_PROGRESS -> SUBMITTED`), unique `[attemptId, questionId]` response upsert, `[attemptId, clientEventId]` event deduplication. |
| **R-06** | **Operational** | Hosting/database outage or misconfigured proxy headers breaking `Secure` cookies or HTTPS redirect in production. | 2 | 4 | **8** | `trust proxy = 1` + `x-forwarded-proto` HTTPS redirect, `/api/health` readiness check, Zod env validation at startup, documented Render rollback procedure. |

### 3.2 Ethics Note (Viva Defense)

> ProctorX faces a classic ethical conflict in automated assessment: minimizing false negatives (catching genuine cheating to protect exam validity for 210,000 annual candidates) versus minimizing false positives (protecting honest candidates from wrongful accusation when benign events occur, such as a younger sibling entering the room or an operating system notification stealing browser focus).
>
> **ProctorX explicitly tunes policy and architecture to prioritize avoiding false accusations (false positives) over aggressive zero-tolerance enforcement.** The ethical justification rests on three principles:
>
> 1. **Asymmetry of Harm (Blackstone / Procedural Fairness):** Missing a single subtle cheat affects aggregate test noise marginally, whereas falsely branding an honest student a cheat can destroy academic standing, scholarship eligibility, and career prospects without due process.
> 2. **Proportionality & Privacy:** Avoiding invasive webcam, microphone, biometric, and AI gaze surveillance respects candidate dignity and home privacy—especially for students in shared or crowded households—while eliminating opaque "black-box" ML accusations that a candidate cannot meaningfully contest.
> 3. **Evidence-Based Due Process:** Deterministic browser events record *what happened* (e.g., three window blurs), never *why* it happened. Therefore, ProctorX treats every integrity flag strictly as an **advisory signal for human administrator review**, forbids automated disqualification or grade penalties, preserves a tamper-evident audit trail, and guarantees every flagged candidate a formal, immutable appeal process.
