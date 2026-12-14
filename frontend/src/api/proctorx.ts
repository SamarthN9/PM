import { apiRequest } from './client';
import type {
  AdminAppealItem,
  AdminAttemptDetail,
  AdminAttemptSummary,
  AdminDashboardMetrics,
  AdminExamDetail,
  AdminExamListItem,
  AdminFlagDetail,
  AdminFlagSummary,
  AdminQuestion,
  AdminUserItem,
  AppealDecision,
  AppealStatus,
  AuditRecordItem,
  AuditVerifyResult,
  AuthUser,
  CandidateAppeal,
  CandidateExamSummary,
  CandidateFlag,
  CandidateQuestionsPayload,
  FlagReviewStatus,
  IntegrityEventType,
  LeaveState
} from '../types/api';

export const systemApi = {
  health: () => apiRequest<{ serverTime: string }>('/health', { skipUnauthorizedCallback: true })
};

export interface DemoAccount {
  label: string;
  email: string;
  password: string;
}

export const demoApi = {
  info: () => apiRequest<{ accounts?: DemoAccount[] }>('/demo', { skipUnauthorizedCallback: true }),
  loadExam: (startsInSeconds: number, durationMinutes: number) =>
    apiRequest<{ exam: { id: string; title: string; startTime: string } }>('/demo/exam', {
      method: 'POST',
      body: JSON.stringify({ startsInSeconds, durationMinutes })
    })
};

export const authApi = {
  login: (email: string, password: string) =>
    apiRequest<{ user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
      skipUnauthorizedCallback: true
    }),
  logout: () =>
    apiRequest<{ ok: boolean }>('/auth/logout', {
      method: 'POST',
      skipUnauthorizedCallback: true
    }),
  me: () =>
    apiRequest<{ user: AuthUser }>('/auth/me', {
      skipUnauthorizedCallback: true
    })
};

export const candidateApi = {
  listExams: () => apiRequest<{ serverTime: string; exams: CandidateExamSummary[] }>('/candidate/exams'),
  getExam: (examId: string) =>
    apiRequest<{ serverTime: string; exam: CandidateExamSummary }>(`/candidate/exams/${examId}`),
  startExam: (examId: string) =>
    apiRequest<{
      attempt: {
        id: string;
        examinationId: string;
        status: string;
        startedAt: string;
        expiresAt: string;
      };
    }>(`/candidate/exams/${examId}/start`, { method: 'POST' }),
  getQuestions: (examId: string) =>
    apiRequest<CandidateQuestionsPayload>(`/candidate/exams/${examId}/questions`),
  saveResponse: (attemptId: string, questionId: string, selectedOptionIndex: number) =>
    apiRequest<{
      response: {
        id: string;
        attemptId: string;
        questionId: string;
        selectedOptionIndex: number;
        savedAt: string;
      };
    }>(`/candidate/attempts/${attemptId}/responses`, {
      method: 'PUT',
      body: JSON.stringify({ questionId, selectedOptionIndex })
    }),
  submitAttempt: (attemptId: string) =>
    apiRequest<{
      attemptId: string;
      examinationId: string;
      status: string;
      submittedAt: string;
    }>(`/candidate/attempts/${attemptId}/submit`, { method: 'POST' }),
  recordIntegrityEvent: (
    attemptId: string,
    eventType: Exclude<IntegrityEventType, 'EXAM_SUBMITTED'>,
    clientEventId: string,
    metadata: Record<string, unknown> = {}
  ) =>
    apiRequest<{ recorded: boolean; deduplicated: boolean; eventId: string; occurredAt: string; leaving: LeaveState }>(
      `/candidate/attempts/${attemptId}/integrity-events`,
      {
        method: 'POST',
        body: JSON.stringify({ eventType, clientEventId, metadata })
      }
    ),
  listFlags: () => apiRequest<{ flags: CandidateFlag[] }>('/candidate/flags'),
  listAppeals: () => apiRequest<{ appeals: CandidateAppeal[] }>('/candidate/appeals'),
  createAppeal: (integrityFlagId: string, reason: string) =>
    apiRequest<{ appeal: { id: string; status: AppealStatus } }>('/candidate/appeals', {
      method: 'POST',
      body: JSON.stringify({ integrityFlagId, reason })
    })
};

export const adminApi = {
  getDashboard: () => apiRequest<{ metrics: AdminDashboardMetrics }>('/admin/dashboard'),
  listUsers: () => apiRequest<{ users: AdminUserItem[] }>('/admin/users'),
  createCandidate: (payload: { email: string; name: string; password: string }) =>
    apiRequest<{ user: AdminUserItem }>('/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  listExams: () => apiRequest<{ exams: AdminExamListItem[] }>('/admin/exams'),
  createExam: (payload: {
    title: string;
    description: string;
    instructions: string;
    startTime: string;
    durationMinutes: number;
    isPublished: boolean;
  }) =>
    apiRequest<{ exam: AdminExamDetail }>('/admin/exams', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  getExam: (examId: string) => apiRequest<{ exam: AdminExamDetail }>(`/admin/exams/${examId}`),
  updateExam: (
    examId: string,
    payload: Partial<{
      title: string;
      description: string;
      instructions: string;
      startTime: string;
      durationMinutes: number;
      isPublished: boolean;
    }>
  ) =>
    apiRequest<{ exam: AdminExamDetail }>(`/admin/exams/${examId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),
  addQuestion: (
    examId: string,
    payload: {
      prompt: string;
      options: string[];
      correctOptionIndex: number;
      marks?: number;
      orderIndex?: number;
    }
  ) =>
    apiRequest<{ question: AdminQuestion }>(`/admin/exams/${examId}/questions`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateQuestion: (
    examId: string,
    questionId: string,
    payload: Partial<{
      prompt: string;
      options: string[];
      correctOptionIndex: number;
      marks: number;
      orderIndex: number;
    }>
  ) =>
    apiRequest<{ question: AdminQuestion }>(`/admin/exams/${examId}/questions/${questionId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),
  deleteQuestion: (examId: string, questionId: string) =>
    apiRequest<{ deleted: boolean }>(`/admin/exams/${examId}/questions/${questionId}`, {
      method: 'DELETE'
    }),
  assignCandidates: (examId: string, candidateIds: string[]) =>
    apiRequest<{ assignedCount: number; assignments: AdminExamDetail['assignments'] }>(
      `/admin/exams/${examId}/assignments`,
      {
        method: 'POST',
        body: JSON.stringify({ candidateIds })
      }
    ),
  listExamAttempts: (examId: string) =>
    apiRequest<{ attempts: AdminAttemptSummary[] }>(`/admin/exams/${examId}/attempts`),
  getAttemptDetail: (attemptId: string) =>
    apiRequest<{ attempt: AdminAttemptDetail }>(`/admin/attempts/${attemptId}`),
  listFlags: (params?: { reviewStatus?: FlagReviewStatus; examinationId?: string }) => {
    const query = new URLSearchParams();
    if (params?.reviewStatus) query.set('reviewStatus', params.reviewStatus);
    if (params?.examinationId) query.set('examinationId', params.examinationId);
    const qs = query.toString();
    return apiRequest<{ flags: AdminFlagSummary[] }>(`/admin/flags${qs ? `?${qs}` : ''}`);
  },
  getFlagDetail: (flagId: string) => apiRequest<{ flag: AdminFlagDetail }>(`/admin/flags/${flagId}`),
  reviewFlag: (
    flagId: string,
    payload: {
      reviewStatus: Exclude<FlagReviewStatus, 'PENDING'>;
      reviewNotes: string;
    }
  ) =>
    apiRequest<{ flag: AdminFlagSummary }>(`/admin/flags/${flagId}/review`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  listAppeals: () => apiRequest<{ appeals: AdminAppealItem[] }>('/admin/appeals'),
  reviewAppeal: (
    appealId: string,
    payload: {
      status: Exclude<AppealStatus, 'SUBMITTED'>;
      decision?: AppealDecision;
      decisionReason?: string;
    }
  ) =>
    apiRequest<{ appeal: AdminAppealItem }>(`/admin/appeals/${appealId}/review`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  listAuditRecords: (limit = 25, offset = 0) =>
    apiRequest<{ total: number; records: AuditRecordItem[] }>(`/audit?limit=${limit}&offset=${offset}`),
  verifyAuditChain: () => apiRequest<AuditVerifyResult>('/audit/verify')
};
