import { Router, type Request, type Response } from 'express';
import type { NotificationRepository } from '../repositories/notificationRepository.js';
import type { SSEBroker } from '../services/sseBroker.js';

export function createHealthRouter(
  repository: NotificationRepository,
  sseBroker: SSEBroker,
): Router {
  const router = Router();

  router.get('/health', async (_req: Request, res: Response) => {
    try {
      await repository.ping();
      const sseStats = sseBroker.getStats();
      res.status(200).json({
        status: 'ok',
        database: 'connected',
        sse: sseStats,
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        status: 'degraded',
        database: 'disconnected',
        sse: sseBroker.getStats(),
        timestamp: new Date().toISOString(),
      });
    }
  });

  return router;
}
