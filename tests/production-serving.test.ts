import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/db/prisma';

describe('Same-Origin Production Serving & HTTPS Enforcement', () => {
  afterAll(async () => {
    vi.resetModules();
    await prisma.$disconnect();
  });

  it('enforces HTTPS redirect when x-forwarded-proto is http, serves SPA fallback with no-store, and keeps unknown /api routes as 404 JSON', async () => {
    const indexPath = path.resolve(process.cwd(), 'frontend/dist/index.html');
    expect(fs.existsSync(indexPath)).toBe(true);

    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    vi.resetModules();

    try {
      const { createApp } = await import('../src/app');
      const prodApp = createApp();

      // HTTP -> HTTPS redirect behind Render proxy
      const redirectRes = await request(prodApp)
        .get('/candidate')
        .set('Host', 'proctorx.onrender.com')
        .set('X-Forwarded-Proto', 'http');
      expect(redirectRes.status).toBe(301);
      expect(redirectRes.headers.location).toBe('https://proctorx.onrender.com/candidate');

      // HTTPS health check returns JSON without leaking internals
      const healthRes = await request(prodApp)
        .get('/api/health')
        .set('Host', 'proctorx.onrender.com')
        .set('X-Forwarded-Proto', 'https');
      expect(healthRes.status).toBe(200);
      expect(healthRes.body.status).toBe('ok');
      expect(healthRes.body.database).toBe('connected');

      // Unknown /api/* route returns 404 JSON (does NOT fall through to index.html)
      const unknownApi = await request(prodApp)
        .get('/api/does-not-exist')
        .set('X-Forwarded-Proto', 'https');
      expect(unknownApi.status).toBe(404);
      expect(unknownApi.body.error.code).toBe('NOT_FOUND');

      // SPA route serves index.html with no-store Cache-Control
      const spaRes = await request(prodApp)
        .get('/candidate/exams/some-id')
        .set('X-Forwarded-Proto', 'https');
      expect(spaRes.status).toBe(200);
      expect(spaRes.headers['cache-control']).toContain('no-store');
      expect(spaRes.text).toContain('<div id="root"></div>');
    } finally {
      process.env.NODE_ENV = originalNodeEnv;
      vi.resetModules();
    }
  });
});
