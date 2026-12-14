import { AttemptStatus, IntegrityEventType, Prisma } from '@prisma/client';
import { prisma } from '../db/prisma';
import { AppError } from '../lib/errors';
import { appendAuditRecordInTx, recordAuditEvent } from './audit.service';
import { recordAndEvaluateIntegrityEvent } from './integrity.service';
import { getLeaveState } from './lock.service';
import { scoreAttemptInTx } from './scoring.service';

export type CandidateExamStatus =
  | 'UPCOMING'
  | 'AVAILABLE_TO_START'
  | 'IN_PROGRESS'
  | 'LOCKED'
  | 'SUBMITTED'
  | 'EXPIRED';

const LOCKED_MESSAGE = 'This exam is locked until a person has reviewed it';

export function computeExamEndTime(startTime: Date, durationMinutes: number): Date {
  return new Date(startTime.getTime() + durationMinutes * 60_000);
}

export function deriveCandidateExamStatus(params: {
  startTime: Date;
  durationMinutes: number;
  now: Date;
  attemptStatus?: AttemptStatus | null;
}): CandidateExamStatus {
  const endTime = computeExamEndTime(params.startTime, params.durationMinutes);

  if (params.attemptStatus === AttemptStatus.SUBMITTED) {
    return 'SUBMITTED';
  }
  if (params.attemptStatus === AttemptStatus.INVALIDATED) {
    return 'EXPIRED';
  }
  if (params.attemptStatus === AttemptStatus.LOCKED) {
    return 'LOCKED';
  }
  if (params.now < params.startTime) {
    return 'UPCOMING';
  }
  // An attempt has its own deadline, which is later than the exam's if time was returned after a lock.
  // Overdue attempts are closed before this is called.
  if (params.attemptStatus === AttemptStatus.IN_PROGRESS) {
    return 'IN_PROGRESS';
  }
  if (params.now >= endTime) {
    return 'EXPIRED';
  }
  return 'AVAILABLE_TO_START';
}

/**
 * Submits attempts whose deadline passed while still open, using only the answers the server
 * already holds. Without this, a candidate who ran out of time would never be marked.
 * Safe to call repeatedly and concurrently: the conditional update lets exactly one caller win.
 */
export async function finalizeExpiredAttempts(scope: { candidateId?: string; examinationId?: string } = {}) {
  const overdue = await prisma.attempt.findMany({
    where: { ...scope, status: AttemptStatus.IN_PROGRESS, expiresAt: { lte: new Date() } },
    select: { id: true, examinationId: true, candidateId: true, expiresAt: true }
  });

  for (const attempt of overdue) {
    await prisma.$transaction(async (tx) => {
      const { score, maxScore, responseCount } = await scoreAttemptInTx(tx, attempt);
      const closed = await tx.attempt.updateMany({
        where: { id: attempt.id, status: AttemptStatus.IN_PROGRESS },
        data: { status: AttemptStatus.SUBMITTED, submittedAt: attempt.expiresAt, score, maxScore }
      });
      if (closed.count !== 1) return;

      await appendAuditRecordInTx(tx, {
        eventType: 'ATTEMPT_AUTO_SUBMITTED',
        actorId: null,
        relevantEntityIds: {
          examinationId: attempt.examinationId,
          attemptId: attempt.id,
          candidateId: attempt.candidateId
        },
        eventData: { reason: 'DEADLINE_REACHED', deadline: attempt.expiresAt.toISOString(), responseCount }
      });
    });
  }
}

export async function assertExamEditableBeforeStart(examId: string): Promise<void> {
  const exam = await prisma.examination.findUnique({
    where: { id: examId },
    include: {
      _count: {
        select: { attempts: true }
      }
    }
  });

  if (!exam) {
    throw new AppError(404, 'EXAM_NOT_FOUND', 'Examination not found');
  }

  const now = new Date();
  if ((exam.isPublished && now >= exam.startTime) || exam._count.attempts > 0) {
    throw new AppError(
      409,
      'EXAM_LOCKED',
      'Published examination configuration and questions cannot be changed once the examination begins'
    );
  }
}

export async function getCandidateExamOrThrow(candidateId: string, examId: string) {
  const assignment = await prisma.assignment.findUnique({
    where: {
      examinationId_candidateId: {
        examinationId: examId,
        candidateId
      }
    },
    include: {
      examination: true
    }
  });

  if (!assignment || !assignment.examination.isPublished) {
    throw new AppError(403, 'EXAM_ACCESS_DENIED', 'Examination is not assigned or not available');
  }

  const attempt = await prisma.attempt.findUnique({
    where: {
      examinationId_candidateId: {
        examinationId: examId,
        candidateId
      }
    }
  });

  return {
    exam: assignment.examination,
    attempt
  };
}

export async function startCandidateAttempt(candidateId: string, examId: string) {
  const { exam, attempt } = await getCandidateExamOrThrow(candidateId, examId);
  const now = new Date();
  const examEndTime = computeExamEndTime(exam.startTime, exam.durationMinutes);

  if (now < exam.startTime) {
    await recordAuditEvent({
      eventType: 'UNAUTHORIZED_EXAM_START_ATTEMPT',
      actorId: candidateId,
      relevantEntityIds: { examinationId: exam.id, candidateId },
      eventData: { reason: 'BEFORE_START_TIME', serverTime: now.toISOString() }
    });
    throw new AppError(403, 'EXAM_NOT_STARTED', 'Examination has not reached its authorized start time');
  }

  if (attempt?.status === AttemptStatus.LOCKED) {
    throw new AppError(409, 'ATTEMPT_LOCKED', LOCKED_MESSAGE);
  }

  if (now >= (attempt?.expiresAt ?? examEndTime)) {
    throw new AppError(403, 'EXAM_EXPIRED', 'Examination window has expired');
  }

  if (attempt) {
    if (attempt.status === AttemptStatus.SUBMITTED || attempt.status === AttemptStatus.INVALIDATED) {
      throw new AppError(409, 'ATTEMPT_CLOSED', 'Examination attempt is already closed');
    }
    return attempt;
  }

  return prisma.$transaction(async (tx) => {
    const created = await tx.attempt.create({
      data: {
        examinationId: exam.id,
        candidateId,
        status: AttemptStatus.IN_PROGRESS,
        startedAt: now,
        expiresAt: examEndTime
      }
    });

    await appendAuditRecordInTx(tx, {
      eventType: 'ATTEMPT_STARTED',
      actorId: candidateId,
      relevantEntityIds: {
        examinationId: exam.id,
        attemptId: created.id,
        candidateId
      },
      eventData: {
        startedAt: created.startedAt.toISOString(),
        expiresAt: created.expiresAt.toISOString()
      }
    });

    return created;
  });
}

/**
 * If a candidate requests a paper they may not see while sitting another exam, attach that
 * server-observed request to the attempt in progress so the UNAUTHORIZED_RESOURCE_ACCESS rule
 * can ask for a human review. The ProctorX interface never makes such a request by itself.
 */
async function noteUnauthorizedAccessOnActiveAttempt(candidateId: string, requestedExamId: string, reason: string) {
  const active = await prisma.attempt.findFirst({
    where: {
      candidateId,
      status: AttemptStatus.IN_PROGRESS,
      expiresAt: { gt: new Date() },
      examinationId: { not: requestedExamId }
    }
  });
  if (!active) return;

  await recordAndEvaluateIntegrityEvent({
    attemptId: active.id,
    candidateId,
    examinationId: active.examinationId,
    eventType: IntegrityEventType.UNAUTHORIZED_RESOURCE_ACCESS,
    metadata: { source: 'server_observed', requestedExaminationId: requestedExamId, reason }
  });
}

export async function getAuthorizedQuestionsForCandidate(candidateId: string, examId: string) {
  const assignment = await prisma.assignment.findUnique({
    where: {
      examinationId_candidateId: {
        examinationId: examId,
        candidateId
      }
    },
    include: {
      examination: true
    }
  });

  const now = new Date();

  if (!assignment || !assignment.examination.isPublished) {
    await recordAuditEvent({
      eventType: 'UNAUTHORIZED_QUESTION_ACCESS',
      actorId: candidateId,
      relevantEntityIds: { examinationId: examId, candidateId },
      eventData: { reason: 'NOT_ASSIGNED_OR_UNPUBLISHED', serverTime: now.toISOString() }
    });
    await noteUnauthorizedAccessOnActiveAttempt(candidateId, examId, 'NOT_ASSIGNED_OR_UNPUBLISHED');
    throw new AppError(403, 'EXAM_ACCESS_DENIED', 'Examination is not assigned or not available');
  }

  const exam = assignment.examination;
  const examEndTime = computeExamEndTime(exam.startTime, exam.durationMinutes);

  if (now < exam.startTime) {
    await recordAuditEvent({
      eventType: 'UNAUTHORIZED_QUESTION_ACCESS',
      actorId: candidateId,
      relevantEntityIds: { examinationId: exam.id, candidateId },
      eventData: { reason: 'BEFORE_START_TIME', serverTime: now.toISOString() }
    });
    await noteUnauthorizedAccessOnActiveAttempt(candidateId, examId, 'BEFORE_START_TIME');
    throw new AppError(403, 'EXAM_NOT_STARTED', 'Questions are not available before the authorized start time');
  }

  const attempt = await prisma.attempt.findUnique({
    where: { examinationId_candidateId: { examinationId: exam.id, candidateId } }
  });

  if (attempt?.status === AttemptStatus.LOCKED) {
    throw new AppError(409, 'ATTEMPT_LOCKED', LOCKED_MESSAGE);
  }

  const deadline = attempt?.status === AttemptStatus.IN_PROGRESS ? attempt.expiresAt : examEndTime;
  if (now >= deadline) {
    await recordAuditEvent({
      eventType: 'UNAUTHORIZED_QUESTION_ACCESS',
      actorId: candidateId,
      relevantEntityIds: { examinationId: exam.id, candidateId },
      eventData: { reason: 'EXAM_EXPIRED', serverTime: now.toISOString() }
    });
    throw new AppError(403, 'EXAM_EXPIRED', 'Examination window has expired');
  }

  if (!attempt) {
    throw new AppError(403, 'ATTEMPT_NOT_STARTED', 'Examination attempt must be started before fetching questions');
  }

  if (attempt.status !== AttemptStatus.IN_PROGRESS) {
    throw new AppError(409, 'ATTEMPT_CLOSED', 'Questions are unavailable after examination submission or invalidation');
  }

  const questions = await prisma.question.findMany({
    where: { examinationId: exam.id },
    orderBy: { orderIndex: 'asc' },
    select: {
      id: true,
      orderIndex: true,
      prompt: true,
      options: true,
      marks: true
    }
  });

  const savedResponses = await prisma.response.findMany({
    where: { attemptId: attempt.id },
    select: {
      questionId: true,
      selectedOptionIndex: true,
      savedAt: true
    }
  });

  const responseMap = new Map(savedResponses.map((r) => [r.questionId, r]));

  return {
    examinationId: exam.id,
    attemptId: attempt.id,
    serverTime: now.toISOString(),
    expiresAt: attempt.expiresAt.toISOString(),
    remainingSeconds: Math.max(0, Math.floor((attempt.expiresAt.getTime() - now.getTime()) / 1000)),
    leaving: await getLeaveState(attempt.id),
    questions: questions.map((q) => {
      const saved = responseMap.get(q.id);
      return {
        id: q.id,
        orderIndex: q.orderIndex,
        prompt: q.prompt,
        options: q.options as string[],
        marks: q.marks,
        selectedOptionIndex: saved?.selectedOptionIndex ?? null,
        savedAt: saved?.savedAt.toISOString() ?? null
      };
    })
  };
}

export async function saveCandidateResponse(params: {
  attemptId: string;
  candidateId: string;
  questionId: string;
  selectedOptionIndex: number;
}) {
  const attempt = await prisma.attempt.findUnique({
    where: { id: params.attemptId },
    include: { examination: true }
  });

  if (!attempt || attempt.candidateId !== params.candidateId) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this examination attempt');
  }

  const now = new Date();
  if (attempt.status === AttemptStatus.LOCKED) {
    throw new AppError(409, 'ATTEMPT_LOCKED', LOCKED_MESSAGE);
  }
  if (attempt.status !== AttemptStatus.IN_PROGRESS) {
    throw new AppError(409, 'ATTEMPT_CLOSED', 'Cannot save answers after the attempt is closed');
  }

  if (now < attempt.examination.startTime) {
    throw new AppError(403, 'EXAM_NOT_STARTED', 'Examination has not started');
  }

  if (now >= attempt.expiresAt) {
    throw new AppError(403, 'EXAM_EXPIRED', 'Examination deadline has passed');
  }

  const question = await prisma.question.findUnique({
    where: { id: params.questionId }
  });

  if (!question || question.examinationId !== attempt.examinationId) {
    throw new AppError(400, 'INVALID_QUESTION', 'Question does not belong to this examination');
  }

  const options = question.options as string[];
  if (params.selectedOptionIndex < 0 || params.selectedOptionIndex >= options.length) {
    throw new AppError(400, 'INVALID_OPTION', 'Selected option index is out of range');
  }

  return prisma.response.upsert({
    where: {
      attemptId_questionId: {
        attemptId: attempt.id,
        questionId: question.id
      }
    },
    update: {
      selectedOptionIndex: params.selectedOptionIndex,
      savedAt: now
    },
    create: {
      attemptId: attempt.id,
      questionId: question.id,
      selectedOptionIndex: params.selectedOptionIndex,
      savedAt: now
    },
    select: {
      id: true,
      attemptId: true,
      questionId: true,
      selectedOptionIndex: true,
      savedAt: true
    }
  });
}

export async function submitCandidateAttempt(attemptId: string, candidateId: string) {
  return prisma.$transaction(async (tx) => {
    const attempt = await tx.attempt.findUnique({
      where: { id: attemptId },
      include: {
        examination: true
      }
    });

    if (!attempt || attempt.candidateId !== candidateId) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this examination attempt');
    }

    if (attempt.status === AttemptStatus.SUBMITTED) {
      throw new AppError(409, 'ALREADY_SUBMITTED', 'Examination has already been submitted');
    }

    if (attempt.status === AttemptStatus.INVALIDATED) {
      throw new AppError(409, 'ATTEMPT_INVALIDATED', 'Examination attempt is invalidated');
    }

    const now = new Date();
    // The clock is stopped while an exam is locked, so a candidate may still choose to hand it in.
    if (attempt.status !== AttemptStatus.LOCKED && now >= attempt.expiresAt) {
      throw new AppError(403, 'EXAM_EXPIRED', 'Examination deadline has passed');
    }

    const { score, maxScore, responseCount } = await scoreAttemptInTx(tx, attempt);

    const updated = await tx.attempt.updateMany({
      where: {
        id: attempt.id,
        status: attempt.status
      },
      data: {
        status: AttemptStatus.SUBMITTED,
        submittedAt: now,
        score,
        maxScore
      }
    });

    if (updated.count !== 1) {
      throw new AppError(409, 'ALREADY_SUBMITTED', 'Examination has already been submitted');
    }

    await tx.integrityEvent.create({
      data: {
        attemptId: attempt.id,
        candidateId,
        examinationId: attempt.examinationId,
        eventType: IntegrityEventType.EXAM_SUBMITTED,
        occurredAt: now,
        metadata: { source: 'server_submission' } as Prisma.InputJsonValue
      }
    });

    await appendAuditRecordInTx(tx, {
      eventType: 'ATTEMPT_SUBMITTED',
      actorId: candidateId,
      relevantEntityIds: {
        examinationId: attempt.examinationId,
        attemptId: attempt.id,
        candidateId
      },
      eventData: {
        submittedAt: now.toISOString(),
        responseCount
      }
    });

    return {
      attemptId: attempt.id,
      examinationId: attempt.examinationId,
      status: AttemptStatus.SUBMITTED,
      submittedAt: now.toISOString()
    };
  });
}
