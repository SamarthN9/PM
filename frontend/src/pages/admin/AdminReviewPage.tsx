import React, { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { adminApi } from '../../api/proctorx';
import { Field, Loading, Notice, PageHead, StatusTag } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { flagTitle, formatDateTime, needsDecision } from '../../lib/format';
import { errorText, useLiveData } from '../../lib/hooks';
import { EventTimeline } from './EventTimeline';

/** A choice with nothing preselected, so no decision is made by default, plus a written reason. */
function DecisionForm<T extends string>({
  legend,
  choices,
  reasonLabel,
  submitLabel,
  onSave
}: {
  legend: string;
  choices: Array<[value: T, label: string]>;
  reasonLabel: string;
  submitLabel: string;
  onSave: (choice: T, reason: string) => Promise<void>;
}) {
  const [choice, setChoice] = useState<T | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!choice) return setError('Choose a decision first.');
    if (reason.trim().length < 3) return setError('Write the reason for your decision.');
    setBusy(true);
    setError(null);
    try {
      await onSave(choice, reason.trim());
    } catch (err) {
      setError(errorText(err, 'Your decision was not saved. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack" onSubmit={submit} noValidate>
      {error && <Notice tone="error">{error}</Notice>}
      <fieldset>
        <legend>{legend}</legend>
        {choices.map(([value, label]) => (
          <label key={value} className="check">
            <input type="radio" name={legend} checked={choice === value} onChange={() => setChoice(value)} />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <Field label={reasonLabel}>
        <textarea rows={3} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <button type="submit" className="btn" disabled={busy}>
        {busy ? 'Saving…' : submitLabel}
      </button>
    </form>
  );
}

export function AdminReviewPage() {
  const { flagId = '' } = useParams<{ flagId: string }>();
  const { user } = useAuth();
  const load = useCallback(() => adminApi.getFlagDetail(flagId), [flagId]);
  const { data, error, reload } = useLiveData(load);
  const [reviewAgain, setReviewAgain] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const back = { to: '/admin/reviews', label: 'Reviews' };
  if (!data) {
    return error ? (
      <div className="page">
        <PageHead title="Review" back={back} />
        <Notice tone="error">{error}</Notice>
      </div>
    ) : (
      <Loading>Loading the review…</Loading>
    );
  }

  const { flag } = data;
  const { appeal } = flag;
  const reviewed = flag.reviewStatus !== 'PENDING';
  const locked = flag.attempt.status === 'LOCKED';

  return (
    <div className="page">
      <PageHead
        title={flag.candidate.name}
        intro={`${flagTitle(flag.ruleCode)} in ${flag.examination.title}`}
        back={back}
      >
        <div className="tags">
          {locked && <StatusTag status="LOCKED" />}
          <StatusTag status={reviewed || !appeal?.decision ? flag.reviewStatus : appeal.decision} />
        </div>
      </PageHead>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}

      <div className="two-col">
        <section>
          <h2>What happened</h2>
          <EventTimeline events={flag.attempt.integrityEvents} />
          <p>
            <Link to={`/admin/attempts/${flag.attemptId}`}>See this candidate’s answers</Link>
          </p>
        </section>

        <div>
          {(reviewed || needsDecision(flag)) && (
            <section className="panel">
              <h2>Your decision</h2>
              {reviewed && !reviewAgain ? (
                <>
                  <p>
                    <StatusTag status={flag.reviewStatus} />
                  </p>
                  <p className="prewrap">{flag.reviewNotes}</p>
                  <p className="hint">
                    {flag.reviewedBy?.name}
                    {flag.reviewedAt && `, ${formatDateTime(flag.reviewedAt)}`}
                  </p>
                  <button type="button" className="link-button" onClick={() => setReviewAgain(true)}>
                    Change this decision
                  </button>
                </>
              ) : (
                <>
                  <p>
                    The list shows what happened, not why. Not sure? Choose “Not enough evidence”.
                  </p>
                  {locked && (
                    <Notice tone="warning">
                      <strong>The student is locked out and waiting.</strong> “No problem found” or “Not enough evidence” unlocks
                      the exam and returns the lost time.
                    </Notice>
                  )}
                  <DecisionForm
                    legend="What do you think happened?"
                    choices={[
                      ['NO_VIOLATION', 'No problem found'],
                      ['INCONCLUSIVE', 'Not enough evidence'],
                      ['CONFIRMED_VIOLATION', 'An exam rule was broken']
                    ]}
                    reasonLabel="Why?"
                    submitLabel="Save decision"
                    onSave={async (reviewStatus, reviewNotes) => {
                      await adminApi.reviewFlag(flag.id, { reviewStatus, reviewNotes });
                      setReviewAgain(false);
                      setMessage({ tone: 'success', text: 'Decision saved. The original record has not been changed.' });
                      await reload();
                    }}
                  />
                </>
              )}
            </section>
          )}

          {appeal && (
            <section className="panel">
              <h2>The candidate’s appeal</h2>
              <blockquote className="prewrap">{appeal.reason}</blockquote>
              {appeal.status === 'RESOLVED' && appeal.decision ? (
                <>
                  <p>
                    <StatusTag status={appeal.decision} />
                  </p>
                  <p className="prewrap">{appeal.decisionReason}</p>
                  <p className="hint">
                    {appeal.decidedAt && `Decided ${formatDateTime(appeal.decidedAt)}. `}This answer is final and cannot
                    be changed.
                  </p>
                </>
              ) : (
                <>
                  {reviewed && flag.reviewedBy?.id === user?.id && (
                    <Notice tone="info">
                      You made the first decision. If you can, ask a colleague to answer this appeal.
                    </Notice>
                  )}
                  {appeal.status === 'SUBMITTED' && (
                    <button
                      type="button"
                      className="link-button"
                      onClick={() =>
                        void adminApi
                          .reviewAppeal(appeal.id, { status: 'UNDER_REVIEW' })
                          .then(() => {
                            setMessage({ tone: 'success', text: 'The candidate can see that you are reading the appeal.' });
                            return reload();
                          })
                          .catch((err: unknown) =>
                            setMessage({ tone: 'error', text: errorText(err, 'That did not work. Please try again.') })
                          )
                      }
                    >
                      Tell the candidate I am reading it
                    </button>
                  )}
                  {locked && (
                    <p>Accepting unlocks the exam and returns the lost time. Not accepting hands in the saved answers.</p>
                  )}
                  <DecisionForm
                    legend="Your answer"
                    choices={[
                      ['APPROVED', 'Accept the appeal'],
                      ['REJECTED', 'Do not accept the appeal']
                    ]}
                    reasonLabel="What should we tell the candidate?"
                    submitLabel="Send final answer"
                    onSave={async (decision, decisionReason) => {
                      await adminApi.reviewAppeal(appeal.id, { status: 'RESOLVED', decision, decisionReason });
                      setMessage({ tone: 'success', text: 'Answer sent to the candidate.' });
                      await reload();
                    }}
                  />
                </>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
