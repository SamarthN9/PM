import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../../api/proctorx';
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
      <PageHead
        title="Create an exam"
        intro="Start with the basics. Next you add questions and candidates, and then you publish it."
        back={{ to: '/admin/exams', label: 'Exams' }}
      />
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
