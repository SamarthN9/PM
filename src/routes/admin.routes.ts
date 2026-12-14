import { AppealDecision, AppealStatus, FlagReviewStatus, Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma';
import { hashPassword } from '../lib/crypto';
import { AppError } from '../lib/errors';
import { requireAuth, requireRole } from '../middleware/auth';
import { getUuidParam, validateUuidParams } from '../middleware/params';
import { validateBody } from '../middleware/validate';
import { appendAuditRecordInTx, recordAuditEvent } from '../services/audit.service';
import { assertExamEditableBeforeStart, finalizeExpiredAttempts } from '../services/exam.service';
import { applyAppealToLockInTx, applyReviewToLockInTx } from '../services/lock.service';

const createCandidateSchema = z.object({
  email: z.string().email().transform((v) => v.trim().toLowerCase()),
  name: z.string().trim().min(2).max(120),
  password: z.string().min(8).max(128)
});

const createExamSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(1).max(2000),
  instructions: z.string().trim().max(5000).optional().default(''),
  startTime: z.string().datetime({ offset: true }).or(z.string().datetime()),
  durationMinutes: z.number().int().min(1).max(600),
  isPublished: z.boolean().optional().default(false)
});

const updateExamSchema = z
  .object({
    title: z.string().trim().min(3).max(200).optional(),
    description: z.string().trim().min(1).max(2000).optional(),
    instructions: z.string().trim().max(5000).optional(),
    startTime: z.string().datetime({ offset: true }).or(z.string().datetime()).optional(),
    durationMinutes: z.number().int().min(1).max(600).optional(),
    isPublished: z.boolean().optional()
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided'
  });

const createQuestionSchema = z
  .object({
    prompt: z.string().trim().min(3).max(4000),
    options: z.array(z.string().trim().min(1).max(1000)).min(2).max(10),
    correctOptionIndex: z.number().int().min(0),
    marks: z.number().int().min(1).max(100).optional().default(1),
    orderIndex: z.number().int().min(1).optional()
  })
  .refine((data) => data.correctOptionIndex < data.options.length, {
    message: 'correctOptionIndex must reference an existing option',
    path: ['correctOptionIndex']
  });

const updateQuestionSchema = z
  .object({
    prompt: z.string().trim().min(3).max(4000).optional(),
    options: z.array(z.string().trim().min(1).max(1000)).min(2).max(10).optional(),
    correctOptionIndex: z.number().int().min(0).optional(),
    marks: z.number().int().min(1).max(100).optional(),
    orderIndex: z.number().int().min(1).optional()
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided'
  });

const assignCandidatesSchema = z.object({
  candidateIds: z.array(z.string().uuid()).min(1).max(500)
});

const reviewFlagSchema = z.object({
  reviewStatus: z.enum([
    FlagReviewStatus.CONFIRMED_VIOLATION,
    FlagReviewStatus.NO_VIOLATION,
    FlagReviewStatus.INCONCLUSIVE
  ]),
  reviewNotes: z.string().trim().min(3).max(2000)
});

const reviewAppealSchema = z
  .object({
    status: z.enum([AppealStatus.UNDER_REVIEW, AppealStatus.RESOLVED]),
    decision: z.enum([AppealDecision.APPROVED, AppealDecision.REJECTED]).optional(),
    decisionReason: z.string().trim().min(3).max(2000).optional()
  })
  .superRefine((data, ctx) => {
    if (data.status === AppealStatus.RESOLVED) {
      if (!data.decision) {
        ctx.addIssue({
          code: 'custom',
          message: 'decision is required when resolving an appeal',
          path: ['decision']
        });
      }
      if (!data.decisionReason) {
        ctx.addIssue({
          code: 'custom',
          message: 'decisionReason is required when resolving an appeal',
          path: ['decisionReason']
        });
      }
    }
  });

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole(Role.ADMIN));

adminRouter.post('/users', validateBody(createCandidateSchema), async (req, res) => {
  const { email, name, password } = req.body as z.infer<typeof createCandidateSchema>;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new AppError(409, 'USER_EXISTS', 'A user with this email already exists');
  }

  const created = await prisma.user.create({
    data: {
      email,
      name,
      passwordHash: hashPassword(password),
      role: Role.CANDIDATE
    },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      createdAt: true
    }
  });

  await recordAuditEvent({
    eventType: 'CANDIDATE_ACCOUNT_CREATED',
    actorId: req.user!.id,
    relevantEntityIds: { candidateId: created.id },
    eventData: { email: created.email, role: created.role }
  });

  res.status(201).json({ user: created });
});

adminRouter.get('/users', async (_req, res) => {
  const users = await prisma.user.findMany({
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      createdAt: true
    }
  });
  res.status(200).json({ users });
});

adminRouter.post('/exams', validateBody(createExamSchema), async (req, res) => {
  const body = req.body as z.infer<typeof createExamSchema>;
  const exam = await prisma.examination.create({
    data: {
      title: body.title,
      description: body.description,
      instructions: body.instructions,
      startTime: new Date(body.startTime),
      durationMinutes: body.durationMinutes,
      isPublished: body.isPublished,
      createdById: req.user!.id
    }
  });

  await recordAuditEvent({
    eventType: 'EXAM_CREATED',
    actorId: req.user!.id,
    relevantEntityIds: { examinationId: exam.id },
    eventData: {
      title: exam.title,
      startTime: exam.startTime.toISOString(),
      durationMinutes: exam.durationMinutes,
      isPublished: exam.isPublished
    }
  });

  res.status(201).json({ exam });
});

adminRouter.get('/exams', async (_req, res) => {
  const exams = await prisma.examination.findMany({
    orderBy: { startTime: 'desc' },
    include: {
      _count: {
        select: {
          questions: true,
          assignments: true,
          attempts: true
        }
      }
    }
  });
  res.status(200).json({ exams });
});

adminRouter.get('/exams/:examId', validateUuidParams('examId'), async (req, res) => {
  const examId = getUuidParam(req, 'examId');
  const exam = await prisma.examination.findUnique({
    where: { id: examId },
    include: {
      questions: {
        orderBy: { orderIndex: 'asc' }
      },
      assignments: {
        include: {
          candidate: {
            select: { id: true, email: true, name: true }
          }
        }
      }
    }
  });

  if (!exam) {
    throw new AppError(404, 'EXAM_NOT_FOUND', 'Examination not found');
  }

  res.status(200).json({ exam });
});

adminRouter.patch(
  '/exams/:examId',
  validateUuidParams('examId'),
  validateBody(updateExamSchema),
  async (req, res) => {
    const examId = getUuidParam(req, 'examId');
    await assertExamEditableBeforeStart(examId);

    const body = req.body as z.infer<typeof updateExamSchema>;
    const updated = await prisma.examination.update({
      where: { id: examId },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.instructions !== undefined ? { instructions: body.instructions } : {}),
        ...(body.startTime !== undefined ? { startTime: new Date(body.startTime) } : {}),
        ...(body.durationMinutes !== undefined ? { durationMinutes: body.durationMinutes } : {}),
        ...(body.isPublished !== undefined ? { isPublished: body.isPublished } : {})
      }
    });

    await recordAuditEvent({
      eventType: 'EXAM_UPDATED',
      actorId: req.user!.id,
      relevantEntityIds: { examinationId: updated.id },
      eventData: {
        isPublished: updated.isPublished,
        startTime: updated.startTime.toISOString(),
        durationMinutes: updated.durationMinutes
      }
    });

    res.status(200).json({ exam: updated });
  }
);

adminRouter.post(
  '/exams/:examId/questions',
  validateUuidParams('examId'),
  validateBody(createQuestionSchema),
  async (req, res) => {
    const examId = getUuidParam(req, 'examId');
    await assertExamEditableBeforeStart(examId);

    const body = req.body as z.infer<typeof createQuestionSchema>;
    let orderIndex = body.orderIndex;
    if (orderIndex === undefined) {
      const last = await prisma.question.findFirst({
        where: { examinationId: examId },
        orderBy: { orderIndex: 'desc' },
        select: { orderIndex: true }
      });
      orderIndex = (last?.orderIndex ?? 0) + 1;
    }

    const question = await prisma.question.create({
      data: {
        examinationId: examId,
        orderIndex,
        prompt: body.prompt,
        options: body.options,
        correctOptionIndex: body.correctOptionIndex,
        marks: body.marks
      }
    });

    await recordAuditEvent({
      eventType: 'QUESTION_ADDED',
      actorId: req.user!.id,
      relevantEntityIds: { examinationId: examId, questionId: question.id },
      eventData: { orderIndex: question.orderIndex, marks: question.marks }
    });

    res.status(201).json({ question });
  }
);

adminRouter.patch(
  '/exams/:examId/questions/:questionId',
  validateUuidParams('examId', 'questionId'),
  validateBody(updateQuestionSchema),
  async (req, res) => {
    const examId = getUuidParam(req, 'examId');
    const questionId = getUuidParam(req, 'questionId');
    await assertExamEditableBeforeStart(examId);

    const existing = await prisma.question.findFirst({
      where: { id: questionId, examinationId: examId }
    });
    if (!existing) {
      throw new AppError(404, 'QUESTION_NOT_FOUND', 'Question not found for this examination');
    }

    const body = req.body as z.infer<typeof updateQuestionSchema>;
    const effectiveOptions = body.options ?? (existing.options as string[]);
    const effectiveCorrectIndex = body.correctOptionIndex ?? existing.correctOptionIndex;

    if (effectiveCorrectIndex < 0 || effectiveCorrectIndex >= effectiveOptions.length) {
      throw new AppError(400, 'INVALID_OPTION', 'correctOptionIndex must reference an existing option');
    }

    const updated = await prisma.question.update({
      where: { id: questionId },
      data: {
        ...(body.prompt !== undefined ? { prompt: body.prompt } : {}),
        ...(body.options !== undefined ? { options: body.options } : {}),
        ...(body.correctOptionIndex !== undefined
          ? { correctOptionIndex: body.correctOptionIndex }
          : {}),
        ...(body.marks !== undefined ? { marks: body.marks } : {}),
        ...(body.orderIndex !== undefined ? { orderIndex: body.orderIndex } : {})
      }
    });

    await recordAuditEvent({
      eventType: 'QUESTION_UPDATED',
      actorId: req.user!.id,
      relevantEntityIds: { examinationId: examId, questionId: updated.id },
      eventData: { orderIndex: updated.orderIndex }
    });

    res.status(200).json({ question: updated });
  }
);

adminRouter.delete(
  '/exams/:examId/questions/:questionId',
  validateUuidParams('examId', 'questionId'),
  async (req, res) => {
    const examId = getUuidParam(req, 'examId');
    const questionId = getUuidParam(req, 'questionId');
    await assertExamEditableBeforeStart(examId);

    const existing = await prisma.question.findFirst({
      where: { id: questionId, examinationId: examId }
    });
    if (!existing) {
      throw new AppError(404, 'QUESTION_NOT_FOUND', 'Question not found for this examination');
    }

    await prisma.question.delete({ where: { id: questionId } });

    await recordAuditEvent({
      eventType: 'QUESTION_DELETED',
      actorId: req.user!.id,
      relevantEntityIds: { examinationId: examId, questionId },
      eventData: { orderIndex: existing.orderIndex }
    });

    res.status(200).json({ deleted: true });
  }
);

adminRouter.post(
  '/exams/:examId/assignments',
  validateUuidParams('examId'),
  validateBody(assignCandidatesSchema),
  async (req, res) => {
    const examId = getUuidParam(req, 'examId');
    const { candidateIds } = req.body as z.infer<typeof assignCandidatesSchema>;
    const uniqueIds = Array.from(new Set(candidateIds));

    const exam = await prisma.examination.findUnique({ where: { id: examId } });
    if (!exam) {
      throw new AppError(404, 'EXAM_NOT_FOUND', 'Examination not found');
    }

    const candidates = await prisma.user.findMany({
      where: {
        id: { in: uniqueIds },
        role: Role.CANDIDATE
      },
      select: { id: true }
    });

    if (candidates.length !== uniqueIds.length) {
      throw new AppError(
        400,
        'INVALID_CANDIDATES',
        'One or more candidateIds do not exist or do not belong to a CANDIDATE account'
      );
    }

    const result = await prisma.assignment.createMany({
      data: uniqueIds.map((candidateId) => ({
        examinationId: examId,
        candidateId,
        assignedById: req.user!.id
      })),
      skipDuplicates: true
    });

    await recordAuditEvent({
      eventType: 'CANDIDATES_ASSIGNED',
      actorId: req.user!.id,
      relevantEntityIds: { examinationId: examId },
      eventData: { candidateIds: uniqueIds, newlyAssignedCount: result.count }
    });

    const assignments = await prisma.assignment.findMany({
      where: { examinationId: examId },
      include: {
        candidate: { select: { id: true, email: true, name: true } }
      }
    });

    res.status(201).json({ assignedCount: result.count, assignments });
  }
);

adminRouter.get('/exams/:examId/attempts', validateUuidParams('examId'), async (req, res) => {
  const examId = getUuidParam(req, 'examId');
  const exam = await prisma.examination.findUnique({ where: { id: examId } });
  if (!exam) {
    throw new AppError(404, 'EXAM_NOT_FOUND', 'Examination not found');
  }

  await finalizeExpiredAttempts({ examinationId: examId });
  const attempts = await prisma.attempt.findMany({
    where: { examinationId: examId },
    orderBy: { startedAt: 'desc' },
    include: {
      candidate: { select: { id: true, email: true, name: true } },
      _count: {
        select: {
          integrityEvents: true,
          integrityFlags: true
        }
      }
    }
  });

  res.status(200).json({ attempts });
});

adminRouter.get('/attempts/:attemptId', validateUuidParams('attemptId'), async (req, res) => {
  const attemptId = getUuidParam(req, 'attemptId');
  await finalizeExpiredAttempts();
  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    include: {
      examination: { include: { _count: { select: { questions: true } } } },
      candidate: { select: { id: true, email: true, name: true } },
      responses: {
        include: {
          question: true
        }
      },
      integrityEvents: {
        orderBy: { occurredAt: 'asc' }
      },
      integrityFlags: {
        include: {
          appeal: true,
          reviewedBy: { select: { id: true, email: true, name: true } }
        }
      },
      appeals: true
    }
  });

  if (!attempt) {
    throw new AppError(404, 'ATTEMPT_NOT_FOUND', 'Examination attempt not found');
  }

  res.status(200).json({ attempt });
});

adminRouter.get('/flags', async (req, res) => {
  const reviewStatus = req.query.reviewStatus as FlagReviewStatus | undefined;
  const examinationId = req.query.examinationId as string | undefined;

  if (
    reviewStatus !== undefined &&
    !Object.values(FlagReviewStatus).includes(reviewStatus)
  ) {
    throw new AppError(400, 'INVALID_FILTER', 'Invalid reviewStatus filter');
  }
  if (examinationId !== undefined && !z.string().uuid().safeParse(examinationId).success) {
    throw new AppError(400, 'INVALID_ID', 'Invalid examinationId filter');
  }

  const flags = await prisma.integrityFlag.findMany({
    where: {
      ...(reviewStatus ? { reviewStatus } : {}),
      ...(examinationId ? { examinationId } : {})
    },
    orderBy: { triggeredAt: 'desc' },
    include: {
      candidate: { select: { id: true, email: true, name: true } },
      examination: { select: { id: true, title: true, startTime: true } },
      attempt: { select: { id: true, status: true, score: true, maxScore: true } },
      appeal: { select: { id: true, status: true, decision: true } }
    }
  });

  res.status(200).json({ flags });
});

adminRouter.get('/flags/:flagId', validateUuidParams('flagId'), async (req, res) => {
  const flagId = getUuidParam(req, 'flagId');
  const flag = await prisma.integrityFlag.findUnique({
    where: { id: flagId },
    include: {
      candidate: { select: { id: true, email: true, name: true } },
      examination: { select: { id: true, title: true, startTime: true, durationMinutes: true } },
      attempt: {
        include: {
          integrityEvents: { orderBy: { occurredAt: 'asc' } }
        }
      },
      reviewedBy: { select: { id: true, email: true, name: true } },
      appeal: true
    }
  });

  if (!flag) {
    throw new AppError(404, 'FLAG_NOT_FOUND', 'Integrity flag not found');
  }

  res.status(200).json({ flag });
});

adminRouter.post(
  '/flags/:flagId/review',
  validateUuidParams('flagId'),
  validateBody(reviewFlagSchema),
  async (req, res) => {
    const flagId = getUuidParam(req, 'flagId');
    const body = req.body as z.infer<typeof reviewFlagSchema>;

    const existing = await prisma.integrityFlag.findUnique({ where: { id: flagId } });
    if (!existing) {
      throw new AppError(404, 'FLAG_NOT_FOUND', 'Integrity flag not found');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const updated = await tx.integrityFlag.update({
        where: { id: flagId },
        data: {
          reviewStatus: body.reviewStatus,
          reviewNotes: body.reviewNotes,
          reviewedById: req.user!.id,
          reviewedAt: new Date()
        }
      });

      await appendAuditRecordInTx(tx, {
        eventType: 'INTEGRITY_FLAG_REVIEWED',
        actorId: req.user!.id,
        relevantEntityIds: {
          integrityFlagId: updated.id,
          attemptId: updated.attemptId,
          examinationId: updated.examinationId,
          candidateId: updated.candidateId
        },
        eventData: {
          previousReviewStatus: existing.reviewStatus,
          reviewStatus: updated.reviewStatus,
          reviewNotes: updated.reviewNotes
        }
      });
      await applyReviewToLockInTx(tx, updated, req.user!.id);
      return updated;
    });

    res.status(200).json({ flag: updated });
  }
);

adminRouter.get('/appeals', async (_req, res) => {
  const appeals = await prisma.appeal.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      candidate: { select: { id: true, email: true, name: true } },
      integrityFlag: {
        include: {
          examination: { select: { id: true, title: true } }
        }
      },
      attempt: { select: { id: true, status: true, score: true, maxScore: true } }
    }
  });
  res.status(200).json({ appeals });
});

adminRouter.post(
  '/appeals/:appealId/review',
  validateUuidParams('appealId'),
  validateBody(reviewAppealSchema),
  async (req, res) => {
    const appealId = getUuidParam(req, 'appealId');
    const body = req.body as z.infer<typeof reviewAppealSchema>;

    const existing = await prisma.appeal.findUnique({
      where: { id: appealId },
      include: { integrityFlag: { select: { ruleCode: true } } }
    });
    if (!existing) {
      throw new AppError(404, 'APPEAL_NOT_FOUND', 'Appeal not found');
    }
    if (existing.status === AppealStatus.RESOLVED) {
      throw new AppError(409, 'APPEAL_ALREADY_RESOLVED', 'Resolved appeals cannot be modified');
    }

    const isResolving = body.status === AppealStatus.RESOLVED;
    const updated = await prisma.$transaction(async (tx) => {
      const updated = await tx.appeal.update({
        where: { id: appealId },
        data: {
          status: body.status,
          ...(isResolving
            ? {
                decision: body.decision,
                decisionReason: body.decisionReason,
                decidedById: req.user!.id,
                decidedAt: new Date()
              }
            : {})
        }
      });

      await appendAuditRecordInTx(tx, {
        eventType: 'APPEAL_REVIEWED',
        actorId: req.user!.id,
        relevantEntityIds: {
          appealId: updated.id,
          integrityFlagId: updated.integrityFlagId,
          attemptId: updated.attemptId,
          candidateId: updated.candidateId
        },
        eventData: {
          status: updated.status,
          decision: updated.decision ?? null,
          decisionReason: updated.decisionReason ?? null
        }
      });
      if (updated.decision) {
        await applyAppealToLockInTx(
          tx,
          { attemptId: updated.attemptId, ruleCode: existing.integrityFlag.ruleCode, decision: updated.decision },
          req.user!.id
        );
      }
      return updated;
    });

    res.status(200).json({ appeal: updated });
  }
);

adminRouter.get('/dashboard', async (_req, res) => {
  const [
    totalExaminations,
    totalAttempts,
    totalIntegrityFlags,
    totalAppeals,
    noViolationFlagsCount,
    resolvedAppealsCount
  ] = await Promise.all([
    prisma.examination.count(),
    prisma.attempt.count(),
    prisma.integrityFlag.count(),
    prisma.appeal.count(),
    prisma.integrityFlag.count({
      where: { reviewStatus: FlagReviewStatus.NO_VIOLATION }
    }),
    prisma.appeal.count({
      where: { status: AppealStatus.RESOLVED }
    })
  ]);

  res.status(200).json({
    metrics: {
      totalExaminations,
      totalAttempts,
      totalIntegrityFlags,
      totalAppeals,
      noViolationFlagsCount,
      resolvedAppealsCount
    }
  });
});
