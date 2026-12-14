import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiClientError } from '../../api/client';
import { candidateApi } from '../../api/proctorx';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useDemo } from '../../components/SampleExam';
import { Loading, Notice, PageHead } from '../../components/ui';
import { formatClock, formatDateTime, formatDuration, formatTime, optionLetter } from '../../lib/format';
import { errorText, useLeaveNotice, useServerNow, wasReopened } from '../../lib/hooks';
import { LeaveWarning, Strikes } from './LeaveWarning';
import { LockedExam } from './LockedExam';
import type { CandidateExamSummary, CandidateQuestion, CandidateQuestionsPayload } from '../../types/api';

const BACK = { to: '/candidate', label: 'My exams' };

/** Repeats the attack from the old system for an audience: ask for the paper before the start time. */
function EarlyAccessDemo({ examId }: { examId: string }) {
  const demo = useDemo();
  const [answer, setAnswer] = useState<string | null>(null);
  if (!demo) return null;

  const attempt = async () => {
    try {
      const { questions } = await candidateApi.getQuestions(examId);
      setAnswer(`The server sent ${questions.length} questions.`);
    } catch (err) {
      setAnswer(
        err instanceof ApiClientError && err.status === 403
          ? 'Refused (403). The server sent no questions and recorded the request.'
          : errorText(err, 'The request did not reach the server.')
      );
    }
  };

  return (
    <section>
      <button type="button" className="btn btn-quiet" onClick={() => void attempt()}>
        Try to get the questions early
      </button>
      {answer && (
        <div className="early-answer">
          <Notice>{answer}</Notice>
        </div>
      )}
    </section>
  );
}

export function CandidateExamPage() {
  const { examId = '' } = useParams<{ examId: string }>();
  const [exam, setExam] = useState<CandidateExamSummary | null>(null);
  const [serverTime, setServerTime] = useState<string>();
  const [paper, setPaper] = useState<CandidateQuestionsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const checking = useRef(false);
  const startedHere = useRef(false);
  const [reopened, setReopened] = useState(false);
  const wasLocked = useRef(false);

  const refresh = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    try {
      const res = await candidateApi.getExam(examId);
      // Security rule: ask for questions only when the server says an attempt is in progress.
      const open = res.exam.status === 'IN_PROGRESS' && res.exam.attempt?.status === 'IN_PROGRESS';
      // Waiting on the locked page is not leaving the exam.
      if (res.exam.status === 'LOCKED') {
        startedHere.current = wasLocked.current = true;
        setReopened(false);
      }
      const nextPaper = open ? await candidateApi.getQuestions(examId) : null;
      if (nextPaper && !startedHere.current) {
        startedHere.current = true;
        setReopened(wasReopened());
      }
      setPaper(nextPaper);
      setServerTime(res.serverTime);
      setExam(res.exam);
    } catch (err) {
      setError(errorText(err, 'This exam could not be opened. Please try again.'));
    } finally {
      checking.current = false;
    }
  }, [examId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const now = useServerNow(serverTime);
  const untilStart = exam ? Math.ceil((new Date(exam.startTime).getTime() - now) / 1000) : 0;
  const waitingIsOver = exam?.status === 'UPCOMING' && untilStart <= 0;
  useEffect(() => {
    if (waitingIsOver) void refresh();
    // `now` retries each second until the server agrees that the exam is open.
  }, [waitingIsOver, now, refresh]);

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      await candidateApi.startExam(examId);
      startedHere.current = true;
    } catch (err) {
      setError(errorText(err, 'The exam could not be started. Please try again.'));
    }
    await refresh();
    setStarting(false);
  };

  const retry = (
    <button
      type="button"
      className="btn btn-quiet"
      onClick={() => {
        setError(null);
        void refresh();
      }}
    >
      Try again
    </button>
  );

  if (!exam) {
    if (!error) return <Loading>Opening your exam…</Loading>;
    return (
      <div className="page">
        <PageHead title="Exam" back={BACK} />
        <Notice tone="error" action={retry}>
          {error}
        </Notice>
      </div>
    );
  }

  if (exam.status === 'IN_PROGRESS' && paper) {
    return (
      <ExamPaper
        key={paper.attemptId}
        exam={exam}
        paper={paper}
        reopened={reopened}
        unlocked={wasLocked.current}
        onClosed={refresh}
      />
    );
  }
  if (exam.status === 'LOCKED') return <LockedExam exam={exam} onChange={refresh} />;

  const rules = (
    <>
      {exam.instructions && (
        <section>
          <h2>Instructions</h2>
          <p className="prewrap">{exam.instructions}</p>
        </section>
      )}
      <section>
        <h2>During the exam</h2>
        <ul className="plain-list">
          <li>Stay on this page. If you leave, you get a warning. The third time, your exam locks.</li>
          <li>A locked exam keeps your answers and your time. You can appeal.</li>
          <li>No camera. No microphone.</li>
          <li>When time runs out, your answers are handed in for you.</li>
        </ul>
      </section>
    </>
  );

  return (
    <div className="page page-read">
      <PageHead title={exam.title} intro={exam.description} back={BACK} />
      {error && <Notice tone="error">{error}</Notice>}

      {exam.status === 'UPCOMING' && (
        <>
          <section className="callout callout-wait">
            <h2>{untilStart > 0 ? `Starts in ${formatDuration(untilStart)}` : 'Opening now…'}</h2>
            <p>
              {formatDuration(exam.durationMinutes * 60)} long. The Start button appears here.
            </p>
          </section>
          <EarlyAccessDemo examId={exam.id} />
          {rules}
        </>
      )}

      {exam.status === 'AVAILABLE_TO_START' && (
        <>
          <section className="callout">
            <h2>You can start now</h2>
            <p>
              Closes in {formatDuration(Math.ceil((new Date(exam.endTime).getTime() - now) / 1000))}.
            </p>
            <button type="button" className="btn btn-large" onClick={() => void start()} disabled={starting}>
              {starting ? 'Starting…' : 'Start exam'}
            </button>
          </section>
          {rules}
        </>
      )}

      {exam.status === 'SUBMITTED' && (
        <section className="callout">
          <h2>Your exam is handed in</h2>
          <p>
            {exam.attempt?.submittedAt && exam.attempt.submittedAt >= exam.attempt.expiresAt
              ? `Time ran out at ${formatTime(exam.attempt.submittedAt)}. Your saved answers were handed in.`
              : `Received ${exam.attempt?.submittedAt ? formatDateTime(exam.attempt.submittedAt) : 'on time'}.`}
          </p>
          <div className="row">
            <Link to="/candidate" className="btn">
              Back to my exams
            </Link>
            <Link to="/candidate/appeals" className="btn btn-quiet">
              Reviews and appeals
            </Link>
          </div>
        </section>
      )}

      {exam.status === 'EXPIRED' && (
        <section className="callout">
          <h2>This exam is closed</h2>
          <p>
            It ended on {formatDateTime(exam.endTime)}.
          </p>
        </section>
      )}
    </div>
  );
}

function ExamPaper({
  exam,
  paper,
  reopened,
  unlocked,
  onClosed
}: {
  exam: CandidateExamSummary;
  paper: CandidateQuestionsPayload;
  reopened: boolean;
  unlocked: boolean;
  onClosed: () => Promise<void>;
}) {
  const { attemptId } = paper;
  const [questions, setQuestions] = useState<CandidateQuestion[]>(paper.questions);
  const [index, setIndex] = useState(0);
  const [saveMessage, setSaveMessage] = useState('Answers save by themselves');
  const [unsaved, setUnsaved] = useState<Record<string, number>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const unsavedRef = useRef<Record<string, number>>({});
  const questionHeading = useRef<HTMLHeadingElement>(null);
  const { leftWindow, leaving, dismiss } = useLeaveNotice(attemptId, {
    reopened,
    initial: paper.leaving,
    onLocked: () => void onClosed()
  });
  const [welcomeBack, setWelcomeBack] = useState(unlocked);

  // Display only. The server decides when time is up; at zero we ask it once a second until it agrees.
  const now = useServerNow(paper.serverTime);
  const secondsLeft = Math.max(0, Math.ceil((new Date(paper.expiresAt).getTime() - now) / 1000));
  useEffect(() => {
    if (secondsLeft === 0) void onClosed();
  }, [secondsLeft, now, onClosed]);

  const markUnsaved = (next: Record<string, number>) => {
    unsavedRef.current = next;
    setUnsaved(next);
  };

  // Saves run one after another, so a quick change of mind can never be overwritten by an older answer.
  const save = (questionId: string, option: number) => {
    const task = saveQueue.current.then(async () => {
      setSaveMessage('Saving…');
      try {
        const { response } = await candidateApi.saveResponse(attemptId, questionId, option);
        if (unsavedRef.current[questionId] === option) {
          const { [questionId]: _done, ...rest } = unsavedRef.current;
          markUnsaved(rest);
        }
        if (Object.keys(unsavedRef.current).length === 0) setSaveError(null);
        setSaveMessage(`Answer saved at ${formatTime(response.savedAt, true)}`);
      } catch (err) {
        setSaveMessage('Not saved');
        setSaveError(errorText(err, 'Your answer was not saved.'));
        if (err instanceof ApiClientError && (err.status === 403 || err.status === 409)) await onClosed();
      }
    });
    saveQueue.current = task;
    return task;
  };

  const choose = (questionId: string, option: number) => {
    setQuestions((all) => all.map((q) => (q.id === questionId ? { ...q, selectedOptionIndex: option } : q)));
    markUnsaved({ ...unsavedRef.current, [questionId]: option });
    void save(questionId, option);
  };

  const retryUnsaved = async () => {
    await Promise.all(Object.entries(unsavedRef.current).map(([id, option]) => save(id, option)));
    return Object.keys(unsavedRef.current).length === 0;
  };

  const finish = async () => {
    setFinishing(true);
    await saveQueue.current;
    if (!(await retryUnsaved())) {
      setConfirming(false);
      setFinishing(false);
      return;
    }
    try {
      await candidateApi.submitAttempt(attemptId);
    } catch (err) {
      setSaveError(errorText(err, 'Your exam was not handed in. Please try again.'));
    }
    setConfirming(false);
    await onClosed();
    setFinishing(false);
  };

  const goTo = (next: number) => {
    setIndex(next);
    questionHeading.current?.focus();
  };

  const question = questions[index];
  const missing = questions.filter((q) => q.selectedOptionIndex === null).map((q) => q.orderIndex);
  const unsavedCount = Object.keys(unsaved).length;

  return (
    <div className="page exam-live">
      <div className="exam-bar">
        <h1>{exam.title}</h1>
        {leaving && !leaving.reviewRequested && (
          <p className="exam-strikes">
            Warnings <Strikes leaving={leaving} />
          </p>
        )}
        <p className="exam-save" role="status">
          {saveMessage}
        </p>
        <p className={`exam-time ${secondsLeft <= Math.min(300, exam.durationMinutes * 12) ? 'exam-time-low' : ''}`}>
          <span>Time left</span> <b>{formatClock(secondsLeft)}</b>
        </p>
      </div>

      <LeaveWarning open={leftWindow} leaving={leaving} onClose={dismiss} />
      {welcomeBack && (
        <Notice
          tone="success"
          action={
            <button type="button" className="btn btn-quiet" onClick={() => setWelcomeBack(false)}>
              OK
            </button>
          }
        >
          <strong>Your exam is unlocked.</strong> The time you lost has been added back.
        </Notice>
      )}
      {saveError && (
        <Notice
          tone="error"
          action={
            unsavedCount > 0 ? (
              <button type="button" className="btn" onClick={() => void retryUnsaved()}>
                Save again
              </button>
            ) : undefined
          }
        >
          {saveError}
          {unsavedCount > 0 && ` ${unsavedCount === 1 ? 'One answer is' : `${unsavedCount} answers are`} not saved yet.`}
        </Notice>
      )}

      {!question ? (
        <Notice tone="warning">This exam has no questions.</Notice>
      ) : (
        <div className="exam-grid">
          <section className="question">
            <h2 ref={questionHeading} tabIndex={-1}>
              Question {index + 1} of {questions.length}
              <span>
                {question.marks} {question.marks === 1 ? 'mark' : 'marks'}
              </span>
            </h2>
            <fieldset>
              <legend>{question.prompt}</legend>
              {question.options.map((text, i) => (
                <label key={`${question.id}-${i}`} className="option">
                  <input
                    type="radio"
                    name={question.id}
                    checked={question.selectedOptionIndex === i}
                    onChange={() => choose(question.id, i)}
                  />
                  <span className="bubble" aria-hidden="true">
                    {optionLetter(i)}
                  </span>
                  <span>{text}</span>
                </label>
              ))}
            </fieldset>
            <div className="row row-apart">
              <button type="button" className="btn btn-quiet" disabled={index === 0} onClick={() => goTo(index - 1)}>
                Previous
              </button>
              {index < questions.length - 1 ? (
                <button type="button" className="btn" onClick={() => goTo(index + 1)}>
                  Next
                </button>
              ) : (
                <button type="button" className="btn" onClick={() => setConfirming(true)}>
                  Finish exam
                </button>
              )}
            </div>
          </section>

          <nav className="answer-sheet" aria-label="All questions">
            <h2>Your answer sheet</h2>
            <p>
              {questions.length - missing.length} of {questions.length} answered
            </p>
            <ol>
              {questions.map((q, i) => (
                <li key={q.id}>
                  <button
                    type="button"
                    aria-current={i === index ? 'true' : undefined}
                    aria-label={`Question ${i + 1}, ${
                      q.selectedOptionIndex === null ? 'not answered' : `answered ${optionLetter(q.selectedOptionIndex)}`
                    }`}
                    onClick={() => goTo(i)}
                  >
                    <span>{i + 1}</span>
                    <span className={`bubble ${q.selectedOptionIndex !== null ? 'bubble-filled' : ''}`}>
                      {q.selectedOptionIndex !== null ? optionLetter(q.selectedOptionIndex) : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            {index < questions.length - 1 && (
              <button type="button" className="btn btn-quiet" onClick={() => setConfirming(true)}>
                Finish exam
              </button>
            )}
          </nav>
        </div>
      )}

      <ConfirmDialog
        open={confirming}
        title="Hand in your exam?"
        confirmLabel="Yes, hand it in"
        cancelLabel="No, keep working"
        busy={finishing}
        onConfirm={() => void finish()}
        onCancel={() => setConfirming(false)}
      >
        <p>
          {missing.length === 0
            ? `You have answered all ${questions.length} questions.`
            : `You have not answered question${missing.length > 1 ? 's' : ''} ${missing.join(', ')}.`}
        </p>
        <p>You cannot change your answers after this.</p>
      </ConfirmDialog>
    </div>
  );
}
