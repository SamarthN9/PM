import React, { useCallback, useEffect, useId, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
import { adminApi } from '../../api/proctorx';
import { AlertBanner } from '../../components/AlertBanner';
import { StatusBadge } from '../../components/StatusBadge';
import type { AdminAttemptSummary, AdminExamDetail, AdminUserItem } from '../../types/api';

function toLocalDatetimeValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AdminExamDetailPage() {
  const { examId } = useParams<{ examId: string }>();

  const [exam, setExam] = useState<AdminExamDetail | null>(null);
  const [attempts, setAttempts] = useState<AdminAttemptSummary[]>([]);
  const [candidates, setCandidates] = useState<AdminUserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Edit exam state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [startTimeLocal, setStartTimeLocal] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [isPublished, setIsPublished] = useState(false);
  const [savingExam, setSavingExam] = useState(false);

  // Add MCQ state
  const [prompt, setPrompt] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [correctOptionIndex, setCorrectOptionIndex] = useState(0);
  const [marks, setMarks] = useState(1);
  const [addingQuestion, setAddingQuestion] = useState(false);

  // Edit MCQ state
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editPrompt, setEditPrompt] = useState('');
  const [editOptions, setEditOptions] = useState<string[]>(['', '']);
  const [editCorrectIndex, setEditCorrectIndex] = useState(0);
  const [editMarks, setEditMarks] = useState(1);
  const [savingQuestion, setSavingQuestion] = useState(false);

  // Assignment state
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<string[]>([]);
  const [assigning, setAssigning] = useState(false);

  const qPromptId = useId();
  const qMarksId = useId();
  const qCorrectId = useId();

  const loadAll = useCallback(async () => {
    if (!examId) return;
    setLoading(true);
    setError(null);
    try {
      const [examRes, attemptsRes, usersRes] = await Promise.all([
        adminApi.getExam(examId),
        adminApi.listExamAttempts(examId),
        adminApi.listUsers()
      ]);
      const e = examRes.exam;
      setExam(e);
      setTitle(e.title);
      setDescription(e.description);
      setInstructions(e.instructions);
      setStartTimeLocal(toLocalDatetimeValue(e.startTime));
      setDurationMinutes(e.durationMinutes);
      setIsPublished(e.isPublished);
      setAttempts(attemptsRes.attempts);
      setCandidates(usersRes.users.filter((u) => u.role === 'CANDIDATE'));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load examination detail.');
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleUpdateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!examId) return;
    setSavingExam(true);
    setError(null);
    setNotice(null);
    try {
      await adminApi.updateExam(examId, {
        title: title.trim(),
        description: description.trim(),
        instructions: instructions.trim(),
        startTime: new Date(startTimeLocal).toISOString(),
        durationMinutes: Number(durationMinutes),
        isPublished
      });
      setNotice('Examination updated.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update examination.');
    } finally {
      setSavingExam(false);
    }
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!examId) return;
    const cleanedOptions = options.map((o) => o.trim()).filter(Boolean);
    if (prompt.trim().length < 3 || cleanedOptions.length < 2) {
      setError('Provide a question prompt (3+ characters) and at least 2 non-empty options.');
      return;
    }
    if (correctOptionIndex < 0 || correctOptionIndex >= cleanedOptions.length) {
      setError('Select a valid correct option.');
      return;
    }

    setAddingQuestion(true);
    setError(null);
    setNotice(null);
    try {
      await adminApi.addQuestion(examId, {
        prompt: prompt.trim(),
        options: cleanedOptions,
        correctOptionIndex,
        marks: Number(marks)
      });
      setPrompt('');
      setOptions(['', '']);
      setCorrectOptionIndex(0);
      setMarks(1);
      setNotice('Question added.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to add question.');
    } finally {
      setAddingQuestion(false);
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    if (!examId) return;
    setError(null);
    setNotice(null);
    try {
      await adminApi.deleteQuestion(examId, questionId);
      setNotice('Question deleted.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to delete question.');
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!examId || selectedCandidateIds.length === 0) return;
    setAssigning(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminApi.assignCandidates(examId, selectedCandidateIds);
      setNotice(`Assigned ${res.assignedCount} new candidate(s).`);
      setSelectedCandidateIds([]);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to assign candidates.');
    } finally {
      setAssigning(false);
    }
  };

  if (loading && !exam) {
    return (
      <div className="card" role="status">
        Loading examination...
      </div>
    );
  }

  if (!exam) {
    return (
      <div>
        <AlertBanner variant="error" role="alert">
          {error ?? 'Examination not found.'}
        </AlertBanner>
        <Link to="/admin/exams" className="btn btn-secondary">
          Back to Examinations
        </Link>
      </div>
    );
  }

  const assignedSet = new Set(exam.assignments.map((a) => a.candidateId));
  const unassignedCandidates = candidates.filter((c) => !assignedSet.has(c.id));

  return (
    <div>
      <div className="page-header hero-panel">
        <div>
          <span className="spatial-eyebrow">Examination Configuration</span>
          <h1>{exam.title}</h1>
          {exam.description && <p className="subtitle">{exam.description}</p>}
        </div>
        <div className="btn-row">
          <StatusBadge status={exam.isPublished ? 'PUBLISHED' : 'DRAFT'} />
          <Link to="/admin/exams" className="btn btn-secondary">
            Back to Examinations
          </Link>
        </div>
      </div>

      <div className="grid-metrics">
        <div className="metric-card metric-card-3d">
          <p className="metric-label">Questions</p>
          <p className="metric-value">{exam.questions.length}</p>
        </div>
        <div className="metric-card metric-card-3d">
          <p className="metric-label">Assigned</p>
          <p className="metric-value">{exam.assignments.length}</p>
        </div>
        <div className="metric-card metric-card-3d">
          <p className="metric-label">Attempts</p>
          <p className="metric-value">{attempts.length}</p>
        </div>
        <div className="metric-card metric-card-3d">
          <p className="metric-label">Duration</p>
          <p className="metric-value">{exam.durationMinutes} min</p>
        </div>
      </div>

      {error && (
        <AlertBanner variant="error" role="alert">
          {error}
        </AlertBanner>
      )}
      {notice && (
        <AlertBanner variant="success" role="status">
          {notice}
        </AlertBanner>
      )}

      <section className="card" aria-labelledby="config-heading">
        <h2 id="config-heading">Schedule &amp; Configuration</h2>
        <form className="form-stack" onSubmit={handleUpdateExam}>
          <div className="split-grid">
            <div className="field">
              <label htmlFor="edit-title">Title</label>
              <input
                id="edit-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="edit-start">Start time</label>
              <input
                id="edit-start"
                type="datetime-local"
                required
                value={startTimeLocal}
                onChange={(e) => setStartTimeLocal(e.target.value)}
              />
            </div>
          </div>
          <div className="split-grid">
            <div className="field">
              <label htmlFor="edit-desc">Description</label>
              <input
                id="edit-desc"
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="edit-dur">Duration (minutes)</label>
              <input
                id="edit-dur"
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
            <label htmlFor="edit-inst">Instructions</label>
            <textarea
              id="edit-inst"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />
          </div>
          <div className="checkbox-item">
            <input
              id="edit-pub"
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
            />
            <label htmlFor="edit-pub">Published</label>
          </div>
          <div>
            <button type="submit" className="btn" disabled={savingExam}>
              {savingExam ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        </form>
      </section>

      <div className="split-grid">
        <section className="card" aria-labelledby="add-q-heading">
          <h2 id="add-q-heading">Add Single-Choice MCQ</h2>
          <form className="form-stack" onSubmit={handleAddQuestion}>
            <div className="field">
              <label htmlFor={qPromptId}>Question prompt</label>
              <textarea
                id={qPromptId}
                required
                minLength={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
              />
            </div>

            {options.map((opt, idx) => (
              <div className="field" key={`opt-${idx}`}>
                <label htmlFor={`new-opt-${idx}`}>Option {idx + 1}</label>
                <div className="password-row">
                  <input
                    id={`new-opt-${idx}`}
                    type="text"
                    required
                    value={opt}
                    onChange={(e) =>
                      setOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                    }
                  />
                  {options.length > 2 && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setOptions((prev) => prev.filter((_, i) => i !== idx));
                        setCorrectOptionIndex((c) => (c >= idx && c > 0 ? c - 1 : c));
                      }}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))}

            {options.length < 10 && (
              <div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setOptions((prev) => [...prev, ''])}
                >
                  Add Option
                </button>
              </div>
            )}

            <div className="split-grid">
              <div className="field">
                <label htmlFor={qCorrectId}>Correct option</label>
                <select
                  id={qCorrectId}
                  value={correctOptionIndex}
                  onChange={(e) => setCorrectOptionIndex(Number(e.target.value))}
                >
                  {options.map((_, idx) => (
                    <option key={`correct-${idx}`} value={idx}>
                      Option {idx + 1}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor={qMarksId}>Marks</label>
                <input
                  id={qMarksId}
                  type="number"
                  min={1}
                  max={100}
                  value={marks}
                  onChange={(e) => setMarks(Number(e.target.value))}
                />
              </div>
            </div>

            <button type="submit" className="btn" disabled={addingQuestion}>
              {addingQuestion ? 'Adding...' : 'Add Question'}
            </button>
          </form>
        </section>

        <section className="card" aria-labelledby="assign-heading">
          <h2 id="assign-heading">Candidate Assignments ({exam.assignments.length})</h2>
          {exam.assignments.length > 0 && (
            <ul className="pill-list">
              {exam.assignments.map((a) => (
                <li key={a.id} className="pill-tag">
                  {a.candidate.name} ({a.candidate.email})
                </li>
              ))}
            </ul>
          )}

          {unassignedCandidates.length === 0 ? (
            <p className="subtitle">All candidate accounts are already assigned.</p>
          ) : (
            <form className="form-stack" onSubmit={handleAssign}>
              <fieldset className="mcq-fieldset">
                <legend>Assign additional candidates</legend>
                {unassignedCandidates.map((cand) => {
                  const checked = selectedCandidateIds.includes(cand.id);
                  return (
                    <label key={cand.id} className="checkbox-item">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setSelectedCandidateIds((prev) =>
                            e.target.checked
                              ? [...prev, cand.id]
                              : prev.filter((id) => id !== cand.id)
                          );
                        }}
                      />
                      <span>
                        {cand.name} ({cand.email})
                      </span>
                    </label>
                  );
                })}
              </fieldset>
              <button
                type="submit"
                className="btn"
                disabled={assigning || selectedCandidateIds.length === 0}
              >
                {assigning ? 'Assigning...' : 'Assign Selected Candidates'}
              </button>
            </form>
          )}
        </section>
      </div>

      <section className="card" aria-labelledby="questions-list-heading">
        <h2 id="questions-list-heading">Questions ({exam.questions.length})</h2>
        {exam.questions.length === 0 ? (
          <p className="subtitle">No questions added yet.</p>
        ) : (
          exam.questions.map((q) => (
            <div key={q.id} className="item-panel">
              {editingQuestionId === q.id ? (
                <form
                  className="form-stack"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!examId) return;
                    const cleaned = editOptions.map((o) => o.trim()).filter(Boolean);
                    if (editPrompt.trim().length < 3 || cleaned.length < 2) {
                      setError('Provide a prompt (3+ chars) and at least 2 options.');
                      return;
                    }
                    setSavingQuestion(true);
                    setError(null);
                    setNotice(null);
                    try {
                      await adminApi.updateQuestion(examId, q.id, {
                        prompt: editPrompt.trim(),
                        options: cleaned,
                        correctOptionIndex: editCorrectIndex,
                        marks: Number(editMarks)
                      });
                      setEditingQuestionId(null);
                      setNotice('Question updated.');
                      await loadAll();
                    } catch (err) {
                      setError(
                        err instanceof ApiClientError ? err.message : 'Failed to update question.'
                      );
                    } finally {
                      setSavingQuestion(false);
                    }
                  }}
                >
                  <div className="field">
                    <label htmlFor={`edit-q-prompt-${q.id}`}>Edit prompt (Q{q.orderIndex})</label>
                    <textarea
                      id={`edit-q-prompt-${q.id}`}
                      required
                      minLength={3}
                      value={editPrompt}
                      onChange={(e) => setEditPrompt(e.target.value)}
                    />
                  </div>
                  {editOptions.map((opt, idx) => (
                    <div className="field" key={`eq-${q.id}-${idx}`}>
                      <label htmlFor={`edit-q-${q.id}-opt-${idx}`}>Option {idx + 1}</label>
                      <input
                        id={`edit-q-${q.id}-opt-${idx}`}
                        type="text"
                        required
                        value={opt}
                        onChange={(e) =>
                          setEditOptions((prev) =>
                            prev.map((v, i) => (i === idx ? e.target.value : v))
                          )
                        }
                      />
                    </div>
                  ))}
                  <div className="split-grid">
                    <div className="field">
                      <label htmlFor={`edit-q-correct-${q.id}`}>Correct option</label>
                      <select
                        id={`edit-q-correct-${q.id}`}
                        value={editCorrectIndex}
                        onChange={(e) => setEditCorrectIndex(Number(e.target.value))}
                      >
                        {editOptions.map((_, idx) => (
                          <option key={`eqc-${idx}`} value={idx}>
                            Option {idx + 1}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor={`edit-q-marks-${q.id}`}>Marks</label>
                      <input
                        id={`edit-q-marks-${q.id}`}
                        type="number"
                        min={1}
                        max={100}
                        value={editMarks}
                        onChange={(e) => setEditMarks(Number(e.target.value))}
                      />
                    </div>
                  </div>
                  <div className="btn-row">
                    <button type="submit" className="btn" disabled={savingQuestion}>
                      {savingQuestion ? 'Saving...' : 'Save Question'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setEditingQuestionId(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="page-header" style={{ marginBottom: '0.5rem' }}>
                    <strong>
                      Q{q.orderIndex} ({q.marks} {q.marks === 1 ? 'mark' : 'marks'})
                    </strong>
                    <div className="btn-row">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setEditingQuestionId(q.id);
                          setEditPrompt(q.prompt);
                          setEditOptions([...q.options]);
                          setEditCorrectIndex(q.correctOptionIndex);
                          setEditMarks(q.marks);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleDeleteQuestion(q.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  <p style={{ margin: '0 0 0.65rem', fontWeight: 600 }}>{q.prompt}</p>
                  <ol style={{ margin: 0, paddingLeft: '1.25rem' }}>
                    {q.options.map((opt, idx) => (
                      <li key={`${q.id}-${idx}`} style={{ marginBottom: '0.28rem' }}>
                        {opt}{' '}
                        {idx === q.correctOptionIndex && (
                          <span className="badge badge-success">Correct answer</span>
                        )}
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          ))
        )}
      </section>

      <section className="card">
        <h2 id="attempts-list-heading">Candidate Attempts &amp; Scores ({attempts.length})</h2>
        {attempts.length === 0 ? (
          <p className="subtitle">No attempts started yet.</p>
        ) : (
          <div
            className="table-wrapper"
            tabIndex={0}
            role="region"
            aria-labelledby="attempts-list-heading"
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Candidate</th>
                  <th scope="col">Status</th>
                  <th scope="col">Score</th>
                  <th scope="col">Integrity</th>
                  <th scope="col">Inspect</th>
                </tr>
              </thead>
              <tbody>
                {attempts.map((att) => (
                  <tr key={att.id}>
                    <th scope="row">
                      <div>{att.candidate.name}</div>
                      <div className="field-hint">{att.candidate.email}</div>
                    </th>
                    <td data-label="Status">
                      <StatusBadge status={att.status} />
                    </td>
                    <td data-label="Score">
                      {att.score !== null && att.maxScore !== null
                        ? `${att.score} / ${att.maxScore}`
                        : 'Pending submission'}
                    </td>
                    <td data-label="Integrity">
                      {att._count.integrityEvents} events &middot; {att._count.integrityFlags} flags
                    </td>
                    <td data-label="Inspect">
                      <Link to={`/admin/attempts/${att.id}`} className="btn btn-secondary">
                        View Attempt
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
