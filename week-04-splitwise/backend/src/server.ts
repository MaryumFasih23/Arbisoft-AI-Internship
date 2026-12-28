import { createApp } from './app';
import { env } from './config/env';
import { finishBackgroundTasks } from './lib/background';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const server = createApp().listen(env.PORT, (error) => {
  if (error) throw error;
  logger.info(`API listening on port ${env.PORT}`);
});

let shuttingDown = false;

// Stops accepting connections and lets requests in progress finish before exiting.
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} received, shutting down`);

  setTimeout(() => {
    logger.error('Shutdown timed out');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS).unref();

  server.close((error) => {
    if (error) logger.error({ err: error }, 'Failed to close the server');
    process.exitCode = error ? 1 : 0;
    void finishBackgroundTasks().then(() => prisma.$disconnect());
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
