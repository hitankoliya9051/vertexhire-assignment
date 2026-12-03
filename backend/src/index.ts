import dotenv from 'dotenv';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createApp } from './app.js';

// Load root .env when invoked from workspace subfolder in local dev
for (const envPath of [path.resolve(process.cwd(), '.env'), path.resolve(process.cwd(), '../.env')]) {
  if (existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }
}
import { loadConfig } from './config/env.js';
import { runMigrations } from './db/migrate.js';
import { createPool, waitForDatabase } from './db/pool.js';
import { PostgresNotificationRepository } from './repositories/postgresNotificationRepository.js';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const pool = createPool(config.DATABASE_URL);

  console.info('[startup] Connecting to PostgreSQL...');
  await waitForDatabase(pool);
  await runMigrations(pool);
  console.info('[startup] PostgreSQL connected and migrations applied.');

  const repository = new PostgresNotificationRepository(pool);
  const { app, sseBroker } = createApp({
    repository,
    apiKey: config.API_KEY,
    corsOrigin: config.CORS_ORIGIN,
    heartbeatMs: config.SSE_HEARTBEAT_MS,
    maxConnectionsPerUser: config.MAX_CONNECTIONS_PER_USER,
  });

  const server = app.listen(config.PORT, () => {
    console.info(`[startup] Notification service listening on port ${config.PORT}`);
  });

  let isShuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.info(`[shutdown] Received ${signal}. Closing connections...`);

    sseBroker.closeAll();

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });

    await pool.end();
    console.info('[shutdown] Clean exit complete.');
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((error) => {
  console.error('[startup] Fatal error:', error);
  process.exit(1);
});
