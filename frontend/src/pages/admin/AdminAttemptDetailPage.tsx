import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
import { adminApi } from '../../api/proctorx';
import { AlertBanner } from '../../components/AlertBanner';
import { StatusBadge } from '../../components/StatusBadge';
import type { AdminAttemptDetail } from '../../types/api';

export function AdminAttemptDetailPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const [attempt, setAttempt] = useState<AdminAttemptDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAttempt = useCallback(async () => {
    if (!attemptId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getAttemptDetail(attemptId);
      setAttempt(res.attempt);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load attempt detail.');
    } finally {
      setLoading(false);
    }
  }, [attemptId]);

  useEffect(() => {
    void loadAttempt();
  }, [loadAttempt]);

  if (loading) {
    return (
      <div className="card" role="status">
        Loading attempt details...
      </div>
    );
  }

  if (!attempt) {
    return (
      <div>
        <AlertBanner variant="error" role="alert">
          {error ?? 'Attempt not found.'}
        </AlertBanner>
        <Link to="/admin/exams" className="btn btn-secondary">
          Back to Examinations
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header hero-panel">
        <div>
          <span className="spatial-eyebrow">Attempt Inspection</span>
          <h1>Attempt Review: {attempt.candidate.name}</h1>
          <p className="subtitle">
            {attempt.examination.title} &middot; {attempt.candidate.email}
          </p>
        </div>
        <div className="btn-row">
          <StatusBadge status={attempt.status} />
          <Link to={`/admin/exams/${attempt.examinationId}`} className="btn btn-secondary">
            Back to Exam
          </Link>
        </div>
      </div>

      <div className="grid-metrics">
        <div className="metric-card metric-card-3d">
          <p className="metric-label">Admin Score</p>
          <p className="metric-value">
            {attempt.score !== null && attempt.maxScore !== null
              ? `${attempt.score} / ${attempt.maxScore}`
              : 'Not submitted'}
          </p>
        </div>
        <div className="metric-card metric-card-3d">
          <p className="metric-label">Integrity Events</p>
          <p className="metric-value">{attempt.integrityEvents.length}</p>
        </div>
        <div className="metric-card metric-card-3d metric-card-warn">
          <p className="metric-label">Integrity Flags</p>
          <p className="metric-value">{attempt.integrityFlags.length}</p>
        </div>
      </div>

      <section className="card">
        <h2 id="events-timeline-heading" style={{ marginBottom: '0.85rem' }}>
          Integrity Event Timeline
        </h2>
        {attempt.integrityEvents.length === 0 ? (
          <p className="subtitle">No integrity events recorded for this attempt.</p>
        ) : (
          <div
            className="table-wrapper"
            tabIndex={0}
            role="region"
            aria-labelledby="events-timeline-heading"
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">Event Type</th>
                  <th scope="col">Details</th>
                </tr>
              </thead>
              <tbody>
                {attempt.integrityEvents.map((ev) => {
                  const entries = Object.entries(ev.metadata ?? {});
                  return (
                    <tr key={ev.id}>
                      <th scope="row">{new Date(ev.occurredAt).toLocaleString()}</th>
                      <td data-label="Event Type" className="mono">
                        {ev.eventType}
                      </td>
                      <td data-label="Details" className="mono">
                        {entries.length === 0
                          ? '—'
                          : entries.map(([k, v]) => `${k}: ${String(v)}`).join(' · ')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="responses-heading">
        <h2 id="responses-heading" style={{ marginBottom: '0.85rem' }}>
          Recorded Responses
        </h2>
        {attempt.responses.length === 0 ? (
          <p className="subtitle">No answers saved.</p>
        ) : (
          attempt.responses.map((resp) => {
            const isCorrect = resp.selectedOptionIndex === resp.question.correctOptionIndex;
            return (
              <div
                key={resp.id}
                className={`item-panel ${isCorrect ? 'item-panel-highlight' : ''}`}
              >
                <div className="page-header" style={{ marginBottom: '0.5rem' }}>
                  <strong>
                    Q{resp.question.orderIndex}: {resp.question.prompt}
                  </strong>
                  <span className={`badge ${isCorrect ? 'badge-success' : 'badge-danger'}`}>
                    {isCorrect ? 'Correct' : 'Incorrect'}
                  </span>
                </div>
                <div className="spec-grid" style={{ margin: '0.5rem 0 0' }}>
                  <div className="spec-cell">
                    <span className="spec-label">Selected Option</span>
                    <span className="spec-value">
                      {resp.question.options[resp.selectedOptionIndex] ?? 'Unknown'}
                    </span>
                  </div>
                  <div className="spec-cell">
                    <span className="spec-label">Correct Answer</span>
                    <span className="spec-value">
                      {resp.question.options[resp.question.correctOptionIndex] ?? 'Unknown'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
