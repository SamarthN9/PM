import { Prisma } from '@prisma/client';

export async function scoreAttemptInTx(tx: Prisma.TransactionClient, attempt: { id: string; examinationId: string }) {
  const [questions, responses] = await Promise.all([
    tx.question.findMany({ where: { examinationId: attempt.examinationId } }),
    tx.response.findMany({ where: { attemptId: attempt.id } })
  ]);
  const selectedByQuestion = new Map(responses.map((r) => [r.questionId, r.selectedOptionIndex]));

  let score = 0;
  let maxScore = 0;
  for (const q of questions) {
    maxScore += q.marks;
    if (selectedByQuestion.get(q.id) === q.correctOptionIndex) {
      score += q.marks;
    }
  }
  return { score, maxScore, responseCount: responses.length };
}
