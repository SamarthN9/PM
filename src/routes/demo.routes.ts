import { Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { createSampleExam, DEMO_ACCOUNTS } from '../services/sample-exam.service';

/** Helpers for showing the system to an audience. `createApp` leaves this router out in production. */
export const demoRouter = Router();

demoRouter.get('/', (_req, res) => {
  res.status(200).json({ accounts: DEMO_ACCOUNTS.map(({ label, email, password }) => ({ label, email, password })) });
});

const sampleExamSchema = z.object({
  startsInSeconds: z.number().int().min(5).max(60),
  durationMinutes: z.number().int().min(1).max(30).default(5)
});

demoRouter.post('/exam', requireAuth, validateBody(sampleExamSchema), async (req, res) => {
  const body = req.body as z.infer<typeof sampleExamSchema>;
  const user = req.user!;
  // A student loads an exam for themselves. An examiner loads one for every student.
  const candidateIds =
    user.role === Role.CANDIDATE
      ? [user.id]
      : (await prisma.user.findMany({ where: { role: Role.CANDIDATE }, select: { id: true } })).map((c) => c.id);
  const exam = await createSampleExam({ actorId: user.id, candidateIds, ...body });
  res.status(201).json({ exam: { id: exam.id, title: exam.title, startTime: exam.startTime.toISOString() } });
});
