import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../lib/errors';

const uuidSchema = z.string().uuid();

export function getUuidParam(req: Request, name: string): string {
  const value = req.params[name];
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) {
    throw new AppError(400, 'INVALID_ID', `Invalid UUID parameter: ${name}`);
  }
  return parsed.data;
}

export function validateUuidParams(...paramNames: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    for (const name of paramNames) {
      getUuidParam(req, name);
    }
    next();
  };
}
