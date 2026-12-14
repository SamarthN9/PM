import { prisma } from '../db/prisma';
import { recordAuditEvent } from './audit.service';

/** Local accounts created by the development seed. They never exist in production. */
export const DEMO_ACCOUNTS = [
  { label: 'Student', name: 'Demo Student', email: 'candidate1@proctorx.local', password: 'CandidateDevPass123!', role: 'CANDIDATE' },
  { label: 'Second student', name: 'Second Student', email: 'candidate2@proctorx.local', password: 'CandidateDevPass123!', role: 'CANDIDATE' },
  { label: 'Examiner', name: 'Demo Examiner', email: 'admin@proctorx.local', password: 'AdminDevPass123!', role: 'ADMIN' }
] as const;

const QUESTIONS: Array<[prompt: string, options: string[], correct: number]> = [
  ['Which data structure works on a last in, first out basis?', ['Queue', 'Stack', 'Linked list', 'Tree'], 1],
  ['What does SQL stand for?', ['Simple Query Language', 'Structured Query Language', 'System Query Logic', 'Standard Question List'], 1],
  ['How many steps does binary search need at most for 1,000 sorted items?', ['10', '50', '500', '1,000'], 0],
  ['Which HTTP status code means "Not Found"?', ['200', '301', '404', '500'], 2],
  ['What does Git use to record a set of changes?', ['A commit', 'A cookie', 'A compiler', 'A cache'], 0]
];

/** A normal published exam that starts within a minute. Every rule of a real exam applies to it. */
export async function createSampleExam(input: {
  actorId: string;
  candidateIds: string[];
  startsInSeconds: number;
  durationMinutes: number;
}) {
  const exam = await prisma.examination.create({
    data: {
      title: 'Computer Science Basics',
      description: 'Sample exam',
      instructions: 'Choose one answer for each question. You can change it until you finish.',
      startTime: new Date(Date.now() + input.startsInSeconds * 1000),
      durationMinutes: input.durationMinutes,
      isPublished: true,
      createdById: input.actorId,
      questions: {
        create: QUESTIONS.map(([prompt, options, correctOptionIndex], i) => ({
          orderIndex: i + 1,
          prompt,
          options,
          correctOptionIndex,
          marks: 2
        }))
      },
      assignments: { create: input.candidateIds.map((candidateId) => ({ candidateId, assignedById: input.actorId })) }
    }
  });
  await recordAuditEvent({
    eventType: 'EXAM_CREATED',
    actorId: input.actorId,
    relevantEntityIds: { examinationId: exam.id },
    eventData: { title: exam.title, source: 'sample_exam' }
  });
  return exam;
}
