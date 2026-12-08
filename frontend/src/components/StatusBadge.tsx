import type { AppealDecision, AppealStatus, AttemptStatus, CandidateExamStatus, FlagReviewStatus } from '../types/api';

type AnyStatus =
  | CandidateExamStatus
  | AttemptStatus
  | FlagReviewStatus
  | AppealStatus
  | AppealDecision
  | 'PUBLISHED'
  | 'DRAFT';

const VARIANT_MAP: Record<AnyStatus, string> = {
  UPCOMING: 'badge-info',
  AVAILABLE_TO_START: 'badge-success',
  IN_PROGRESS: 'badge-warning',
  SUBMITTED: 'badge-info',
  EXPIRED: 'badge-danger',
  INVALIDATED: 'badge-danger',
  PENDING: 'badge-warning',
  CONFIRMED_VIOLATION: 'badge-danger',
  NO_VIOLATION: 'badge-success',
  INCONCLUSIVE: 'badge-info',
  UNDER_REVIEW: 'badge-warning',
  RESOLVED: 'badge-success',
  APPROVED: 'badge-success',
  REJECTED: 'badge-danger',
  PUBLISHED: 'badge-success',
  DRAFT: 'badge-warning'
};

const LABEL_MAP: Record<AnyStatus, string> = {
  UPCOMING: 'Upcoming',
  AVAILABLE_TO_START: 'Available to start',
  IN_PROGRESS: 'In progress',
  SUBMITTED: 'Submitted',
  EXPIRED: 'Expired',
  INVALIDATED: 'Invalidated',
  PENDING: 'Pending review',
  CONFIRMED_VIOLATION: 'Confirmed violation',
  NO_VIOLATION: 'No violation',
  INCONCLUSIVE: 'Inconclusive',
  UNDER_REVIEW: 'Under review',
  RESOLVED: 'Resolved',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  PUBLISHED: 'Published',
  DRAFT: 'Draft'
};

export function StatusBadge({ status }: { status: AnyStatus }) {
  return <span className={`badge ${VARIANT_MAP[status]}`}>{LABEL_MAP[status]}</span>;
}
