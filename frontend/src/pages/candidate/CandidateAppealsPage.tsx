import React, { useCallback, useEffect, useState } from 'react';
import { ApiClientError } from '../../api/client';
import { candidateApi } from '../../api/proctorx';
import { AlertBanner } from '../../components/AlertBanner';
import { StatusBadge } from '../../components/StatusBadge';
import type { CandidateAppeal, CandidateFlag } from '../../types/api';

export function CandidateAppealsPage() {
  const [flags, setFlags] = useState<CandidateFlag[]>([]);
  const [appeals, setAppeals] = useState<CandidateAppeal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [submittingFlagId, setSubmittingFlagId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [flagsRes, appealsRes] = await Promise.all([
        candidateApi.listFlags(),
        candidateApi.listAppeals()
      ]);
      setFlags(flagsRes.flags);
      setAppeals(appealsRes.appeals);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load flags and appeals.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSubmitAppeal = async (e: React.FormEvent, flagId: string) => {
    e.preventDefault();
    const reason = (reasons[flagId] ?? '').trim();
    if (reason.length < 5) {
      setError('Please provide an explanation of at least 5 characters for your appeal.');
      return;
    }

    setSubmittingFlagId(flagId);
    setError(null);
    setSuccess(null);
    try {
      await candidateApi.createAppeal(flagId, reason);
      setSuccess('Your appeal has been submitted for administrator review.');
      setReasons((prev) => ({ ...prev, [flagId]: '' }));
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to submit appeal.');
    } finally {
      setSubmittingFlagId(null);
    }
  };

  return (
    <div>
      <div className="page-header hero-panel">
        <div>
          <span className="spatial-eyebrow">Human Review &amp; Appeals</span>
          <h1>Integrity Flags &amp; Appeals</h1>
          <p className="subtitle">
            A flag requires human review and does not automatically disqualify you.
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={loadData} disabled={loading}>
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {error && (
        <AlertBanner variant="error" role="alert">
          {error}
        </AlertBanner>
      )}
      {success && (
        <AlertBanner variant="success" role="status">
          {success}
        </AlertBanner>
      )}

      {loading && flags.length === 0 && appeals.length === 0 ? (
        <div className="card" role="status">
          Loading integrity flags and appeals...
        </div>
      ) : (
        <>
          <section aria-labelledby="flags-heading" className="card">
            <div className="card-header">
              <h2 id="flags-heading" style={{ margin: 0 }}>
                Integrity Flags
              </h2>
              <span className="mono">{flags.length} total</span>
            </div>
            {flags.length === 0 ? (
              <p className="subtitle">No integrity flags are associated with your attempts.</p>
            ) : (
              flags.map((flag) => (
                <div key={flag.id} className="item-panel">
                  <div className="page-header" style={{ marginBottom: '0.5rem' }}>
                    <div>
                      <strong>{flag.examination.title}</strong>
                      <div className="field-hint">
                        <span className="mono">{flag.ruleCode}</span> &middot;{' '}
                        {new Date(flag.triggeredAt).toLocaleString()}
                      </div>
                    </div>
                    <StatusBadge status={flag.reviewStatus} />
                  </div>
                  <p style={{ margin: '0 0 0.85rem' }}>{flag.reason}</p>

                  {flag.appeal ? (
                    <AlertBanner variant="info">
                      <div style={{ marginBottom: '0.35rem' }}>
                        <strong>Appeal:</strong> <StatusBadge status={flag.appeal.status} />
                      </div>
                      <p style={{ margin: '0 0 0.25rem' }}>{flag.appeal.reason}</p>
                      {flag.appeal.decision && (
                        <p style={{ margin: 0 }}>
                          <strong>Decision:</strong> <StatusBadge status={flag.appeal.decision} />{' '}
                          {flag.appeal.decisionReason ? `— ${flag.appeal.decisionReason}` : ''}
                        </p>
                      )}
                    </AlertBanner>
                  ) : (
                    <form
                      className="form-stack"
                      onSubmit={(e) => handleSubmitAppeal(e, flag.id)}
                      noValidate
                    >
                      <div className="field">
                        <label htmlFor={`appeal-reason-${flag.id}`}>
                          Submit an appeal explaining the circumstances
                        </label>
                        <textarea
                          id={`appeal-reason-${flag.id}`}
                          value={reasons[flag.id] ?? ''}
                          minLength={5}
                          required
                          onChange={(e) =>
                            setReasons((prev) => ({ ...prev, [flag.id]: e.target.value }))
                          }
                        />
                      </div>
                      <div>
                        <button
                          type="submit"
                          className="btn"
                          disabled={submittingFlagId === flag.id}
                        >
                          {submittingFlagId === flag.id ? 'Submitting...' : 'Submit Appeal'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ))
            )}
          </section>

          <section className="card">
            <h2 id="appeals-history-heading">Appeal History</h2>
            {appeals.length === 0 ? (
              <p className="subtitle">No appeals submitted yet.</p>
            ) : (
              <div
                className="table-wrapper"
                tabIndex={0}
                role="region"
                aria-labelledby="appeals-history-heading"
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Examination</th>
                      <th scope="col">Reason</th>
                      <th scope="col">Status</th>
                      <th scope="col">Decision</th>
                    </tr>
                  </thead>
                  <tbody>
                    {appeals.map((appeal) => (
                      <tr key={appeal.id}>
                        <th scope="row">{appeal.integrityFlag.examination.title}</th>
                        <td data-label="Reason">{appeal.reason}</td>
                        <td data-label="Status">
                          <StatusBadge status={appeal.status} />
                        </td>
                        <td data-label="Decision">
                          {appeal.decision ? (
                            <>
                              <StatusBadge status={appeal.decision} />{' '}
                              <span>{appeal.decisionReason}</span>
                            </>
                          ) : (
                            <span className="field-hint">Awaiting decision</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
