import { Role } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma';
import { requireAuth, requireRole } from '../middleware/auth';
import { verifyAuditChain } from '../services/audit.service';

const listAuditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0)
});

export const systemRouter = Router();

systemRouter.get('/health', async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.status(200).json({
    status: 'ok',
    database: 'connected',
    serverTime: new Date().toISOString()
  });
});

systemRouter.get('/audit', requireAuth, requireRole(Role.ADMIN), async (req, res) => {
  const { limit, offset } = listAuditQuerySchema.parse(req.query);
  const [records, total] = await Promise.all([
    prisma.auditRecord.findMany({
      orderBy: { sequence: 'desc' },
      take: limit,
      skip: offset
    }),
    prisma.auditRecord.count()
  ]);

  res.status(200).json({ total, records });
});

systemRouter.get('/audit/verify', requireAuth, requireRole(Role.ADMIN), async (_req, res) => {
  const result = await verifyAuditChain();
  res.status(200).json(result);
});
