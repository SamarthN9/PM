export type Role = 'ADMIN' | 'CANDIDATE';

export type CandidateExamStatus =
  | 'UPCOMING'
  | 'AVAILABLE_TO_START'
  | 'IN_PROGRESS'
  | 'LOCKED'
  | 'SUBMITTED'
  | 'EXPIRED';

export type AttemptStatus = 'IN_PROGRESS' | 'LOCKED' | 'SUBMITTED' | 'INVALIDATED';

export type IntegrityEventType =
  | 'FOCUS_LOSS'
  | 'TAB_SWITCH'
  | 'FOCUS_REGAIN'
  | 'UNAUTHORIZED_RESOURCE_ACCESS'
  | 'EXAM_SUBMITTED';

export type FlagReviewStatus =
  | 'PENDING'
  | 'CONFIRMED_VIOLATION'
  | 'NO_VIOLATION'
  | 'INCONCLUSIVE';

export type AppealStatus = 'SUBMITTED' | 'UNDER_REVIEW' | 'RESOLVED';
export type AppealDecision = 'APPROVED' | 'REJECTED';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface ApiErrorDetail {
  path: string;
  message: string;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
}

export interface CandidateExamSummary {
  id: string;
  title: string;
  description: string;
  instructions: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  status: CandidateExamStatus;
  attempt: {
    id: string;
    status: AttemptStatus;
    startedAt: string;
    expiresAt: string;
    lockedAt: string | null;
    submittedAt: string | null;
  } | null;
}

/** How often the candidate has left the page. At `limit` the exam locks and a review is requested. */
export interface LeaveState {
  count: number;
  limit: number;
  reviewRequested: boolean;
}

export interface CandidateQuestion {
  id: string;
  orderIndex: number;
  prompt: string;
  options: string[];
  marks: number;
  selectedOptionIndex: number | null;
  savedAt: string | null;
}

export interface CandidateQuestionsPayload {
  examinationId: string;
  attemptId: string;
  serverTime: string;
  expiresAt: string;
  remainingSeconds: number;
  leaving: LeaveState;
  questions: CandidateQuestion[];
}

export interface CandidateFlag {
  id: string;
  attemptId: string;
  examinationId: string;
  ruleCode: string;
  reason: string;
  triggeredAt: string;
  reviewStatus: FlagReviewStatus;
  examination: {
    title: string;
  };
  appeal: {
    id: string;
    status: AppealStatus;
    reason: string;
    decision: AppealDecision | null;
    decisionReason: string | null;
    decidedAt: string | null;
    createdAt: string;
  } | null;
}

export interface CandidateAppeal {
  id: string;
  integrityFlagId: string;
  attemptId: string;
  reason: string;
  status: AppealStatus;
  decision: AppealDecision | null;
  decisionReason: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
  integrityFlag: {
    ruleCode: string;
    reason: string;
    triggeredAt: string;
    examination: {
      id: string;
      title: string;
    };
  };
}

export interface AdminUserItem {
  id: string;
  email: string;
  name: string;
  role: Role;
  createdAt: string;
}

export interface AdminExamListItem {
  id: string;
  title: string;
  description: string;
  instructions: string;
  startTime: string;
  durationMinutes: number;
  isPublished: boolean;
  createdAt: string;
  _count: {
    questions: number;
    assignments: number;
    attempts: number;
  };
}

export interface AdminQuestion {
  id: string;
  examinationId: string;
  orderIndex: number;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  marks: number;
}

export interface AdminExamDetail {
  id: string;
  title: string;
  description: string;
  instructions: string;
  startTime: string;
  durationMinutes: number;
  isPublished: boolean;
  questions: AdminQuestion[];
  assignments: Array<{
    id: string;
    candidateId: string;
    assignedAt: string;
    candidate: {
      id: string;
      email: string;
      name: string;
    };
  }>;
}

export interface AdminAttemptSummary {
  id: string;
  examinationId: string;
  candidateId: string;
  status: AttemptStatus;
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  score: number | null;
  maxScore: number | null;
  candidate: {
    id: string;
    email: string;
    name: string;
  };
  _count: {
    integrityEvents: number;
    integrityFlags: number;
  };
}

export interface IntegrityEventItem {
  id: string;
  eventType: IntegrityEventType;
  occurredAt: string;
  metadata: Record<string, unknown>;
}

export interface AdminAttemptDetail {
  id: string;
  examinationId: string;
  status: AttemptStatus;
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  score: number | null;
  maxScore: number | null;
  examination: {
    id: string;
    title: string;
    startTime: string;
    durationMinutes: number;
    _count: { questions: number };
  };
  candidate: {
    id: string;
    email: string;
    name: string;
  };
  responses: Array<{
    id: string;
    questionId: string;
    selectedOptionIndex: number;
    savedAt: string;
    question: AdminQuestion;
  }>;
  integrityEvents: IntegrityEventItem[];
  integrityFlags: Array<{
    id: string;
    ruleCode: string;
    reason: string;
    eventCount: number;
    triggeredAt: string;
    reviewStatus: FlagReviewStatus;
    reviewNotes: string | null;
    reviewedAt: string | null;
    reviewedBy: { id: string; email: string; name: string } | null;
    appeal: {
      id: string;
      status: AppealStatus;
      reason: string;
      decision: AppealDecision | null;
      decisionReason: string | null;
      decidedAt: string | null;
    } | null;
  }>;
}

export interface AdminFlagSummary {
  id: string;
  attemptId: string;
  candidateId: string;
  examinationId: string;
  ruleCode: string;
  reason: string;
  eventCount: number;
  triggeredAt: string;
  reviewStatus: FlagReviewStatus;
  reviewNotes: string | null;
  reviewedAt: string | null;
  candidate: { id: string; email: string; name: string };
  examination: { id: string; title: string; startTime: string };
  attempt: { id: string; status: AttemptStatus; score: number | null; maxScore: number | null };
  appeal: { id: string; status: AppealStatus; decision: AppealDecision | null } | null;
}

export interface AdminFlagDetail extends AdminFlagSummary {
  examination: { id: string; title: string; startTime: string; durationMinutes: number };
  attempt: {
    id: string;
    status: AttemptStatus;
    score: number | null;
    maxScore: number | null;
    integrityEvents: IntegrityEventItem[];
  };
  reviewedBy: { id: string; email: string; name: string } | null;
  appeal: {
    id: string;
    status: AppealStatus;
    reason: string;
    decision: AppealDecision | null;
    decisionReason: string | null;
    decidedAt: string | null;
  } | null;
}

export interface AdminAppealItem {
  id: string;
  integrityFlagId: string;
  attemptId: string;
  reason: string;
  status: AppealStatus;
  decision: AppealDecision | null;
  decisionReason: string | null;
  decidedAt: string | null;
  createdAt: string;
  candidate: { id: string; email: string; name: string };
  integrityFlag: {
    id: string;
    ruleCode: string;
    reason: string;
    reviewStatus: FlagReviewStatus;
    triggeredAt: string;
    examination: { id: string; title: string };
  };
  attempt: {
    id: string;
    status: AttemptStatus;
    score: number | null;
    maxScore: number | null;
  };
}

export interface AdminDashboardMetrics {
  totalExaminations: number;
  totalAttempts: number;
  totalIntegrityFlags: number;
  totalAppeals: number;
  noViolationFlagsCount: number;
  resolvedAppealsCount: number;
}

export interface AuditRecordItem {
  id: string;
  sequence: number;
  timestamp: string;
  eventType: string;
  actorId: string | null;
  relevantEntityIds: Record<string, unknown>;
  eventData: Record<string, unknown>;
  previousHash: string;
  currentHash: string;
}

export interface AuditVerifyResult {
  valid: boolean;
  checkedCount: number;
  headHash?: string;
  brokenAtSequence?: number;
  brokenRecordId?: string;
  reason?: string;
}
