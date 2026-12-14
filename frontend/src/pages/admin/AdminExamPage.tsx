import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { adminApi } from '../../api/proctorx';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Loading, Notice, PageHead, StatusTag } from '../../components/ui';
import { formatDateTime, formatDuration, optionLetter } from '../../lib/format';
import { errorText, useLiveData } from '../../lib/hooks';
import type { AdminQuestion } from '../../types/api';
import { ExamDetailsForm } from './ExamDetailsForm';
import { QuestionForm } from './QuestionForm';

export function AdminExamPage() {
  const { examId = '' } = useParams<{ examId: string }>();
  const load = useCallback(async () => {
    const [{ exam }, { attempts }, { users }] = await Promise.all([
      adminApi.getExam(examId),
      adminApi.listExamAttempts(examId),
      adminApi.listUsers()
    ]);
    return { exam, attempts, candidates: users.filter((u) => u.role === 'CANDIDATE') };
  }, [examId]);
  const { data, error, reload } = useLiveData(load);

  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [editingDetails, setEditingDetails] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AdminQuestion | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const back = { to: '/admin/exams', label: 'Exams' };
  if (!data) {
    return error ? (
      <div className="page">
        <PageHead title="Exam" back={back} />
        <Notice tone="error">{error}</Notice>
      </div>
    ) : (
      <Loading>Loading the exam…</Loading>
    );
  }

  const { exam, attempts, candidates } = data;
  const started = new Date(exam.startTime).getTime() <= Date.now();
  const locked = (exam.isPublished && started) || attempts.length > 0;
  const assigned = new Set(exam.assignments.map((a) => a.candidateId));
  const available = candidates.filter((c) => !assigned.has(c.id));
  const totalMarks = exam.questions.reduce((sum, q) => sum + q.marks, 0);

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      await reload();
      setMessage({ tone: 'success', text: done });
    } catch (err) {
      setMessage({ tone: 'error', text: errorText(err, 'That did not work. Please try again.') });
    } finally {
      setBusy(false);
    }
  };

  const missing = [
    exam.questions.length === 0 && 'add at least one question',
    exam.assignments.length === 0 && 'choose at least one candidate'
  ].filter(Boolean);

  return (
    <div className="page">
      <PageHead title={exam.title} intro={exam.description} back={back}>
        <StatusTag status={exam.isPublished ? 'PUBLISHED' : 'DRAFT'} />
      </PageHead>
      {error && <Notice tone="warning">This page may be out of date. {error}</Notice>}
      {message && <Notice tone={message.tone}>{message.text}</Notice>}

      {locked ? (
        <Notice>The exam has started, so its questions and times can no longer be changed.</Notice>
      ) : exam.isPublished ? (
        <Notice
          action={
            <button
              type="button"
              className="btn btn-quiet"
              disabled={busy}
              onClick={() => void run(() => adminApi.updateExam(examId, { isPublished: false }), 'The exam is a draft again. Candidates cannot see it.')}
            >
              Turn back into a draft
            </button>
          }
        >
          Candidates can see the name, time and instructions. Questions stay on the server until{' '}
          {formatDateTime(exam.startTime)}.
        </Notice>
      ) : (
        <Notice
          action={
            <button
              type="button"
              className="btn"
              disabled={busy || missing.length > 0}
              onClick={() => void run(() => adminApi.updateExam(examId, { isPublished: true }), 'The exam is published.')}
            >
              Publish exam
            </button>
          }
        >
          {missing.length > 0 ? `Before you publish, ${missing.join(' and ')}.` : 'Everything is ready. Publish when you are happy with it.'}
        </Notice>
      )}

      {attempts.length > 0 && (
        <section>
          <h2>Results</h2>
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Results">
            <table>
              <thead>
                <tr>
                  <th scope="col">Candidate</th>
                  <th scope="col">Status</th>
                  <th scope="col">Marks</th>
                  <th scope="col">Reviews</th>
                  <th scope="col">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {attempts.map((a) => (
                  <tr key={a.id}>
                    <th scope="row">{a.candidate.name}</th>
                    <td>
                      <StatusTag status={a.status} />
                    </td>
                    <td>{a.score !== null ? `${a.score} of ${a.maxScore}` : 'Not finished'}</td>
                    <td>{a._count.integrityFlags || 'None'}</td>
                    <td>
                      <Link to={`/admin/attempts/${a.id}`} aria-label={`Open ${a.candidate.name}’s answers`}>
                        See answers
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section>
        <div className="section-head">
          <h2>Time and instructions</h2>
          {!locked && !editingDetails && (
            <button type="button" className="btn btn-quiet btn-small" onClick={() => setEditingDetails(true)}>
              Change
            </button>
          )}
        </div>
        {editingDetails && !locked ? (
          <div className="panel">
            <ExamDetailsForm
              initial={exam}
              submitLabel="Save changes"
              onSave={async (details) => {
                await adminApi.updateExam(examId, details);
                setEditingDetails(false);
                setMessage({ tone: 'success', text: 'Changes saved.' });
                await reload();
              }}
            />
            <button type="button" className="link-button" onClick={() => setEditingDetails(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <dl className="facts">
            <div>
              <dt>Starts</dt>
              <dd>{formatDateTime(exam.startTime)}</dd>
            </div>
            <div>
              <dt>Length</dt>
              <dd>{formatDuration(exam.durationMinutes * 60)}</dd>
            </div>
            <div className="fact-wide">
              <dt>Instructions</dt>
              <dd className="prewrap">{exam.instructions || 'None written'}</dd>
            </div>
          </dl>
        )}
      </section>

      <section>
        <h2>
          Questions{exam.questions.length > 0 && ` (${exam.questions.length}, ${totalMarks} marks)`}
        </h2>
        <ol className="question-list">
          {exam.questions.map((q, i) => (
            <li key={q.id}>
              {editingQuestion === q.id && !locked ? (
                <QuestionForm
                  initial={q}
                  submitLabel="Save question"
                  onCancel={() => setEditingQuestion(null)}
                  onSave={async (draft) => {
                    await adminApi.updateQuestion(examId, q.id, draft);
                    setEditingQuestion(null);
                    setMessage({ tone: 'success', text: `Question ${i + 1} saved.` });
                    await reload();
                  }}
                />
              ) : (
                <>
                  <div className="section-head">
                    <h3>
                      {i + 1}. {q.prompt}
                    </h3>
                    <span className="hint">
                      {q.marks} {q.marks === 1 ? 'mark' : 'marks'}
                    </span>
                  </div>
                  <ul className="option-list">
                    {q.options.map((text, j) => (
                      <li key={j}>
                        <span className={`bubble ${j === q.correctOptionIndex ? 'bubble-filled' : ''}`} aria-hidden="true">
                          {optionLetter(j)}
                        </span>
                        <span>
                          {text}
                          {j === q.correctOptionIndex && <strong> (correct)</strong>}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {!locked && (
                    <div className="row">
                      <button type="button" className="link-button" onClick={() => setEditingQuestion(q.id)}>
                        Change<span className="sr-only"> question {i + 1}</span>
                      </button>
                      <button type="button" className="link-button link-danger" onClick={() => setDeleting(q)}>
                        Delete<span className="sr-only"> question {i + 1}</span>
                      </button>
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ol>
        {!locked && (
          <div className="panel">
            <h3>Add a question</h3>
            <QuestionForm
              submitLabel="Add question"
              onSave={async (draft) => {
                await adminApi.addQuestion(examId, draft);
                setMessage({ tone: 'success', text: 'Question added.' });
                await reload();
              }}
            />
          </div>
        )}
      </section>

      <section>
        <h2>Candidates ({exam.assignments.length})</h2>
        {exam.assignments.length > 0 && (
          <ul className="name-list">
            {exam.assignments.map((a) => (
              <li key={a.id}>
                {a.candidate.name} <span className="hint">{a.candidate.email}</span>
              </li>
            ))}
          </ul>
        )}
        {available.length > 0 ? (
          <form
            className="panel stack"
            onSubmit={(e) => {
              e.preventDefault();
              const count = picked.length;
              void run(async () => {
                await adminApi.assignCandidates(examId, picked);
                setPicked([]);
              }, `${count} ${count === 1 ? 'candidate' : 'candidates'} added to this exam.`);
            }}
          >
            <fieldset>
              <legend>Add people to this exam</legend>
              {available.map((c) => (
                <label key={c.id} className="check">
                  <input
                    type="checkbox"
                    checked={picked.includes(c.id)}
                    onChange={(e) => setPicked(e.target.checked ? [...picked, c.id] : picked.filter((id) => id !== c.id))}
                  />
                  <span>
                    {c.name} <span className="hint">{c.email}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <button type="submit" className="btn" disabled={busy || picked.length === 0}>
              Add to exam
            </button>
          </form>
        ) : (
          <p>
            {candidates.length === 0 ? 'There are no candidates yet. ' : 'Every candidate is already in this exam. '}
            <Link to="/admin/candidates">Add a new candidate</Link>
          </p>
        )}
      </section>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete this question?"
        confirmLabel="Yes, delete it"
        cancelLabel="No, keep it"
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return;
          const { id } = deleting;
          void run(() => adminApi.deleteQuestion(examId, id), 'Question deleted.').then(() => setDeleting(null));
        }}
      >
        <p>{deleting?.prompt}</p>
      </ConfirmDialog>
    </div>
  );
}
