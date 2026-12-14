import { useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { adminApi } from '../../api/proctorx';
import { Loading, Notice, PageHead, StatusTag } from '../../components/ui';
import { flagTitle, formatDateTime } from '../../lib/format';
import { useLiveData } from '../../lib/hooks';
import { EventTimeline } from './EventTimeline';

export function AdminAttemptPage() {
  const { attemptId = '' } = useParams<{ attemptId: string }>();
  const load = useCallback(() => adminApi.getAttemptDetail(attemptId), [attemptId]);
  const { data, error } = useLiveData(load);

  if (!data) {
    return error ? (
      <div className="page">
        <PageHead title="Answers" back={{ to: '/admin/exams', label: 'Exams' }} />
        <Notice tone="error">{error}</Notice>
      </div>
    ) : (
      <Loading>Loading answers…</Loading>
    );
  }

  const { attempt } = data;
  const responses = [...attempt.responses].sort((a, b) => a.question.orderIndex - b.question.orderIndex);
  const unanswered = attempt.examination._count.questions - responses.length;

  return (
    <div className="page">
      <PageHead
        title={attempt.candidate.name}
        intro={attempt.candidate.email}
        back={{ to: `/admin/exams/${attempt.examinationId}`, label: attempt.examination.title }}
      >
        <StatusTag status={attempt.status} />
      </PageHead>

      <dl className="facts">
        <div>
          <dt>Marks</dt>
          <dd>{attempt.score !== null ? `${attempt.score} of ${attempt.maxScore}` : 'Not finished'}</dd>
        </div>
        <div>
          <dt>Started</dt>
          <dd>{formatDateTime(attempt.startedAt)}</dd>
        </div>
        <div>
          <dt>Finished</dt>
          <dd>{attempt.submittedAt ? formatDateTime(attempt.submittedAt) : 'Still working'}</dd>
        </div>
      </dl>

      {attempt.integrityFlags.length > 0 && (
        <section>
          <h2>Reviews</h2>
          <ul className="list">
            {attempt.integrityFlags.map((flag) => (
              <li key={flag.id}>
                <div>
                  <strong>
                    <Link to={`/admin/reviews/${flag.id}`}>{flagTitle(flag.ruleCode)}</Link>
                  </strong>
                  <span>{formatDateTime(flag.triggeredAt)}</span>
                </div>
                <StatusTag status={flag.reviewStatus} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="two-col">
        <section>
          <h2>Answers</h2>
          {unanswered > 0 && (
            <p>
              {unanswered} {unanswered === 1 ? 'question was' : 'questions were'} not answered.
            </p>
          )}
          <ol className="question-list">
            {responses.map(({ id, question, selectedOptionIndex }) => {
              const right = selectedOptionIndex === question.correctOptionIndex;
              return (
                <li key={id}>
                  <h3>
                    {question.orderIndex}. {question.prompt}
                  </h3>
                  <p>
                    <strong>{right ? 'Correct' : 'Wrong'}:</strong> {question.options[selectedOptionIndex]}
                  </p>
                  {!right && <p className="hint">Correct answer: {question.options[question.correctOptionIndex]}</p>}
                </li>
              );
            })}
          </ol>
        </section>
        <section>
          <h2>What happened during the exam</h2>
          <EventTimeline events={attempt.integrityEvents} />
        </section>
      </div>
    </div>
  );
}
