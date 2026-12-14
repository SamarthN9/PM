import { Link } from 'react-router-dom';
import { SampleExam } from '../../components/SampleExam';
import { adminApi } from '../../api/proctorx';
import { Loading, Notice, PageHead } from '../../components/ui';
import { formatDateTime, formatDuration, formatTime, needsDecision } from '../../lib/format';
import { useLiveData, useServerNow } from '../../lib/hooks';

async function loadOverview() {
  const [{ metrics }, { flags }, { appeals }, { exams }] = await Promise.all([
    adminApi.getDashboard(),
    adminApi.listFlags({ reviewStatus: 'PENDING' }),
    adminApi.listAppeals(),
    adminApi.listExams()
  ]);
  const lockedOut = new Set(
    [...flags, ...appeals].filter((x) => x.attempt.status === 'LOCKED').map((x) => x.attempt.id)
  ).size;
  return { metrics, lockedOut, waitingFlags: flags.filter(needsDecision), openAppeals: appeals.filter((a) => a.status !== 'RESOLVED'), exams };
}

export function AdminOverviewPage() {
  const { data, error, reload } = useLiveData(loadOverview, 5_000);
  const now = useServerNow(undefined);
  if (!data) {
    return error ? (
      <div className="page">
        <Notice tone="error">{error}</Notice>
      </div>
    ) : (
      <Loading>Loading the overview…</Loading>
    );
  }

  const { metrics, lockedOut, waitingFlags, openAppeals, exams } = data;
  const ends = (e: (typeof exams)[number]) => new Date(e.startTime).getTime() + e.durationMinutes * 60_000;
  const published = exams.filter((e) => e.isPublished);
  const running = published.filter((e) => new Date(e.startTime).getTime() <= now && ends(e) > now);
  const next = published
    .filter((e) => new Date(e.startTime).getTime() > now)
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
    .slice(0, 5);

  const figures: Array<[string, number]> = [
    ['Exams', metrics.totalExaminations],
    ['Exam attempts', metrics.totalAttempts],
    ['Reviews requested', metrics.totalIntegrityFlags],
    ['Found to be no problem', metrics.noViolationFlagsCount],
    ['Appeals received', metrics.totalAppeals],
    ['Appeals decided', metrics.resolvedAppealsCount]
  ];

  return (
    <div className="page">
      <PageHead title="Overview">
        <Link to="/admin/exams/new" className="btn">
          Create an exam
        </Link>
      </PageHead>
      {error && <Notice tone="warning">May be out of date. {error}</Notice>}

      <SampleExam onLoaded={() => void reload()} />

      <section className="todo">
        <h2>Waiting for you</h2>
        {lockedOut > 0 && (
          <Notice tone="warning">
            <strong>
              {lockedOut === 1 ? '1 student is locked out of an exam.' : `${lockedOut} students are locked out of exams.`}
            </strong>{' '}
            They cannot continue until you decide.
          </Notice>
        )}
        {waitingFlags.length + openAppeals.length === 0 ? (
          <p>Nothing right now.</p>
        ) : (
          <ul className="list">
            {waitingFlags.length > 0 && (
              <li>
                <div>
                  <strong>
                    {waitingFlags.length} {waitingFlags.length === 1 ? 'review needs' : 'reviews need'} a decision
                  </strong>
                  <span>Oldest from {formatDateTime(waitingFlags[waitingFlags.length - 1]!.triggeredAt)}</span>
                </div>
                <Link to="/admin/reviews" className="btn btn-small">
                  Open reviews
                </Link>
              </li>
            )}
            {openAppeals.length > 0 && (
              <li>
                <div>
                  <strong>
                    {openAppeals.length} {openAppeals.length === 1 ? 'appeal needs' : 'appeals need'} an answer
                  </strong>
                  <span>Oldest from {formatDateTime(openAppeals[openAppeals.length - 1]!.createdAt)}</span>
                </div>
                <Link to="/admin/reviews?show=appeals" className="btn btn-small">
                  Open appeals
                </Link>
              </li>
            )}
          </ul>
        )}
      </section>

      <section>
        <h2>Happening now</h2>
        {running.length === 0 ? (
          <p>No exam is running.</p>
        ) : (
          <ul className="list">
            {running.map((e) => (
              <li key={e.id}>
                <div>
                  <strong>
                    <Link to={`/admin/exams/${e.id}`}>{e.title}</Link>
                  </strong>
                  <span>Ends at {formatTime(new Date(ends(e)).toISOString())}</span>
                </div>
                <span>
                  {e._count.attempts} of {e._count.assignments} started
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {next.length > 0 && (
        <section>
          <h2>Coming up</h2>
          <ul className="list">
            {next.map((e) => (
              <li key={e.id}>
                <div>
                  <strong>
                    <Link to={`/admin/exams/${e.id}`}>{e.title}</Link>
                  </strong>
                  <span>
                    {new Date(e.startTime).getTime() - now < 3_600_000
                      ? `Starts in ${formatDuration(Math.ceil((new Date(e.startTime).getTime() - now) / 1000))}`
                      : formatDateTime(e.startTime)}
                  </span>
                </div>
                <span>{e._count.assignments} assigned</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>Totals</h2>
        <dl className="figures">
          {figures.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
