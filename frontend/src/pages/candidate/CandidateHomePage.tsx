import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { candidateApi } from '../../api/proctorx';
import { WatchGuide } from '../../components/Guides';
import { SampleExam } from '../../components/SampleExam';
import { Loading, Notice, PageHead, StatusTag } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { formatDateTime, formatDuration, formatTime } from '../../lib/format';
import { useLiveData, useServerNow } from '../../lib/hooks';
import type { CandidateExamSummary } from '../../types/api';

const URGENCY = { IN_PROGRESS: 0, LOCKED: 0, AVAILABLE_TO_START: 1, UPCOMING: 2, SUBMITTED: 3, EXPIRED: 4 };

function NextExam({ exam, now }: { exam: CandidateExamSummary; now: number }) {
  const untilStart = Math.ceil((new Date(exam.startTime).getTime() - now) / 1000);
  // An attempt can end later than the exam, if time was returned after a lock.
  const untilEnd = Math.ceil((new Date(exam.attempt?.expiresAt ?? exam.endTime).getTime() - now) / 1000);
  const copy = {
    IN_PROGRESS: { when: `Time left: ${formatDuration(untilEnd)}`, button: 'Continue exam' },
    LOCKED: { when: 'Locked. Your answers are saved.', button: 'Open' },
    AVAILABLE_TO_START: { when: `Open now. Closes at ${formatTime(exam.endTime)}.`, button: 'Go to exam' },
    UPCOMING: { when: `Starts in ${formatDuration(untilStart)}`, button: 'Open' }
  }[exam.status as 'IN_PROGRESS' | 'LOCKED' | 'AVAILABLE_TO_START' | 'UPCOMING'];

  return (
    <section className={`next-exam next-${exam.status.toLowerCase()}`} aria-labelledby="next-exam-title">
      <div>
        <h2 id="next-exam-title">{exam.title}</h2>
        <p className="next-exam-when">{copy.when}</p>
        <p>
          {formatDateTime(exam.startTime)}, {formatDuration(exam.durationMinutes * 60)}
        </p>
      </div>
      <Link to={`/candidate/exams/${exam.id}`} className="btn btn-large">
        {copy.button}
      </Link>
    </section>
  );
}

export function CandidateHomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, error, reload } = useLiveData(candidateApi.listExams, 5_000);
  const now = useServerNow(data?.serverTime);

  const exams = [...(data?.exams ?? [])].sort((a, b) => URGENCY[a.status] - URGENCY[b.status]);
  const active = exams.filter((e) => URGENCY[e.status] <= 2);
  const past = exams.filter((e) => URGENCY[e.status] > 2);

  // Refresh the moment an exam opens or closes instead of waiting for the next routine check.
  const boundary = active
    .flatMap((e) => [new Date(e.startTime).getTime(), new Date(e.endTime).getTime()])
    .filter((t) => t <= now)
    .sort((a, b) => b - a)[0];
  const seenBoundary = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (boundary !== undefined && boundary !== seenBoundary.current) {
      seenBoundary.current = boundary;
      void reload();
    }
  }, [boundary, reload]);

  if (!data && !error) return <Loading>Loading your exams…</Loading>;

  return (
    <div className="page">
      <PageHead title={`Hello, ${user?.name ?? ''}`}>
        <WatchGuide id="take-exam" />
      </PageHead>
      {error && (
        <Notice
          tone="error"
          action={
            <button type="button" className="btn btn-quiet" onClick={() => void reload()}>
              Try again
            </button>
          }
        >
          {error}
        </Notice>
      )}

      {data && exams.length === 0 && (
        <section className="empty">
          <h2>You have no exams yet</h2>
          <p>New exams appear here.</p>
        </section>
      )}
      {active.map((exam) => (
        <NextExam key={exam.id} exam={exam} now={now} />
      ))}
      {exams.length > 0 && active.length === 0 && <p>No exams waiting.</p>}
      <SampleExam onLoaded={(id) => navigate(`/candidate/exams/${id}`)} />

      {past.length > 0 && (
        <section>
          <h2>Past exams</h2>
          <ul className="list">
            {past.map((exam) => (
              <li key={exam.id}>
                <div>
                  <strong>{exam.title}</strong>
                  <span>
                    {exam.attempt?.submittedAt
                      ? `Finished ${formatDateTime(exam.attempt.submittedAt)}`
                      : `Not taken. Closed ${formatDateTime(exam.endTime)}`}
                  </span>
                </div>
                <StatusTag status={exam.status} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
