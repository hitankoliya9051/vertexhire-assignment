import { Router, type NextFunction, type Request, type Response } from 'express';
import type { NotificationService } from '../services/notificationService.js';
import type { SSEBroker } from '../services/sseBroker.js';
import {
  listNotificationsQuerySchema,
  markReadBodySchema,
  notificationIdParamsSchema,
  updateNotificationSchema,
  userIdQuerySchema,
} from '../validation/notificationSchemas.js';

function resolveUserIdFromRequest(req: Request): string {
  const candidate =
    typeof req.query.userId === 'string'
      ? { userId: req.query.userId }
      : (req.body as { userId?: unknown });
  return markReadBodySchema.parse(candidate).userId;
}

export function createNotificationRouter(
  notificationService: NotificationService,
  sseBroker: SSEBroker,
  apiKeyMiddleware: (req: Request, res: Response, next: NextFunction) => void,
): Router {
  const router = Router();

  router.get(
    '/notifications',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = listNotificationsQuerySchema.parse(req.query);
        const result = await notificationService.listForUser({
          userId: query.userId,
          limit: query.limit,
          offset: query.offset,
          unreadOnly: query.unreadOnly,
        });

        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/notifications/stream',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { userId } = userIdQuerySchema.parse(req.query);
        req.socket?.setNoDelay?.(true);
        req.socket?.setTimeout?.(0);

        const client = sseBroker.registerClient(userId, res);

        const rawLastEventId =
          req.header('last-event-id') ??
          (typeof req.query.lastEventId === 'string' ? req.query.lastEventId : undefined);

        if (rawLastEventId !== undefined) {
          const parsedSeq = Number(rawLastEventId);
          if (Number.isInteger(parsedSeq) && parsedSeq >= 0) {
            const missed = await notificationService.getMissedSince(userId, parsedSeq);
            for (const item of missed) {
              sseBroker.writeEvent(client, 'notification', item, item.seq);
            }
          }
        }

        res.on('close', () => {
          sseBroker.unregisterClient(client);
        });
      } catch (err) {
        next(err);
      }
    },
  );

  // Static routes registered before parameterized /:id routes
  router.patch(
    '/notifications/read-all',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const body = markReadBodySchema.parse(req.body);
        const result = await notificationService.markAllAsRead(body.userId);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/notifications',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const userId = resolveUserIdFromRequest(req);
        const result = await notificationService.clearAll(userId);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/notifications/:id',
    apiKeyMiddleware,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { id } = notificationIdParamsSchema.parse(req.params);
        const body = updateNotificationSchema.parse(req.body);
        const result = await notificationService.updateNotification(id, body.userId, {
          title: body.title,
          message: body.message,
          type: body.type,
          metadata: body.metadata,
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/notifications/:id/read',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { id } = notificationIdParamsSchema.parse(req.params);
        const body = markReadBodySchema.parse(req.body);
        const result = await notificationService.markAsRead(id, body.userId);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/notifications/:id',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { id } = notificationIdParamsSchema.parse(req.params);
        const userId = resolveUserIdFromRequest(req);
        const result = await notificationService.deleteNotification(id, userId);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
