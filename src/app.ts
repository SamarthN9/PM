import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './lib/errors';
import { adminRouter } from './routes/admin.routes';
import { authRouter } from './routes/auth.routes';
import { candidateRouter } from './routes/candidate.routes';
import { demoRouter } from './routes/demo.routes';
import { systemRouter } from './routes/system.routes';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  if (env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
    app.use((req, res, next) => {
      if (req.headers['x-forwarded-proto'] === 'http' && req.headers.host) {
        res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
        return;
      }
      next();
    });
  }

  app.use(helmet());
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin === env.CORS_ORIGIN) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: '256kb' }));
  app.use(cookieParser());

  app.use('/api', systemRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/candidate', candidateRouter);
  if (env.NODE_ENV !== 'production') app.use('/api/demo', demoRouter);
  app.use('/api', notFoundHandler);

  const frontendDistDir = path.resolve(process.cwd(), 'frontend/dist');
  const frontendIndexHtml = path.join(frontendDistDir, 'index.html');

  if (env.NODE_ENV === 'production' && fs.existsSync(frontendIndexHtml)) {
    app.use(
      '/assets',
      express.static(path.join(frontendDistDir, 'assets'), {
        maxAge: '1y',
        immutable: true
      })
    );
    app.use(express.static(frontendDistDir, { index: false }));
    app.get('/{*splat}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.sendFile(frontendIndexHtml);
    });
  } else {
    app.use(notFoundHandler);
  }

  app.use(errorHandler);

  return app;
}
