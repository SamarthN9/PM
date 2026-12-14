import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../../api/proctorx';
import { WatchGuide } from '../../components/Guides';
import { PageHead } from '../../components/ui';
import { ExamDetailsForm } from './ExamDetailsForm';

export function AdminNewExamPage() {
  const navigate = useNavigate();
  const [initial] = useState(() => {
    const start = new Date(Date.now() + 24 * 60 * 60_000);
    start.setMinutes(0, 0, 0);
    return { title: '', description: '', instructions: '', startTime: start.toISOString(), durationMinutes: 60 };
  });
  return (
    <div className="page page-read">
      <PageHead title="Create an exam" back={{ to: '/admin/exams', label: 'Exams' }}>
        <WatchGuide id="create-exam" />
      </PageHead>
      <ExamDetailsForm
        initial={initial}
        submitLabel="Save and add questions"
        onSave={async (details) => {
          const { exam } = await adminApi.createExam({ ...details, isPublished: false });
          navigate(`/admin/exams/${exam.id}`);
        }}
      />
    </div>
  );
}
