import { Link, useSearchParams } from 'react-router-dom';
import { adminApi } from '../../api/proctorx';
import { WatchGuide } from '../../components/Guides';
import { Loading, Notice, PageHead, StatusTag } from '../../components/ui';
import { flagTitle, formatDateTime, needsDecision } from '../../lib/format';
import { useLiveData } from '../../lib/hooks';
import type { AdminFlagSummary } from '../../types/api';

const VIEWS: Record<string, { label: string; match: (f: AdminFlagSummary) => boolean; none: string }> = {
  waiting: {
    label: 'Need a decision',
    match: needsDecision,
    none: 'No reviews are waiting for a decision.'
  },
  appeals: {
    label: 'Appeals to answer',
    match: (f) => f.appeal !== null && f.appeal.status !== 'RESOLVED',
    none: 'No appeals are waiting for an answer.'
  },
  all: { label: 'All', match: () => true, none: 'No reviews have been requested yet.' }
};

const loadFlags = () => adminApi.listFlags();

export function AdminReviewsPage() {
  const [params] = useSearchParams();
  const show = VIEWS[params.get('show') ?? ''] ? params.get('show')! : 'waiting';
  const { data, error } = useLiveData(loadFlags, 5_000);
  if (!data && !error) return <Loading>Loading reviews…</Loading>;

  const flags = data?.flags ?? [];
  const shown = flags.filter(VIEWS[show]!.match);

  return (
    <div className="page">
      <PageHead
        title="Reviews"
        intro="You decide. The system never decides that someone cheated."
      >
        <WatchGuide id={show === 'appeals' ? 'answer-appeal' : 'review'} />
      </PageHead>
      {error && <Notice tone="error">{error}</Notice>}
      <nav className="filters" aria-label="Show">
        {Object.entries(VIEWS).map(([key, view]) => (
          <Link key={key} to={`?show=${key}`} replace aria-current={key === show ? 'page' : undefined}>
            {view.label} ({flags.filter(view.match).length})
          </Link>
        ))}
      </nav>
      {shown.length === 0 && data && <p>{VIEWS[show]!.none}</p>}
      <ul className="list">
        {shown.map((flag) => (
          <li key={flag.id}>
            <div>
              <strong>
                <Link to={`/admin/reviews/${flag.id}`}>{flag.candidate.name}</Link>
              </strong>
              <span>{flagTitle(flag.ruleCode)}</span>
              <span>
                {flag.examination.title}, {formatDateTime(flag.triggeredAt)}
              </span>
            </div>
            <div className="tags">
              {flag.attempt.status === 'LOCKED' && <StatusTag status="LOCKED" />}
              {(needsDecision(flag) || flag.reviewStatus !== 'PENDING') && <StatusTag status={flag.reviewStatus} />}
              {flag.appeal && (
                <StatusTag
                  status={flag.appeal.decision ?? flag.appeal.status}
                  label={flag.appeal.status === 'SUBMITTED' ? 'New appeal' : undefined}
                />
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
