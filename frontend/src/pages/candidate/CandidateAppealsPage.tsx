import React, { useState } from 'react';
import { candidateApi } from '../../api/proctorx';
import { WatchGuide } from '../../components/Guides';
import { Field, Loading, Notice, PageHead, StatusTag } from '../../components/ui';
import { flagTitle, formatDateTime } from '../../lib/format';
import { errorText, useLiveData } from '../../lib/hooks';
import type { CandidateFlag } from '../../types/api';

function AppealForm({ flagId, onSent }: { flagId: string; onSent: () => Promise<void> }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 5) {
      setError('Please write a few words about what happened.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await candidateApi.createAppeal(flagId, reason.trim());
      await onSent();
    } catch (err) {
      setError(errorText(err, 'Your appeal was not sent. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <Field
        label="Tell us what happened"
        error={error}
      >
        <textarea rows={4} maxLength={3000} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <button type="submit" className="btn" disabled={busy}>
        {busy ? 'Sending…' : 'Send my appeal'}
      </button>
    </form>
  );
}

function FlagCase({ flag, onSent }: { flag: CandidateFlag; onSent: () => Promise<void> }) {
  const reviewed = flag.reviewStatus !== 'PENDING';
  const { appeal } = flag;
  return (
    <article className="case">
      <header>
        <div>
          <h2>{flag.examination.title}</h2>
          <p>
            {flagTitle(flag.ruleCode)}, {formatDateTime(flag.triggeredAt)}
          </p>
        </div>
        <StatusTag status={appeal?.decision ?? (appeal?.status === 'UNDER_REVIEW' ? 'UNDER_REVIEW' : flag.reviewStatus)} />
      </header>

      <ol className="progress">
        <li className="done">Activity noted</li>
        <li className={reviewed ? 'done' : ''}>
          {reviewed ? 'Reviewed by a person' : 'A person reviews it'}
        </li>
        <li className={appeal ? 'done' : ''}>{appeal ? 'You sent an appeal' : 'You can appeal'}</li>
        <li className={appeal?.decision ? 'done' : ''}>{appeal?.decision ? 'Appeal decided' : 'Written decision'}</li>
      </ol>

      {appeal ? (
        <dl className="facts facts-wide">
          <div>
            <dt>What you told us</dt>
            <dd className="prewrap">{appeal.reason}</dd>
          </div>
          <div>
            <dt>Our answer</dt>
            <dd className="prewrap">
              {appeal.decision && appeal.decidedAt
                ? `${appeal.decision === 'APPROVED' ? 'We accept your appeal.' : 'We did not accept your appeal.'} ${appeal.decisionReason ?? ''}`
                : 'Waiting for an answer. It will appear here.'}
            </dd>
          </div>
        </dl>
      ) : (
        <AppealForm flagId={flag.id} onSent={onSent} />
      )}
    </article>
  );
}

export function CandidateAppealsPage() {
  const { data, error, reload } = useLiveData(candidateApi.listFlags, 5_000);
  if (!data && !error) return <Loading>Loading your reviews…</Loading>;

  return (
    <div className="page page-read">
      <PageHead
        title="Reviews and appeals"
        intro="A review does not mean you did anything wrong. It never changes your result by itself."
      >
        <WatchGuide id="appeal" />
      </PageHead>
      {error && <Notice tone="error">{error}</Notice>}
      {data?.flags.length === 0 && (
        <section className="empty">
          <h2>Nothing to review</h2>
          <p>All clear.</p>
        </section>
      )}
      {data?.flags.map((flag) => (
        <FlagCase key={flag.id} flag={flag} onSent={reload} />
      ))}
    </div>
  );
}
