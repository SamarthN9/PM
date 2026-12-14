import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
import { candidateApi } from '../../api/proctorx';
import { AlertBanner } from '../../components/AlertBanner';
import { ExamDocIcon } from '../../components/Icons';
import { StatusBadge } from '../../components/StatusBadge';
import type { CandidateExamSummary } from '../../types/api';

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function actionLabel(status: CandidateExamSummary['status']): string {
  switch (status) {
    case 'AVAILABLE_TO_START':
      return 'Open & Start Exam';
    case 'IN_PROGRESS':
      return 'Resume Exam';
    case 'UPCOMING':
      return 'View Instructions';
    case 'SUBMITTED':
      return 'View Submission Status';
    case 'EXPIRED':
      return 'View Exam Status';
  }
}

export function CandidateDashboardPage() {
  const [exams, setExams] = useState<CandidateExamSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadExams = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await candidateApi.listExams();
      setExams(res.exams);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load assigned examinations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  const activeCount = exams.filter(
    (e) => e.status === 'AVAILABLE_TO_START' || e.status === 'IN_PROGRESS'
  ).length;
  const submittedCount = exams.filter((e) => e.status === 'SUBMITTED').length;

  return (
    <div>
      <div className="page-header hero-panel">
        <div>
          <span className="spatial-eyebrow">Candidate Schedule</span>
          <h1>My Assigned Examinations</h1>
          <p className="subtitle">Scheduled exam windows and session status.</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={loadExams} disabled={loading}>
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {error && (
        <AlertBanner variant="error" role="alert">
          {error}
        </AlertBanner>
      )}

      {exams.length > 0 && (
        <div className="grid-metrics">
          <div className="metric-card metric-card-3d">
            <p className="metric-label">Assigned</p>
            <p className="metric-value">{exams.length}</p>
          </div>
          <div className="metric-card metric-card-3d metric-card-warn">
            <p className="metric-label">Ready / Active</p>
            <p className="metric-value">{activeCount}</p>
          </div>
          <div className="metric-card metric-card-3d metric-card-ok">
            <p className="metric-label">Submitted</p>
            <p className="metric-value">{submittedCount}</p>
          </div>
        </div>
      )}

      {loading && exams.length === 0 ? (
        <div className="card" role="status">
          Loading assigned examinations...
        </div>
      ) : exams.length === 0 ? (
        <div className="card">
          <h2>
            <ExamDocIcon size={18} className="inline-icon" /> No assigned examinations
          </h2>
          <p className="subtitle">No published examinations are assigned right now.</p>
        </div>
      ) : (
        <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="candidate-exams-caption">
          <table>
            <caption id="candidate-exams-caption">Assigned Examinations</caption>
            <thead>
              <tr>
                <th scope="col">Examination</th>
                <th scope="col">Window</th>
                <th scope="col">Duration</th>
                <th scope="col">Status</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {exams.map((exam) => {
                const isPrimaryAction =
                  exam.status === 'AVAILABLE_TO_START' || exam.status === 'IN_PROGRESS';
                return (
                  <tr key={exam.id}>
                    <th scope="row">
                      <div>{exam.title}</div>
                      {exam.description && <div className="field-hint">{exam.description}</div>}
                    </th>
                    <td data-label="Window">
                      <div>{formatDateTime(exam.startTime)}</div>
                      <div className="field-hint">to {formatDateTime(exam.endTime)}</div>
                    </td>
                    <td data-label="Duration">
                      <span className="mono">{exam.durationMinutes} min</span>
                    </td>
                    <td data-label="Status">
                      <StatusBadge status={exam.status} />
                    </td>
                    <td data-label="Action">
                      <Link
                        to={`/candidate/exams/${exam.id}`}
                        className={`btn ${isPrimaryAction ? '' : 'btn-secondary'}`}
                      >
                        {actionLabel(exam.status)}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
