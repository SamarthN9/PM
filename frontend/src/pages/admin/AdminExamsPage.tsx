import React, { useCallback, useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
import { adminApi } from '../../api/proctorx';
import { AlertBanner } from '../../components/AlertBanner';
import { StatusBadge } from '../../components/StatusBadge';
import type { AdminExamListItem } from '../../types/api';

function defaultStartLocal(): string {
  const d = new Date(Date.now() + 60 * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AdminExamsPage() {
  const [exams, setExams] = useState<AdminExamListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [startTimeLocal, setStartTimeLocal] = useState(defaultStartLocal);
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [isPublished, setIsPublished] = useState(false);
  const [creating, setCreating] = useState(false);

  const titleId = useId();
  const descId = useId();
  const instId = useId();
  const startId = useId();
  const durId = useId();
  const pubId = useId();

  const loadExams = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listExams();
      setExams(res.exams);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load examinations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (title.trim().length < 3 || !description.trim() || !startTimeLocal) {
      setError('Please enter a valid title (3+ characters), description, and start time.');
      return;
    }

    setCreating(true);
    try {
      const res = await adminApi.createExam({
        title: title.trim(),
        description: description.trim(),
        instructions: instructions.trim(),
        startTime: new Date(startTimeLocal).toISOString(),
        durationMinutes: Number(durationMinutes),
        isPublished
      });
      setSuccess(`Created examination "${res.exam.title}".`);
      setTitle('');
      setDescription('');
      setInstructions('');
      setIsPublished(false);
      await loadExams();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create examination.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div>
      <div className="page-header hero-panel">
        <div>
          <span className="spatial-eyebrow">Assessment Management</span>
          <h1>Examinations</h1>
          <p className="subtitle">Schedule examinations, manage MCQs, and assign candidates.</p>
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

      <section className="card">
        <h2 id="create-exam-heading">Create Examination</h2>
        <form className="form-stack" onSubmit={handleCreateExam}>
          <div className="split-grid">
            <div className="field">
              <label htmlFor={titleId}>Title</label>
              <input
                id={titleId}
                type="text"
                required
                minLength={3}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={startId}>Start time</label>
              <input
                id={startId}
                type="datetime-local"
                required
                value={startTimeLocal}
                onChange={(e) => setStartTimeLocal(e.target.value)}
              />
            </div>
          </div>

          <div className="split-grid">
            <div className="field">
              <label htmlFor={descId}>Description</label>
              <input
                id={descId}
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={durId}>Duration (minutes)</label>
              <input
                id={durId}
                type="number"
                min={1}
                max={600}
                required
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor={instId}>Candidate instructions</label>
            <textarea
              id={instId}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />
          </div>

          <div className="checkbox-item">
            <input
              id={pubId}
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
            />
            <label htmlFor={pubId}>Publish immediately</label>
          </div>

          <div>
            <button type="submit" className="btn" disabled={creating}>
              {creating ? 'Creating...' : 'Create Examination'}
            </button>
          </div>
        </form>
      </section>

      <section className="card">
        <div className="card-header">
          <h2 id="exam-list-heading" style={{ margin: 0 }}>
            Existing Examinations
          </h2>
          <span className="mono">{exams.length} total</span>
        </div>
        {loading ? (
          <p role="status">Loading examinations...</p>
        ) : exams.length === 0 ? (
          <p className="subtitle">No examinations created yet.</p>
        ) : (
          <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="exam-list-heading">
            <table>
              <thead>
                <tr>
                  <th scope="col">Examination</th>
                  <th scope="col">Start Time</th>
                  <th scope="col">Duration</th>
                  <th scope="col">State</th>
                  <th scope="col">Questions</th>
                  <th scope="col">Assigned</th>
                  <th scope="col">Attempts</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {exams.map((exam) => (
                  <tr key={exam.id}>
                    <th scope="row">
                      <div>{exam.title}</div>
                      {exam.description && <div className="field-hint">{exam.description}</div>}
                    </th>
                    <td data-label="Start Time">
                      {new Date(exam.startTime).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </td>
                    <td data-label="Duration" className="mono">
                      {exam.durationMinutes} min
                    </td>
                    <td data-label="State">
                      <StatusBadge status={exam.isPublished ? 'PUBLISHED' : 'DRAFT'} />
                    </td>
                    <td data-label="Questions" className="mono">
                      {exam._count.questions}
                    </td>
                    <td data-label="Assigned" className="mono">
                      {exam._count.assignments}
                    </td>
                    <td data-label="Attempts" className="mono">
                      {exam._count.attempts}
                    </td>
                    <td data-label="Action">
                      <Link to={`/admin/exams/${exam.id}`} className="btn btn-secondary btn-sm">
                        Manage &amp; Attempts
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
