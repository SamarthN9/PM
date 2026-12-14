import React, { useCallback, useEffect, useState } from 'react';
import { ApiClientError } from '../../api/client';
import { adminApi } from '../../api/proctorx';
import { AlertBanner } from '../../components/AlertBanner';
import { StatusBadge } from '../../components/StatusBadge';
import type {
  AdminAppealItem,
  AdminFlagDetail,
  AdminFlagSummary,
  AppealDecision,
  FlagReviewStatus
} from '../../types/api';

export function AdminReviewsPage() {
  const [activeTab, setActiveTab] = useState<'flags' | 'appeals'>('flags');

  const [flags, setFlags] = useState<AdminFlagSummary[]>([]);
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [selectedFlag, setSelectedFlag] = useState<AdminFlagDetail | null>(null);
  const [reviewStatus, setReviewStatus] = useState<Exclude<FlagReviewStatus, 'PENDING'>>('NO_VIOLATION');
  const [reviewNotes, setReviewNotes] = useState('');
  const [savingFlagReview, setSavingFlagReview] = useState(false);

  const [appeals, setAppeals] = useState<AdminAppealItem[]>([]);
  const [appealDecisions, setAppealDecisions] = useState<
    Record<string, { decision: AppealDecision; reason: string }>
  >({});
  const [savingAppealId, setSavingAppealId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [flagsRes, appealsRes] = await Promise.all([
        adminApi.listFlags(
          filterStatus ? { reviewStatus: filterStatus as FlagReviewStatus } : undefined
        ),
        adminApi.listAppeals()
      ]);
      setFlags(flagsRes.flags);
      setAppeals(appealsRes.appeals);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load review queues.');
    } finally {
      setLoading(false);
    }
  }, [filterStatus]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleInspectFlag = async (flagId: string) => {
    setError(null);
    try {
      const res = await adminApi.getFlagDetail(flagId);
      setSelectedFlag(res.flag);
      if (res.flag.reviewStatus !== 'PENDING') {
        setReviewStatus(res.flag.reviewStatus);
      } else {
        setReviewStatus('NO_VIOLATION');
      }
      setReviewNotes(res.flag.reviewNotes ?? '');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load flag details.');
    }
  };

  const handleSubmitFlagReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFlag) return;
    if (reviewNotes.trim().length < 3) {
      setError('Review notes (3+ characters) are required.');
      return;
    }

    setSavingFlagReview(true);
    setError(null);
    setSuccess(null);
    try {
      await adminApi.reviewFlag(selectedFlag.id, {
        reviewStatus,
        reviewNotes: reviewNotes.trim()
      });
      setSuccess('Flag review decision recorded. Original event history remains preserved.');
      await handleInspectFlag(selectedFlag.id);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save flag review.');
    } finally {
      setSavingFlagReview(false);
    }
  };

  const handleAppealAction = async (
    appealId: string,
    status: 'UNDER_REVIEW' | 'RESOLVED'
  ) => {
    setError(null);
    setSuccess(null);
    const draft = appealDecisions[appealId] ?? { decision: 'APPROVED' as AppealDecision, reason: '' };
    if (status === 'RESOLVED' && draft.reason.trim().length < 3) {
      setError('A decision reason (3+ characters) is required to resolve an appeal.');
      return;
    }

    setSavingAppealId(appealId);
    try {
      await adminApi.reviewAppeal(appealId, {
        status,
        ...(status === 'RESOLVED'
          ? { decision: draft.decision, decisionReason: draft.reason.trim() }
          : {})
      });
      setSuccess(
        status === 'RESOLVED'
          ? 'Appeal resolved and decision recorded.'
          : 'Appeal marked under review.'
      );
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update appeal.');
    } finally {
      setSavingAppealId(null);
    }
  };

  return (
    <div>
      <div className="page-header hero-panel">
        <div>
          <span className="spatial-eyebrow">Human Review Queue</span>
          <h1>Integrity Review &amp; Appeals</h1>
          <p className="subtitle">
            Flags require human review — flags do not prove misconduct and never automatically
            disqualify a candidate.
          </p>
        </div>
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

      <div className="tabs-row" role="tablist" aria-label="Review sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'flags'}
          className={`btn ${activeTab === 'flags' ? '' : 'btn-secondary'}`}
          onClick={() => setActiveTab('flags')}
        >
          Integrity Flags ({flags.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'appeals'}
          className={`btn ${activeTab === 'appeals' ? '' : 'btn-secondary'}`}
          onClick={() => setActiveTab('appeals')}
        >
          Candidate Appeals ({appeals.length})
        </button>
      </div>

      {activeTab === 'flags' && (
        <div className="split-grid">
          <section className="card" aria-labelledby="flag-queue-heading">
            <div className="page-header" style={{ marginBottom: '0.75rem' }}>
              <h2 id="flag-queue-heading">Integrity Flags</h2>
              <div>
                <label htmlFor="flag-filter" className="visually-hidden">
                  Filter by review status
                </label>
                <select
                  id="flag-filter"
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                >
                  <option value="">All statuses</option>
                  <option value="PENDING">Pending review</option>
                  <option value="CONFIRMED_VIOLATION">Confirmed violation</option>
                  <option value="NO_VIOLATION">No violation</option>
                  <option value="INCONCLUSIVE">Inconclusive</option>
                </select>
              </div>
            </div>

            {loading ? (
              <p role="status">Loading flags...</p>
            ) : flags.length === 0 ? (
              <p className="subtitle">No integrity flags match the selected filter.</p>
            ) : (
              flags.map((flag) => (
                <div key={flag.id} className="item-panel">
                  <div className="page-header" style={{ marginBottom: '0.35rem' }}>
                    <div>
                      <strong>{flag.candidate.name}</strong>
                      <div className="field-hint">
                        {flag.examination.title} &middot;{' '}
                        <span className="mono">{flag.ruleCode}</span>
                      </div>
                    </div>
                    <StatusBadge status={flag.reviewStatus} />
                  </div>
                  <p style={{ margin: '0 0 0.75rem' }}>{flag.reason}</p>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleInspectFlag(flag.id)}
                  >
                    Inspect Evidence &amp; Review
                  </button>
                </div>
              ))
            )}
          </section>

          <section className="card" aria-labelledby="flag-detail-heading">
            <h2 id="flag-detail-heading">Flag Evidence &amp; Decision</h2>
            {!selectedFlag ? (
              <p className="subtitle">Select a flag to inspect its chronological event timeline.</p>
            ) : (
              <>
                <div className="spec-grid">
                  <div className="spec-cell">
                    <span className="spec-label">Candidate</span>
                    <span className="spec-value">
                      {selectedFlag.candidate.name}
                      <div className="field-hint">{selectedFlag.candidate.email}</div>
                    </span>
                  </div>
                  <div className="spec-cell">
                    <span className="spec-label">Score</span>
                    <span className="spec-value">
                      {selectedFlag.attempt.score !== null && selectedFlag.attempt.maxScore !== null
                        ? `${selectedFlag.attempt.score} / ${selectedFlag.attempt.maxScore}`
                        : 'Not submitted'}
                    </span>
                  </div>
                  <div className="spec-cell">
                    <span className="spec-label">Rule Triggered</span>
                    <span className="spec-value mono">
                      {selectedFlag.ruleCode} ({selectedFlag.eventCount})
                    </span>
                  </div>
                </div>

                <h3>Chronological Event Timeline</h3>
                <div className="table-wrapper" style={{ marginBottom: '1.1rem' }}>
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Event</th>
                        <th scope="col">Time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedFlag.attempt.integrityEvents.map((ev) => (
                        <tr key={ev.id}>
                          <th scope="row" className="mono">
                            {ev.eventType}
                          </th>
                          <td data-label="Time">{new Date(ev.occurredAt).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <form className="form-stack" onSubmit={handleSubmitFlagReview}>
                  <div className="field">
                    <label htmlFor="flag-review-status">Classification</label>
                    <select
                      id="flag-review-status"
                      value={reviewStatus}
                      onChange={(e) =>
                        setReviewStatus(e.target.value as Exclude<FlagReviewStatus, 'PENDING'>)
                      }
                    >
                      <option value="NO_VIOLATION">No violation</option>
                      <option value="CONFIRMED_VIOLATION">Confirmed violation</option>
                      <option value="INCONCLUSIVE">Inconclusive</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="flag-review-notes">Review reason / notes</label>
                    <textarea
                      id="flag-review-notes"
                      required
                      minLength={3}
                      value={reviewNotes}
                      onChange={(e) => setReviewNotes(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="btn" disabled={savingFlagReview}>
                    {savingFlagReview ? 'Saving...' : 'Save Review Decision'}
                  </button>
                </form>
              </>
            )}
          </section>
        </div>
      )}

      {activeTab === 'appeals' && (
        <section className="card" aria-labelledby="appeals-admin-heading">
          <div className="card-header">
            <h2 id="appeals-admin-heading" style={{ margin: 0 }}>
              Candidate Appeals
            </h2>
            <span className="mono">{appeals.length} total</span>
          </div>
          {loading ? (
            <p role="status">Loading appeals...</p>
          ) : appeals.length === 0 ? (
            <p className="subtitle">No appeals submitted yet.</p>
          ) : (
            appeals.map((appeal) => {
              const draft = appealDecisions[appeal.id] ?? {
                decision: 'APPROVED' as AppealDecision,
                reason: ''
              };
              return (
                <div key={appeal.id} className="item-panel">
                  <div className="page-header" style={{ marginBottom: '0.5rem' }}>
                    <div>
                      <strong>{appeal.candidate.name}</strong>{' '}
                      <span className="field-hint">({appeal.candidate.email})</span>
                      <div className="field-hint">
                        {appeal.integrityFlag.examination.title} &middot;{' '}
                        <span className="mono">{appeal.integrityFlag.ruleCode}</span>
                      </div>
                    </div>
                    <StatusBadge status={appeal.status} />
                  </div>
                  <div className="spec-grid" style={{ margin: '0.5rem 0 0.85rem' }}>
                    <div className="spec-cell">
                      <span className="spec-label">Candidate Appeal</span>
                      <span className="spec-value">{appeal.reason}</span>
                    </div>
                    <div className="spec-cell">
                      <span className="spec-label">Attempt Score</span>
                      <span className="spec-value">
                        {appeal.attempt.score !== null && appeal.attempt.maxScore !== null
                          ? `${appeal.attempt.score} / ${appeal.attempt.maxScore}`
                          : 'Not submitted'}
                      </span>
                    </div>
                  </div>

                  {appeal.status === 'RESOLVED' ? (
                    <AlertBanner variant="info">
                      <strong>Resolved Decision:</strong>{' '}
                      {appeal.decision && <StatusBadge status={appeal.decision} />}{' '}
                      {appeal.decisionReason}
                    </AlertBanner>
                  ) : (
                    <div className="form-stack">
                      <div className="split-grid">
                        <div className="field">
                          <label htmlFor={`appeal-dec-${appeal.id}`}>Decision (when resolving)</label>
                          <select
                            id={`appeal-dec-${appeal.id}`}
                            value={draft.decision}
                            onChange={(e) =>
                              setAppealDecisions((prev) => ({
                                ...prev,
                                [appeal.id]: {
                                  ...draft,
                                  decision: e.target.value as AppealDecision
                                }
                              }))
                            }
                          >
                            <option value="APPROVED">Approved (overturn concern)</option>
                            <option value="REJECTED">Rejected (flag stands)</option>
                          </select>
                        </div>
                        <div className="field">
                          <label htmlFor={`appeal-reason-${appeal.id}`}>Decision reason</label>
                          <input
                            id={`appeal-reason-${appeal.id}`}
                            type="text"
                            value={draft.reason}
                            onChange={(e) =>
                              setAppealDecisions((prev) => ({
                                ...prev,
                                [appeal.id]: { ...draft, reason: e.target.value }
                              }))
                            }
                          />
                        </div>
                      </div>
                      <div className="btn-row">
                        {appeal.status === 'SUBMITTED' && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={savingAppealId === appeal.id}
                            onClick={() => handleAppealAction(appeal.id, 'UNDER_REVIEW')}
                          >
                            Mark Under Review
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn"
                          disabled={savingAppealId === appeal.id}
                          onClick={() => handleAppealAction(appeal.id, 'RESOLVED')}
                        >
                          {savingAppealId === appeal.id ? 'Saving...' : 'Resolve Appeal'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      )}
    </div>
  );
}
