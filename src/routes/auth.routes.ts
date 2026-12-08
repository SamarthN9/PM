import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { prisma } from '../db/prisma';
import { generateSessionToken, hashSessionToken, verifyPassword } from '../lib/crypto';
import { AppError } from '../lib/errors';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { recordAuditEvent } from '../services/audit.service';

const loginSchema = z.object({
  email: z.string().email().transform((v) => v.trim().toLowerCase()),
  password: z.string().min(1)
});

export const authRouter = Router();

authRouter.post('/login', validateBody(loginSchema), async (req, res) => {
  const { email, password } = req.body as z.infer<typeof loginSchema>;
  const user = await prisma.user.findUnique({
    where: { email }
  });

  if (!user || !verifyPassword(password, user.passwordHash)) {
    await recordAuditEvent({
      eventType: 'AUTH_LOGIN_FAILED',
      actorId: user?.id ?? null,
      relevantEntityIds: { userId: user?.id ?? null },
      eventData: { email }
    });
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 60 * 60 * 1000);

  const session = await prisma.session.create({
    data: {
      tokenHash,
      userId: user.id,
      expiresAt
    }
  });

  await recordAuditEvent({
    eventType: 'AUTH_LOGIN',
    actorId: user.id,
    relevantEntityIds: { userId: user.id, sessionId: session.id },
    eventData: { role: user.role }
  });

  res.cookie(env.SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt
  });

  res.status(200).json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role
    }
  });
});

authRouter.post('/logout', requireAuth, async (req, res) => {
  const user = req.user!;
  await prisma.session.update({
    where: { id: user.sessionId },
    data: { revokedAt: new Date() }
  });

  await recordAuditEvent({
    eventType: 'AUTH_LOGOUT',
    actorId: user.id,
    relevantEntityIds: { userId: user.id, sessionId: user.sessionId },
    eventData: { role: user.role }
  });

  res.clearCookie(env.SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/'
  });

  res.status(200).json({ ok: true });
});

authRouter.get('/me', requireAuth, (req, res) => {
  const user = req.user!;
  res.status(200).json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role
    }
  });
});
