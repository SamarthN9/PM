import { AttemptStatus, IntegrityEventType, Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma';
import { AppError } from '../lib/errors';
import { requireAuth, requireRole } from '../middleware/auth';
import { getUuidParam, validateUuidParams } from '../middleware/params';
import { validateBody } from '../middleware/validate';
import { recordAuditEvent } from '../services/audit.service';
import {
  computeExamEndTime,
  deriveCandidateExamStatus,
  finalizeExpiredAttempts,
  getAuthorizedQuestionsForCandidate,
  getCandidateExamOrThrow,
  saveCandidateResponse,
  startCandidateAttempt,
  submitCandidateAttempt
} from '../services/exam.service';
import { recordAndEvaluateIntegrityEvent } from '../services/integrity.service';
import { getLeaveState } from '../services/lock.service';

const saveResponseSchema = z.object({
  questionId: z.string().uuid(),
  selectedOptionIndex: z.number().int().min(0)
});

const integrityEventSchema = z.object({
  eventType: z.enum([
    IntegrityEventType.FOCUS_LOSS,
    IntegrityEventType.TAB_SWITCH,
    IntegrityEventType.FOCUS_REGAIN,
    IntegrityEventType.UNAUTHORIZED_RESOURCE_ACCESS
  ]),
  clientEventId: z.string().trim().min(1).max(128).optional(),
  metadata: z.record(z.string(), z.unknown()).optional().default({})
});

const createAppealSchema = z.object({
  integrityFlagId: z.string().uuid(),
  reason: z.string().trim().min(5).max(3000)
});

export const candidateRouter = Router();

candidateRouter.use(requireAuth, requireRole(Role.CANDIDATE));

candidateRouter.get('/exams', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const candidateId = req.user!.id;
  await finalizeExpiredAttempts({ candidateId });
  const now = new Date();

  const assignments = await prisma.assignment.findMany({
    where: {
      candidateId,
      examination: { isPublished: true }
    },
    include: {
      examination: {
        select: {
          id: true,
          title: true,
          description: true,
          instructions: true,
          startTime: true,
          durationMinutes: true
        }
      }
    },
    orderBy: {
      examination: { startTime: 'asc' }
    }
  });

  const attempts = await prisma.attempt.findMany({
    where: { candidateId },
    select: {
      id: true,
      examinationId: true,
      status: true,
      startedAt: true,
      expiresAt: true,
      lockedAt: true,
      submittedAt: true
    }
  });

  const attemptByExam = new Map(attempts.map((a) => [a.examinationId, a]));

  const exams = assignments.map(({ examination }) => {
    const attempt = attemptByExam.get(examination.id);
    const endTime = computeExamEndTime(examination.startTime, examination.durationMinutes);
    return {
      id: examination.id,
      title: examination.title,
      description: examination.description,
      instructions: examination.instructions,
      startTime: examination.startTime.toISOString(),
      endTime: endTime.toISOString(),
      durationMinutes: examination.durationMinutes,
      status: deriveCandidateExamStatus({
        startTime: examination.startTime,
        durationMinutes: examination.durationMinutes,
        now,
        attemptStatus: attempt?.status
      }),
      attempt: attempt
        ? {
            id: attempt.id,
            status: attempt.status,
            startedAt: attempt.startedAt.toISOString(),
            expiresAt: attempt.expiresAt.toISOString(),
            lockedAt: attempt.lockedAt?.toISOString() ?? null,
            submittedAt: attempt.submittedAt?.toISOString() ?? null
          }
        : null
    };
  });

  res.status(200).json({
    serverTime: now.toISOString(),
    exams
  });
});

candidateRouter.get('/exams/:examId', validateUuidParams('examId'), async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const candidateId = req.user!.id;
  const examId = getUuidParam(req, 'examId');
  await finalizeExpiredAttempts({ candidateId });
  const now = new Date();

  const { exam, attempt } = await getCandidateExamOrThrow(candidateId, examId);
  const endTime = computeExamEndTime(exam.startTime, exam.durationMinutes);

  res.status(200).json({
    serverTime: now.toISOString(),
    exam: {
      id: exam.id,
      title: exam.title,
      description: exam.description,
      instructions: exam.instructions,
      startTime: exam.startTime.toISOString(),
      endTime: endTime.toISOString(),
      durationMinutes: exam.durationMinutes,
      status: deriveCandidateExamStatus({
        startTime: exam.startTime,
        durationMinutes: exam.durationMinutes,
        now,
        attemptStatus: attempt?.status
      }),
      attempt: attempt
        ? {
            id: attempt.id,
            status: attempt.status,
            startedAt: attempt.startedAt.toISOString(),
            expiresAt: attempt.expiresAt.toISOString(),
            lockedAt: attempt.lockedAt?.toISOString() ?? null,
            submittedAt: attempt.submittedAt?.toISOString() ?? null
          }
        : null
    }
  });
});

candidateRouter.post('/exams/:examId/start', validateUuidParams('examId'), async (req, res) => {
  const candidateId = req.user!.id;
  const examId = getUuidParam(req, 'examId');
  const attempt = await startCandidateAttempt(candidateId, examId);

  res.status(201).json({
    attempt: {
      id: attempt.id,
      examinationId: attempt.examinationId,
      status: attempt.status,
      startedAt: attempt.startedAt.toISOString(),
      expiresAt: attempt.expiresAt.toISOString()
    }
  });
});

candidateRouter.get('/exams/:examId/questions', validateUuidParams('examId'), async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const payload = await getAuthorizedQuestionsForCandidate(req.user!.id, getUuidParam(req, 'examId'));
  res.status(200).json(payload);
});

candidateRouter.put(
  '/attempts/:attemptId/responses',
  validateUuidParams('attemptId'),
  validateBody(saveResponseSchema),
  async (req, res) => {
    const attemptId = getUuidParam(req, 'attemptId');
    const { questionId, selectedOptionIndex } = req.body as z.infer<typeof saveResponseSchema>;

    const saved = await saveCandidateResponse({
      attemptId,
      candidateId: req.user!.id,
      questionId,
      selectedOptionIndex
    });

    res.status(200).json({ response: saved });
  }
);

candidateRouter.post('/attempts/:attemptId/submit', validateUuidParams('attemptId'), async (req, res) => {
  const result = await submitCandidateAttempt(getUuidParam(req, 'attemptId'), req.user!.id);
  res.status(200).json(result);
});

candidateRouter.post(
  '/attempts/:attemptId/integrity-events',
  validateUuidParams('attemptId'),
  validateBody(integrityEventSchema),
  async (req, res) => {
    const attemptId = getUuidParam(req, 'attemptId');
    const candidateId = req.user!.id;
    const { eventType, clientEventId, metadata } = req.body as z.infer<typeof integrityEventSchema>;

    const attempt = await prisma.attempt.findUnique({
      where: { id: attemptId }
    });

    if (!attempt || attempt.candidateId !== candidateId) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this examination attempt');
    }

    const now = new Date();
    // Coming back is still noted on an attempt that was locked when the candidate left.
    const returning = attempt.status === AttemptStatus.LOCKED && eventType === IntegrityEventType.FOCUS_REGAIN;
    if (!returning && (attempt.status !== AttemptStatus.IN_PROGRESS || now >= attempt.expiresAt)) {
      throw new AppError(409, 'ATTEMPT_CLOSED', 'Cannot record events for a closed or expired attempt');
    }

    const { event, deduplicated } = await recordAndEvaluateIntegrityEvent({
      attemptId: attempt.id,
      candidateId,
      examinationId: attempt.examinationId,
      eventType,
      clientEventId,
      metadata
    });

    res.status(deduplicated ? 200 : 201).json({
      recorded: true,
      deduplicated,
      eventId: event.id,
      occurredAt: event.occurredAt.toISOString(),
      leaving: await getLeaveState(attempt.id)
    });
  }
);

candidateRouter.get('/flags', async (req, res) => {
  const flags = await prisma.integrityFlag.findMany({
    where: { candidateId: req.user!.id },
    orderBy: { triggeredAt: 'desc' },
    select: {
      id: true,
      attemptId: true,
      examinationId: true,
      ruleCode: true,
      reason: true,
      triggeredAt: true,
      reviewStatus: true,
      examination: {
        select: { title: true }
      },
      appeal: {
        select: {
          id: true,
          status: true,
          reason: true,
          decision: true,
          decisionReason: true,
          decidedAt: true,
          createdAt: true
        }
      }
    }
  });

  res.status(200).json({ flags });
});

candidateRouter.post('/appeals', validateBody(createAppealSchema), async (req, res) => {
  const candidateId = req.user!.id;
  const { integrityFlagId, reason } = req.body as z.infer<typeof createAppealSchema>;

  const flag = await prisma.integrityFlag.findUnique({
    where: { id: integrityFlagId },
    include: { appeal: true }
  });

  if (!flag) {
    throw new AppError(404, 'FLAG_NOT_FOUND', 'Integrity flag not found');
  }

  if (flag.candidateId !== candidateId) {
    throw new AppError(403, 'FORBIDDEN', 'You cannot submit an appeal for another candidate’s flag');
  }

  if (flag.appeal) {
    throw new AppError(409, 'APPEAL_EXISTS', 'An appeal has already been submitted for this integrity flag');
  }

  const appeal = await prisma.appeal.create({
    data: {
      integrityFlagId: flag.id,
      attemptId: flag.attemptId,
      candidateId,
      reason
    }
  });

  await recordAuditEvent({
    eventType: 'APPEAL_SUBMITTED',
    actorId: candidateId,
    relevantEntityIds: {
      appealId: appeal.id,
      integrityFlagId: flag.id,
      attemptId: flag.attemptId,
      examinationId: flag.examinationId,
      candidateId
    },
    eventData: {
      status: appeal.status,
      reason: appeal.reason
    }
  });

  res.status(201).json({ appeal });
});

candidateRouter.get('/appeals', async (req, res) => {
  const appeals = await prisma.appeal.findMany({
    where: { candidateId: req.user!.id },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      integrityFlagId: true,
      attemptId: true,
      reason: true,
      status: true,
      decision: true,
      decisionReason: true,
      decidedAt: true,
      createdAt: true,
      updatedAt: true,
      integrityFlag: {
        select: {
          ruleCode: true,
          reason: true,
          triggeredAt: true,
          examination: {
            select: { id: true, title: true }
          }
        }
      }
    }
  });

  res.status(200).json({ appeals });
});
