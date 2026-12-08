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
      <div className="page-header">
        <div>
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
        <div className="metric-card">
          <p className="metric-label">Admin Score</p>
          <p className="metric-value">
            {attempt.score !== null && attempt.maxScore !== null
              ? `${attempt.score} / ${attempt.maxScore}`
              : 'Not submitted'}
          </p>
        </div>
        <div className="metric-card">
          <p className="metric-label">Integrity Events</p>
          <p className="metric-value">{attempt.integrityEvents.length}</p>
        </div>
        <div className="metric-card">
          <p className="metric-label">Integrity Flags</p>
          <p className="metric-value">{attempt.integrityFlags.length}</p>
        </div>
      </div>

      <section className="card">
        <h2 id="events-timeline-heading">Integrity Event Timeline</h2>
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
                  <th scope="col">Time (Server)</th>
                  <th scope="col">Event Type</th>
                  <th scope="col">Metadata</th>
                </tr>
              </thead>
              <tbody>
                {attempt.integrityEvents.map((ev) => (
                  <tr key={ev.id}>
                    <th scope="row">{new Date(ev.occurredAt).toLocaleString()}</th>
                    <td data-label="Event Type">{ev.eventType}</td>
                    <td data-label="Metadata">{JSON.stringify(ev.metadata)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="responses-heading">
        <h2 id="responses-heading">Recorded Responses</h2>
        {attempt.responses.length === 0 ? (
          <p className="subtitle">No answers saved.</p>
        ) : (
          attempt.responses.map((resp) => (
            <div key={resp.id} className="card">
              <p>
                <strong>
                  Q{resp.question.orderIndex}: {resp.question.prompt}
                </strong>
              </p>
              <p>
                Candidate selected:{' '}
                <strong>{resp.question.options[resp.selectedOptionIndex] ?? 'Unknown'}</strong>
                {' | '}Correct answer:{' '}
                <strong>{resp.question.options[resp.question.correctOptionIndex] ?? 'Unknown'}</strong>
              </p>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
