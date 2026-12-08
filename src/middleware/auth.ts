import { Role } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { prisma } from '../db/prisma';
import { hashSessionToken } from '../lib/crypto';
import { AppError } from '../lib/errors';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const rawToken = req.cookies?.[env.SESSION_COOKIE_NAME];
  if (!rawToken || typeof rawToken !== 'string') {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }

  const tokenHash = hashSessionToken(rawToken);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          role: true
        }
      }
    }
  });

  if (!session || session.revokedAt !== null || session.expiresAt <= new Date()) {
    throw new AppError(401, 'SESSION_INVALID', 'Session is missing, revoked, or expired');
  }

  req.user = {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    role: session.user.role,
    sessionId: session.id
  };

  next();
}

export function requireRole(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    if (!allowedRoles.includes(req.user.role)) {
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permissions for this resource');
    }
    next();
  };
}
