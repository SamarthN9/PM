import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
import { candidateApi } from '../../api/proctorx';
import { AlertBanner } from '../../components/AlertBanner';
import { ClockIcon, ExamDocIcon, ShieldCheckIcon } from '../../components/Icons';
import { StatusBadge } from '../../components/StatusBadge';
import type { CandidateExamSummary } from '../../types/api';

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString();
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
  const [serverTime, setServerTime] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadExams = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await candidateApi.listExams();
      setExams(res.exams);
      setServerTime(res.serverTime);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load assigned examinations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  return (
    <div>
      <div className="page-header card-3d hero-panel">
        <div>
          <span className="spatial-eyebrow">
            <ShieldCheckIcon size={15} /> Just-in-Time Exam Workspace
          </span>
          <h1>My Assigned Examinations</h1>
          <p className="subtitle">
            <ClockIcon size={15} className="inline-icon" />{' '}
            Exam availability and deadlines are enforced strictly by server time.
            {serverTime ? ` Last server sync: ${formatDateTime(serverTime)}.` : ''}
          </p>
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

      {loading && exams.length === 0 ? (
        <div className="card card-3d" role="status">
          Loading assigned examinations...
        </div>
      ) : exams.length === 0 ? (
        <div className="card card-3d">
          <h2>
            <ExamDocIcon size={18} className="inline-icon" /> No assigned examinations
          </h2>
          <p className="subtitle">
            You do not have any published examinations assigned right now.
          </p>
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
              {exams.map((exam) => (
                <tr key={exam.id}>
                  <th scope="row">
                    <div>{exam.title}</div>
                    <div className="field-hint">{exam.description}</div>
                  </th>
                  <td data-label="Window">
                    <div>Starts: {formatDateTime(exam.startTime)}</div>
                    <div className="field-hint">Ends: {formatDateTime(exam.endTime)}</div>
                  </td>
                  <td data-label="Duration">{exam.durationMinutes} min</td>
                  <td data-label="Status">
                    <StatusBadge status={exam.status} />
                  </td>
                  <td data-label="Action">
                    <Link to={`/candidate/exams/${exam.id}`} className="btn btn-secondary">
                      {actionLabel(exam.status)}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
