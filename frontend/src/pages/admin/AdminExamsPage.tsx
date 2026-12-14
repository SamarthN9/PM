import { Link } from 'react-router-dom';
import { adminApi } from '../../api/proctorx';
import { Loading, Notice, PageHead, StatusTag } from '../../components/ui';
import { formatDateTime, formatDuration } from '../../lib/format';
import { useLiveData } from '../../lib/hooks';

export function AdminExamsPage() {
  const { data, error } = useLiveData(adminApi.listExams);
  if (!data && !error) return <Loading>Loading exams…</Loading>;

  return (
    <div className="page">
      <PageHead title="Exams">
        <Link to="/admin/exams/new" className="btn">
          Create an exam
        </Link>
      </PageHead>
      {error && <Notice tone="error">{error}</Notice>}
      {data?.exams.length === 0 && (
        <section className="empty">
          <h2>No exams yet</h2>
          <p>Create your first exam, add questions, then choose who takes it.</p>
        </section>
      )}
      <ul className="list">
        {data?.exams.map((exam) => (
          <li key={exam.id}>
            <div>
              <strong>
                <Link to={`/admin/exams/${exam.id}`}>{exam.title}</Link>
              </strong>
              <span>
                {formatDateTime(exam.startTime)}, {formatDuration(exam.durationMinutes * 60)}
              </span>
              <span>
                {exam._count.questions} questions, {exam._count.assignments} assigned, {exam._count.attempts} started
              </span>
            </div>
            <StatusTag status={exam.isPublished ? 'PUBLISHED' : 'DRAFT'} />
          </li>
        ))}
      </ul>
    </div>
  );
}
