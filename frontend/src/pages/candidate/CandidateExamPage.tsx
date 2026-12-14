import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
import { candidateApi } from '../../api/proctorx';
import { AlertBanner } from '../../components/AlertBanner';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ClockIcon, LockIcon } from '../../components/Icons';
import { StatusBadge } from '../../components/StatusBadge';
import type { CandidateExamSummary, CandidateQuestion } from '../../types/api';

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function makeClientEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `evt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function CandidateExamPage() {
  const { examId } = useParams<{ examId: string }>();

  const [exam, setExam] = useState<CandidateExamSummary | null>(null);
  const [questions, setQuestions] = useState<CandidateQuestion[]>([]);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);

  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);

  const inFlightSaveRef = useRef(false);

  const loadQuestions = useCallback(async (id: string) => {
    const qPayload = await candidateApi.getQuestions(id);
    setQuestions(qPayload.questions);
    setAttemptId(qPayload.attemptId);
    setRemainingSeconds(qPayload.remainingSeconds);
    setCurrentIndex((idx) => (idx < qPayload.questions.length ? idx : 0));
  }, []);

  const loadExamState = useCallback(async (preserveError = false) => {
    if (!examId) return;
    setLoading(true);
    if (!preserveError) {
      setError(null);
    }
    try {
      const res = await candidateApi.getExam(examId);
      setExam(res.exam);

      // Security rule: NEVER fetch questions unless the server reports an active IN_PROGRESS attempt.
      if (res.exam.status === 'IN_PROGRESS' && res.exam.attempt?.status === 'IN_PROGRESS') {
        await loadQuestions(examId);
      } else {
        setQuestions([]);
        setAttemptId(res.exam.attempt?.id ?? null);
        setRemainingSeconds(null);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load examination.');
    } finally {
      setLoading(false);
    }
  }, [examId, loadQuestions]);

  useEffect(() => {
    void loadExamState();
  }, [loadExamState]);

  // Display-only countdown synced from server remainingSeconds; re-checks server when reaching 0.
  useEffect(() => {
    if (exam?.status !== 'IN_PROGRESS' || remainingSeconds === null) return;
    if (remainingSeconds <= 0) {
      void loadExamState();
      return;
    }
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [exam?.status, remainingSeconds, loadExamState]);

  // Record deterministic browser-level events ONLY during an active IN_PROGRESS attempt.
  useEffect(() => {
    if (exam?.status !== 'IN_PROGRESS' || !attemptId) return;

    const sendEvent = (eventType: 'FOCUS_LOSS' | 'TAB_SWITCH' | 'FOCUS_REGAIN') => {
      void candidateApi
        .recordIntegrityEvent(attemptId, eventType, makeClientEventId(), {
          source: 'browser_listener'
        })
        .catch(() => {
          // Non-blocking: never interrupt or falsely accuse the candidate on transient event telemetry failure.
        });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        sendEvent('TAB_SWITCH');
      } else if (document.visibilityState === 'visible') {
        sendEvent('FOCUS_REGAIN');
      }
    };

    const handleBlur = () => sendEvent('FOCUS_LOSS');
    const handleFocus = () => sendEvent('FOCUS_REGAIN');

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
    };
  }, [exam?.status, attemptId]);

  const handleStartExam = async () => {
    if (!examId || starting) return;
    setStarting(true);
    setError(null);
    try {
      await candidateApi.startExam(examId);
      await loadExamState();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to start examination.');
      await loadExamState(true);
    } finally {
      setStarting(false);
    }
  };

  const saveQuestionAnswer = async (questionId: string, selectedOptionIndex: number) => {
    if (!attemptId) return;
    setSaveState('saving');
    setSaveMessage('Saving answer...');
    inFlightSaveRef.current = true;

    setQuestions((prev) =>
      prev.map((q) => (q.id === questionId ? { ...q, selectedOptionIndex } : q))
    );

    try {
      const res = await candidateApi.saveResponse(attemptId, questionId, selectedOptionIndex);
      setQuestions((prev) =>
        prev.map((q) =>
          q.id === questionId
            ? {
                ...q,
                selectedOptionIndex: res.response.selectedOptionIndex,
                savedAt: res.response.savedAt
              }
            : q
        )
      );
      setSaveState('saved');
      setSaveMessage(`Saved at ${new Date(res.response.savedAt).toLocaleTimeString()}`);
    } catch (err) {
      setSaveState('error');
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Failed to save response. Your answer may not be stored.';
      setSaveMessage(msg);
      if (err instanceof ApiClientError && (err.status === 403 || err.status === 409)) {
        setError(msg);
        await loadExamState(true);
      }
    } finally {
      inFlightSaveRef.current = false;
    }
  };

  const handleSubmitExam = async () => {
    if (!attemptId || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await candidateApi.submitAttempt(attemptId);
      setConfirmOpen(false);
      setSubmittedNotice(
        `Examination submitted at ${new Date(res.submittedAt).toLocaleString()}.`
      );
      await loadExamState();
    } catch (err) {
      setConfirmOpen(false);
      setError(err instanceof ApiClientError ? err.message : 'Failed to submit examination.');
      await loadExamState(true);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !exam) {
    return (
      <div className="card" role="status">
        Loading examination details...
      </div>
    );
  }

  if (!exam) {
    return (
      <div>
        <AlertBanner variant="error" role="alert">
          {error ?? 'Examination could not be loaded.'}
        </AlertBanner>
        <Link to="/candidate" className="btn btn-secondary">
          Back to My Examinations
        </Link>
      </div>
    );
  }

  const currentQuestion = questions[currentIndex];
  const answeredCount = questions.filter((q) => q.selectedOptionIndex !== null).length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{exam.title}</h1>
          <p className="subtitle">{exam.description}</p>
        </div>
        <div className="btn-row">
          <StatusBadge status={exam.status} />
          <Link to="/candidate" className="btn btn-secondary">
            Back to Dashboard
          </Link>
        </div>
      </div>

      {error && (
        <AlertBanner variant="error" role="alert">
          {error}
        </AlertBanner>
      )}

      {submittedNotice && (
        <AlertBanner variant="success" role="status">
          {submittedNotice}
        </AlertBanner>
      )}

      {/* Pre-start / Upcoming state — NEVER fetches or shows questions */}
      {exam.status === 'UPCOMING' && (
        <div className="card">
          <h2>
            <LockIcon size={18} className="inline-icon" /> Examination Not Yet Started
          </h2>
          <div className="spec-grid">
            <div className="spec-cell">
              <span className="spec-label">Starts</span>
              <span className="spec-value">{new Date(exam.startTime).toLocaleString()}</span>
            </div>
            <div className="spec-cell">
              <span className="spec-label">Ends</span>
              <span className="spec-value">{new Date(exam.endTime).toLocaleString()}</span>
            </div>
            <div className="spec-cell">
              <span className="spec-label">Duration</span>
              <span className="spec-value">{exam.durationMinutes} minutes</span>
            </div>
          </div>
          {exam.instructions && (
            <div className="item-panel">
              <h3>Instructions</h3>
              <p style={{ margin: 0 }}>{exam.instructions}</p>
            </div>
          )}
          <div className="btn-row" style={{ marginTop: '1rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void loadExamState()}
              disabled={loading}
            >
              {loading ? 'Checking...' : 'Check Availability'}
            </button>
          </div>
        </div>
      )}

      {/* Available to start — candidate must explicitly authorize attempt start */}
      {exam.status === 'AVAILABLE_TO_START' && (
        <div className="card">
          <h2>Ready to Start</h2>
          <div className="spec-grid">
            <div className="spec-cell">
              <span className="spec-label">Window Closes</span>
              <span className="spec-value">{new Date(exam.endTime).toLocaleString()}</span>
            </div>
            <div className="spec-cell">
              <span className="spec-label">Duration</span>
              <span className="spec-value">{exam.durationMinutes} minutes</span>
            </div>
          </div>
          {exam.instructions && (
            <div className="item-panel">
              <h3>Instructions</h3>
              <p style={{ margin: 0 }}>{exam.instructions}</p>
            </div>
          )}
          <p className="field-hint" style={{ margin: '0.85rem 0 1rem' }}>
            Focus loss and tab switches are logged for human review and never automatically
            disqualify an attempt.
          </p>
          <button type="button" className="btn" onClick={handleStartExam} disabled={starting}>
            {starting ? 'Starting Examination...' : 'Start Examination'}
          </button>
        </div>
      )}

      {/* Submitted state — scores and answer keys are never shown to candidates */}
      {exam.status === 'SUBMITTED' && (
        <div className="card">
          <h2>Examination Submitted</h2>
          <p>
            Recorded
            {exam.attempt?.submittedAt
              ? ` on ${new Date(exam.attempt.submittedAt).toLocaleString()}`
              : ''}.
          </p>
          <p className="subtitle" style={{ marginBottom: '1rem' }}>
            Scores and answer keys are withheld from the candidate portal. Any integrity flags are
            available under Integrity Flags &amp; Appeals.
          </p>
          <div className="btn-row">
            <Link to="/candidate/appeals" className="btn btn-secondary">
              View Integrity Flags &amp; Appeals
            </Link>
          </div>
        </div>
      )}

      {/* Expired state */}
      {exam.status === 'EXPIRED' && (
        <div className="card">
          <h2>Examination Window Closed</h2>
          <p style={{ margin: 0 }}>
            Window ended on <strong>{new Date(exam.endTime).toLocaleString()}</strong>.
          </p>
        </div>
      )}

      {/* Active IN_PROGRESS exam interface */}
      {exam.status === 'IN_PROGRESS' && (
        <>
          <div className="exam-toolbar card-3d">
            <div className="timer-box" aria-live="off">
              <ClockIcon size={16} className="inline-icon" /> Remaining time:{' '}
              <span>{remainingSeconds !== null ? formatCountdown(remainingSeconds) : '--:--'}</span>
            </div>
            <div>
              Answered: <strong>{answeredCount}</strong> / {questions.length}
            </div>
            <div
              role={saveState === 'error' ? 'alert' : 'status'}
              className={saveState === 'error' ? 'field-error' : 'field-hint'}
            >
              {saveMessage ?? 'Select an option to save automatically'}
            </div>
            <button
              type="button"
              className="btn"
              disabled={submitting || questions.length === 0}
              onClick={() => setConfirmOpen(true)}
            >
              Submit Examination
            </button>
          </div>

          {questions.length === 0 ? (
            <div className="card">
              <p>No questions were found for this examination.</p>
            </div>
          ) : (
            <div className="card">
              <nav aria-label="Questions" className="question-nav">
                {questions.map((q, idx) => {
                  const isAnswered = q.selectedOptionIndex !== null;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      className={`q-pill ${isAnswered ? 'q-pill-answered' : ''}`}
                      aria-current={idx === currentIndex ? 'true' : undefined}
                      aria-label={`Question ${q.orderIndex}${isAnswered ? ', answered' : ', unanswered'}`}
                      onClick={() => setCurrentIndex(idx)}
                    >
                      Q{q.orderIndex}
                    </button>
                  );
                })}
              </nav>

              {currentQuestion && (
                <div>
                  <fieldset className="mcq-fieldset">
                    <legend>
                      Question {currentQuestion.orderIndex} ({currentQuestion.marks}{' '}
                      {currentQuestion.marks === 1 ? 'mark' : 'marks'})
                    </legend>
                    <p>{currentQuestion.prompt}</p>
                    {currentQuestion.options.map((optionText, optIdx) => {
                      const inputId = `q-${currentQuestion.id}-opt-${optIdx}`;
                      return (
                        <label key={inputId} htmlFor={inputId} className="mcq-option">
                          <input
                            id={inputId}
                            type="radio"
                            name={`question-${currentQuestion.id}`}
                            value={optIdx}
                            checked={currentQuestion.selectedOptionIndex === optIdx}
                            onChange={() => {
                              void saveQuestionAnswer(currentQuestion.id, optIdx);
                            }}
                          />
                          <span>{optionText}</span>
                        </label>
                      );
                    })}
                  </fieldset>

                  {saveState === 'error' && currentQuestion.selectedOptionIndex !== null && (
                    <div className="btn-row" style={{ marginBottom: '1rem' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {
                          if (currentQuestion.selectedOptionIndex !== null) {
                            void saveQuestionAnswer(
                              currentQuestion.id,
                              currentQuestion.selectedOptionIndex
                            );
                          }
                        }}
                      >
                        Retry Save
                      </button>
                    </div>
                  )}

                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={currentIndex === 0}
                      onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                    >
                      Previous Question
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={currentIndex >= questions.length - 1}
                      onClick={() =>
                        setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))
                      }
                    >
                      Next Question
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <ConfirmDialog
            open={confirmOpen}
            title="Submit Examination?"
            message={`You have answered ${answeredCount} of ${questions.length} questions. Once submitted, your attempt cannot be reopened or changed.`}
            confirmLabel="Confirm Submit"
            busy={submitting}
            onConfirm={handleSubmitExam}
            onCancel={() => setConfirmOpen(false)}
          />
        </>
      )}
    </div>
  );
}
