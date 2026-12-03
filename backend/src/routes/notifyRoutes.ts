import { Router, type NextFunction, type Request, type Response } from 'express';
import type { NotificationService } from '../services/notificationService.js';
import { createNotificationSchema } from '../validation/notificationSchemas.js';

export function createNotifyRouter(
  notificationService: NotificationService,
  apiKeyMiddleware: (req: Request, res: Response, next: NextFunction) => void,
): Router {
  const router = Router();

  router.post(
    '/notify',
    apiKeyMiddleware,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = createNotificationSchema.parse(req.body);
        const result = await notificationService.createAndDispatch({
          userId: parsed.userId,
          title: parsed.title,
          message: parsed.message,
          type: parsed.type,
          metadata: parsed.metadata,
        });

        res.status(201).json({
          notification: result.notification,
          deliveredConnections: result.deliveredConnections,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
