# Software Requirements Specification (SRS)

**Project:** ProctorX — Remote Examination Platform with Integrity Monitoring  
**Case Study:** 10 (210,000 annual national certification exams context)  
**Product scope:** [PRD.md](./PRD.md)

---

## 1. Purpose and Scope

ProctorX replaces a breached legacy examination platform whose question papers were fetched to candidate browsers 15 minutes before exam start and cached in plain text. The platform provides:

1. Server-controlled **just-in-time (JIT)** question delivery.
2. **Deterministic** browser-level integrity event monitoring and review flagging.
3. **Clear warnings** to the candidate, and an **exam lock** that holds until a person decides.
4. **Human administrator review** and a formal **candidate appeal** workflow.
5. A **tamper-evident hash-linked audit trail**.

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
| **FR-03** | **Candidate Dashboard** | Displays assigned published exams with server-derived status: `UPCOMING`, `AVAILABLE_TO_START`, `IN_PROGRESS`, `LOCKED`, `SUBMITTED`, `EXPIRED`. |
| **FR-04** | **JIT Question Delivery** | Highest priority. Before `startTime`, only metadata and instructions are accessible. Questions/options require authentication, assignment, published status, `startTime <= serverNow < startTime + durationMinutes`, and an active `IN_PROGRESS` attempt. |
| **FR-05** | **Attempt, Save & Submit** | Fixed exam window `[startTime, startTime + durationMinutes]` enforced by server time. Late starters receive remaining time only. Response saving is idempotent; duplicate submission is rejected (`409`). Server computes and stores scores on submission. If time runs out, the server hands in and marks the answers it already holds. |
| **FR-06** | **Integrity Event Recording** | Records browser-level events (`FOCUS_LOSS`, `TAB_SWITCH`, `FOCUS_REGAIN`, `UNAUTHORIZED_RESOURCE_ACCESS`, `EXAM_SUBMITTED`) with server timestamps, attempt/exam/candidate IDs, and optional `clientEventId` deduplication. One absence from the exam is **one** event, even when the browser reports both a lost focus and a hidden tab. Refreshing the page is not an absence. Requests for a paper the candidate may not see are observed by the server, not reported by the browser. |
| **FR-07** | **Deterministic Flagging** | DB-stored rules (`IntegrityRuleConfig`): flag `REPEATED_FOCUS_OR_TAB_SWITCH` at `>= 3` combined `FOCUS_LOSS`/`TAB_SWITCH`; flag `UNAUTHORIZED_RESOURCE_ACCESS` at `>= 1` unauthorized access event. Both ask for a human review. Neither changes marks or disqualifies anyone. The first one also locks the exam (FR-11). |
| **FR-08** | **Integrity Review** | Admins inspect chronological event timelines and classify flags (`CONFIRMED_VIOLATION`, `NO_VIOLATION`, `INCONCLUSIVE`) with mandatory notes while preserving original flag and event records. No decision is preselected. Every decision and its reason is written to the audit trail, so a later change of mind never erases an earlier one. |
| **FR-09** | **Candidate Appeals** | See section 5, where the whole process is specified. |
| **FR-10** | **Integrity Dashboard** | Displays live PostgreSQL counts: total exams, total attempts, total flags, total appeals, `NO_VIOLATION` flags, and `RESOLVED` appeals. |
| **FR-11** | **Warnings and exam lock** | Each absence shows the candidate a warning that says what was noted and what happens next. The third absence locks the exam. Full rules in section 5.4. |

---

## 4. Security Requirements

- **SR-01 (No Pre-Exam Exposure):** Question text, options, and answer keys must never appear in HTML, API payloads, JavaScript bundles, browser storage (`localStorage`/`sessionStorage`), or browser caches prior to authorized start. Candidate endpoints enforce `Cache-Control: no-store, no-cache, must-revalidate, private`.
- **SR-02 (Server-Side Authorization):** Every protected route verifies session validity and role server-side; client UI guards are convenience only.
- **SR-03 (Answer Key Protection):** `correctOptionIndex` and attempt `score` are stripped from all candidate-facing responses.
- **SR-04 (Tamper-Evident Audit Chain):** Security-relevant actions append `AuditRecord` rows serialized via PostgreSQL advisory lock (`pg_advisory_xact_lock`), linking `previousHash` and SHA-256 canonical JSON `currentHash`. `GET /api/audit/verify` detects modified or deleted records without silently repairing them, and returns the newest fingerprint (`headHash`). A copy kept outside the system exposes removal of the most recent records, which a chain alone cannot detect.
- **SR-05 (Sensitive Data Protection):** Passwords use salted `crypto.scrypt`; session tokens are stored as SHA-256 hashes; logs redact secrets/passwords/tokens; HTTPS is enforced in production.
- **SR-06 (Failure Handling):** Failed response saves report explicit errors and never claim success; unexpected errors omit stack traces in API responses.

---

## 5. Integrity Requirements

### 5.1 Accuracy thresholds

| ID | Requirement | Measured as |
| --- | --- | --- |
| **AR-01** | Fewer than **2%** of honest candidates are flagged. | Honest attempts flagged ÷ all honest attempts |
| **AR-02** | Fewer than **5%** of cheating attempts are missed. | Cheating attempts not flagged ÷ all cheating attempts |

### 5.2 AR-03: which error the system is tuned to avoid (policy)

> **When ProctorX must choose, it prefers to miss a cheat rather than flag an honest candidate.** The system is tuned to avoid false positives.

The thresholds express this: the limit on wrongly flagging honest people (2%) is stricter than the limit on missed cheating (5%).

**Justification**

1. **The harm is unequal.** A missed cheat slightly weakens one result and can still be found later. A false accusation lands on a person who did nothing wrong, in an exam that may decide their job.
2. **The numbers are large.** At 210,000 exams a year, a 2% rate would flag up to 4,200 honest people every year.
3. **The evidence is weak.** The browser can show *that* a candidate left the window. It cannot show *why*. A younger sibling, a phone call and a cheat sheet can look identical.
4. **The error can be repaired in only one direction.** A missed case can be reopened with new evidence. An accusation cannot be taken back from the person who received it.

**How the design carries out the policy**

| Design decision | Effect |
| --- | --- |
| One or two absences bring only a warning; review is requested at three | Ordinary slips never reach a reviewer, and the candidate knows where they stand |
| One absence is counted once; a page refresh is not counted | Browser quirks cannot push an honest candidate over the limit |
| A flag pauses the exam and never changes marks (AR-05) | A false positive costs a wait, not a result |
| The lost time is returned when the exam unlocks | An honest candidate does not lose working time |
| Doubt unlocks: “not enough evidence” reopens the exam | Only a person who is sure can keep someone out |
| "Not enough evidence" is a full decision, and no choice is preselected | Reviewers are not nudged towards guilt |
| Candidates see neutral wording and can always appeal | The candidate's account is part of the evidence |

**The cost we accept:** someone who leaves the window once or twice, or who cheats without touching the computer, is not flagged.

**The cost of locking:** a lock is a heavier consequence than a note. An honest candidate with three real interruptions has to stop, explain and wait under stress. This is why the 2% limit matters more now, and why someone must be on duty to answer appeals while an exam is running (AP-09).

### 5.3 Evaluation and fairness

- **AR-04:** before go-live, the rules are measured on labelled attempts as set out in the [accuracy evaluation plan](./5-accuracy-evaluation-plan.md), and go-live is refused if either threshold is missed. **Status: not yet met.** The small synthetic run gives 3.33% and 10.00%; the reasons are in that plan.
- **AR-05:** no automatic loss of marks, failure or disqualification follows from a flag. The only automatic step is the pause in FR-11, and only a person can end an exam because of it.

### 5.4 Warnings and the exam lock (FR-11)

| ID | Requirement |
| --- | --- |
| **LK-01** | After each absence, the candidate sees how many warnings they have had and what happens next. The count stays visible during the exam. |
| **LK-02** | The rule is shown before the exam starts: the third absence locks the exam. |
| **LK-03** | The third absence locks the exam. The server enforces this: no questions, no saving and no restart. |
| **LK-04** | Saved answers are kept, and the clock stops while the exam is locked. |
| **LK-05** | The locked page says what happened, that the answers are safe, and how to appeal. The appeal is sent from that page. |
| **LK-06** | Administrators see within seconds that a candidate is locked out and waiting. |
| **LK-07** | Unlocking returns exactly the time lost. The candidate's page reopens by itself. |
| **LK-08** | An exam can be locked only once. |
| **LK-09** | A locked candidate may hand in their saved answers instead of appealing. |
| **LK-10** | Locking and unlocking are written to the audit trail. |

![Figure 1. From the first warning to the decision](../flowcharts/05-warnings-and-lock.png)

### 5.5 Appeal process

![Figure 2. Review and appeal](../flowcharts/06-review-and-appeal.png)


| ID | Requirement | Enforced by |
| --- | --- | --- |
| **AP-01** | Every flagged candidate can see the flag, in neutral words, as soon as it exists. | Software |
| **AP-02** | The candidate can send one written appeal per flag, before or after the first review. | Software |
| **AP-03** | An appeal moves from *Submitted* to *Under review* to *Resolved*. The candidate can see the current state. | Software |
| **AP-04** | Resolving an appeal requires a decision (accept or not accept) **and** a written reason, which the candidate can read. | Software |
| **AP-05** | A resolved appeal cannot be changed. | Software (`409 APPEAL_ALREADY_RESOLVED`) |
| **AP-06** | The appeal, decision and reason are written to the tamper-evident audit trail. The original flag and events are kept. | Software |
| **AP-07** | An appeal never changes the marks of an answer. If the exam is locked, accepting the appeal unlocks it; not accepting it hands in the saved answers, which are marked as usual. | Software |
| **AP-08** | The appeal should be answered by someone other than the first reviewer. | Organisation (the software reminds the reviewer) |
| **AP-09** | An appeal from a locked exam is answered within 10 minutes, by someone on duty during the exam. Other appeals are answered within 10 working days, and no result is withheld as misconduct while one is open. | Organisation (proposed; the certification body must confirm both periods) |

---

## 6. System Constraints & Acceptance Criteria

- **Constraints:** Single TypeScript/Node/Express backend + React/Vite SPA served from one origin; PostgreSQL 17 via Prisma ORM; REST API + Zod validation; server-managed cookie sessions.
- **Acceptance Criteria:** Satisfied when all functional/security requirements pass automated backend, frontend, and browser E2E checks (including historic cache-inspection retest), audit tampering is detected, documentation deliverables are complete, and deployment health/HTTPS/cookie checks pass (go-live additionally requires AR-01 and AR-02 to be met in the trial).
