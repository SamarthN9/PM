import { createApp } from './app';
import { env } from './config/env';
import { prisma } from './db/prisma';
import { logger } from './lib/logger';
import { ensureIntegrityRuleConfig } from './services/integrity.service';

async function main() {
  await prisma.$connect();
  await ensureIntegrityRuleConfig();

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info('ProctorX backend listening', {
      port: env.PORT,
      env: env.NODE_ENV
    });
  });

  const shutdown = async () => {
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  logger.error('Failed to start server', {
    error: err instanceof Error ? err.message : 'Unknown error'
  });
  process.exit(1);
});
