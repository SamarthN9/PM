# ProctorX — Product Requirements Document

**Project:** ProctorX — Remote Examination Platform with Integrity Monitoring  
**Course:** Software Engineering & Project Management  
**Academic year:** B.Tech CSE 2025–29, Semester III  
**Case Study:** 10  
**Document:** Core Product Requirements Document (PRD)  
**Status:** Scope definition  
**Source of truth:** This document

---

# 1. Product Overview

## 1.1 Problem

A national certification body conducts approximately 210,000 online examinations annually.

Its existing examination platform was breached because examination questions were delivered to the candidate's browser 15 minutes before the examination started. The questions were cached in plain text and could be inspected before the examination.

The replacement platform must:

1. Prevent candidates from accessing examination questions before the authorized start time.
2. Record and flag suspicious examination behaviour.
3. Avoid treating suspicious behaviour as automatic proof of cheating.
4. Maintain a tamper-evident audit trail.
5. Provide a formal process for candidates to appeal integrity flags.

The system must balance examination security with candidate fairness.

## 1.2 Product objective

Build a simple, functional remote examination platform that demonstrates secure question delivery, deterministic integrity monitoring, administrator review, and candidate appeals.

The product must be easy to understand, test, demonstrate, and maintain.

## 1.3 Target users

### Candidate

A candidate must be able to:

- Log in.
- View assigned examinations.
- Start an examination when authorized.
- View and answer questions.
- Submit examination responses.
- View integrity flags associated with their examination.
- Submit an appeal against an integrity flag.

### Administrator

An administrator must be able to:

- Log in.
- Create and manage examinations.
- Add examination questions.
- Assign candidates to examinations.
- View examination attempts.
- Review integrity events and flags.
- Review and resolve appeals.
- View the examination integrity dashboard.

---

# 2. Scope

## 2.1 In scope

The project includes:

1. Authentication and role-based access.
2. Examination creation and management.
3. Candidate examination assignment.
4. Server-controlled examination timing.
5. Just-in-time question delivery.
6. Answer saving and examination submission.
7. Deterministic integrity monitoring.
8. Tamper-evident audit records.
9. Administrator review of integrity flags.
10. Candidate appeals and appeal resolution.
11. Examination integrity dashboard.
12. Security testing and accuracy evaluation.
13. Required academic documentation.
14. Backend-first development, frontend integration, testing, and deployment.

## 2.2 Explicitly out of scope

The following features must not be implemented:

- AI-based cheating detection.
- Facial recognition or emotion detection.
- Continuous webcam or microphone recording.
- Automated gaze tracking.
- Live human proctoring.
- Automated examination disqualification.
- Online payment systems.
- Public registration or candidate self-signup.
- Mobile applications.
- Native desktop applications.
- Blockchain-based audit storage.
- Distributed microservices.
- Complex machine learning models.
- Real-time video analytics.
- Large-scale production infrastructure.
- Advanced analytics unrelated to examination integrity.

The 210,000 annual examinations are the context for the case study, not a requirement to build or demonstrate a national-scale production service.

---

# 3. Technology Stack

## 3.1 Approved stack

The project will use TypeScript for both backend and frontend development.

| Component                      | Technology                                                     |
| ------------------------------ | -------------------------------------------------------------- |
| Programming language           | TypeScript                                                     |
| Frontend framework             | React                                                          |
| Frontend development and build | Vite                                                           |
| Backend runtime                | Node.js                                                        |
| Backend framework              | Express                                                        |
| Database                       | PostgreSQL                                                     |
| Database access                | Prisma ORM                                                     |
| API communication              | REST API                                                       |
| Authentication                 | Server-managed sessions                                        |
| API validation                 | Zod                                                            |
| Testing                        | Vitest and Supertest                                           |
| Frontend testing               | React Testing Library                                          |
| Browser testing                | Playwright                                                     |
| Version control                | Git                                                            |
| Deployment                     | Single web application service and managed PostgreSQL database |

Exact dependency versions will be selected during implementation and recorded in the project documentation.

## 3.2 Technology decision

TypeScript, React, and Vite are the approved implementation stack.

The reasons are:

1. TypeScript provides type checking for both frontend and backend.
2. React provides a simple component-based frontend.
3. Vite provides a fast development server and frontend build process.
4. Node.js allows the backend and frontend to use the same programming language.
5. PostgreSQL provides reliable persistent storage for examination records, responses, and audit events.
6. The selected stack supports straightforward API testing and browser-based end-to-end testing.

Python is not required for the application.

The estimation report may use a separate language-specific conversion for the academic function point calculation. That does not change the application technology.

---

# 4. System Architecture

The system will use a simple three-part architecture.

## 4.1 Frontend

The React frontend provides:

- Login interface.
- Candidate dashboard.
- Examination interface.
- Administrator dashboard.
- Examination management interface.
- Integrity review interface.
- Appeal interface.

The frontend must never be the authority for examination timing, access control, integrity decisions, or audit record creation.

## 4.2 Backend

The Node.js and Express backend handles:

- Authentication.
- Authorization.
- Examination scheduling.
- Question delivery.
- Answer submission.
- Integrity event processing.
- Flag generation.
- Appeal processing.
- Audit record creation.
- Dashboard data.

All security-sensitive decisions must be enforced by the backend.

## 4.3 Database

PostgreSQL stores:

- User accounts.
- Examination details.
- Examination questions.
- Candidate assignments.
- Examination attempts.
- Candidate responses.
- Integrity events.
- Integrity flags.
- Appeals.
- Audit records.

The database must not expose examination questions directly to unauthenticated users or unauthorized candidates.

## 4.4 Architecture constraints

The project must use:

- One backend application.
- One frontend application.
- One relational database.
- One REST API.
- One deployment configuration.

Do not introduce microservices, message queues, distributed databases, or unnecessary infrastructure.

---

# 5. Functional Requirements

## FR-01: Authentication

The system must support administrator and candidate login.

The backend must verify credentials and establish an authenticated session.

Unauthenticated users must not access protected examination or administration endpoints.

The system must enforce role-based authorization.

Candidates must not access administrator functions.

Administrators must not access candidate examination sessions without an authorized administrative function.

## FR-02: Examination Management

An administrator must be able to:

- Create an examination.
- Set its title, description, start time, and duration.
- Add questions and answer options.
- Configure the correct answer for each question.
- Assign candidates to the examination.
- Publish and manage the examination.

Only authorized administrators may modify examination configuration.

Once an examination begins, its published questions and timing configuration must not be changed through ordinary administration operations.

## FR-03: Candidate Dashboard

A candidate must be able to view examinations assigned to them.

Each examination must display its status:

- Upcoming.
- Available to start.
- In progress.
- Submitted.
- Expired.

The status displayed by the frontend must reflect the backend's examination state.

## FR-04: Just-in-Time Question Delivery

This is the highest-priority functional requirement.

The examination questions must remain inaccessible to candidates before the authorized examination start time.

Before the examination begins, the candidate may access the examination instructions and basic metadata, but not:

- Question text.
- Answer options.
- Correct answers.
- Question-specific resources.
- Any equivalent representation of the question paper.

The backend must verify the following conditions before returning questions:

1. The candidate is authenticated.
2. The candidate is assigned to the examination.
3. The examination has reached its authorized start time.
4. The examination has not expired.
5. The examination has not been submitted or invalidated.

The backend must use server-controlled time.

The frontend countdown or browser clock must never determine question access.

The questions must be retrieved from the backend only after authorization.

The frontend must not preload questions, embed them in HTML, store them in JavaScript bundles, or receive them through an unauthorized API response.

The examination must not begin question delivery merely because a candidate opens the examination page.

## FR-05: Examination Attempt

A candidate must be able to:

- Start an authorized examination.
- View delivered questions.
- Select or enter answers.
- Save answers.
- Navigate between questions.
- Submit the examination.

The backend must associate each response with the correct candidate, examination, and attempt.

The backend must reject unauthorized answer submissions.

The backend must prevent an examination from being submitted more than once through ordinary application operations.

The backend must enforce the examination duration.

The frontend timer is only a display. The backend determines whether the examination is still active.

## FR-06: Integrity Event Recording

The system must record the following browser-level events:

- Examination window loses focus.
- Candidate switches browser tabs or applications, where detectable.
- Examination window regains focus.
- Candidate attempts to access unauthorized examination resources.
- Candidate submits an examination.

Each integrity event must contain:

- Event ID.
- Candidate ID.
- Examination ID.
- Attempt ID.
- Event type.
- Server-recorded timestamp.
- Relevant event metadata.

The system must not collect webcam footage, microphone recordings, biometric data, or continuous screenshots.

The system must clearly distinguish between an observed browser event and a confirmed act of cheating.

## FR-07: Deterministic Integrity Monitoring

The integrity monitoring system must use predefined deterministic rules.

The system must not use a machine learning model.

A browser focus loss or tab switch must create an integrity event.

Repeated events may generate an integrity flag according to the configured rules.

The rule configuration must be stored and documented.

The system must not automatically disqualify a candidate based on an integrity flag.

The system must not automatically declare that cheating occurred.

An integrity flag means that an examination attempt requires human review.

## FR-08: Integrity Review

An administrator must be able to:

- View flagged examination attempts.
- View the associated integrity events.
- View the event timeline.
- Review the candidate's examination attempt.
- Record a review decision.
- Record a reason for the decision.

The administrator must be able to classify a flag as:

- Confirmed violation.
- No violation.
- Inconclusive.

The system must preserve the original flag and evidence after review.

The administrator must not be able to silently erase the event history.

## FR-09: Candidate Appeal

A candidate must be able to view an integrity flag associated with their examination.

The candidate must be able to submit an appeal explaining why the flag may be incorrect.

The appeal must be associated with the relevant examination attempt and integrity flag.

An administrator must be able to review the appeal and record a decision.

The appeal must have a status:

- Submitted.
- Under review.
- Resolved.

The system must preserve:

- Original integrity flag.
- Original evidence.
- Candidate appeal.
- Administrator decision.
- Decision timestamp.
- Decision reason.

A candidate must not be able to modify the administrator's decision.

The appeal process must not automatically change examination results.

## FR-10: Examination Integrity Dashboard

The administrator dashboard must display:

- Total examinations.
- Total examination attempts.
- Total integrity flags.
- Total appeals.
- Number of flags classified as no violation.
- Number of appeals resolved.

The dashboard must derive its values from stored application records.

The system must not display fabricated metrics or hardcoded demonstration values.

---

# 6. Security Requirements

## SR-01: No Pre-Exam Question Exposure

The examination paper must not be delivered to the browser before the authorized start time.

This includes:

- HTML responses.
- REST API responses.
- Browser storage.
- Browser cache.
- JavaScript bundles.
- Prefetched resources.
- Unauthorized question downloads.

## SR-02: Server-Side Authorization

All examination access and administrative actions must be authorized by the backend.

The system must not rely on frontend-only checks.

## SR-03: Question Protection

Question data must be stored on the server.

Question responses must not be accessible through unauthorized API routes.

Correct answers must not be returned to the candidate during an active examination.

## SR-04: Audit Integrity

The audit trail must be tamper-evident.

The implementation must use a hash-linked audit record structure.

Each audit record must include:

- Record ID.
- Timestamp.
- Event type.
- Relevant entity IDs.
- Event data.
- Previous record hash.
- Current record hash.

The hash must be calculated from the record contents and the previous record hash.

The system must provide a verification operation that checks the integrity of the audit chain.

If a record is modified or removed, the verification operation must detect the resulting inconsistency.

The audit trail is tamper-evident, not an absolute guarantee that a privileged database operator cannot alter the entire database.

## SR-05: Sensitive Data Protection

The system must not store plaintext passwords.

The system must not log passwords, session credentials, or other authentication secrets.

The application must use HTTPS in deployment.

The system must not expose candidate responses or examination records to unauthorized users.

## SR-06: Examination Failure Handling

If question delivery fails, the system must return a controlled error.

The system must not expose questions through an alternative unprotected route.

If an examination attempt cannot be saved, the system must inform the candidate and avoid falsely reporting that the response was successfully stored.

---

# 7. Accuracy and Fairness Requirements

## AR-01: False Positive Target

Fewer than 2% of honest candidates must be flagged.

A false positive occurs when an honest candidate is flagged for suspicious behaviour.

The measurement must use the number of honest candidates as the denominator.

## AR-02: False Negative Target

Fewer than 5% of cheating attempts must be missed.

A false negative occurs when a cheating attempt is not flagged.

The measurement must use the number of confirmed cheating attempts as the denominator.

## AR-03: Error Preference

The system must prioritize avoiding false accusations while still meeting the false-negative target.

The system must not treat a suspicious event as conclusive proof of misconduct.

Integrity flags must be reviewed by an administrator before being classified as violations.

## AR-04: Accuracy Evaluation

Before go-live, the integrity monitoring rules must be evaluated against a labelled test dataset.

The dataset must contain:

- Honest candidate scenarios.
- Cheating attempt scenarios.
- Innocent browser focus changes.
- Repeated suspicious events.
- Scenarios involving a second person entering the room.
- Scenarios involving accidental or legitimate interruptions.

The evaluation must report:

- True positives.
- False positives.
- True negatives.
- False negatives.
- False positive rate.
- False negative rate.

The evaluation report must state the dataset size, scenario definitions, and results.

The project must not claim that the system meets real-world accuracy targets solely because a small synthetic dataset passes.

## AR-05: Candidate Fairness

The system must not automatically penalize candidates for an integrity flag.

The administrator must review the available evidence.

The candidate must have an opportunity to submit an appeal.

The system must preserve the evidence and decision history needed to review a disputed flag.

---

# 8. Data Model

The application must use the following core entities.

| Entity         | Purpose                                               |
| -------------- | ----------------------------------------------------- |
| User           | Stores candidate and administrator accounts.          |
| Examination    | Stores examination configuration and schedule.        |
| Question       | Stores examination questions and answer options.      |
| Assignment     | Associates candidates with examinations.              |
| Attempt        | Stores a candidate's examination session and status.  |
| Response       | Stores submitted or saved answers.                    |
| IntegrityEvent | Stores observed examination events.                   |
| IntegrityFlag  | Stores review flags generated by the rules.           |
| Appeal         | Stores candidate appeals and administrator decisions. |
| AuditRecord    | Stores tamper-evident activity records.               |

The database must enforce the necessary relationships between candidates, examinations, attempts, responses, flags, and appeals.

---

# 9. API Requirements

The backend must expose REST API endpoints for the following operations:

### Authentication

- Login.
- Logout.
- Current authenticated user.

### Candidate

- View assigned examinations.
- View examination metadata.
- Start an examination.
- Retrieve authorized questions.
- Save answers.
- Submit examination.
- View integrity flags.
- Submit an appeal.
- View appeal status.

### Administrator

- Create and manage examinations.
- Create and manage questions.
- Assign candidates.
- View examination attempts.
- View integrity events and flags.
- Review integrity flags.
- Review appeals.
- View dashboard metrics.

### System

- Health check.
- Audit chain verification.

The implementation agent may determine the exact endpoint paths and request/response structures, provided they satisfy the requirements above.

---

# 10. Testing Requirements

Testing is mandatory throughout implementation.

## 10.1 Backend testing

The backend must be tested before frontend development begins.

Tests must cover:

- Authentication and authorization.
- Examination creation.
- Candidate assignment.
- Examination timing.
- Question delivery.
- Answer saving.
- Examination submission.
- Integrity event recording.
- Deterministic flag generation.
- Audit chain verification.
- Appeal submission and review.

## 10.2 Security testing

The security test plan must include:

- Unauthorized examination access.
- Accessing questions before the start time.
- Browser cache inspection.
- Browser network response inspection.
- Direct API requests before examination start.
- Unauthorized candidate access.
- Unauthorized administrator actions.
- Audit record modification.
- Session expiration.
- Invalid examination submissions.

The historic vulnerability must be explicitly retested.

## 10.3 Frontend testing

The frontend must be tested for:

- Login.
- Candidate dashboard.
- Examination workflow.
- Answer submission.
- Integrity flag display.
- Appeal submission.
- Administrator review.

## 10.4 End-to-end testing

The complete application must be tested through a browser.

The tests must verify that the frontend, backend, and database work together correctly.

## 10.5 Regression testing

After a defect is fixed, the relevant failing test and regression tests must be rerun.

A previously passing security requirement must not be considered satisfied merely because an unrelated test passes.

---

# 11. DevSecOps Requirements

Security checks must be integrated into the development workflow.

The automated pipeline must include:

- TypeScript type checking.
- Backend tests.
- Frontend tests.
- Dependency vulnerability scanning.
- Secret scanning.
- Production build verification.

Manual security testing must include:

- Examination question access testing.
- Browser cache inspection.
- API authorization testing.
- Audit trail tampering attempts.
- Examination session manipulation.

The project must not claim to have completed a professional penetration test unless such a test was actually performed.

---

# 12. Academic Deliverables

The project must produce the following academic documents.

## 12.1 Function Point Estimation Report

The report must include:

- Given function point counts.
- Standard function point weights.
- UFP calculation.
- VAF calculation using ΣF = 43.
- AFP calculation.
- AFP-to-KLOC conversion.
- COCOMO effort estimate.
- Comparison of function points and LOC.
- Explanation of why function points are useful before code exists.

All calculations must use the figures supplied in the case study.

## 12.2 Software Requirements Specification

The SRS must document:

- Functional requirements.
- Security requirements.
- Accuracy requirements.
- Fairness requirements.
- Appeal requirements.
- System constraints.
- Acceptance criteria.

## 12.3 Design Pack

The design pack must include:

- Just-in-time question delivery sequence diagram.
- Deployment diagram.
- Data protection design.

## 12.4 Security Test Plan

The security test plan must include:

- Security test cases.
- Historic cache-inspection attack.
- Automated security checks.
- Manual penetration testing scope.
- Expected results.

## 12.4.1 Security Testing Budget

The project must allocate 12% of its total estimated development effort to security testing, using the figure supplied in the case study.

The security testing effort must cover:

- Authentication and authorization testing.
- Examination question access control.
- Pre-exam question exposure and browser cache inspection.
- API security testing.
- Audit trail integrity testing.
- Security regression testing.

The project report must calculate the security testing effort from the total estimated project effort and explain whether the 12% allocation is sufficient.

The sufficiency argument must consider the previous examination paper breach, the sensitivity of examination questions, and the consequences of unauthorized access.

The report must distinguish between the assigned security testing budget and the actual effort required to achieve acceptable security.

The project must not claim that the 12% allocation is sufficient merely because the allocated tests pass. Any remaining security risks must be documented.

## 12.5 Accuracy Evaluation Plan

The accuracy evaluation plan must include:

- Dataset definition.
- Test scenarios.
- Metric definitions.
- False positive calculation.
- False negative calculation.
- Evaluation procedure.
- Limitations of synthetic data.

## 12.6 Risk Register and Ethics Note

The risk register must include:

- Technical risks.
- Security risks.
- Operational risks.
- Reputational risks.
- False accusation risks.
- Risk scores.
- Mitigation measures.

The ethics note must explain why the system prioritizes avoiding false accusations while maintaining the required detection threshold.

---

# 13. Development Process

Development must proceed in the following order.

## Phase 1: Backend

Implement the backend, database, authentication, examination management, question delivery, integrity monitoring, audit records, and appeals.

The backend must be tested before frontend development.

## Phase 2: Backend Validation

Run backend tests, security tests, and requirement alignment checks.

Fix critical failures before proceeding.

## Phase 3: Frontend

Implement the React frontend using the approved backend API.

The frontend must not introduce independent business rules that conflict with the backend.

## Phase 4: Integration and Validation

Run frontend, backend, integration, and end-to-end tests.

Verify the complete examination workflow and security requirements.

## Phase 5: Deployment

Prepare the application for deployment.

Verify environment configuration, database setup, HTTPS, authentication, and production build.

The application must not be declared production-ready merely because it runs locally.

---

# 14. Documentation Requirements

The repository must contain:

- `README.md`, with a map from each case study requirement to its evidence
- `docs/PRD.md`, the source of truth for product scope
- one document for each of the six academic deliverables, `docs/1-…` to `docs/6-…`

Documentation must remain concise and understandable.

Do not generate unnecessary documentation files.

---

# 15. Acceptance Criteria

The project is considered complete only when:

1. An administrator can create an examination.
2. A candidate can log in and view assigned examinations.
3. Questions remain inaccessible before the authorized start time.
4. Questions are delivered only after backend authorization.
5. A candidate can complete and submit an examination.
6. The system records integrity events.
7. Deterministic rules can generate integrity flags.
8. Integrity flags do not automatically disqualify candidates.
9. An administrator can review integrity evidence.
10. A candidate can submit an appeal.
11. An administrator can resolve an appeal.
12. Audit records are tamper-evident and verifiable.
13. The integrity dashboard displays actual stored metrics.
14. Backend, frontend, integration, and end-to-end tests pass.
15. The historic pre-exam question exposure vulnerability is retested.
16. The academic deliverables are complete.
17. The application can be deployed using the documented procedure.

---

# 16. Scope Control

The implementation agent must follow this PRD.

The agent may:

- Implement the specified requirements.
- Select reasonable implementation details within the approved architecture.
- Write and run tests.
- Fix implementation defects.
- Report technical limitations.
- Identify conflicts or missing requirements.

The agent must not:

- Add unapproved features.
- Change the product objective.
- Change the accuracy thresholds.
- Introduce machine learning.
- Replace the approved technology stack.
- Add unnecessary dependencies.
- Introduce unnecessary architectural complexity.
- Change requirements merely to make implementation easier.
- Claim that a requirement is satisfied without supporting evidence.

If a requirement is ambiguous, the agent must identify the ambiguity and explain the available implementation choices rather than silently making a product decision.

If a requirement cannot be implemented as written, the agent must report the issue before making a scope-changing decision.

The PRD and approved technical specification take priority over implementation preferences.

---

# 17. Final Product Definition

ProctorX is a browser-based remote examination platform with server-controlled question delivery, deterministic integrity monitoring, administrator review, candidate appeals, and a tamper-evident audit trail.

The system must demonstrate that examination questions remain protected before the authorized start time and that suspicious behaviour is handled through evidence-based review rather than automatic accusations.

The project must remain simple, testable, understandable, and suitable for a B.Tech CSE Semester III software engineering case study.

No feature outside this approved scope is required.

---

# 18. Approved Phase 1 Decisions and Clarifications

The following rules were approved by the project owner to resolve Phase 1 implementation ambiguities:

1. **Integrity Rule Thresholds (FR-07):**
   - Rule configuration is stored in PostgreSQL (`IntegrityRuleConfig`) and is not admin-editable in Phase 1.
   - An integrity flag (`REPEATED_FOCUS_OR_TAB_SWITCH`) is generated when an attempt accumulates **3 or more** combined `FOCUS_LOSS` and `TAB_SWITCH` events.
   - An integrity flag (`UNAUTHORIZED_RESOURCE_ACCESS`) is generated when an attempt accumulates **1 or more** `UNAUTHORIZED_RESOURCE_ACCESS` events.
   - Other event types (`FOCUS_REGAIN`, `EXAM_SUBMITTED`) are recorded for review and audit context but do not independently trigger a flag.
   - Flags trigger human review only and never automatically disqualify a candidate.
2. **Fixed Examination Window (FR-02, FR-04, FR-05):**
   - Each published examination runs on a fixed server-enforced window from `startTime` to `startTime + durationMinutes`.
   - Candidates starting after `startTime` receive only the remaining time until the fixed deadline.
   - Attempt start, question retrieval, answer saving, and submission are rejected outside this server-time window.
3. **Question Type and Scoring (FR-02, FR-05, SR-03):**
   - Phase 1 supports **single-choice MCQs only** (short text entry in FR-05 is deferred beyond Phase 1).
   - Scores are computed and persisted server-side upon submission.
   - Candidates must never receive correct answers or exam scores in Phase 1; administrators may view stored scores during review.
4. **Accounts and Seeding (FR-01, Section 2.2):**
   - Public registration remains prohibited. Administrators create candidate accounts via an admin-only API endpoint.
   - Local development uses a synthetic seed script (`1` admin, sample candidates, and sample rule config) whose credentials must be rotated outside local development.
5. **Fairness Clarifications (FR-05, FR-06):**
   - When the deadline passes during an attempt, the server closes the attempt at the deadline and marks the answers already saved. Late answers are still rejected.
   - One absence from the exam is one integrity event, even if the browser reports it twice. Refreshing the page is not an absence.
   - The server itself records `UNAUTHORIZED_RESOURCE_ACCESS` when a candidate with an attempt in progress requests another paper they may not see.
6. **Demonstration Tools (outside production only):**
   - A signed-in user can load a sample exam that starts in 5 to 60 seconds. It is an ordinary exam: every timing, assignment and delivery rule applies to it.
   - The sign-in page offers the local seed accounts in one click. Both tools return `404` when `NODE_ENV=production`.
7. **Warnings and Exam Lock (requested by the project owner, replaces the review-only part of item 1 for `REPEATED_FOCUS_OR_TAB_SWITCH`):**
   - Each absence shows the candidate a warning. The third absence locks the attempt (`LOCKED`) until a person decides, and the candidate can appeal from the locked page.
   - A lock is a pause and not a disqualification: saved answers are kept, the clock stops, and the lost time is returned on unlocking. An attempt can be locked only once.
   - A review of `NO_VIOLATION` or `INCONCLUSIVE`, or an accepted appeal, unlocks the attempt. A rejected appeal hands in the saved answers, which are marked as usual.
