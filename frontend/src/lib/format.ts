import type { IntegrityEventItem, IntegrityEventType } from '../types/api';

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

export function formatTime(iso: string, withSeconds = false): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {})
  });
}

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

/** 5400 → "1 hour 30 minutes". Seconds appear only when less than an hour is left. */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  if (days > 0) return [plural(days, 'day'), hours > 0 && plural(hours, 'hour')].filter(Boolean).join(' ');
  if (hours > 0) return [plural(hours, 'hour'), minutes > 0 && plural(minutes, 'minute')].filter(Boolean).join(' ');
  if (minutes > 0) return [plural(minutes, 'minute'), rest > 0 && plural(rest, 'second')].filter(Boolean).join(' ');
  return plural(rest, 'second');
}

/** 3300 → "55:00" */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  const pad = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(s / 3600);
  const tail = `${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  return hours > 0 ? `${hours}:${tail}` : tail;
}

export function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const optionLetter = (index: number) => String.fromCharCode(65 + index);

/** A decided appeal is final, so it also settles a review that nobody had answered. */
export const needsDecision = (f: { reviewStatus: string; appeal: { status: string } | null }) =>
  f.reviewStatus === 'PENDING' && f.appeal?.status !== 'RESOLVED';

export function flagTitle(ruleCode: string): string {
  switch (ruleCode) {
    case 'REPEATED_FOCUS_OR_TAB_SWITCH':
      return 'Left the exam window several times';
    case 'UNAUTHORIZED_RESOURCE_ACCESS':
      return 'Asked for an exam paper that was not available';
    default:
      return 'Unusual activity';
  }
}

const EVENT_LABELS: Record<IntegrityEventType, string> = {
  FOCUS_LOSS: 'Clicked outside the exam window',
  TAB_SWITCH: 'Switched to another tab or app',
  FOCUS_REGAIN: 'Came back to the exam',
  UNAUTHORIZED_RESOURCE_ACCESS: 'Asked for a paper that was not available',
  EXAM_SUBMITTED: 'Finished the exam'
};

export function eventLabel(event: Pick<IntegrityEventItem, 'eventType' | 'metadata'>): string {
  const label = EVENT_LABELS[event.eventType];
  const away = event.metadata?.awaySeconds;
  if (event.eventType === 'FOCUS_REGAIN' && typeof away === 'number') {
    return away < 1 ? `${label} straight away` : `${label} after ${formatDuration(away)}`;
  }
  return event.metadata?.reopened === true ? 'Closed the exam page and opened it again' : label;
}

const AUDIT_LABELS: Record<string, string> = {
  AUTH_LOGIN: 'Signed in',
  AUTH_LOGIN_FAILED: 'Sign-in refused',
  AUTH_LOGOUT: 'Signed out',
  CANDIDATE_ACCOUNT_CREATED: 'Candidate account created',
  EXAM_CREATED: 'Exam created',
  EXAM_UPDATED: 'Exam changed',
  QUESTION_ADDED: 'Question added',
  QUESTION_UPDATED: 'Question changed',
  QUESTION_DELETED: 'Question deleted',
  CANDIDATES_ASSIGNED: 'Candidates assigned',
  UNAUTHORIZED_EXAM_START_ATTEMPT: 'Early start refused',
  UNAUTHORIZED_QUESTION_ACCESS: 'Request for questions refused',
  ATTEMPT_STARTED: 'Exam started',
  ATTEMPT_LOCKED: 'Exam locked',
  ATTEMPT_UNLOCKED: 'Exam unlocked',
  ATTEMPT_SUBMITTED: 'Exam finished',
  ATTEMPT_AUTO_SUBMITTED: 'Exam closed at the deadline',
  INTEGRITY_EVENT_RECORDED: 'Exam activity noted',
  INTEGRITY_FLAG_CREATED: 'Review requested',
  INTEGRITY_FLAG_REVIEWED: 'Review decision made',
  APPEAL_SUBMITTED: 'Appeal sent',
  APPEAL_REVIEWED: 'Appeal updated'
};

export const auditLabel = (eventType: string) => AUDIT_LABELS[eventType] ?? eventType;
